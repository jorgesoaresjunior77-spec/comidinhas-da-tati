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
    supabase.from('categories').select('id, name, sort_order, is_visible'),
    supabase.from('products').select(PRODUCT_COLUMNS),
  ]);
  if (cats.error) throw cats.error;
  if (prods.error) throw prods.error;
  return {
    categories: (cats.data as DbCategory[]).filter((c) => c.is_visible).map(mapCategory),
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
  return { product: mapProduct(row, publicUrl), category: mapCategory(row.categories) };
}
