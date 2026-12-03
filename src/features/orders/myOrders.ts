/**
 * Pedidos feitos neste aparelho. Guardamos só código + token (que é o que dá
 * acesso ao pedido); os dados ficam no banco.
 */
const KEY = 'cdt.orders.v1';
const MAX = 20;

export interface SavedOrder {
  code: string;
  token: string;
  createdAt: string;
}

export function loadMyOrders(): SavedOrder[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(parsed) ? (parsed as SavedOrder[]) : [];
  } catch {
    return [];
  }
}

export function saveMyOrder(order: SavedOrder): void {
  try {
    const rest = loadMyOrders().filter((o) => o.code !== order.code);
    localStorage.setItem(KEY, JSON.stringify([order, ...rest].slice(0, MAX)));
  } catch {
    /* sem armazenamento: o link do pedido continua valendo */
  }
}

export function orderPath(code: string, token: string): string {
  return `/pedido/${encodeURIComponent(code)}?t=${encodeURIComponent(token)}`;
}
