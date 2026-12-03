-- =============================================================================
-- Comidinhas da Tati — esquema inicial, permissões e RLS
-- Revisar antes de aplicar. Não contém dados comerciais (produtos, preços,
-- horários ou chave Pix): tudo isso é cadastrado pelo painel.
-- =============================================================================

-- ---------- Tipos ----------
create type public.order_status as enum (
  'awaiting_confirmation', 'confirmed', 'preparing', 'ready_for_pickup', 'completed', 'cancelled'
);
create type public.payment_method as enum ('pix_key', 'pay_at_pickup');
-- Pagamento é SEMPRE conferido manualmente. 'customer_reports_paid' = cliente
-- clicou "Já fiz o Pix"; não comprova nada.
create type public.payment_status as enum (
  'pending', 'customer_reports_paid', 'confirmed', 'not_identified', 'pay_at_pickup'
);
create type public.pix_key_type as enum ('cpf', 'cnpj', 'email', 'phone', 'random');
create type public.stock_movement_reason as enum ('order_reserve', 'order_cancel_release', 'manual_adjust');

-- ---------- Utilitários ----------
create function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------- Administradores ----------
-- Inclusão de admin só por SQL/painel do Supabase (ver README), nunca pela API.
create table public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins a where a.user_id = (select auth.uid()));
$$;

-- ---------- Configurações da loja (linha única) ----------
create table public.store_settings (
  id smallint primary key default 1 check (id = 1),
  pix_key_type public.pix_key_type,
  pix_key text check (pix_key is null or char_length(btrim(pix_key)) between 1 and 140),
  pix_receiver_name text check (pix_receiver_name is null or char_length(pix_receiver_name) <= 100),
  -- Parâmetros operacionais com valores padrão editáveis no painel.
  slot_minutes smallint not null default 30 check (slot_minutes in (15, 20, 30, 45, 60, 90, 120)),
  min_lead_minutes integer not null default 60 check (min_lead_minutes between 0 and 10080),
  max_days_ahead smallint not null default 14 check (max_days_ahead between 1 and 90),
  timezone text not null default 'America/Sao_Paulo',
  updated_at timestamptz not null default now(),
  check ((pix_key is null) = (pix_key_type is null))
);
insert into public.store_settings (id) values (1);
create trigger store_settings_updated_at before update on public.store_settings
  for each row execute function public.set_updated_at();

-- ---------- Cardápio ----------
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  sort_order integer not null default 0,
  is_visible boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger categories_updated_at before update on public.categories
  for each row execute function public.set_updated_at();

