-- =============================================================================
-- Imagens do app, cadastradas no painel:
--   - foto da capa (uma só) e banners de promoção (até 6) em public.site_images;
--   - foto redonda de cada categoria em categories.image_path.
-- Os arquivos ficam no bucket público "product-images", pasta "site/".
-- Leitura pública; criar, trocar e remover só administradores.
-- Nada existente muda: a categoria começa sem foto e o site usa a foto atual da Tati
-- enquanto nenhuma capa for enviada.
-- =============================================================================

alter table public.categories
  add column image_path text check (image_path is null or char_length(image_path) between 1 and 300);

create table public.site_images (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('hero', 'banner')),
  storage_path text not null check (char_length(storage_path) between 1 and 300),
  alt_text text not null default '' check (char_length(alt_text) <= 200),
  -- Link interno do site (ex.: /cardapio?categoria=...). Nunca um endereço externo.
  link_path text check (link_path is null or (link_path ~ '^/[A-Za-z0-9/?=&_-]*$' and char_length(link_path) <= 200)),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
create unique index site_images_one_hero on public.site_images (kind) where kind = 'hero';
create index site_images_kind_idx on public.site_images (kind, sort_order);

-- No máximo 6 banners.
create function public.site_images_banner_limit() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.kind = 'banner' then
    perform pg_advisory_xact_lock(hashtext('site_images_banner_limit'));
    if (select count(*) from public.site_images s where s.kind = 'banner') >= 6 then
      raise exception 'BANNER_LIMIT' using hint = 'O banner aceita até 6 imagens. Remova uma antes de enviar outra.';
    end if;
  end if;
  return new;
end $$;
revoke all on function public.site_images_banner_limit() from public, anon, authenticated;
create trigger site_images_banner_limit before insert on public.site_images
  for each row execute function public.site_images_banner_limit();

alter table public.site_images enable row level security;

create policy "site_images: leitura pública" on public.site_images
  for select to anon, authenticated using (true);
create policy "site_images: admin cria" on public.site_images
  for insert to authenticated with check ((select public.is_admin()));
create policy "site_images: admin altera" on public.site_images
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "site_images: admin remove" on public.site_images
  for delete to authenticated using ((select public.is_admin()));

revoke insert, update, delete, truncate, references, trigger on public.site_images from anon;
