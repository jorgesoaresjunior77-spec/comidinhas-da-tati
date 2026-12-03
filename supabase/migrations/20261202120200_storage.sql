-- =============================================================================
-- Storage: fotos dos produtos. Leitura pública (bucket público, por URL);
-- envio, troca e remoção só por administradores.
-- =============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "product-images: admin envia" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'product-images' and (select public.is_admin()));

create policy "product-images: admin altera" on storage.objects
  for update to authenticated
  using (bucket_id = 'product-images' and (select public.is_admin()))
  with check (bucket_id = 'product-images' and (select public.is_admin()));

create policy "product-images: admin remove" on storage.objects
  for delete to authenticated
  using (bucket_id = 'product-images' and (select public.is_admin()));

-- Listagem do bucket pela API só para admin (o download público é por URL).
create policy "product-images: admin lista" on storage.objects
  for select to authenticated
  using (bucket_id = 'product-images' and (select public.is_admin()));