create table public.products (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.categories (id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  description text not null default '' check (char_length(description) <= 2000),
  ingredients text not null default '' check (char_length(ingredients) <= 2000),
  price_cents integer not null check (price_cents >= 0),
  -- false = produto sem controle de quantidade (ex.: feito sob demanda).
  track_stock boolean not null default true,
  stock_quantity integer not null default 0 check (stock_quantity >= 0),
  is_active boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index products_category_idx on public.products (category_id, sort_order);
create trigger products_updated_at before update on public.products
  for each row execute function public.set_updated_at();

create table public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  storage_path text not null check (char_length(storage_path) between 1 and 300),
  alt_text text not null default '' check (char_length(alt_text) <= 200),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
create index product_images_product_idx on public.product_images (product_id, sort_order);

-- ---------- Agenda de retirada ----------
-- Janelas semanais (0 = domingo ... 6 = sábado). Pode haver mais de uma por dia.
create table public.pickup_windows (
  id uuid primary key default gen_random_uuid(),
  weekday smallint not null check (weekday between 0 and 6),
  start_time time not null,
  end_time time not null,
  capacity_per_slot smallint not null check (capacity_per_slot between 1 and 100),
  check (end_time > start_time)
);
create index pickup_windows_weekday_idx on public.pickup_windows (weekday);

-- Datas fechadas (feriados, folgas).
create table public.pickup_closures (
  closed_date date primary key,
  reason text check (reason is null or char_length(reason) <= 120)
);

-- ---------- Pedidos ----------
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  -- Segredo entregue ao cliente para consultar o próprio pedido.
  access_token uuid not null default gen_random_uuid(),
  idempotency_key uuid not null unique,
  customer_name text not null check (char_length(btrim(customer_name)) between 2 and 80),
  customer_phone text not null check (customer_phone ~ '^[0-9]{10,13}$'),
  customer_notes text check (customer_notes is null or char_length(customer_notes) <= 500),
  pickup_date date not null,
  pickup_start time not null,
  pickup_end time not null check (pickup_end > pickup_start),
  payment_method public.payment_method not null,
  payment_status public.payment_status not null,
  status public.order_status not null default 'awaiting_confirmation',
  total_cents integer not null check (total_cents >= 0),
  customer_reported_paid_at timestamptz,
  payment_confirmed_at timestamptz,
  payment_confirmed_by uuid references auth.users (id) on delete set null,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index orders_slot_idx on public.orders (pickup_date, pickup_start) where status <> 'cancelled';
create index orders_created_idx on public.orders (created_at desc);
create index orders_status_idx on public.orders (status, pickup_date);
create trigger orders_updated_at before update on public.orders
  for each row execute function public.set_updated_at();

-- Cópia dos dados no momento da compra: não depende do cadastro atual.
create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  product_id uuid references public.products (id) on delete set null,
  product_name text not null,
  unit_price_cents integer not null check (unit_price_cents >= 0),
  quantity integer not null check (quantity between 1 and 99),
  notes text check (notes is null or char_length(notes) <= 280),
  line_total_cents integer generated always as (unit_price_cents * quantity) stored
);
create index order_items_order_idx on public.order_items (order_id);

create table public.stock_movements (
  id bigint generated always as identity primary key,
  product_id uuid not null references public.products (id) on delete cascade,
  order_id uuid references public.orders (id) on delete set null,
  delta integer not null check (delta <> 0),
  reason public.stock_movement_reason not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index stock_movements_product_idx on public.stock_movements (product_id, created_at desc);

-- =============================================================================
-- Row Level Security
-- Público: categorias visíveis, produtos ativos, fotos desses produtos e a agenda.
-- Privado (só admin): pedidos, itens, estoque, configurações, admins.
-- Clientes NÃO leem nem gravam pedidos direto: usam funções (migration seguinte).
-- =============================================================================
alter table public.admins enable row level security;
alter table public.store_settings enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.product_images enable row level security;
alter table public.pickup_windows enable row level security;
alter table public.pickup_closures enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.stock_movements enable row level security;

-- admins: cada usuário vê se ele mesmo é admin; ninguém grava pela API.
create policy "admins: ler o próprio registro" on public.admins
  for select to authenticated using (user_id = (select auth.uid()));

-- store_settings: somente admin (o checkout lê a chave Pix por função).
create policy "settings: admin lê" on public.store_settings
  for select to authenticated using ((select public.is_admin()));
create policy "settings: admin altera" on public.store_settings
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

-- categories
create policy "categories: leitura pública das visíveis" on public.categories
  for select to anon, authenticated using (is_visible or (select public.is_admin()));
create policy "categories: admin cria" on public.categories
  for insert to authenticated with check ((select public.is_admin()));
create policy "categories: admin altera" on public.categories
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "categories: admin remove" on public.categories
  for delete to authenticated using ((select public.is_admin()));

-- products
create policy "products: leitura pública dos ativos" on public.products
  for select to anon, authenticated using (
    (is_active and exists (select 1 from public.categories c where c.id = category_id and c.is_visible))
    or (select public.is_admin())
  );
create policy "products: admin cria" on public.products
  for insert to authenticated with check ((select public.is_admin()));
create policy "products: admin altera" on public.products
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "products: admin remove" on public.products
  for delete to authenticated using ((select public.is_admin()));

-- product_images (segue a visibilidade do produto)
create policy "product_images: leitura pública" on public.product_images
  for select to anon, authenticated using (
    exists (select 1 from public.products p where p.id = product_id)
  );
create policy "product_images: admin cria" on public.product_images
  for insert to authenticated with check ((select public.is_admin()));
create policy "product_images: admin altera" on public.product_images
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "product_images: admin remove" on public.product_images
  for delete to authenticated using ((select public.is_admin()));

-- agenda
create policy "pickup_windows: leitura pública" on public.pickup_windows
  for select to anon, authenticated using (true);
create policy "pickup_windows: admin cria" on public.pickup_windows
  for insert to authenticated with check ((select public.is_admin()));
create policy "pickup_windows: admin altera" on public.pickup_windows
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "pickup_windows: admin remove" on public.pickup_windows
  for delete to authenticated using ((select public.is_admin()));

create policy "pickup_closures: leitura pública" on public.pickup_closures
  for select to anon, authenticated using (true);
create policy "pickup_closures: admin cria" on public.pickup_closures
  for insert to authenticated with check ((select public.is_admin()));
create policy "pickup_closures: admin altera" on public.pickup_closures
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "pickup_closures: admin remove" on public.pickup_closures
  for delete to authenticated using ((select public.is_admin()));

-- pedidos: só admin lê e altera status; criação apenas por public.create_order().
create policy "orders: admin lê" on public.orders
  for select to authenticated using ((select public.is_admin()));
create policy "orders: admin altera" on public.orders
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "order_items: admin lê" on public.order_items
  for select to authenticated using ((select public.is_admin()));
create policy "stock_movements: admin lê" on public.stock_movements
  for select to authenticated using ((select public.is_admin()));

-- ---------- Privilégios de tabela (defesa em profundidade além do RLS) ----------
revoke all on public.admins, public.store_settings, public.orders, public.order_items, public.stock_movements
  from anon;
revoke insert, update, delete, truncate, references, trigger
  on public.categories, public.products, public.product_images, public.pickup_windows, public.pickup_closures
  from anon;
revoke insert, update, delete, truncate on public.admins from authenticated;
revoke insert, delete, truncate on public.orders, public.order_items from authenticated;
revoke update on public.order_items from authenticated;
revoke insert, update, delete, truncate on public.stock_movements from authenticated;
revoke insert, delete, truncate on public.store_settings from authenticated;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;
revoke all on function public.set_updated_at() from public, anon, authenticated;
