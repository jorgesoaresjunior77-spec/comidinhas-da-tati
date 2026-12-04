-- Cadastro do cliente sem senha: o pedido passa a guardar CEP e endereço.
--
-- Colunas novas e opcionais em public.orders (pedidos antigos ficam sem endereço).
-- Uma segunda versão de public.create_order, com p_customer_cep e
-- p_customer_address, confere os dois e chama a versão de 8 parâmetros, que
-- continua igual (preço, horário, estoque e limites de envio não mudam).
-- A versão antiga segue disponível: celulares com o site antigo em cache
-- continuam conseguindo pedir.

alter table public.orders
  add column customer_cep text check (customer_cep ~ '^[0-9]{8}$'),
  add column customer_address text check (char_length(customer_address) between 5 and 300);

create function public.create_order(
  p_idempotency_key uuid,
  p_customer_name text,
  p_customer_phone text,
  p_customer_notes text,
  p_pickup_date date,
  p_pickup_start time,
  p_payment_method public.payment_method,
  p_items jsonb,
  p_customer_cep text,
  p_customer_address text
) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_cep text := regexp_replace(coalesce(p_customer_cep, ''), '\D', '', 'g');
  v_address text := nullif(btrim(regexp_replace(coalesce(p_customer_address, ''), '\s+', ' ', 'g')), '');
  v_result jsonb;
begin
  if v_cep !~ '^[0-9]{8}$' then
    raise exception 'INVALID_CEP' using hint = 'Informe um CEP com 8 números.';
  end if;
  if v_address is null or char_length(v_address) not between 5 and 300 then
    raise exception 'INVALID_ADDRESS' using hint = 'Informe seu endereço completo.';
  end if;

  v_result := public.create_order(p_idempotency_key, p_customer_name, p_customer_phone, p_customer_notes,
                                  p_pickup_date, p_pickup_start, p_payment_method, p_items);

  if not coalesce((v_result ->> 'duplicate')::boolean, false) then
    update public.orders o
       set customer_cep = v_cep, customer_address = v_address
     where o.code = v_result ->> 'code';
  end if;
  return v_result;
end $$;

revoke all on function public.create_order(uuid, text, text, text, date, time, public.payment_method, jsonb, text, text)
  from public;
grant execute on function public.create_order(uuid, text, text, text, date, time, public.payment_method, jsonb, text, text)
  to anon, authenticated;
