/**
 * Acesso do painel ao Supabase. Roda com a sessão do administrador: o RLS
 * (public.is_admin) é quem libera ou bloqueia cada operação.
 */
import { supabase } from '../../lib/supabase';
import type { OrderStatus, PaymentMethod, PaymentStatus, PixKeyType } from '../../types/domain';
import { PRODUCT_IMAGES_BUCKET } from '../catalog/catalogApi';
import { resizeImage } from '../../lib/imageResize';

const db = () => {
  if (!supabase) throw new Error('SUPABASE_NOT_CONFIGURED');
  return supabase;
};

async function run<T>(p: PromiseLike<{ data: T; error: unknown }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw error;
  return data;
}

// ---------- Pedidos ----------
export interface AdminOrderItem {
  id: string;
  product_name: string;
  unit_price_cents: number;
  quantity: number;
  notes: string | null;
  line_total_cents: number;
}

export interface AdminOrder {
  id: string;
  code: string;
  customer_name: string;
  customer_phone: string;
  customer_notes: string | null;
  customer_cep: string | null;
  customer_address: string | null;
  pickup_date: string;
  pickup_start: string;
  pickup_end: string;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  status: OrderStatus;
  total_cents: number;
  customer_reported_paid_at: string | null;
  payment_confirmed_at: string | null;
  cancelled_at: string | null;
  created_at: string;
  payment_receipt_path: string | null;
  payment_receipt_at: string | null;
  order_items: AdminOrderItem[];
}

const ORDER_COLUMNS = '*, order_items(id, product_name, unit_price_cents, quantity, notes, line_total_cents)';

export type OrderFilter =
  | { kind: 'open' } // em andamento, por horário de retirada
  | { kind: 'payment' } // Pix avisado aguardando conferência
  | { kind: 'date'; date: string }
  | { kind: 'history'; status?: OrderStatus };

export async function listOrders(filter: OrderFilter, search = ''): Promise<AdminOrder[]> {
  let q = db().from('orders').select(ORDER_COLUMNS);
  if (filter.kind === 'open') {
    q = q.not('status', 'in', '(completed,cancelled)').order('pickup_date').order('pickup_start');
  } else if (filter.kind === 'payment') {
    q = q.eq('payment_status', 'customer_reports_paid').order('customer_reported_paid_at');
  } else if (filter.kind === 'date') {
    q = q.eq('pickup_date', filter.date).order('pickup_start');
  } else {
    if (filter.status) q = q.eq('status', filter.status);
    q = q.order('created_at', { ascending: false });
  }
  const term = search.trim();
  if (term) {
    const digits = term.replace(/\D/g, '');
    const safe = term.replace(/[%,()]/g, '');
    const ors = [`code.ilike.%${safe}%`, `customer_name.ilike.%${safe}%`];
    if (digits.length >= 4) ors.push(`customer_phone.like.%${digits}%`);
    q = q.or(ors.join(','));
  }
  return run(q.limit(100)) as Promise<AdminOrder[]>;
}

export async function getOrder(id: string): Promise<AdminOrder | null> {
  return run(db().from('orders').select(ORDER_COLUMNS).eq('id', id).maybeSingle()) as Promise<AdminOrder | null>;
}

/** Link temporário (1 h) para ver o comprovante do Pix: o bucket é privado. */
export async function receiptUrl(path: string): Promise<string> {
  const { data, error } = await db().storage.from('payment-receipts').createSignedUrl(path, 3600);
  if (error) throw error;
  return data.signedUrl;
}

export async function setOrderStatus(id: string, status: OrderStatus): Promise<void> {
  await run(db().from('orders').update({ status }).eq('id', id));
}

export async function setPaymentStatus(id: string, payment_status: PaymentStatus): Promise<void> {
  await run(db().from('orders').update({ payment_status }).eq('id', id));
}

// ---------- Avisos de pedido novo ----------
export interface ActivityItem {
  id: string;
  code: string;
  customer_name: string;
  kind: 'order' | 'pix';
  at: string;
}

export interface ActivityMarks {
  orders: string | null; // maior created_at já visto
  pix: string | null; // maior customer_reported_paid_at já visto
}

/** Marco inicial: o que já existe não gera aviso. */
export async function fetchActivityMarks(): Promise<ActivityMarks> {
  const [o, p] = await Promise.all([
    run(db().from('orders').select('created_at').order('created_at', { ascending: false }).limit(1)),
    run(
      db()
        .from('orders')
        .select('customer_reported_paid_at')
        .not('customer_reported_paid_at', 'is', null)
        .order('customer_reported_paid_at', { ascending: false })
        .limit(1),
    ),
  ]);
  return {
    orders: (o as { created_at: string }[])[0]?.created_at ?? null,
    pix: (p as { customer_reported_paid_at: string }[])[0]?.customer_reported_paid_at ?? null,
  };
}

