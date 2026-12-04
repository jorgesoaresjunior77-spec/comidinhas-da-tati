import type { CartLine } from '../cart/cartLogic';

/** Regras puras do checkout. O banco revalida tudo em public.create_order. */

export interface CustomerInput {
  name: string;
  phone: string;
  notes: string;
}

export type CustomerErrors = Partial<Record<keyof CustomerInput, string>>;

export function phoneDigits(phone: string): string {
  return phone.replace(/\D/g, '');
}

/** Formata enquanto digita: (11) 91234-5678 / (11) 1234-5678. */
export function formatPhone(input: string): string {
  const d = phoneDigits(input).slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : '';
  const ddd = d.slice(0, 2);
  const rest = d.slice(2);
  if (rest.length <= 4) return `(${ddd}) ${rest}`;
  const split = rest.length > 8 ? 5 : 4;
  return `(${ddd}) ${rest.slice(0, split)}-${rest.slice(split)}`;
}

export function validateCustomer(c: CustomerInput): CustomerErrors {
  const errors: CustomerErrors = {};
  const name = c.name.trim();
  if (name.length < 2) errors.name = 'Informe seu nome.';
  else if (name.length > 80) errors.name = 'Use no máximo 80 caracteres.';
  const digits = phoneDigits(c.phone);
  if (digits.length < 10 || digits.length > 11) errors.phone = 'Informe um telefone com DDD.';
  if (c.notes.trim().length > 500) errors.notes = 'Use no máximo 500 caracteres.';
  return errors;
}

export interface OrderItemPayload {
  product_id: string;
  quantity: number;
  notes?: string;
}

export function toOrderItems(lines: readonly CartLine[]): OrderItemPayload[] {
  return lines.map((l) => {
    const notes = l.notes.trim();
    return notes ? { product_id: l.productId, quantity: l.quantity, notes } : { product_id: l.productId, quantity: l.quantity };
  });
}

/** Horário retornado por get_available_slots. */
export interface SlotRow {
  pickup_date: string; // 'YYYY-MM-DD'
  start_time: string; // 'HH:MM:SS'
  end_time: string;
  remaining: number;
}

export interface SlotDay {
  date: string;
  slots: { start: string; end: string; remaining: number }[];
}

export function groupSlots(rows: readonly SlotRow[]): SlotDay[] {
  const days = new Map<string, SlotDay>();
  for (const r of rows) {
    const day = days.get(r.pickup_date) ?? { date: r.pickup_date, slots: [] };
    day.slots.push({ start: r.start_time.slice(0, 5), end: r.end_time.slice(0, 5), remaining: r.remaining });
    days.set(r.pickup_date, day);
  }
  return [...days.values()];
}

/** 'YYYY-MM-DD' → 'sáb., 05/12' sem conversão de fuso. */
export function formatDay(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y!, m! - 1, d!).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' });
}

export function formatDayLong(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y!, m! - 1, d!).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
}

export type OrderErrorKind = 'slot' | 'item' | 'customer' | 'payment' | 'network' | 'other';

export interface OrderError {
  kind: OrderErrorKind;
  message: string;
  productId?: string;
}

const KIND_BY_CODE: Record<string, OrderErrorKind> = {
  SLOT_FULL: 'slot',
  SLOT_TOO_SOON: 'slot',
  SLOT_UNAVAILABLE: 'slot',
  SLOT_CLOSED: 'slot',
  SLOT_OUT_OF_RANGE: 'slot',
  INVALID_SLOT: 'slot',
  OUT_OF_STOCK: 'item',
  PRODUCT_UNAVAILABLE: 'item',
  INVALID_ITEMS: 'item',
  INVALID_NAME: 'customer',
  INVALID_PHONE: 'customer',
  INVALID_CEP: 'customer',
  INVALID_ADDRESS: 'customer',
  INVALID_NOTES: 'customer',
  INVALID_PAYMENT: 'payment',
  PIX_UNAVAILABLE: 'payment',
};

/**
 * Traduz o erro do Supabase. As funções do banco usam a mensagem como código
 * e o "hint" com o texto para o cliente.
 */
export function mapOrderError(err: unknown): OrderError {
  const e = (err ?? {}) as { message?: string; hint?: string; details?: string; name?: string };
  const code = e.message ?? '';
  const kind = KIND_BY_CODE[code];
  if (kind) {
    const productId = kind === 'item' && e.details && /^[0-9a-f-]{36}$/i.test(e.details) ? e.details : undefined;
    return { kind, message: e.hint || 'Revise o pedido e tente novamente.', productId };
  }
  if (code === 'RATE_LIMITED') {
    // Pedido certamente não foi criado: 'payment' não reaproveita a chave de idempotência.
    return { kind: 'payment', message: e.hint || 'Muitos pedidos em pouco tempo. Aguarde alguns minutos.' };
  }
  if (err instanceof TypeError || /fetch|network/i.test(code)) {
    return { kind: 'network', message: 'Sem conexão com o servidor. Verifique a internet e tente de novo.' };
  }
  return { kind: 'other', message: 'Não foi possível enviar o pedido. Tente novamente em instantes.' };
}

/**
 * Erros de rede podem acontecer DEPOIS de o banco gravar o pedido. Nesses casos
 * reaproveitamos a mesma chave de idempotência no reenvio; nos demais o pedido
 * certamente não foi criado e uma nova chave é usada na próxima tentativa.
 */
export function shouldKeepIdempotencyKey(error: OrderError): boolean {
  return error.kind === 'network' || error.kind === 'other';
}
