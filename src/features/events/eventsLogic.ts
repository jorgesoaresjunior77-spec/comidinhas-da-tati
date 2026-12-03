import { formatBRL } from '../../lib/money';

/** Data cadastrada na agenda do espaço (reservada ou aberta como exceção). */
export interface EventDate {
  id: string;
  date: string;
  status: 'reserved' | 'available';
  note: string;
}

export interface EventMenuItem {
  id: string;
  kind: 'food' | 'drink';
  name: string;
  description: string;
  priceCents: number;
  unit: string;
}

export interface EventInfoBlock {
  id: string;
  title: string;
  body: string;
}

export interface EventSettings {
  /** 0 = domingo … 6 = sábado. */
  openWeekdays: number[];
  /** null = valor do espaço a combinar. */
  spacePriceCents: number | null;
  spacePriceNote: string;
}

export const WEEKDAY_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
export const WEEKDAY_LONG = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

export type DayState = 'past' | 'closed' | 'free' | 'reserved';

export const DAY_STATE_LABEL: Record<DayState, string> = {
  past: 'Data passada',
  closed: 'O espaço não abre neste dia',
  free: 'Livre',
  reserved: 'Reservado',
};

const pad = (n: number) => String(n).padStart(2, '0');
export const isoDate = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;

export function weekdayOf(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y!, m! - 1, d!).getDay();
}

/**
 * Situação de um dia no calendário. Uma data "reservada" vence tudo; uma data
 * "disponível" cadastrada abre o dia mesmo que o espaço não abra nesse dia da semana.
 * O banco aplica a mesma regra ao receber o pedido de reserva.
 */
export function dayState(iso: string, today: string, openWeekdays: readonly number[], dates: ReadonlyMap<string, EventDate>): DayState {
  if (iso < today) return 'past';
  const entry = dates.get(iso);
  if (entry?.status === 'reserved') return 'reserved';
  if (entry?.status === 'available') return 'free';
  return openWeekdays.includes(weekdayOf(iso)) ? 'free' : 'closed';
}

/** Dias do mês em semanas que começam no domingo; null preenche o início. */
export function monthGrid(year: number, month: number): (string | null)[] {
  const first = new Date(year, month, 1).getDay();
  const days = new Date(year, month + 1, 0).getDate();
  return [...Array<null>(first).fill(null), ...Array.from({ length: days }, (_, i) => isoDate(year, month, i + 1))];
}

export function monthLabel(year: number, month: number): string {
  const s = new Date(year, month, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export interface EventCartLine {
  item: EventMenuItem;
  quantity: number;
}

/** Total do orçamento, igual à conta do banco (o banco é quem vale). */
export function eventTotal(withSpace: boolean, spacePriceCents: number | null, lines: readonly EventCartLine[]): number {
  const items = lines.reduce((sum, l) => sum + l.item.priceCents * l.quantity, 0);
  return items + (withSpace ? (spacePriceCents ?? 0) : 0);
}

export const EVENT_PAYMENT_LABEL = {
  pix: 'Pix (chave para copiar)',
  on_event: 'Combinar com a Tati (dinheiro ou cartão)',
} as const;
export type EventPayment = keyof typeof EVENT_PAYMENT_LABEL;

/** Resumo do pedido de reserva para mandar no WhatsApp da Tati. */
export function eventRequestMessage(r: {
  code: string;
  name: string;
  dateLabel: string;
  guests: number | null;
  withSpace: boolean;
  spacePriceCents: number | null;
  lines: readonly EventCartLine[];
  totalCents: number;
  payment: EventPayment;
  notes: string;
}): string {
  const out = [`Olá, Tati! Fiz o pedido de reserva ${r.code} pelo site.`, '', `Nome: ${r.name}`, `Data: ${r.dateLabel}`];
  if (r.guests) out.push(`Convidados: ${r.guests}`);
  if (r.withSpace) out.push(`Espaço: ${r.spacePriceCents === null ? 'valor a combinar' : formatBRL(r.spacePriceCents)}`);
  for (const l of r.lines) out.push(`${l.quantity}× ${l.item.name}${l.item.unit ? ` (${l.item.unit})` : ''}: ${formatBRL(l.item.priceCents * l.quantity)}`);
  out.push(`Total: ${formatBRL(r.totalCents)}`, `Pagamento: ${EVENT_PAYMENT_LABEL[r.payment]}`);
  if (r.notes.trim()) out.push(`Obs.: ${r.notes.trim()}`);
  return out.join('\n');
}
