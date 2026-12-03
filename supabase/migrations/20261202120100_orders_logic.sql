-- =============================================================================
-- Regras de negócio no banco: criação segura de pedidos, agenda, estoque e
-- atualização manual de pagamento. Erros usam a mensagem como código
-- (ex.: 'OUT_OF_STOCK') e o HINT com o texto em português para o cliente.
-- =============================================================================

-- ---------- Helpers ----------
create function public.minutes_of(t time) returns integer
language sql immutable set search_path = '' as $$
  select (extract(epoch from t)::integer / 60);
$$;

-- "Agora" no fuso da loja, sem fuso (timestamp local).
create function public.store_now() returns timestamp
language sql stable security definer set search_path = '' as $$
  select now() at time zone (select s.timezone from public.store_settings s where s.id = 1);
$$;

-- Valida um horário de retirada e devolve a janela usada.
-- Considera: data fechada, limite de dias, janela semanal, alinhamento,
-- antecedência mínima e capacidade. Deve ser chamada com o slot travado.
create function public.validate_pickup_slot(p_date date, p_start time)
returns table (slot_end time, capacity integer, booked integer)
language plpgsql stable security definer set search_path = '' as $$
declare
  s public.store_settings;
  w public.pickup_windows;
  v_now timestamp := public.store_now();
  v_start_min integer := public.minutes_of(p_start);
begin
  select * into s from public.store_settings where id = 1;

  if p_date is null or p_start is null then
    raise exception 'INVALID_SLOT' using hint = 'Escolha o dia e o horário de retirada.';
  end if;
  if p_date < v_now::date or p_date > v_now::date + s.max_days_ahead then
    raise exception 'SLOT_OUT_OF_RANGE' using hint = 'Essa data não está disponível para agendamento.';
  end if;
  if exists (select 1 from public.pickup_closures c where c.closed_date = p_date) then
    raise exception 'SLOT_CLOSED' using hint = 'Não haverá retirada nesse dia.';
  end if;

  select * into w
  from public.pickup_windows pw
  where pw.weekday = extract(dow from p_date)::smallint
    and v_start_min >= public.minutes_of(pw.start_time)
    and v_start_min + s.slot_minutes <= public.minutes_of(pw.end_time)
    and (v_start_min - public.minutes_of(pw.start_time)) % s.slot_minutes = 0
  order by pw.start_time
  limit 1;

  if not found then
    raise exception 'SLOT_UNAVAILABLE' using hint = 'Esse horário está fora do expediente.';
  end if;
  if (p_date + p_start) < v_now + make_interval(mins => s.min_lead_minutes) then
    raise exception 'SLOT_TOO_SOON' using hint = 'Esse horário já passou ou está muito próximo.';
  end if;

  slot_end := (p_start + make_interval(mins => s.slot_minutes))::time;
  capacity := w.capacity_per_slot;
  select count(*)::integer into booked
  from public.orders o
  where o.pickup_date = p_date and o.pickup_start = p_start and o.status <> 'cancelled';

  if booked >= capacity then
    raise exception 'SLOT_FULL' using hint = 'Esse horário lotou. Escolha outro.';
  end if;
  return next;
end $$;

-- ---------- Horários disponíveis (para a tela do cliente) ----------
create function public.get_available_slots(p_from date default null, p_days integer default null)
returns table (pickup_date date, start_time time, end_time time, remaining integer)
language plpgsql stable security definer set search_path = '' as $$
declare
  s public.store_settings;
  v_now timestamp := public.store_now();
  v_from date;
  v_days integer;
