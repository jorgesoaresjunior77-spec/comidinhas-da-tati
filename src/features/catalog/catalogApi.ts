import { supabase } from '../../lib/supabase';
import type { Category, Product } from '../../types/domain';
import { mapCategory, mapProduct, type DbCategory, type DbProduct } from './catalogLogic';

const PRODUCT_COLUMNS =
  'id, category_id, name, description, ingredients, price_cents, track_stock, stock_quantity, is_active, sort_order, tags, discount_percent, product_images(storage_path, alt_text, sort_order)';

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
    supabase.from('categories').select('id, name, sort_order, is_visible, image_path, discount_percent'),
    supabase.from('products').select(PRODUCT_COLUMNS),
  ]);
  if (cats.error) throw cats.error;
  if (prods.error) throw prods.error;
  const catRows = cats.data as DbCategory[];
  const catDiscount = new Map(catRows.map((c) => [c.id, c.discount_percent ?? null]));
  return {
    categories: catRows.filter((c) => c.is_visible).map((c) => mapCategory(c, publicUrl)),
    products: (prods.data as DbProduct[])
      .filter((p) => p.is_active)
      .map((p) => mapProduct(p, publicUrl, catDiscount.get(p.category_id) ?? null)),
  };
}

/** Um produto pelo id; null se não existir ou não estiver à venda. */
export async function fetchProduct(id: string): Promise<{ product: Product; category: Category | null } | null> {
  if (!supabase || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data, error } = await supabase
    .from('products')
    .select(`${PRODUCT_COLUMNS}, categories(id, name, sort_order, is_visible, discount_percent)`)
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  // products → categories é muitos-para-um: o PostgREST devolve um objeto.
  const row = data as unknown as DbProduct & { categories: DbCategory | null };
  if (!row.is_active || !row.categories?.is_visible) return null;
  return { product: mapProduct(row, publicUrl, row.categories.discount_percent ?? null), category: mapCategory(row.categories, publicUrl) };
}

export interface SiteImage {
  id: string;
  url: string;
  alt: string;
  /** Link interno (ex.: /cardapio); null = só imagem. */
  link: string | null;
}

/** Capa e banners de promoção cadastrados no painel. Sem Supabase ou sem cadastro: vazio. */
export async function fetchSiteImages(): Promise<{
  hero: SiteImage | null;
  banners: SiteImage[];
  eventCover: SiteImage | null;
  eventPhotos: SiteImage[];
}> {
  if (!supabase) return { hero: null, banners: [], eventCover: null, eventPhotos: [] };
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
  const cover = rows.find((r) => r.kind === 'event_cover');
  return {
    hero: hero ? map(hero) : null,
    banners: rows.filter((r) => r.kind === 'banner').slice(0, 6).map(map),
    eventCover: cover ? map(cover) : null,
    eventPhotos: rows.filter((r) => r.kind === 'event_photo').map(map),
  };
}

/**
 * "Mais pedidos da Tati": o banco calcula (vendas dos últimos 90 dias e, sem
 * vendas suficientes, os primeiros do cardápio). Aqui só cruzamos com o cardápio.
 */
export async function fetchBestSellers(products: Product[], limit = 3): Promise<Product[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc('best_sellers', { p_limit: limit });
  if (error) throw error;
  const byId = new Map(products.map((p) => [p.id, p]));
  return ((data ?? []) as { product_id: string }[]).map((r) => byId.get(r.product_id)).filter((p): p is Product => Boolean(p));
}

export interface EventDate {
  id: string;
  date: string;
  status: 'reserved' | 'available';
  note: string;
}

/** Texto de apresentação e próximas datas do espaço para eventos. */
export async function fetchEventInfo(): Promise<{ description: string; dates: EventDate[] }> {
  if (!supabase) return { description: '', dates: [] };
  const [t, d] = await Promise.all([
    supabase.from('site_texts').select('body').eq('key', 'event_description').maybeSingle(),
    supabase.from('event_dates').select('id, event_date, status, note').order('event_date').limit(60),
  ]);
  if (t.error) throw t.error;
  if (d.error) throw d.error;
  return {
    description: (t.data as { body: string } | null)?.body ?? '',
    dates: ((d.data ?? []) as { id: string; event_date: string; status: EventDate['status']; note: string }[]).map((r) => ({
      id: r.id,
      date: r.event_date,
      status: r.status,
      note: r.note,
    })),
  };
}
