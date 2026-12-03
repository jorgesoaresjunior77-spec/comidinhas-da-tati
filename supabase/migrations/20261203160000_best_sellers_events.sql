-- =============================================================================
-- 1) "Mais pedidos da Tati": ranking calculado pelo próprio app.
--    Soma das quantidades vendidas nos últimos 90 dias (pedidos não cancelados).
--    Enquanto não houver vendas suficientes, completa com os primeiros do cardápio.
--    Devolve só ids e se o produto teve venda: quantidades e clientes não saem daqui.
-- 2) Espaço para eventos: foto de capa, galeria com descrição, texto e agenda,
--    tudo cadastrado no painel. Leitura pública; escrita só administradores.
-- Nada existente muda.
-- =============================================================================

create function public.best_sellers(p_limit integer default 3)
returns table (product_id uuid, has_sales boolean)
language sql stable security definer set search_path = '' as $$
  select p.id, coalesce(s.qty, 0) > 0
  from public.products p
  join public.categories c on c.id = p.category_id and c.is_visible
  left join (
    select i.product_id, sum(i.quantity) as qty
    from public.order_items i
    join public.orders o on o.id = i.order_id
    where o.status <> 'cancelled' and o.created_at > now() - interval '90 days'
    group by i.product_id
  ) s on s.product_id = p.id
  where p.is_active
  order by coalesce(s.qty, 0) desc, c.sort_order, c.name, p.sort_order, p.name
  limit least(greatest(coalesce(p_limit, 3), 1), 12);
$$;
revoke all on function public.best_sellers(integer) from public;
grant execute on function public.best_sellers(integer) to anon, authenticated;

-- ---------- Espaço para eventos ----------
-- Fotos: reaproveita site_images com dois tipos novos.
alter table public.site_images drop constraint site_images_kind_check;
alter table public.site_images add constraint site_images_kind_check
  check (kind in ('hero', 'banner', 'event_cover', 'event_photo'));
drop index public.site_images_one_hero;
create unique index site_images_single_kind on public.site_images (kind) where kind in ('hero', 'event_cover');

create or replace function public.site_images_banner_limit() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_max integer := case new.kind when 'banner' then 6 when 'event_photo' then 20 end;
begin
  if v_max is not null then
    perform pg_advisory_xact_lock(hashtext('site_images_limit:' || new.kind));
    if (select count(*) from public.site_images s where s.kind = new.kind) >= v_max then
      if new.kind = 'banner' then
        raise exception 'BANNER_LIMIT' using hint = 'O banner aceita até 6 imagens. Remova uma antes de enviar outra.';
      end if;
      raise exception 'EVENT_PHOTO_LIMIT' using hint = 'A galeria aceita até 20 fotos. Remova uma antes de enviar outra.';
    end if;
  end if;
  return new;
end $$;

-- Textos editáveis do site (por enquanto, só a apresentação do espaço).
create table public.site_texts (
  key text primary key check (key in ('event_description')),
  body text not null default '' check (char_length(body) <= 2000),
  updated_at timestamptz not null default now()
);
create trigger site_texts_updated_at before update on public.site_texts
  for each row execute function public.set_updated_at();

-- Agenda do espaço: datas reservadas ou livres, com uma nota curta pública.
create table public.event_dates (
  id uuid primary key default gen_random_uuid(),
  event_date date not null,
  status text not null check (status in ('reserved', 'available')),
  note text not null default '' check (char_length(note) <= 80),
  created_at timestamptz not null default now()
);
create index event_dates_date_idx on public.event_dates (event_date);

alter table public.site_texts enable row level security;
alter table public.event_dates enable row level security;

create policy "site_texts: leitura pública" on public.site_texts
  for select to anon, authenticated using (true);
create policy "site_texts: admin cria" on public.site_texts
  for insert to authenticated with check ((select public.is_admin()));
create policy "site_texts: admin altera" on public.site_texts
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

-- O público vê só as datas de hoje em diante (horário de Brasília).
create policy "event_dates: leitura pública das próximas" on public.event_dates
  for select to anon, authenticated using (
    event_date >= (now() at time zone 'America/Sao_Paulo')::date or (select public.is_admin())
  );
create policy "event_dates: admin cria" on public.event_dates
  for insert to authenticated with check ((select public.is_admin()));
create policy "event_dates: admin altera" on public.event_dates
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "event_dates: admin remove" on public.event_dates
  for delete to authenticated using ((select public.is_admin()));

revoke insert, update, delete, truncate, references, trigger on public.site_texts, public.event_dates from anon;
revoke delete, truncate on public.site_texts from authenticated;
