-- Espaço para eventos: dias em que abre, valor do espaço, cardápio do evento
-- (comidas e bebidas com preço), blocos de informação livres e pedidos de
-- reserva feitos pelo cliente no site.
--
-- O preço do pedido de reserva é calculado aqui no banco. Não há cobrança nem
-- confirmação automática: a Tati confere e confirma pelo painel/WhatsApp.

-- ---------- Configuração (uma linha) ----------
create table public.event_settings (
  id smallint primary key default 1 check (id = 1),
  -- Dias da semana em que o espaço abre (0 = domingo … 6 = sábado).
  open_weekdays smallint[] not null default '{0,1,2,3,4,5,6}'
    check (open_weekdays <@ '{0,1,2,3,4,5,6}'::smallint[]),
  -- Valor do espaço sem comida e bebida; null = "a combinar".
  space_price_cents integer check (space_price_cents >= 0),
  space_price_note text not null default '' check (char_length(space_price_note) <= 160),
  updated_at timestamptz not null default now()
);
insert into public.event_settings (id) values (1);
create trigger event_settings_updated_at before update on public.event_settings
  for each row execute function public.set_updated_at();

-- ---------- Cardápio do evento ----------
create table public.event_menu_items (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('food', 'drink')),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  description text not null default '' check (char_length(description) <= 500),
  price_cents integer not null check (price_cents >= 0),
  -- Como o preço é contado, ex.: "por pessoa", "por unidade", "kg".
  unit text not null default '' check (char_length(unit) <= 30),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

-- ---------- Informações livres (regras, o que está incluso, horários…) ----------
create table public.event_info_blocks (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 80),
  body text not null default '' check (char_length(body) <= 2000),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

-- ---------- Pedidos de reserva ----------
create table public.event_requests (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  idempotency_key uuid not null unique,
  customer_name text not null,
  customer_phone text not null,
  event_date date not null,
  guests integer check (guests between 1 and 1000),
  with_space boolean not null,
  space_price_cents integer,
  -- Retrato dos itens no momento do pedido: [{name, kind, unit, unit_price_cents, quantity}]
  items jsonb not null default '[]',
  total_cents integer not null check (total_cents >= 0),
  payment_method text not null check (payment_method in ('pix', 'on_event')),
  notes text check (char_length(notes) <= 500),
  status text not null default 'new' check (status in ('new', 'confirmed', 'cancelled')),
  created_at timestamptz not null default now()
);
create index event_requests_created_idx on public.event_requests (created_at desc);
create index event_requests_phone_idx on public.event_requests (customer_phone, created_at);

-- ---------- RLS ----------
alter table public.event_settings enable row level security;
alter table public.event_menu_items enable row level security;
alter table public.event_info_blocks enable row level security;
alter table public.event_requests enable row level security;

create policy "event_settings: leitura pública" on public.event_settings
  for select to anon, authenticated using (true);
create policy "event_settings: admin altera" on public.event_settings
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "event_menu_items: leitura pública dos ativos" on public.event_menu_items
  for select to anon, authenticated using (is_active or (select public.is_admin()));
create policy "event_menu_items: admin cria" on public.event_menu_items
  for insert to authenticated with check ((select public.is_admin()));
create policy "event_menu_items: admin altera" on public.event_menu_items
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "event_menu_items: admin remove" on public.event_menu_items
  for delete to authenticated using ((select public.is_admin()));

create policy "event_info_blocks: leitura pública" on public.event_info_blocks
  for select to anon, authenticated using (true);
create policy "event_info_blocks: admin cria" on public.event_info_blocks
  for insert to authenticated with check ((select public.is_admin()));
create policy "event_info_blocks: admin altera" on public.event_info_blocks
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "event_info_blocks: admin remove" on public.event_info_blocks
  for delete to authenticated using ((select public.is_admin()));

-- Pedidos de reserva: só a equipe vê e altera; o cliente cria pela função abaixo.
create policy "event_requests: admin lê" on public.event_requests
  for select to authenticated using ((select public.is_admin()));
create policy "event_requests: admin altera" on public.event_requests
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

revoke insert, update, delete, truncate, references, trigger
  on public.event_settings, public.event_menu_items, public.event_info_blocks from anon;
revoke insert, delete, truncate on public.event_settings from authenticated;
revoke all on public.event_requests from anon;
revoke insert, delete, truncate on public.event_requests from authenticated;

-- ---------- Criação do pedido de reserva ----------
create function public.create_event_request(
  p_idempotency_key uuid,
  p_customer_name text,
  p_customer_phone text,
  p_event_date date,
  p_guests integer,
  p_with_space boolean,
  p_items jsonb,
  p_payment_method text,
  p_notes text
) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_existing public.event_requests;
  v_settings public.event_settings;
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
  v_name text := btrim(coalesce(p_customer_name, ''));
  v_phone text := regexp_replace(coalesce(p_customer_phone, ''), '\D', '', 'g');
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  v_items jsonb;
  v_space integer;
  v_total integer;
  v_code text;
  v_attempt integer := 0;
