/**
 * Valores monetários são SEMPRE inteiros em centavos (ex.: R$ 12,50 = 1250).
 * No banco, a coluna equivalente será integer (price_cents). Assim não há
 * erro de ponto flutuante em somas e totais.
 */
export type Cents = number;

export function assertCents(value: number): Cents {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`Valor monetário inválido (esperado inteiro em centavos ≥ 0): ${value}`);
  }
  return value;
}

export function multiplyCents(unit: Cents, quantity: number): Cents {
  if (!Number.isSafeInteger(quantity) || quantity < 0) {
    throw new RangeError(`Quantidade inválida: ${quantity}`);
  }
  return assertCents(assertCents(unit) * quantity);
}

export function sumCents(values: readonly Cents[]): Cents {
  return values.reduce<Cents>((acc, v) => assertCents(acc + assertCents(v)), 0);
}

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export function formatBRL(cents: Cents): string {
  return brl.format(assertCents(cents) / 100);
}

/**
 * Lê um valor digitado ("12,50", "R$ 1.234,5", "12") e devolve centavos,
 * sem passar por ponto flutuante. null se não for um valor válido.
 */
export function parseBRL(input: string): Cents | null {
  let clean = input.replace(/R\$|\s/g, '');
  // "12.50" ou "3.5" (teclado com ponto) viram decimal; "1.234" continua sendo milhar.
  if (/^\d+\.\d{1,2}$/.test(clean)) clean = clean.replace('.', ',');
  const m = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/.exec(clean);
  if (!m) return null;
  const reais = Number(m[1]!.replace(/\./g, ''));
  const cents = Number((m[2] ?? '').padEnd(2, '0'));
  const total = reais * 100 + cents;
  return Number.isSafeInteger(total) ? total : null;
}

/** Centavos → texto editável no formato "12,50". */
export function centsToInput(cents: Cents): string {
  return (assertCents(cents) / 100).toFixed(2).replace('.', ',');
}
