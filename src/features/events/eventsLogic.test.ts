import { describe, expect, it } from 'vitest';
import { dayState, eventRequestMessage, eventTotal, monthGrid, type EventDate, type EventMenuItem } from './eventsLogic';

const item = (p: Partial<EventMenuItem>): EventMenuItem => ({ id: 'i', kind: 'food', name: 'Salgados', description: '', priceCents: 4500, unit: 'cento', ...p });

describe('calendário do espaço', () => {
  // 2026-12-04 é sexta (5); 2026-12-06 é domingo (0).
  const dates = new Map<string, EventDate>([
    ['2026-12-05', { id: '1', date: '2026-12-05', status: 'reserved', note: 'Aniversário' }],
    ['2026-12-08', { id: '2', date: '2026-12-08', status: 'available', note: '' }],
  ]);
  const open = [5, 6, 0];

  it('marca passado, reservado, livre e fechado', () => {
    expect(dayState('2026-12-02', '2026-12-03', open, dates)).toBe('past');
    expect(dayState('2026-12-05', '2026-12-03', open, dates)).toBe('reserved');
    expect(dayState('2026-12-04', '2026-12-03', open, dates)).toBe('free');
    expect(dayState('2026-12-07', '2026-12-03', open, dates)).toBe('closed');
    // Terça normalmente fechada, mas aberta como exceção.
    expect(dayState('2026-12-08', '2026-12-03', open, dates)).toBe('free');
  });

  it('monta o mês começando no domingo', () => {
    const g = monthGrid(2026, 11); // dezembro de 2026 começa numa terça
    expect(g.slice(0, 3)).toEqual([null, null, '2026-12-01']);
    expect(g.filter(Boolean)).toHaveLength(31);
  });
});

describe('orçamento do evento', () => {
  it('soma itens e o espaço só quando escolhido', () => {
    const lines = [{ item: item({}), quantity: 2 }, { item: item({ id: 'b', kind: 'drink', priceCents: 1200 }), quantity: 5 }];
    expect(eventTotal(true, 50000, lines)).toBe(50000 + 9000 + 6000);
    expect(eventTotal(false, 50000, lines)).toBe(15000);
    expect(eventTotal(true, null, [])).toBe(0);
  });

  it('monta a mensagem do WhatsApp com itens e total', () => {
    const msg = eventRequestMessage({
      code: 'EABC12',
      name: 'Ana',
      dateLabel: 'sábado, 12 de dezembro',
      guests: 40,
      withSpace: true,
      spacePriceCents: null,
      lines: [{ item: item({}), quantity: 2 }],
      totalCents: 9000,
      payment: 'pix',
      notes: '',
    });
    expect(msg).toContain('EABC12');
    expect(msg).toContain('Espaço: valor a combinar');
    expect(msg).toContain('2× Salgados (cento): R$');
    expect(msg).toContain('Convidados: 40');
  });
});
