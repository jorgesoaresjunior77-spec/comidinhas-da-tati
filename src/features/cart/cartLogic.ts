import { multiplyCents, sumCents, type Cents } from '../../lib/money';

/**
 * Regras puras do carrinho (sem React), para serem testadas isoladamente.
 * O preço guardado aqui é só para exibição; o total definitivo do pedido
 * será recalculado no backend a partir do preço vigente (Etapa 4).
 */
export interface CartLine {
  productId: string;
  name: string;
  unitPriceCents: Cents;
  quantity: number;
  notes: string;
}

export const MAX_QTY_PER_LINE = 99;

export type CartAction =
  | { type: 'add'; line: Omit<CartLine, 'quantity' | 'notes'>; quantity?: number }
  | { type: 'setQuantity'; productId: string; quantity: number }
  | { type: 'setNotes'; productId: string; notes: string }
  | { type: 'remove'; productId: string }
  | { type: 'clear' };

function clampQty(q: number): number {
  if (!Number.isFinite(q)) return 0;
  return Math.max(0, Math.min(MAX_QTY_PER_LINE, Math.trunc(q)));
}

export function cartReducer(state: CartLine[], action: CartAction): CartLine[] {
  switch (action.type) {
    case 'add': {
      const add = clampQty(action.quantity ?? 1);
      if (add === 0) return state;
      const existing = state.find((l) => l.productId === action.line.productId);
      if (existing) {
        return state.map((l) =>
          l.productId === action.line.productId ? { ...l, quantity: clampQty(l.quantity + add) } : l,
        );
      }
      return [...state, { ...action.line, quantity: add, notes: '' }];
    }
    case 'setQuantity': {
      const q = clampQty(action.quantity);
      if (q === 0) return state.filter((l) => l.productId !== action.productId);
      return state.map((l) => (l.productId === action.productId ? { ...l, quantity: q } : l));
    }
    case 'setNotes':
      return state.map((l) =>
        l.productId === action.productId ? { ...l, notes: action.notes.slice(0, 280) } : l,
      );
    case 'remove':
      return state.filter((l) => l.productId !== action.productId);
    case 'clear':
      return [];
  }
}

export function lineTotal(line: CartLine): Cents {
  return multiplyCents(line.unitPriceCents, line.quantity);
}

export function cartTotal(lines: readonly CartLine[]): Cents {
  return sumCents(lines.map(lineTotal));
}

export function cartItemCount(lines: readonly CartLine[]): number {
  return lines.reduce((n, l) => n + l.quantity, 0);
}
