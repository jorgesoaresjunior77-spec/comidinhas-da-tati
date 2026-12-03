import { supabase } from '../../lib/supabase';
import type { OrderStatus, PaymentMethod, PaymentStatus } from '../../types/domain';
import type { OrderItemPayload, SlotRow } from './checkoutLogic';

function client() {
  if (!supabase) throw new Error('SUPABASE_NOT_CONFIGURED');
  return supabase;
}

export interface CheckoutInfo {
  pix_key_type: string | null;
  pix_key: string | null;
  pix_receiver_name: string | null;
  slot_minutes: number;
  min_lead_minutes: number;
  max_days_ahead: number;
}

export async function fetchCheckoutInfo(): Promise<CheckoutInfo> {
  const { data, error } = await client().rpc('get_checkout_info');
  if (error) throw error;
  return data as CheckoutInfo;
}

export async function fetchSlots(): Promise<SlotRow[]> {
  const { data, error } = await client().rpc('get_available_slots');
  if (error) throw error;
  return (data ?? []) as SlotRow[];
}

export interface CreateOrderParams {
  idempotencyKey: string;
  name: string;
  phone: string;
  notes: string;
  pickupDate: string;
  pickupStart: string; // 'HH:MM'
  paymentMethod: PaymentMethod;
  items: OrderItemPayload[];
}

export interface CreatedOrder {
  code: string;
  access_token: string;
  total_cents: number;
  duplicate: boolean;
}

export async function createOrder(p: CreateOrderParams): Promise<CreatedOrder> {
  const { data, error } = await client().rpc('create_order', {
    p_idempotency_key: p.idempotencyKey,
    p_customer_name: p.name,
    p_customer_phone: p.phone,
    p_customer_notes: p.notes,
    p_pickup_date: p.pickupDate,
    p_pickup_start: p.pickupStart,
    p_payment_method: p.paymentMethod,
    p_items: p.items,
  });
  if (error) throw error;
  return data as CreatedOrder;
}

export interface PublicOrder {
  code: string;
  customer_name: string;
  pickup_date: string;
  pickup_start: string;
  pickup_end: string;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  status: OrderStatus;
  total_cents: number;
  created_at: string;
  items: { product_name: string; unit_price_cents: number; quantity: number; notes: string | null; line_total_cents: number }[];
}

/** "Já fiz o Pix": só sinaliza. Quem confirma o pagamento é a equipe. */
export async function reportPixPaid(code: string, token: string): Promise<PaymentStatus> {
  const { data, error } = await client().rpc('customer_report_pix_paid', { p_code: code, p_access_token: token });
  if (error) throw error;
  return data as PaymentStatus;
}

/** Só devolve o pedido com o código E o token certos; senão, null. */
export async function fetchOrder(code: string, token: string): Promise<PublicOrder | null> {
  if (!/^[0-9a-f-]{36}$/i.test(token)) return null;
  const { data, error } = await client().rpc('get_order_public', { p_code: code, p_access_token: token });
  if (error) throw error;
  return (data as PublicOrder | null) ?? null;
}