begin
  select * into s from public.store_settings where id = 1;
  v_from := greatest(coalesce(p_from, v_now::date), v_now::date);
  v_days := least(coalesce(p_days, s.max_days_ahead + 1), s.max_days_ahead + 1, 31);

  return query
  with days as (
    select d::date as day
    from generate_series(v_from, v_from + (v_days - 1), interval '1 day') d
    where d::date <= v_now::date + s.max_days_ahead
      and not exists (select 1 from public.pickup_closures c where c.closed_date = d::date)
  ),
  slots as (
    select distinct on (days.day, st.m)
      days.day,
      st.m,
      pw.capacity_per_slot as cap
    from days
    join public.pickup_windows pw on pw.weekday = extract(dow from days.day)::smallint
    cross join lateral generate_series(
      public.minutes_of(pw.start_time),
      public.minutes_of(pw.end_time) - s.slot_minutes,
      s.slot_minutes
    ) as st(m)
    order by days.day, st.m, pw.start_time
  )
  select
    sl.day,
    make_time(sl.m / 60, sl.m % 60, 0),
    make_time((sl.m + s.slot_minutes) / 60 % 24, (sl.m + s.slot_minutes) % 60, 0),
    (sl.cap - coalesce(b.n, 0))::integer
  from slots sl
  left join lateral (
    select count(*) as n from public.orders o
    where o.pickup_date = sl.day
      and o.pickup_start = make_time(sl.m / 60, sl.m % 60, 0)
      and o.status <> 'cancelled'
  ) b on true
  where sl.day + make_time(sl.m / 60, sl.m % 60, 0) >= v_now + make_interval(mins => s.min_lead_minutes)
    and sl.cap - coalesce(b.n, 0) > 0
  order by 1, 2;
end $$;

-- ---------- Dados públicos do checkout ----------
-- A chave Pix é mostrada ao cliente; por isso pode sair por aqui, mas a tabela
-- de configurações continua fechada.
create function public.get_checkout_info() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'pix_key_type', s.pix_key_type,
    'pix_key', s.pix_key,
    'pix_receiver_name', s.pix_receiver_name,
    'slot_minutes', s.slot_minutes,
    'min_lead_minutes', s.min_lead_minutes,
    'max_days_ahead', s.max_days_ahead
  )
  from public.store_settings s where s.id = 1;
$$;

-- ---------- Criação de pedido ----------
-- p_items: [{ "product_id": uuid, "quantity": int, "notes": text? }, ...]
-- Preços e total são calculados aqui, a partir do cadastro atual.
-- Idempotente: o mesmo p_idempotency_key devolve o mesmo pedido.
create function public.create_order(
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
    select r.product_id, r.quantity, r.notes, p.name, p.price_cents, p.track_stock, p.stock_quantity,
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
  select v_order_id, p.id, p.name, p.price_cents, r.quantity, r.notes
  from _req r join public.products p on p.id = r.product_id;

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

-- ---------- Consulta do pedido pelo cliente ----------
create function public.get_order_public(p_code text, p_access_token uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'code', o.code,
    'customer_name', o.customer_name,
    'pickup_date', o.pickup_date,
    'pickup_start', o.pickup_start,
    'pickup_end', o.pickup_end,
    'payment_method', o.payment_method,
    'payment_status', o.payment_status,
    'status', o.status,
    'total_cents', o.total_cents,
    'created_at', o.created_at,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'product_name', i.product_name, 'unit_price_cents', i.unit_price_cents,
        'quantity', i.quantity, 'notes', i.notes, 'line_total_cents', i.line_total_cents
      ) order by i.product_name)
      from public.order_items i where i.order_id = o.id
    ), '[]'::jsonb)
  )
  from public.orders o
  where o.code = upper(btrim(p_code)) and o.access_token = p_access_token;
$$;

-- ---------- "Já fiz o Pix" ----------
-- Apenas sinaliza que o cliente afirma ter pago. NÃO confirma pagamento.
create function public.customer_report_pix_paid(p_code text, p_access_token uuid) returns public.payment_status
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_status public.payment_status;
begin
  update public.orders o
     set payment_status = 'customer_reports_paid',
         customer_reported_paid_at = now()
   where o.code = upper(btrim(p_code))
     and o.access_token = p_access_token
     and o.payment_method = 'pix_key'
     and o.payment_status in ('pending', 'not_identified')
     and o.status <> 'cancelled'
  returning o.payment_status into v_status;

  if v_status is null then
    select o.payment_status into v_status from public.orders o
    where o.code = upper(btrim(p_code)) and o.access_token = p_access_token;
    if v_status is null then
      raise exception 'ORDER_NOT_FOUND' using hint = 'Pedido não encontrado.';
    end if;
  end if;
  return v_status;
end $$;

