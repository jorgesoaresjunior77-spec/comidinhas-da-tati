-- Limite de pedidos (anti-spam) na criação pública de pedidos.
--
-- A função original vira public._create_order_impl (sem acesso público) e
-- public.create_order passa a checar os limites antes de chamá-la:
--   * até 5 pedidos por hora para o mesmo telefone;
--   * até 10 pedidos por hora para a mesma conexão (IP guardado só como hash, por 1 dia);
--   * até 60 pedidos por hora no total (freio de emergência).
-- Reenvios com a mesma chave de idempotência não contam (devolvem o pedido já criado).

alter function public.create_order(uuid, text, text, text, date, time, public.payment_method, jsonb)
  rename to _create_order_impl;
revoke all on function public._create_order_impl(uuid, text, text, text, date, time, public.payment_method, jsonb)
  from public, anon, authenticated;

create table public.order_rate_log (
  id bigint generated always as identity primary key,
  ip_hash text,
  phone text not null,
  created_at timestamptz not null default now()
);
create index order_rate_log_created_idx on public.order_rate_log (created_at);
create index order_rate_log_ip_idx on public.order_rate_log (ip_hash, created_at);
create index order_rate_log_phone_idx on public.order_rate_log (phone, created_at);

-- Ninguém lê nem escreve direto: só a função abaixo (security definer).
alter table public.order_rate_log enable row level security;
revoke all on public.order_rate_log from anon, authenticated;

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
  v_phone text := regexp_replace(coalesce(p_customer_phone, ''), '\D', '', 'g');
  v_ip text;
  v_ip_hash text;
  v_result jsonb;
begin
  -- Reenvio do mesmo pedido: sem limite, a função interna devolve o já criado.
  if p_idempotency_key is not null
     and exists (select 1 from public.orders o where o.idempotency_key = p_idempotency_key) then
    return public._create_order_impl(p_idempotency_key, p_customer_name, p_customer_phone, p_customer_notes,
                                     p_pickup_date, p_pickup_start, p_payment_method, p_items);
  end if;

  -- IP do cliente, como o PostgREST/Supabase repassa (primeiro item do x-forwarded-for).
  begin
    v_ip := btrim(split_part(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ',', 1));
  exception when others then
    v_ip := null;
  end;
  v_ip_hash := case when coalesce(v_ip, '') = '' then null else md5('cdt-rate:' || v_ip) end;

  delete from public.order_rate_log l where l.created_at < now() - interval '1 day';

  if v_phone <> '' and (select count(*) from public.order_rate_log l
                        where l.phone = v_phone and l.created_at > now() - interval '1 hour') >= 5 then
    raise exception 'RATE_LIMITED'
      using hint = 'Muitos pedidos com este telefone na última hora. Aguarde um pouco ou fale com a loja pelo WhatsApp.';
  end if;
  if v_ip_hash is not null and (select count(*) from public.order_rate_log l
                                where l.ip_hash = v_ip_hash and l.created_at > now() - interval '1 hour') >= 10 then
    raise exception 'RATE_LIMITED'
      using hint = 'Muitos pedidos feitos desta conexão na última hora. Aguarde um pouco ou fale com a loja pelo WhatsApp.';
  end if;
  if (select count(*) from public.order_rate_log l where l.created_at > now() - interval '1 hour') >= 60 then
    raise exception 'RATE_LIMITED'
      using hint = 'Estamos recebendo muitos pedidos agora. Tente novamente em alguns minutos.';
  end if;

  v_result := public._create_order_impl(p_idempotency_key, p_customer_name, p_customer_phone, p_customer_notes,
                                        p_pickup_date, p_pickup_start, p_payment_method, p_items);

  if not coalesce((v_result ->> 'duplicate')::boolean, false) then
    insert into public.order_rate_log (ip_hash, phone) values (v_ip_hash, v_phone);
  end if;
  return v_result;
end;
$$;

revoke all on function public.create_order(uuid, text, text, text, date, time, public.payment_method, jsonb) from public;
grant execute on function public.create_order(uuid, text, text, text, date, time, public.payment_method, jsonb)
  to anon, authenticated;
