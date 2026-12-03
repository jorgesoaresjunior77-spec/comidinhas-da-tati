-- =============================================================================
-- Comprovante do Pix enviado pelo cliente.
--
-- Bucket PRIVADO "payment-receipts". Caminho: {access_token do pedido}/{uuid}.{ext}
-- O cliente só consegue ENVIAR para a pasta do próprio pedido (o token é o
-- segredo do link do pedido); não lista, não lê, não troca nem apaga.
-- Só administradores leem (URL assinada no painel).
-- Anexar o comprovante NÃO confirma o pagamento: só marca "Aguardando conferência".
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-receipts', 'payment-receipts', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

alter table public.orders
  add column payment_receipt_path text,
  add column payment_receipt_at timestamptz;

-- Pode enviar para este caminho? (pedido Pix aberto, pagamento não confirmado, até 5 arquivos)
create function public.receipt_upload_allowed(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$'
     and exists (
       select 1 from public.orders o
       where o.access_token::text = split_part(p_name, '/', 1)
         and o.payment_method = 'pix_key'
         and o.status not in ('cancelled', 'completed')
         and o.payment_status <> 'confirmed'
     )
     and (select count(*) from storage.objects s
          where s.bucket_id = 'payment-receipts'
            and split_part(s.name, '/', 1) = split_part(p_name, '/', 1)) < 5;
$$;
revoke all on function public.receipt_upload_allowed(text) from public;
grant execute on function public.receipt_upload_allowed(text) to anon, authenticated;

create policy "payment-receipts: cliente envia para o próprio pedido" on storage.objects
  for insert to anon, authenticated
  with check (bucket_id = 'payment-receipts' and public.receipt_upload_allowed(name));

create policy "payment-receipts: admin lê" on storage.objects
  for select to authenticated
  using (bucket_id = 'payment-receipts' and (select public.is_admin()));

create policy "payment-receipts: admin remove" on storage.objects
  for delete to authenticated
  using (bucket_id = 'payment-receipts' and (select public.is_admin()));

-- Registra no pedido o comprovante já enviado ao Storage.
create function public.customer_attach_receipt(p_code text, p_access_token uuid, p_path text)
returns public.payment_status
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_order public.orders;
begin
  select * into v_order from public.orders o
  where o.code = upper(btrim(p_code)) and o.access_token = p_access_token
  for update;
  if not found then
    raise exception 'ORDER_NOT_FOUND' using hint = 'Pedido não encontrado.';
  end if;
  if v_order.payment_method <> 'pix_key' or v_order.status in ('cancelled', 'completed')
     or v_order.payment_status = 'confirmed' then
    raise exception 'RECEIPT_NOT_ALLOWED' using hint = 'Este pedido não aceita comprovante agora.';
  end if;
  if split_part(coalesce(p_path, ''), '/', 1) <> p_access_token::text
     or not exists (select 1 from storage.objects s where s.bucket_id = 'payment-receipts' and s.name = p_path) then
    raise exception 'RECEIPT_NOT_FOUND' using hint = 'Não encontramos o arquivo enviado. Tente anexar de novo.';
  end if;

  update public.orders o
     set payment_receipt_path = p_path,
         payment_receipt_at = now(),
         payment_status = case when o.payment_status in ('pending', 'not_identified')
                               then 'customer_reports_paid'::public.payment_status else o.payment_status end,
         customer_reported_paid_at = case when o.payment_status in ('pending', 'not_identified')
                                          then now() else o.customer_reported_paid_at end
   where o.id = v_order.id
  returning o.payment_status into v_order.payment_status;
  return v_order.payment_status;
end $$;
revoke all on function public.customer_attach_receipt(text, uuid, text) from public;
grant execute on function public.customer_attach_receipt(text, uuid, text) to anon, authenticated;

-- O cliente vê se o comprovante já foi enviado (não o arquivo).
create or replace function public.get_order_public(p_code text, p_access_token uuid) returns jsonb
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
    'has_receipt', o.payment_receipt_path is not null,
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