/** Pedidos criados e Pix avisados depois dos marcos (usa o relógio do banco, não o do aparelho). */
export async function fetchActivitySince(marks: ActivityMarks): Promise<ActivityItem[]> {
  let qo = db().from('orders').select('id, code, customer_name, created_at').order('created_at').limit(20);
  if (marks.orders) qo = qo.gt('created_at', marks.orders);
  let qp = db()
    .from('orders')
    .select('id, code, customer_name, customer_reported_paid_at')
    .not('customer_reported_paid_at', 'is', null)
    .order('customer_reported_paid_at')
    .limit(20);
  if (marks.pix) qp = qp.gt('customer_reported_paid_at', marks.pix);
  const [orders, pix] = await Promise.all([run(qo), run(qp)]);
  return [
    ...(orders as { id: string; code: string; customer_name: string; created_at: string }[]).map((r) => ({
      id: r.id,
      code: r.code,
      customer_name: r.customer_name,
      kind: 'order' as const,
      at: r.created_at,
    })),
    ...(pix as { id: string; code: string; customer_name: string; customer_reported_paid_at: string }[]).map((r) => ({
      id: r.id,
      code: r.code,
      customer_name: r.customer_name,
      kind: 'pix' as const,
      at: r.customer_reported_paid_at,
    })),
  ];
}

export interface DashboardData {
  today: number;
  awaiting: number;
  paymentsToCheck: number;
  lowStock: { id: string; name: string; stock_quantity: number }[];
}

export async function fetchDashboard(todayISO: string): Promise<DashboardData> {
  const count = async (q: PromiseLike<{ count: number | null; error: unknown }>) => {
    const { count: n, error } = await q;
    if (error) throw error;
    return n ?? 0;
  };
  const head = { count: 'exact' as const, head: true };
  const [today, awaiting, paymentsToCheck, lowStock] = await Promise.all([
    count(db().from('orders').select('id', head).eq('pickup_date', todayISO).neq('status', 'cancelled')),
    count(db().from('orders').select('id', head).eq('status', 'awaiting_confirmation')),
    count(db().from('orders').select('id', head).eq('payment_status', 'customer_reports_paid').neq('status', 'cancelled')),
    run(
      db()
        .from('products')
        .select('id, name, stock_quantity')
        .eq('is_active', true)
        .eq('track_stock', true)
        .lte('stock_quantity', 5)
        .order('stock_quantity'),
    ),
  ]);
  return { today, awaiting, paymentsToCheck, lowStock: lowStock as DashboardData['lowStock'] };
}

// ---------- Cardápio ----------
export interface AdminCategory {
  id: string;
  name: string;
  sort_order: number;
  is_visible: boolean;
  image_path?: string | null;
  discount_percent?: number | null;
}

export interface AdminProductImage {
  id: string;
  storage_path: string;
  alt_text: string;
  sort_order: number;
}

export interface AdminProduct {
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
  tags: string[];
  discount_percent: number | null;
  product_images: AdminProductImage[];
}

export type ProductInput = Omit<AdminProduct, 'id' | 'product_images' | 'stock_quantity'>;

export const listCategories = async () =>
  run(db().from('categories').select('id, name, sort_order, is_visible, image_path, discount_percent').order('sort_order').order('name')) as Promise<
    AdminCategory[]
  >;

export const createCategory = async (c: Omit<AdminCategory, 'id'>) =>
  run(db().from('categories').insert(c).select().single()) as Promise<AdminCategory>;

export const updateCategory = async (id: string, c: Partial<Omit<AdminCategory, 'id'>>) =>
  void (await run(db().from('categories').update(c).eq('id', id)));

export const deleteCategory = async (id: string) => void (await run(db().from('categories').delete().eq('id', id)));

const PRODUCT_COLUMNS = '*, product_images(id, storage_path, alt_text, sort_order)';

export const listProducts = async () =>
  run(db().from('products').select(PRODUCT_COLUMNS).order('sort_order').order('name')) as Promise<AdminProduct[]>;

export const getProduct = async (id: string) =>
  run(db().from('products').select(PRODUCT_COLUMNS).eq('id', id).maybeSingle()) as Promise<AdminProduct | null>;

