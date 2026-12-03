import { MAX_QTY_PER_LINE } from '../cart/cartLogic';
import type { Category, Product } from '../../types/domain';

/** Linhas como vêm do Supabase (RLS já filtra o que é público). */
export interface DbCategory {
  id: string;
  name: string;
  sort_order: number;
  is_visible: boolean;
  image_path?: string | null;
}

export interface DbProduct {
  id: string;
  category_id: string;
  name: string;
  description: string;
  ingredients: string;
  price_cents: number;
  track_stock: boolean;
  stock_quantity: number;
  is_active: boolean;
  sort_order: number;
  tags?: string[] | null;
  product_images?: { storage_path: string; alt_text: string; sort_order: number }[] | null;
}

export function mapCategory(row: DbCategory, publicUrl?: (path: string) => string): Category {
  return {
    id: row.id,
    name: row.name,
    sortOrder: row.sort_order,
    isVisible: row.is_visible,
    imageUrl: row.image_path && publicUrl ? publicUrl(row.image_path) : null,
  };
}

export function mapProduct(row: DbProduct, publicUrl: (path: string) => string): Product {
  const images = [...(row.product_images ?? [])]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((img) => ({ url: publicUrl(img.storage_path), alt: img.alt_text || row.name }));
  return {
    id: row.id,
    categoryId: row.category_id,
    name: row.name,
    description: row.description,
    ingredients: row.ingredients,
    priceCents: row.price_cents,
    stockAvailable: row.track_stock ? Math.max(0, row.stock_quantity) : null,
    isActive: row.is_active,
    sortOrder: row.sort_order,
    tags: row.tags ?? [],
    images,
  };
}

const byOrderThenName = (a: { sortOrder: number; name: string }, b: { sortOrder: number; name: string }) =>
  a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'pt-BR');

export interface MenuSection {
  category: Category;
  products: Product[];
}

/** Agrupa por categoria, na ordem definida no painel; omite categorias sem produtos. */
export function groupMenu(categories: readonly Category[], products: readonly Product[]): MenuSection[] {
  return [...categories]
    .sort(byOrderThenName)
    .map((category) => ({
      category,
      products: products.filter((p) => p.categoryId === category.id).sort(byOrderThenName),
    }))
    .filter((s) => s.products.length > 0);
}

export const LOW_STOCK_THRESHOLD = 5;

export interface Availability {
  /** Quantas unidades ainda podem ir para o carrinho (já descontando as que estão nele). */
  maxAddable: number;
  soldOut: boolean;
  label: string;
}

/**
 * Disponibilidade exibida ao cliente. É só orientação: o banco revalida o
 * estoque ao criar o pedido.
 */
export function availability(product: Product, quantityInCart = 0): Availability {
  const cap = product.stockAvailable ?? MAX_QTY_PER_LINE;
  const maxAddable = Math.max(0, Math.min(cap, MAX_QTY_PER_LINE) - quantityInCart);
  if (product.stockAvailable === 0) return { maxAddable: 0, soldOut: true, label: 'Esgotado' };
  if (product.stockAvailable !== null && product.stockAvailable <= LOW_STOCK_THRESHOLD) {
    const n = product.stockAvailable;
    return { maxAddable, soldOut: false, label: n === 1 ? 'Última unidade' : `Restam ${n} unidades` };
  }
  return { maxAddable, soldOut: false, label: 'Disponível' };
}
