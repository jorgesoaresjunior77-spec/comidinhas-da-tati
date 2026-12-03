import { describe, expect, it } from 'vitest';
import { cartItemCount, cartReducer, cartTotal, MAX_QTY_PER_LINE, type CartLine } from './cartLogic';

const item = { productId: 'p1', name: 'Item de teste', unitPriceCents: 1250 };
const other = { productId: 'p2', name: 'Outro item', unitPriceCents: 300 };

describe('cartReducer', () => {
  it('adiciona e acumula quantidade do mesmo produto', () => {
    let s: CartLine[] = [];
    s = cartReducer(s, { type: 'add', line: item });
    s = cartReducer(s, { type: 'add', line: item, quantity: 2 });
    expect(s).toHaveLength(1);
    expect(s[0]?.quantity).toBe(3);
  });

  it('remove a linha quando a quantidade vai a zero', () => {
    let s = cartReducer([], { type: 'add', line: item });
    s = cartReducer(s, { type: 'setQuantity', productId: 'p1', quantity: 0 });
    expect(s).toEqual([]);
  });

  it('limita a quantidade e ignora valores inválidos', () => {
    let s = cartReducer([], { type: 'add', line: item, quantity: 500 });
    expect(s[0]?.quantity).toBe(MAX_QTY_PER_LINE);
    s = cartReducer(s, { type: 'setQuantity', productId: 'p1', quantity: Number.NaN });
    expect(s).toEqual([]);
  });

  it('guarda observações por item', () => {
    let s = cartReducer([], { type: 'add', line: item });
    s = cartReducer(s, { type: 'setNotes', productId: 'p1', notes: 'sem cebola' });
    expect(s[0]?.notes).toBe('sem cebola');
  });
});

describe('totais', () => {
  it('calcula total e contagem em centavos', () => {
    let s = cartReducer([], { type: 'add', line: item, quantity: 2 });
    s = cartReducer(s, { type: 'add', line: other, quantity: 3 });
    expect(cartTotal(s)).toBe(2 * 1250 + 3 * 300);
    expect(cartItemCount(s)).toBe(5);
  });
});