export async function createProduct(p: ProductInput, initialStock: number): Promise<AdminProduct> {
  return run(
    db()
      .from('products')
      .insert({ ...p, stock_quantity: initialStock })
      .select(PRODUCT_COLUMNS)
      .single(),
  ) as Promise<AdminProduct>;
}

export const updateProduct = async (id: string, p: Partial<ProductInput>) =>
  void (await run(db().from('products').update(p).eq('id', id)));

export async function deleteProduct(product: AdminProduct): Promise<void> {
  const paths = product.product_images.map((i) => i.storage_path);
  await run(db().from('products').delete().eq('id', product.id));
  if (paths.length) await db().storage.from(PRODUCT_IMAGES_BUCKET).remove(paths);
}

/**
 * Define o estoque só se ele ainda for o valor que o admin viu. Evita
 * sobrescrever uma reserva feita por um pedido enquanto a tela estava aberta.
 * Retorna false se o estoque mudou nesse meio tempo.
 */
export async function setStock(id: string, expected: number, next: number): Promise<boolean> {
  const rows = await run(
    db().from('products').update({ stock_quantity: next }).eq('id', id).eq('stock_quantity', expected).select('id'),
  );
  return (rows as unknown[]).length === 1;
}

export interface StockMovement {
  id: number;
  delta: number;
  reason: 'order_reserve' | 'order_cancel_release' | 'manual_adjust';
  created_at: string;
  order_id: string | null;
}

export const listStockMovements = async (productId: string) =>
  run(
    db()
      .from('stock_movements')
      .select('id, delta, reason, created_at, order_id')
      .eq('product_id', productId)
      .order('created_at', { ascending: false })
      .limit(20),
  ) as Promise<StockMovement[]>;

export function imageUrl(path: string): string {
  return db().storage.from(PRODUCT_IMAGES_BUCKET).getPublicUrl(path).data.publicUrl;
}

/** Envia as fotos em sequência, depois das existentes (a primeira foto vira capa). */
export async function uploadProductImages(product: AdminProduct, files: File[], alt: string): Promise<void> {
  let next = Math.max(-1, ...product.product_images.map((i) => i.sort_order)) + 1;
  for (const file of files) await uploadOne(product.id, file, alt, next++);
}

async function uploadOne(productId: string, file: File, alt: string, sortOrder: number): Promise<void> {
  const blob = await resizeImage(file);
  const ext = blob.type === 'image/webp' ? 'webp' : blob.type === 'image/png' ? 'png' : 'jpg';
  const path = `${productId}/${crypto.randomUUID()}.${ext}`;
  const up = await db().storage.from(PRODUCT_IMAGES_BUCKET).upload(path, blob, {
    contentType: blob.type || 'image/jpeg',
    cacheControl: '31536000',
    upsert: false,
  });
  if (up.error) throw up.error;
  const ins = await db()
    .from('product_images')
    .insert({ product_id: productId, storage_path: path, alt_text: alt.trim().slice(0, 200), sort_order: sortOrder });
  if (ins.error) {
    await db().storage.from(PRODUCT_IMAGES_BUCKET).remove([path]);
    throw ins.error;
  }
}

export async function deleteProductImage(img: AdminProductImage): Promise<void> {
  await run(db().from('product_images').delete().eq('id', img.id));
  await db().storage.from(PRODUCT_IMAGES_BUCKET).remove([img.storage_path]);
}

export async function makeCover(product: AdminProduct, img: AdminProductImage): Promise<void> {
  const min = Math.min(...product.product_images.map((i) => i.sort_order));
  await run(db().from('product_images').update({ sort_order: min - 1 }).eq('id', img.id));
}

// ---------- Imagens do app (capa, banners, categorias) ----------
export interface AdminSiteImage {
  id: string;
  kind: 'hero' | 'banner' | 'event_cover' | 'event_photo';
  storage_path: string;
  alt_text: string;
  link_path: string | null;
  sort_order: number;
}

export const MAX_BANNERS = 6;
export const MAX_EVENT_PHOTOS = 20;

export const listSiteImages = async () =>
  run(db().from('site_images').select('id, kind, storage_path, alt_text, link_path, sort_order').order('sort_order').order('created_at')) as Promise<
    AdminSiteImage[]
  >;

