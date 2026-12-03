import type { OrderStatus, PaymentMethod, PaymentStatus, PixKeyType } from '../../types/domain';

/** Próximo passo do fluxo operacional + cancelamento. O banco bloqueia reabrir pedidos encerrados. */
export function orderActions(status: OrderStatus): { to: OrderStatus; label: string; danger?: boolean }[] {
  const next: Partial<Record<OrderStatus, { to: OrderStatus; label: string }>> = {
    awaiting_confirmation: { to: 'confirmed', label: 'Confirmar pedido' },
    confirmed: { to: 'preparing', label: 'Iniciar preparo' },
    preparing: { to: 'ready_for_pickup', label: 'Marcar como pronto' },
    ready_for_pickup: { to: 'completed', label: 'Marcar como retirado' },
  };
  if (status === 'completed' || status === 'cancelled') return [];
  const actions: { to: OrderStatus; label: string; danger?: boolean }[] = [];
  const n = next[status];
  if (n) actions.push(n);
  actions.push({ to: 'cancelled', label: 'Cancelar pedido', danger: true });
  return actions;
}

/** Ações manuais de pagamento. Nada é confirmado automaticamente. */
export function paymentActions(
  method: PaymentMethod,
  status: PaymentStatus,
): { to: PaymentStatus; label: string; danger?: boolean }[] {
  if (method === 'pay_at_pickup') {
    return status === 'confirmed'
      ? [{ to: 'pay_at_pickup', label: 'Desfazer confirmação', danger: true }]
      : [{ to: 'confirmed', label: 'Pagamento recebido na retirada' }];
  }
  switch (status) {
    case 'pending':
      return [{ to: 'confirmed', label: 'Confirmar Pix recebido' }];
    case 'customer_reports_paid':
      return [
        { to: 'confirmed', label: 'Confirmar Pix recebido' },
        { to: 'not_identified', label: 'Pix não identificado', danger: true },
      ];
    case 'not_identified':
      return [{ to: 'confirmed', label: 'Confirmar Pix recebido' }];
    case 'confirmed':
      return [{ to: 'pending', label: 'Desfazer confirmação', danger: true }];
    default:
      return [];
  }
}

/** Data local 'YYYY-MM-DD' (o painel é usado no fuso da loja). */
export function localISODate(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const WEEKDAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'] as const;

/** Mensagem legível para erros do Supabase no painel. */
export function adminErrorMessage(err: unknown): string {
  const e = (err ?? {}) as { code?: string; message?: string; hint?: string };
  if (e.hint && /^[A-Z_]+$/.test(e.message ?? '')) return e.hint;
  switch (e.code) {
    case '23503':
      return 'Não é possível remover: há itens ligados a este registro.';
    case '23505':
      return 'Já existe um registro com esse valor.';
    case '23514':
      return 'Algum valor está fora do permitido. Revise os campos.';
    case '42501':
      return 'Sua conta não tem permissão para isso.';
  }
  if (err instanceof TypeError) return 'Sem conexão com o servidor. Tente novamente.';
  return 'Não foi possível salvar. Tente novamente.';
}

/**
 * Normaliza e valida a chave Pix conforme o tipo. Só confere o formato; não
 * consulta banco nem DICT (não há integração bancária).
 */
export function normalizePixKey(type: PixKeyType, raw: string): { value: string } | { error: string } {
  const v = raw.trim();
  const digits = v.replace(/\D/g, '');
  switch (type) {
    case 'cpf':
      return digits.length === 11 ? { value: digits } : { error: 'CPF deve ter 11 dígitos.' };
    case 'cnpj':
      return digits.length === 14 ? { value: digits } : { error: 'CNPJ deve ter 14 dígitos.' };
    case 'email':
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && v.length <= 77
        ? { value: v.toLowerCase() }
        : { error: 'E-mail inválido.' };
    case 'phone': {
      const national = digits.startsWith('55') && digits.length >= 12 ? digits.slice(2) : digits;
      return national.length === 10 || national.length === 11
        ? { value: `+55${national}` }
        : { error: 'Telefone com DDD (10 ou 11 dígitos).' };
    }
    case 'random':
      return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
        ? { value: v.toLowerCase() }
        : { error: 'Chave aleatória deve ter o formato xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx.' };
  }
}

/** Valida horário de janela de retirada (HH:MM) e capacidade. */
export function validateWindow(start: string, end: string, capacity: number): string | null {
  if (!/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end)) return 'Informe início e fim.';
  if (end <= start) return 'O fim precisa ser depois do início.';
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 100) return 'Capacidade entre 1 e 100 pedidos.';
  return null;
}

// ---------- Avisos de pedido novo ----------
export interface AlertItem {
  id: string;
  code: string;
  customer_name: string;
  kind: 'order' | 'pix';
  at: string;
}

/** Junta avisos novos aos que ainda não foram vistos, sem repetir (mesmo pedido + mesmo tipo). */
export function mergeAlerts(current: AlertItem[], incoming: AlertItem[]): AlertItem[] {
  const seen = new Set(current.map((a) => `${a.kind}:${a.id}`));
  const fresh = incoming.filter((a) => {
    const k = `${a.kind}:${a.id}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return [...current, ...fresh];
}

/** Avança o marco até o maior horário recebido de cada tipo. */
export function advanceMarks(
  marks: { orders: string | null; pix: string | null },
  incoming: AlertItem[],
): { orders: string | null; pix: string | null } {
  const max = (cur: string | null, kind: AlertItem['kind']) =>
    incoming
      .filter((a) => a.kind === kind)
      .reduce<string | null>((m, a) => (m === null || Date.parse(a.at) > Date.parse(m) ? a.at : m), cur);
  return { orders: max(marks.orders, 'order'), pix: max(marks.pix, 'pix') };
}

/** Texto curto do aviso (título da notificação e faixa do painel). */
export function alertTitle(items: AlertItem[]): string {
  const orders = items.filter((a) => a.kind === 'order').length;
  const pix = items.filter((a) => a.kind === 'pix').length;
  const parts: string[] = [];
  if (orders) parts.push(orders === 1 ? '1 pedido novo' : `${orders} pedidos novos`);
  if (pix) parts.push(pix === 1 ? '1 Pix para conferir' : `${pix} Pix para conferir`);
  return parts.join(' e ');
}

/** "Serve 4, Congelável" → ["Serve 4", "Congelável"]. Até 4 palavras-chave de até 20 caracteres, sem repetir. */
/** Desconto em %: vazio = sem desconto; senão inteiro de 1 a 90. */
export function parseDiscount(raw: string): { percent: number | null } | { error: string } {
  const t = raw.replace('%', '').trim();
  if (!t) return { percent: null };
  if (!/^\d+$/.test(t)) return { error: 'Use só o número, por exemplo 10.' };
  const n = Number(t);
  if (n < 1 || n > 90) return { error: 'O desconto vai de 1% a 90%.' };
  return { percent: n };
}

export function parseTags(raw: string): { tags: string[] } | { error: string } {
  const tags: string[] = [];
  for (const part of raw.split(/[,;\n]/)) {
    const t = part.replace(/\s+/g, ' ').trim();
    if (!t) continue;
    if (t.length > 20) return { error: `“${t}” passou de 20 letras. Use algo mais curto.` };
    if (!tags.some((x) => x.toLowerCase() === t.toLowerCase())) tags.push(t);
  }
  if (tags.length > 4) return { error: 'Use no máximo 4 palavras-chave.' };
  return { tags };
}
