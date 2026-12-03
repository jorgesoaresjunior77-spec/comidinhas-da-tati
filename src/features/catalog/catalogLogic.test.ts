import { describe, expect, it } from 'vitest';
import { availability, groupMenu, mapProduct, type DbProduct } from './catalogLogic';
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
    { id: 'c2', name: 'Doces', sortOrder: 1, isVisible: true, imageUrl: null },
    { id: 'c1', name: 'Salgados', sortOrder: 0, isVisible: true, imageUrl: null },
    { id: 'c3', name: 'Vazia', sortOrder: 2, isVisible: true, imageUrl: null },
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
});
