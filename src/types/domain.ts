import type { Cents } from '../lib/money';

/**
 * Tipos de domínio usados pelo frontend. O esquema do banco (Etapa 2) seguirá
 * estes nomes; até lá eles servem de contrato entre as telas.
 */

export interface Category {
  id: string;
  name: string;
  sortOrder: number;
  isVisible: boolean;
  /** Foto redonda da categoria na página inicial (null = sem foto própria). */
  imageUrl: string | null;
  /** Desconto (%) para todos os produtos da categoria; null = sem desconto. */
  discountPercent: number | null;
}

export interface ProductImage {
  url: string;
  alt: string;
}

export interface Product {
  id: string;
  categoryId: string;
  name: string;
  description: string;
  ingredients: string;
  /** Preço que o cliente paga (já com desconto, se houver). */
  priceCents: Cents;
  /** Preço cheio, sem desconto. Igual a priceCents quando não há desconto. */
  fullPriceCents: Cents;
  /** Desconto aplicado (do produto ou, na falta, da categoria); null = sem desconto. */
  discountPercent: number | null;
  /** null = sem controle de estoque para o produto. */
  stockAvailable: number | null;
  isActive: boolean;
  sortOrder: number;
  /** Palavras-chave curtas mostradas no card (ex.: "Serve 4"). */
  tags: string[];
  images: ProductImage[];
}

/** Status do pedido (fluxo operacional). */
export const ORDER_STATUSES = [
  'awaiting_confirmation',
  'confirmed',
  'preparing',
  'ready_for_pickup',
  'completed',
  'cancelled',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  awaiting_confirmation: 'Aguardando confirmação',
  confirmed: 'Confirmado',
  preparing: 'Em preparo',
  ready_for_pickup: 'Pronto para retirada',
  completed: 'Concluído',
  cancelled: 'Cancelado',
};

export type PaymentMethod = 'pix_key' | 'pay_at_pickup';

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  pix_key: 'Pix por chave',
  pay_at_pickup: 'Na retirada',
};

export const PIX_KEY_TYPES = ['cpf', 'cnpj', 'email', 'phone', 'random'] as const;
export type PixKeyType = (typeof PIX_KEY_TYPES)[number];

export const PIX_KEY_TYPE_LABEL: Record<PixKeyType, string> = {
  cpf: 'CPF',
  cnpj: 'CNPJ',
  email: 'E-mail',
  phone: 'Telefone',
  random: 'Chave aleatória',
};

/**
 * Status do pagamento — SEMPRE atualizado manualmente pela equipe.
 * "customer_reports_paid" só registra que o cliente clicou "Já fiz o Pix";
 * não é comprovação de pagamento.
 */
export const PAYMENT_STATUSES = [
  'pending',
  'customer_reports_paid',
  'confirmed',
  'not_identified',
  'pay_at_pickup',
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  pending: 'Aguardando pagamento',
  customer_reports_paid: 'Aguardando conferência do pagamento',
  confirmed: 'Pagamento confirmado',
  not_identified: 'Pagamento não identificado',
  pay_at_pickup: 'Pagar na retirada',
};