begin
  if p_idempotency_key is null then
    raise exception 'INVALID_REQUEST' using hint = 'Não foi possível enviar. Tente novamente.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('event_request:' || p_idempotency_key::text, 0));
  select * into v_existing from public.event_requests r where r.idempotency_key = p_idempotency_key;
  if found then
    return jsonb_build_object('code', v_existing.code, 'total_cents', v_existing.total_cents, 'duplicate', true);
  end if;

  if char_length(v_name) not between 2 and 80 then
    raise exception 'INVALID_NAME' using hint = 'Informe seu nome (2 a 80 caracteres).';
  end if;
  if v_phone !~ '^[0-9]{10,13}$' then
    raise exception 'INVALID_PHONE' using hint = 'Informe um WhatsApp com DDD.';
  end if;
  if v_notes is not null and char_length(v_notes) > 500 then
    raise exception 'INVALID_NOTES' using hint = 'As observações podem ter até 500 caracteres.';
  end if;
  if p_guests is not null and p_guests not between 1 and 1000 then
    raise exception 'INVALID_GUESTS' using hint = 'Informe o número de convidados.';
  end if;
  if coalesce(p_payment_method, '') not in ('pix', 'on_event') then
    raise exception 'INVALID_PAYMENT' using hint = 'Escolha a forma de pagamento.';
  end if;

  -- Data: de hoje até um ano, num dia em que o espaço abre e ainda livre.
  select * into v_settings from public.event_settings where id = 1;
  if p_event_date is null or p_event_date < v_today or p_event_date > v_today + 366 then
    raise exception 'INVALID_DATE' using hint = 'Escolha uma data no calendário.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('event_date:' || p_event_date::text, 0));
  if exists (select 1 from public.event_dates d where d.event_date = p_event_date and d.status = 'reserved') then
    raise exception 'DATE_TAKEN' using hint = 'Esta data já está reservada. Escolha outra no calendário.';
  end if;
  if not (extract(dow from p_event_date)::smallint = any (v_settings.open_weekdays)
          or exists (select 1 from public.event_dates d where d.event_date = p_event_date and d.status = 'available')) then
    raise exception 'DATE_CLOSED' using hint = 'O espaço não abre neste dia. Escolha outra data.';
  end if;

  -- Itens: preço sempre do cadastro, nunca do navegador.
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 40 then
    raise exception 'INVALID_ITEMS' using hint = 'Itens inválidos.';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) e
    where (e ->> 'quantity') !~ '^[0-9]{1,4}$' or (e ->> 'quantity')::integer not between 1 and 9999
       or (e ->> 'item_id') !~* '^[0-9a-f-]{36}$'
  ) then
    raise exception 'INVALID_ITEMS' using hint = 'Quantidade inválida.';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) e
    left join public.event_menu_items m on m.id = (e ->> 'item_id')::uuid and m.is_active
    where m.id is null
  ) then
    raise exception 'ITEM_UNAVAILABLE' using hint = 'Um item escolhido não está mais disponível. Atualize a página.';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'name', m.name, 'kind', m.kind, 'unit', m.unit,
           'unit_price_cents', m.price_cents, 'quantity', q.quantity)
           order by m.kind desc, m.sort_order, m.name), '[]'::jsonb),
         coalesce(sum(m.price_cents * q.quantity), 0)
    into v_items, v_total
  from (select (e ->> 'item_id')::uuid as item_id, sum((e ->> 'quantity')::integer)::integer as quantity
        from jsonb_array_elements(p_items) e group by 1) q
  join public.event_menu_items m on m.id = q.item_id;

  if not coalesce(p_with_space, false) and jsonb_array_length(v_items) = 0 then
    raise exception 'INVALID_ITEMS' using hint = 'Escolha o espaço ou ao menos um item.';
  end if;
  v_space := case when p_with_space then v_settings.space_price_cents end;
  v_total := v_total + coalesce(v_space, 0);

  -- Anti-spam: 3 por hora por telefone e 30 por hora no total.
  if (select count(*) from public.event_requests r
      where r.customer_phone = v_phone and r.created_at > now() - interval '1 hour') >= 3 then
    raise exception 'RATE_LIMITED' using hint = 'Muitos pedidos com este WhatsApp na última hora. Fale com a Tati pelo WhatsApp.';
  end if;
  if (select count(*) from public.event_requests r where r.created_at > now() - interval '1 hour') >= 30 then
    raise exception 'RATE_LIMITED' using hint = 'Muitos pedidos agora. Tente de novo em alguns minutos.';
  end if;

  loop
    v_attempt := v_attempt + 1;
    v_code := 'E' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 5));
    exit when not exists (select 1 from public.event_requests r where r.code = v_code);
    if v_attempt > 10 then
      raise exception 'CODE_GENERATION_FAILED' using hint = 'Tente novamente.';
    end if;
  end loop;

  insert into public.event_requests (
    code, idempotency_key, customer_name, customer_phone, event_date, guests,
    with_space, space_price_cents, items, total_cents, payment_method, notes
  ) values (
    v_code, p_idempotency_key, v_name, v_phone, p_event_date, p_guests,
    coalesce(p_with_space, false), v_space, v_items, v_total, p_payment_method, v_notes
  );

  return jsonb_build_object('code', v_code, 'total_cents', v_total, 'duplicate', false);
end $$;

revoke all on function public.create_event_request(uuid, text, text, date, integer, boolean, jsonb, text, text) from public;
grant execute on function public.create_event_request(uuid, text, text, date, integer, boolean, jsonb, text, text)
  to anon, authenticated;
