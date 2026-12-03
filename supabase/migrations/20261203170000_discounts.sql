-- Descontos em porcentagem por produto e por categoria.
-- O desconto do produto, quando existe, vale no lugar do da categoria.
-- O preço com desconto é calculado aqui no banco, na criação do pedido; o
-- navegador só mostra. Pedidos antigos não mudam (o preço fica gravado no item).

alter table public.products
  add column discount_percent integer check (discount_percent between 1 and 90);
alter table public.categories
  add column discount_percent integer check (discount_percent between 1 and 90);

create function public.product_discount(p_product integer, p_category integer) returns integer
language sql immutable set search_path = '' as $$
  select coalesce(p_product, p_category)
$$;

-- Arredonda para baixo em centavos (o cliente nunca paga a mais).
create function public.discounted_price(p_price integer, p_percent integer) returns integer
language sql immutable set search_path = '' as $$
  select case when p_percent is null then p_price else (p_price * (100 - p_percent)) / 100 end
$$;

-- Mesma função de criação de pedido, agora com o preço já com desconto.
-- (create or replace mantém as permissões: continua sem acesso público.)
create or replace function public._create_order_impl(
  p_idempotency_key uuid,
  p_customer_name text,
  p_customer_phone text,
  p_customer_notes text,
  p_pickup_date date,
  p_pickup_start time,
  p_payment_method public.payment_method,
  p_items jsonb
) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_existing public.orders;
  v_order_id uuid;
  v_code text;
  v_token uuid;
  v_slot record;
  v_total integer := 0;
  v_phone text := regexp_replace(coalesce(p_customer_phone, ''), '\D', '', 'g');
  v_name text := btrim(coalesce(p_customer_name, ''));
  v_notes text := nullif(btrim(coalesce(p_customer_notes, '')), '');
  v_item record;
  v_attempt integer := 0;
begin
  if p_idempotency_key is null then
    raise exception 'INVALID_REQUEST' using hint = 'Não foi possível enviar o pedido. Tente novamente.';
  end if;

  -- Serializa reenvios do mesmo pedido (clique duplo, conexão instável).
  perform pg_advisory_xact_lock(hashtextextended('order:' || p_idempotency_key::text, 0));
  select * into v_existing from public.orders o where o.idempotency_key = p_idempotency_key;
  if found then
    return jsonb_build_object('code', v_existing.code, 'access_token', v_existing.access_token,
                              'total_cents', v_existing.total_cents, 'duplicate', true);
  end if;

  -- Dados do cliente
  if char_length(v_name) not between 2 and 80 then
    raise exception 'INVALID_NAME' using hint = 'Informe seu nome (2 a 80 caracteres).';
  end if;
  if v_phone !~ '^[0-9]{10,13}$' then
    raise exception 'INVALID_PHONE' using hint = 'Informe um telefone com DDD.';
  end if;
  if v_notes is not null and char_length(v_notes) > 500 then
    raise exception 'INVALID_NOTES' using hint = 'As observações podem ter até 500 caracteres.';
  end if;
  if p_payment_method is null then
    raise exception 'INVALID_PAYMENT' using hint = 'Escolha a forma de pagamento.';
  end if;
  if p_payment_method = 'pix_key'
     and not exists (select 1 from public.store_settings s where s.id = 1 and s.pix_key is not null) then
    raise exception 'PIX_UNAVAILABLE' using hint = 'O pagamento por Pix ainda não está disponível.';
  end if;

  -- Itens: formato e agregação de produtos repetidos
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) not between 1 and 30 then
    raise exception 'INVALID_ITEMS' using hint = 'O carrinho está vazio ou inválido.';
  end if;

  create temp table _req on commit drop as
  select (e ->> 'product_id')::uuid as product_id,
         sum((e ->> 'quantity')::integer)::integer as quantity,
         nullif(left(string_agg(nullif(btrim(e ->> 'notes'), ''), ' / '), 280), '') as notes
  from jsonb_array_elements(p_items) e
  group by 1;

  if exists (select 1 from _req where product_id is null or quantity is null or quantity not between 1 and 99) then
    raise exception 'INVALID_ITEMS' using hint = 'Quantidade inválida no carrinho.';
  end if;

  -- Trava os produtos (ordem fixa evita deadlock) e valida disponibilidade.
  perform 1 from public.products p where p.id in (select product_id from _req) order by p.id for update;

  for v_item in
    select r.product_id, r.quantity, r.notes, p.name, public.discounted_price(p.price_cents, public.product_discount(p.discount_percent, c.discount_percent)) as price_cents, p.track_stock, p.stock_quantity,
           (p.id is not null and p.is_active and c.is_visible) as available
    from _req r
    left join public.products p on p.id = r.product_id
    left join public.categories c on c.id = p.category_id
  loop
    if not coalesce(v_item.available, false) then
      raise exception 'PRODUCT_UNAVAILABLE' using
        hint = 'Um item do carrinho não está mais disponível.', detail = v_item.product_id::text;
    end if;
    if v_item.track_stock and v_item.stock_quantity < v_item.quantity then
      raise exception 'OUT_OF_STOCK' using
        hint = format('Só restam %s unidade(s) de %s.', v_item.stock_quantity, v_item.name),
        detail = v_item.product_id::text;
    end if;
    v_total := v_total + v_item.price_cents * v_item.quantity;
  end loop;

  -- Trava e valida o horário de retirada (capacidade).
  perform pg_advisory_xact_lock(hashtextextended('slot:' || p_pickup_date::text || ' ' || p_pickup_start::text, 0));
  select * into v_slot from public.validate_pickup_slot(p_pickup_date, p_pickup_start);

  -- Código curto e legível para o cliente e a equipe.
  loop
    v_attempt := v_attempt + 1;
    v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
    exit when not exists (select 1 from public.orders o where o.code = v_code);
    if v_attempt > 10 then
      raise exception 'CODE_GENERATION_FAILED' using hint = 'Tente novamente.';
    end if;
  end loop;

  insert into public.orders (
    code, idempotency_key, customer_name, customer_phone, customer_notes,
    pickup_date, pickup_start, pickup_end, payment_method, payment_status, total_cents
  ) values (
    v_code, p_idempotency_key, v_name, v_phone, v_notes,
    p_pickup_date, p_pickup_start, v_slot.slot_end, p_payment_method,
    case when p_payment_method = 'pix_key' then 'pending'::public.payment_status
         else 'pay_at_pickup'::public.payment_status end,
    v_total
  ) returning id, access_token into v_order_id, v_token;

  insert into public.order_items (order_id, product_id, product_name, unit_price_cents, quantity, notes)
  select v_order_id, p.id, p.name,
         public.discounted_price(p.price_cents, public.product_discount(p.discount_percent, c.discount_percent)),
         r.quantity, r.notes
  from _req r
  join public.products p on p.id = r.product_id
  left join public.categories c on c.id = p.category_id;

  -- Reserva o estoque ao criar o pedido.
  perform set_config('app.stock_change_source', 'order', true);
  update public.products p set stock_quantity = p.stock_quantity - r.quantity
  from _req r where p.id = r.product_id and p.track_stock;
  insert into public.stock_movements (product_id, order_id, delta, reason, created_by)
  select r.product_id, v_order_id, -r.quantity, 'order_reserve', null
  from _req r join public.products p on p.id = r.product_id where p.track_stock;
  perform set_config('app.stock_change_source', '', true);

  drop table _req;

  return jsonb_build_object('code', v_code, 'access_token', v_token, 'total_cents', v_total, 'duplicate', false);
end $$;
