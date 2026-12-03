import { describe, expect, it } from 'vitest';
import {
  adminErrorMessage,
  localISODate,
  normalizePixKey,
  orderActions,
  paymentActions,
  validateWindow,
} from './adminLogic';

describe('orderActions', () => {
  it('avança um passo por vez e permite cancelar', () => {
    expect(orderActions('awaiting_confirmation').map((a) => a.to)).toEqual(['confirmed', 'cancelled']);
    expect(orderActions('ready_for_pickup').map((a) => a.to)).toEqual(['completed', 'cancelled']);
  });
  it('pedido encerrado não tem ações', () => {
    expect(orderActions('completed')).toEqual([]);
    expect(orderActions('cancelled')).toEqual([]);
  });
});

describe('paymentActions', () => {
  it('Pix avisado pelo cliente pode ser confirmado ou marcado como não identificado', () => {
    expect(paymentActions('pix_key', 'customer_reports_paid').map((a) => a.to)).toEqual(['confirmed', 'not_identified']);
  });
  it('pagamento na retirada é confirmado manualmente e pode ser desfeito', () => {
    expect(paymentActions('pay_at_pickup', 'pay_at_pickup').map((a) => a.to)).toEqual(['confirmed']);
    expect(paymentActions('pay_at_pickup', 'confirmed').map((a) => a.to)).toEqual(['pay_at_pickup']);
  });
});

describe('normalizePixKey', () => {
  it('normaliza cada tipo e recusa formatos errados', () => {
    expect(normalizePixKey('cpf', '123.456.789-09')).toEqual({ value: '12345678909' });
    expect(normalizePixKey('cnpj', '12.345.678/0001-90')).toEqual({ value: '12345678000190' });
    expect(normalizePixKey('email', ' Loja@Exemplo.com ')).toEqual({ value: 'loja@exemplo.com' });
    expect(normalizePixKey('phone', '(11) 91234-5678')).toEqual({ value: '+5511912345678' });
    expect(normalizePixKey('phone', '+55 11 91234-5678')).toEqual({ value: '+5511912345678' });
    expect('error' in normalizePixKey('cpf', '123')).toBe(true);
    expect('error' in normalizePixKey('random', 'abc')).toBe(true);
    expect(normalizePixKey('random', '123E4567-E89B-42D3-A456-426614174000')).toEqual({
      value: '123e4567-e89b-42d3-a456-426614174000',
    });
  });
});

describe('utilitários', () => {
  it('data local', () => {
    expect(localISODate(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
  it('janela de retirada', () => {
    expect(validateWindow('09:00', '12:00', 3)).toBeNull();
    expect(validateWindow('12:00', '09:00', 3)).toBe('O fim precisa ser depois do início.');
    expect(validateWindow('09:00', '12:00', 0)).toMatch(/Capacidade/);
  });
  it('erros do banco', () => {
    expect(adminErrorMessage({ code: '23503' })).toMatch(/há itens ligados/);
    expect(adminErrorMessage({ message: 'ORDER_CLOSED', hint: 'Pedido encerrado.' })).toBe('Pedido encerrado.');
  });
});
