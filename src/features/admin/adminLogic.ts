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