-- ---------- Triggers de pedido ----------
create function public.orders_before_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- Campos imutáveis depois da criação.
  if new.code is distinct from old.code
     or new.access_token is distinct from old.access_token
     or new.idempotency_key is distinct from old.idempotency_key
     or new.total_cents is distinct from old.total_cents
     or new.payment_method is distinct from old.payment_method
     or new.created_at is distinct from old.created_at then
    raise exception 'IMMUTABLE_FIELD' using hint = 'Esse dado do pedido não pode ser alterado.';
  end if;

  if old.status in ('cancelled', 'completed') and new.status is distinct from old.status then
    raise exception 'ORDER_CLOSED' using hint = 'Pedido concluído ou cancelado não pode mudar de status.';
  end if;

  if new.status = 'cancelled' and old.status <> 'cancelled' then
    new.cancelled_at := now();
  end if;

  if new.payment_status = 'confirmed' and old.payment_status is distinct from 'confirmed' then
    new.payment_confirmed_at := now();
    new.payment_confirmed_by := auth.uid();
  elsif new.payment_status <> 'confirmed' then
    new.payment_confirmed_at := null;
    new.payment_confirmed_by := null;
  end if;
  return new;
end $$;
create trigger orders_before_update before update on public.orders
  for each row execute function public.orders_before_update();

-- Cancelamento devolve ao estoque o que foi reservado.
create function public.orders_release_stock_on_cancel() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('app.stock_change_source', 'order', true);
  update public.products p set stock_quantity = p.stock_quantity + m.qty
  from (
    select sm.product_id, -sum(sm.delta)::integer as qty
    from public.stock_movements sm
    where sm.order_id = new.id and sm.reason in ('order_reserve', 'order_cancel_release')
    group by sm.product_id
    having -sum(sm.delta) > 0
  ) m
  where p.id = m.product_id;

  insert into public.stock_movements (product_id, order_id, delta, reason)
  select sm.product_id, new.id, -sum(sm.delta)::integer, 'order_cancel_release'
  from public.stock_movements sm
  where sm.order_id = new.id and sm.reason in ('order_reserve', 'order_cancel_release')
  group by sm.product_id
  having -sum(sm.delta) > 0;
  perform set_config('app.stock_change_source', '', true);
  return null;
end $$;
create trigger orders_release_stock_on_cancel after update of status on public.orders
  for each row when (new.status = 'cancelled' and old.status <> 'cancelled')
  execute function public.orders_release_stock_on_cancel();

-- Ajuste manual de estoque no painel fica registrado no histórico.
create function public.products_log_manual_stock() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('app.stock_change_source', true), '') = ''
     and new.stock_quantity <> old.stock_quantity then
    insert into public.stock_movements (product_id, delta, reason)
    values (new.id, new.stock_quantity - old.stock_quantity, 'manual_adjust');
  end if;
  return null;
end $$;
create trigger products_log_manual_stock after update of stock_quantity on public.products
  for each row execute function public.products_log_manual_stock();

-- ---------- Permissões das funções ----------
revoke all on function public.minutes_of(time) from public, anon, authenticated;
revoke all on function public.store_now() from public, anon, authenticated;
revoke all on function public.validate_pickup_slot(date, time) from public, anon, authenticated;
revoke all on function public.orders_before_update() from public, anon, authenticated;
revoke all on function public.orders_release_stock_on_cancel() from public, anon, authenticated;
revoke all on function public.products_log_manual_stock() from public, anon, authenticated;

revoke all on function public.get_available_slots(date, integer) from public;
revoke all on function public.get_checkout_info() from public;
revoke all on function public.create_order(uuid, text, text, text, date, time, public.payment_method, jsonb) from public;
revoke all on function public.get_order_public(text, uuid) from public;
revoke all on function public.customer_report_pix_paid(text, uuid) from public;

grant execute on function public.get_available_slots(date, integer) to anon, authenticated;
grant execute on function public.get_checkout_info() to anon, authenticated;
grant execute on function public.create_order(uuid, text, text, text, date, time, public.payment_method, jsonb) to anon, authenticated;
grant execute on function public.get_order_public(text, uuid) to anon, authenticated;
grant execute on function public.customer_report_pix_paid(text, uuid) to anon, authenticated;
