import { describe, expect, it } from 'vitest';
import { availability, groupMenu, mapProduct, type DbProduct, PROMO_CATEGORY_ID, discountedPrice } from './catalogLogic';
import type { Category, Product } from '../../types/domain';

const row: DbProduct = {
  id: 'p1',
  category_id: 'c1',
  name: 'Item',
  description: '',
  ingredients: '',
  price_cents: 1000,
  track_stock: true,
  stock_quantity: 3,
  is_active: true,
  sort_order: 0,
  product_images: [
    { storage_path: 'b.jpg', alt_text: '', sort_order: 2 },
    { storage_path: 'a.jpg', alt_text: 'Foto A', sort_order: 1 },
  ],
};

const product = (p: Partial<Product>): Product => ({
  id: 'x',
  categoryId: 'c1',
  name: 'X',
  description: '',
  ingredients: '',
  priceCents: 100,
  fullPriceCents: 100,
  discountPercent: null,
  stockAvailable: null,
  isActive: true,
  sortOrder: 0,
  tags: [],
  images: [],
  ...p,
});

describe('mapProduct', () => {
  it('ordena fotos, monta a URL pública e usa o nome como texto alternativo padrão', () => {
    const p = mapProduct(row, (path) => `https://cdn/${path}`);
    expect(p.images).toEqual([
      { url: 'https://cdn/a.jpg', alt: 'Foto A' },
      { url: 'https://cdn/b.jpg', alt: 'Item' },
    ]);
    expect(p.stockAvailable).toBe(3);
  });

  it('produto sem controle de estoque fica com stockAvailable null', () => {
    expect(mapProduct({ ...row, track_stock: false, product_images: null }, (x) => x).stockAvailable).toBeNull();
  });
});

describe('availability', () => {
  it('esgotado', () => {
    expect(availability(product({ stockAvailable: 0 }))).toEqual({ maxAddable: 0, soldOut: true, label: 'Esgotado' });
  });

  it('pouco estoque desconta o que já está no carrinho', () => {
    expect(availability(product({ stockAvailable: 3 }), 2)).toEqual({
      maxAddable: 1,
      soldOut: false,
      label: 'Restam 3 unidades',
    });
    expect(availability(product({ stockAvailable: 1 })).label).toBe('Última unidade');
  });

  it('sem controle de estoque respeita o limite por linha', () => {
    expect(availability(product({ stockAvailable: null }), 10).maxAddable).toBe(89);
  });
});

describe('groupMenu', () => {
  const cats: Category[] = [
    { id: 'c2', name: 'Doces', sortOrder: 1, isVisible: true, imageUrl: null, discountPercent: null },
    { id: 'c1', name: 'Salgados', sortOrder: 0, isVisible: true, imageUrl: null, discountPercent: null },
    { id: 'c3', name: 'Vazia', sortOrder: 2, isVisible: true, imageUrl: null, discountPercent: null },
  ];

  it('segue a ordem do painel e esconde categorias sem produtos', () => {
    const menu = groupMenu(cats, [
      product({ id: 'a', categoryId: 'c2', name: 'B', sortOrder: 0 }),
      product({ id: 'b', categoryId: 'c2', name: 'A', sortOrder: 0 }),
      product({ id: 'c', categoryId: 'c1', name: 'Z', sortOrder: 0 }),
    ]);
    expect(menu.map((s) => s.category.id)).toEqual(['c1', 'c2']);
    expect(menu[1]!.products.map((p) => p.name)).toEqual(['A', 'B']);
  });

  it('monta "Promoções" primeiro com os produtos em desconto, sem tirá-los da categoria', () => {
    const menu = groupMenu(cats, [
      product({ id: 'a', categoryId: 'c2', name: 'Bolo', discountPercent: 10 }),
      product({ id: 'c', categoryId: 'c1', name: 'Coxinha' }),
    ]);
    expect(menu.map((s) => s.category.id)).toEqual([PROMO_CATEGORY_ID, 'c1', 'c2']);
    expect(menu[0]!.products.map((p) => p.id)).toEqual(['a']);
    expect(menu[2]!.products.map((p) => p.id)).toEqual(['a']);
  });
});

describe('desconto', () => {
  it('arredonda para baixo, como o banco', () => {
    expect(discountedPrice(1250, 33)).toBe(837);
    expect(discountedPrice(3000, 10)).toBe(2700);
    expect(discountedPrice(3000, null)).toBe(3000);
  });

  it('o desconto do produto vale no lugar do da categoria', () => {
    const p = mapProduct({ ...row, price_cents: 1000, discount_percent: 25 }, (x) => x, 10);
    expect([p.priceCents, p.fullPriceCents, p.discountPercent]).toEqual([750, 1000, 25]);
    const q = mapProduct({ ...row, price_cents: 1000 }, (x) => x, 10);
    expect([q.priceCents, q.discountPercent]).toEqual([900, 10]);
  });
});
