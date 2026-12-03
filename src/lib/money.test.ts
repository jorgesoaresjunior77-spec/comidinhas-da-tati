import { describe, expect, it } from 'vitest';
import { assertCents, centsToInput, formatBRL, multiplyCents, parseBRL, sumCents } from './money';

const norm = (s: string) => s.replace(/\s/g, ' ');

describe('money', () => {
  it('soma centavos sem erro de ponto flutuante', () => {
    // 0,10 + 0,20 em float dá 0,30000000000000004
    expect(sumCents([10, 20])).toBe(30);
    expect(sumCents([])).toBe(0);
  });

  it('multiplica preço unitário pela quantidade', () => {
    expect(multiplyCents(1250, 3)).toBe(3750);
    expect(multiplyCents(1250, 0)).toBe(0);
  });

  it('rejeita valores que não são centavos inteiros', () => {
    expect(() => assertCents(12.5)).toThrow(RangeError);
    expect(() => assertCents(-1)).toThrow(RangeError);
    expect(() => multiplyCents(100, 1.5)).toThrow(RangeError);
  });

  it('formata em reais', () => {
    expect(norm(formatBRL(123456))).toBe('R$ 1.234,56');
    expect(norm(formatBRL(5))).toBe('R$ 0,05');
  });

  it('lê valores digitados no painel sem ponto flutuante', () => {
    expect(parseBRL('12,50')).toBe(1250);
    expect(parseBRL('12,5')).toBe(1250);
    expect(parseBRL('12')).toBe(1200);
    expect(parseBRL('R$ 1.234,56')).toBe(123456);
    expect(parseBRL('0,07')).toBe(7);
    expect(parseBRL('12.50')).toBe(1250);
    expect(parseBRL('3.5')).toBe(350);
    expect(parseBRL('1.234')).toBe(123400);
    expect(parseBRL('1.2.3')).toBeNull();
    expect(parseBRL('-3')).toBeNull();
    expect(parseBRL('abc')).toBeNull();
    expect(parseBRL('')).toBeNull();
    expect(centsToInput(1250)).toBe('12,50');
  });
});