/** Redimensiona e envia para product-images/site/. Devolve o caminho salvo. */
async function uploadSiteFile(file: File, maxSide: number): Promise<string> {
  const blob = await resizeImage(file, maxSide);
  const ext = blob.type === 'image/webp' ? 'webp' : blob.type === 'image/png' ? 'png' : 'jpg';
  const path = `site/${crypto.randomUUID()}.${ext}`;
  const up = await db().storage.from(PRODUCT_IMAGES_BUCKET).upload(path, blob, {
    contentType: blob.type || 'image/jpeg',
    cacheControl: '31536000',
    upsert: false,
  });
  if (up.error) throw up.error;
  return path;
}

const removeFile = async (path: string | null | undefined) => {
  if (path) await db().storage.from(PRODUCT_IMAGES_BUCKET).remove([path]);
};

/** Troca a foto única de um tipo (capa do site ou do espaço); a anterior é apagada depois que a nova está salva. */
export async function setSingleImage(
  kind: 'hero' | 'event_cover',
  file: File,
  alt: string,
  current: AdminSiteImage | null,
): Promise<void> {
  const path = await uploadSiteFile(file, 1800);
  try {
    if (current) {
      await run(db().from('site_images').update({ storage_path: path, alt_text: alt.trim().slice(0, 200) }).eq('id', current.id));
    } else {
      await run(db().from('site_images').insert({ kind, storage_path: path, alt_text: alt.trim().slice(0, 200) }));
    }
  } catch (err) {
    await removeFile(path);
    throw err;
  }
  await removeFile(current?.storage_path);
}

export async function addSiteImage(
  kind: 'banner' | 'event_photo',
  file: File,
  alt: string,
  link: string | null,
  sortOrder: number,
): Promise<void> {
  const path = await uploadSiteFile(file, 1800);
  const ins = await db()
    .from('site_images')
    .insert({ kind, storage_path: path, alt_text: alt.trim().slice(0, 200), link_path: link, sort_order: sortOrder });
  if (ins.error) {
    await removeFile(path);
    throw ins.error;
  }
}

export const updateSiteImage = async (id: string, patch: Partial<Pick<AdminSiteImage, 'alt_text' | 'link_path' | 'sort_order'>>) =>
  void (await run(db().from('site_images').update(patch).eq('id', id)));

export async function deleteSiteImage(img: AdminSiteImage): Promise<void> {
  await run(db().from('site_images').delete().eq('id', img.id));
  await removeFile(img.storage_path);
}

export async function setCategoryImage(cat: AdminCategory, file: File): Promise<void> {
  const path = await uploadSiteFile(file, 700);
  try {
    await run(db().from('categories').update({ image_path: path }).eq('id', cat.id));
  } catch (err) {
    await removeFile(path);
    throw err;
  }
  await removeFile(cat.image_path);
}

export async function removeCategoryImage(cat: AdminCategory): Promise<void> {
  await run(db().from('categories').update({ image_path: null }).eq('id', cat.id));
  await removeFile(cat.image_path);
}

// ---------- Espaço para eventos ----------
export interface AdminEventDate {
  id: string;
  event_date: string;
  status: 'reserved' | 'available';
  note: string;
}

export async function getEventDescription(): Promise<string> {
  const r = await run(db().from('site_texts').select('body').eq('key', 'event_description').maybeSingle());
  return (r as { body: string } | null)?.body ?? '';
}

export const saveEventDescription = async (body: string) =>
  void (await run(db().from('site_texts').upsert({ key: 'event_description', body: body.trim().slice(0, 2000) })));

export const listEventDates = async () =>
  run(db().from('event_dates').select('id, event_date, status, note').order('event_date')) as Promise<AdminEventDate[]>;

export const addEventDate = async (d: Omit<AdminEventDate, 'id'>) => void (await run(db().from('event_dates').insert(d)));

export const deleteEventDate = async (id: string) => void (await run(db().from('event_dates').delete().eq('id', id)));

export interface AdminEventSettings {
  open_weekdays: number[];
  space_price_cents: number | null;
  space_price_note: string;
}
export const getEventSettings = async () =>
  run(db().from('event_settings').select('open_weekdays, space_price_cents, space_price_note').eq('id', 1).single()) as Promise<AdminEventSettings>;
export const updateEventSettings = async (s: Partial<AdminEventSettings>) =>
  void (await run(db().from('event_settings').update(s).eq('id', 1)));

export interface AdminEventMenuItem {
  id: string;
  kind: 'food' | 'drink';
  name: string;
  description: string;
  price_cents: number;
  unit: string;
  is_active: boolean;
  sort_order: number;
}
export const listEventMenuItems = async () =>
  run(db().from('event_menu_items').select('*').order('sort_order').order('name')) as Promise<AdminEventMenuItem[]>;
