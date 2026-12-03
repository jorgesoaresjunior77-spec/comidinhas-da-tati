import { supabase } from '../../lib/supabase';
import type { Category, Product } from '../../types/domain';
import { mapCategory, mapProduct, type DbCategory, type DbProduct } from './catalogLogic';

const PRODUCT_COLUMNS =
  'id, category_id, name, description, ingredients, price_cents, track_stock, stock_quantity, is_active, sort_order, tags, product_images(storage_path, alt_text, sort_order)';

export const PRODUCT_IMAGES_BUCKET = 'product-images';

function publicUrl(path: string): string {
  return supabase!.storage.from(PRODUCT_IMAGES_BUCKET).getPublicUrl(path).data.publicUrl;
}

export interface Menu {
  categories: Category[];
  products: Product[];
}

/** Cardápio público. O RLS devolve só categorias visíveis e produtos ativos. */
export async function fetchMenu(): Promise<Menu> {
  if (!supabase) return { categories: [], products: [] };
  const [cats, prods] = await Promise.all([
    supabase.from('categories').select('id, name, sort_order, is_visible, image_path'),
    supabase.from('products').select(PRODUCT_COLUMNS),
  ]);
  if (cats.error) throw cats.error;
  if (prods.error) throw prods.error;
  return {
    categories: (cats.data as DbCategory[]).filter((c) => c.is_visible).map((c) => mapCategory(c, publicUrl)),
    products: (prods.data as DbProduct[]).filter((p) => p.is_active).map((p) => mapProduct(p, publicUrl)),
  };
}

/** Um produto pelo id; null se não existir ou não estiver à venda. */
export async function fetchProduct(id: string): Promise<{ product: Product; category: Category | null } | null> {
  if (!supabase || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data, error } = await supabase
    .from('products')
    .select(`${PRODUCT_COLUMNS}, categories(id, name, sort_order, is_visible)`)
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  // products → categories é muitos-para-um: o PostgREST devolve um objeto.
  const row = data as unknown as DbProduct & { categories: DbCategory | null };
  if (!row.is_active || !row.categories?.is_visible) return null;
  return { product: mapProduct(row, publicUrl), category: mapCategory(row.categories, publicUrl) };
}

export interface SiteImage {
  id: string;
  url: string;
  alt: string;
  /** Link interno (ex.: /cardapio); null = só imagem. */
  link: string | null;
}

/** Capa e banners de promoção cadastrados no painel. Sem Supabase ou sem cadastro: vazio. */
export async function fetchSiteImages(): Promise<{ hero: SiteImage | null; banners: SiteImage[] }> {
  if (!supabase) return { hero: null, banners: [] };
  const { data, error } = await supabase
    .from('site_images')
    .select('id, kind, storage_path, alt_text, link_path, sort_order')
    .order('sort_order')
    .order('created_at');
  if (error) throw error;
  const rows = (data ?? []) as { id: string; kind: string; storage_path: string; alt_text: string; link_path: string | null }[];
  const map = (r: (typeof rows)[number]): SiteImage => ({
    id: r.id,
    url: publicUrl(r.storage_path),
    alt: r.alt_text,
    link: r.link_path,
  });
  const hero = rows.find((r) => r.kind === 'hero');
  return { hero: hero ? map(hero) : null, banners: rows.filter((r) => r.kind === 'banner').slice(0, 6).map(map) };
}
