import { describe, expect, it } from 'vitest';
import {
  formatPhone,
  groupSlots,
  mapOrderError,
  shouldKeepIdempotencyKey,
  toOrderItems,
  validateCustomer,
} from './checkoutLogic';

describe('telefone', () => {
  it('formata celular e fixo enquanto digita', () => {
    expect(formatPhone('11912345678')).toBe('(11) 91234-5678');
    expect(formatPhone('1133334444')).toBe('(11) 3333-4444');
    expect(formatPhone('119')).toBe('(11) 9');
    expect(formatPhone('')).toBe('');
  });
});

describe('validateCustomer', () => {
  it('exige nome e telefone com DDD', () => {
    expect(validateCustomer({ name: ' ', phone: '1234', notes: '' })).toEqual({
      name: 'Informe seu nome.',
      phone: 'Informe um telefone com DDD.',
    });
    expect(validateCustomer({ name: 'Ana', phone: '(11) 91234-5678', notes: '' })).toEqual({});
  });
});

describe('toOrderItems', () => {
  it('envia só id, quantidade e observação não vazia (preço é calculado no banco)', () => {
    expect(
      toOrderItems([
        { productId: 'a', name: 'A', unitPriceCents: 100, quantity: 2, notes: '  ' },
        { productId: 'b', name: 'B', unitPriceCents: 100, quantity: 1, notes: ' sem açúcar ' },
      ]),
    ).toEqual([
      { product_id: 'a', quantity: 2 },
      { product_id: 'b', quantity: 1, notes: 'sem açúcar' },
    ]);
  });
});

describe('groupSlots', () => {
  it('agrupa por dia e corta os segundos', () => {
    expect(
      groupSlots([
        { pickup_date: '2026-12-05', start_time: '10:00:00', end_time: '10:30:00', remaining: 2 },
        { pickup_date: '2026-12-05', start_time: '10:30:00', end_time: '11:00:00', remaining: 1 },
        { pickup_date: '2026-12-06', start_time: '09:00:00', end_time: '09:30:00', remaining: 3 },
      ]),
    ).toEqual([
      {
        date: '2026-12-05',
        slots: [
          { start: '10:00', end: '10:30', remaining: 2 },
          { start: '10:30', end: '11:00', remaining: 1 },
        ],
      },
      { date: '2026-12-06', slots: [{ start: '09:00', end: '09:30', remaining: 3 }] },
    ]);
  });
});

describe('mapOrderError', () => {
  it('limite de pedidos mostra o texto do banco e gera nova chave', () => {
    const e = mapOrderError({ message: 'RATE_LIMITED', hint: 'Aguarde um pouco.' });
    expect(e).toEqual({ kind: 'payment', message: 'Aguarde um pouco.' });
    expect(shouldKeepIdempotencyKey(e)).toBe(false);
  });

  it('usa o texto do banco e identifica o produto', () => {
    const id = '11111111-2222-4333-8444-555555555555';
    expect(mapOrderError({ message: 'OUT_OF_STOCK', hint: 'Só restam 1 unidade(s) de Bolo.', details: id })).toEqual({
      kind: 'item',
      message: 'Só restam 1 unidade(s) de Bolo.',
      productId: id,
    });
    expect(mapOrderError({ message: 'SLOT_FULL', hint: 'Esse horário lotou.' }).kind).toBe('slot');
  });

  it('erro de rede mantém a chave de idempotência; erro de validação troca', () => {
    const net = mapOrderError(new TypeError('Failed to fetch'));
    expect(net.kind).toBe('network');
    expect(shouldKeepIdempotencyKey(net)).toBe(true);
    expect(shouldKeepIdempotencyKey(mapOrderError({ message: 'SLOT_FULL' }))).toBe(false);
  });
});