export const saveEventMenuItem = async (id: string | null, item: Omit<AdminEventMenuItem, 'id'>) =>
  void (await run(id ? db().from('event_menu_items').update(item).eq('id', id) : db().from('event_menu_items').insert(item)));
export const deleteEventMenuItem = async (id: string) => void (await run(db().from('event_menu_items').delete().eq('id', id)));

export interface AdminEventInfoBlock {
  id: string;
  title: string;
  body: string;
  sort_order: number;
}
export const listEventInfoBlocks = async () =>
  run(db().from('event_info_blocks').select('id, title, body, sort_order').order('sort_order').order('created_at')) as Promise<
    AdminEventInfoBlock[]
  >;
export const saveEventInfoBlock = async (id: string | null, b: Omit<AdminEventInfoBlock, 'id'>) =>
  void (await run(id ? db().from('event_info_blocks').update(b).eq('id', id) : db().from('event_info_blocks').insert(b)));
export const deleteEventInfoBlock = async (id: string) => void (await run(db().from('event_info_blocks').delete().eq('id', id)));

export interface AdminEventRequest {
  id: string;
  code: string;
  customer_name: string;
  customer_phone: string;
  event_date: string;
  guests: number | null;
  with_space: boolean;
  space_price_cents: number | null;
  items: { name: string; kind: 'food' | 'drink'; unit: string; unit_price_cents: number; quantity: number }[];
  total_cents: number;
  payment_method: 'pix' | 'on_event';
  notes: string | null;
  status: 'new' | 'confirmed' | 'cancelled';
  created_at: string;
}
export const listEventRequests = async () =>
  run(db().from('event_requests').select('*').order('created_at', { ascending: false }).limit(200)) as Promise<AdminEventRequest[]>;

/** Confirma o pedido e marca a data como reservada no calendário (se ainda não estiver). */
export async function confirmEventRequest(r: AdminEventRequest): Promise<void> {
  await run(db().from('event_requests').update({ status: 'confirmed' }).eq('id', r.id));
  const existing = (await run(db().from('event_dates').select('id, status').eq('event_date', r.event_date))) as { id: string; status: string }[];
  if (existing.some((d) => d.status === 'reserved')) return;
  for (const d of existing) await run(db().from('event_dates').delete().eq('id', d.id));
  await run(db().from('event_dates').insert({ event_date: r.event_date, status: 'reserved', note: 'Reservado' }));
}
export const setEventRequestStatus = async (id: string, status: AdminEventRequest['status']) =>
  void (await run(db().from('event_requests').update({ status }).eq('id', id)));

// ---------- Agenda e configurações ----------
export interface PickupWindow {
  id: string;
  weekday: number;
  start_time: string;
  end_time: string;
  capacity_per_slot: number;
}

export interface Closure {
  closed_date: string;
  reason: string | null;
}

export interface StoreSettings {
  pix_key_type: PixKeyType | null;
  pix_key: string | null;
  pix_receiver_name: string | null;
  slot_minutes: number;
  min_lead_minutes: number;
  max_days_ahead: number;
}

export const listWindows = async () =>
  run(db().from('pickup_windows').select('*').order('weekday').order('start_time')) as Promise<PickupWindow[]>;

export const createWindow = async (w: Omit<PickupWindow, 'id'>) => void (await run(db().from('pickup_windows').insert(w)));

export const deleteWindow = async (id: string) => void (await run(db().from('pickup_windows').delete().eq('id', id)));

export const updateWindowCapacity = async (id: string, capacity_per_slot: number) =>
  void (await run(db().from('pickup_windows').update({ capacity_per_slot }).eq('id', id)));

export const listClosures = async () =>
  run(
    db()
      .from('pickup_closures')
      .select('*')
      .gte('closed_date', new Date(Date.now() - 86_400_000).toISOString().slice(0, 10))
      .order('closed_date'),
  ) as Promise<Closure[]>;

export const createClosure = async (c: Closure) => void (await run(db().from('pickup_closures').insert(c)));

export const deleteClosure = async (date: string) =>
  void (await run(db().from('pickup_closures').delete().eq('closed_date', date)));

export const getSettings = async () =>
  run(
    db()
      .from('store_settings')
      .select('pix_key_type, pix_key, pix_receiver_name, slot_minutes, min_lead_minutes, max_days_ahead')
      .eq('id', 1)
      .single(),
  ) as Promise<StoreSettings>;

export const updateSettings = async (s: Partial<StoreSettings>) =>
  void (await run(db().from('store_settings').update(s).eq('id', 1)));
