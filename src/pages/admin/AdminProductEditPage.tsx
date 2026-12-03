import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { EmptyState } from '../../components/EmptyState';
import { LoadError, Loading } from '../../components/LoadError';
import {
  createProduct,
  deleteProduct,
  deleteProductImage,
  getProduct,
  imageUrl,
  listCategories,
  listStockMovements,
  makeCover,
  setStock,
  updateProduct,
  uploadProductImages,
  type AdminCategory,
  type AdminProduct,
  type ProductInput,
} from '../../features/admin/adminApi';
import { adminErrorMessage, parseTags, parseDiscount } from '../../features/admin/adminLogic';
import { discountedPrice } from '../../features/catalog/catalogLogic';
import { centsToInput, formatBRL, parseBRL } from '../../lib/money';
import { useAsync } from '../../lib/useAsync';

async function load(id: string | undefined) {
  const [categories, product] = await Promise.all([listCategories(), id ? getProduct(id) : Promise.resolve(null)]);
  return { categories, product };
}

export function AdminProductEditPage() {
  const { productId } = useParams();
  const isNew = productId === undefined;
  const res = useAsync(() => load(productId), [productId]);

  if (res.status === 'loading') return <Loading />;
  if (res.status === 'error') return <LoadError onRetry={res.reload} what="o produto" />;
  const { categories, product } = res.data;
  if (!isNew && !product) {
    return (
      <EmptyState icon="🔎" title="Produto não encontrado" level={1}>
        <Link to="/admin/cardapio">Voltar ao cardápio</Link>
      </EmptyState>
    );
  }
  if (categories.length === 0) {
    return (
      <EmptyState icon="📂" title="Crie uma categoria primeiro" level={1}>
        <Link to="/admin/cardapio" className="btn">
          Ir para o cardápio
        </Link>
      </EmptyState>
    );
  }
  return (
    <>
      <Link to="/admin/cardapio" className="small-link">
        ← Cardápio
      </Link>
      <h1>{product ? product.name : 'Novo produto'}</h1>
      <ProductForm key={product?.id ?? 'novo'} categories={categories} product={product} onSaved={res.reload} />
      {product && (
        <>
          <StockPanel product={product} onChanged={res.reload} />
          <PhotosPanel product={product} onChanged={res.reload} />
          <DangerZone product={product} />
        </>
      )}
    </>
  );
}

function ProductForm({
  categories,
  product,
  onSaved,
}: {
  categories: AdminCategory[];
  product: AdminProduct | null;
  onSaved: () => void;
}) {
  const navigate = useNavigate();
  const [name, setName] = useState(product?.name ?? '');
  const [categoryId, setCategoryId] = useState(product?.category_id ?? categories[0]!.id);
  const [price, setPrice] = useState(product ? centsToInput(product.price_cents) : '');
  const [description, setDescription] = useState(product?.description ?? '');
  const [ingredients, setIngredients] = useState(product?.ingredients ?? '');
  const [tagsText, setTagsText] = useState((product?.tags ?? []).join(', '));
  const [discount, setDiscount] = useState(product?.discount_percent ? String(product.discount_percent) : '');
  const [trackStock, setTrackStock] = useState(product?.track_stock ?? true);
  const [initialStock, setInitialStock] = useState('0');
  const [isActive, setIsActive] = useState(product?.is_active ?? false);
  const [sortOrder, setSortOrder] = useState(String(product?.sort_order ?? 0));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const errs: Record<string, string> = {};
    const priceCents = parseBRL(price);
    if (!name.trim()) errs.name = 'Informe o nome.';
    if (priceCents === null) errs.price = 'Use o formato 12,50.';
    const stock = Number(initialStock);
    if (!product && trackStock && (!Number.isInteger(stock) || stock < 0)) errs.stock = 'Número inteiro, 0 ou mais.';
    const order = Number(sortOrder);
    if (!Number.isInteger(order)) errs.sort = 'Número inteiro.';
    const parsedTags = parseTags(tagsText);
    if ('error' in parsedTags) errs.tags = parsedTags.error;
    const parsedDiscount = parseDiscount(discount);
    if ('error' in parsedDiscount) errs.discount = parsedDiscount.error;
    setErrors(errs);
    if (Object.keys(errs).length) return;

    const input: ProductInput = {
      name: name.trim(),
      category_id: categoryId,
      price_cents: priceCents!,
      description: description.trim(),
      ingredients: ingredients.trim(),
      tags: 'tags' in parsedTags ? parsedTags.tags : [],
      discount_percent: 'percent' in parsedDiscount ? parsedDiscount.percent : null,
      track_stock: trackStock,
      is_active: isActive,
      sort_order: order,
    };
    setBusy(true);
    setStatus(null);
    try {
      if (product) {
        await updateProduct(product.id, input);
        setStatus({ kind: 'ok', text: 'Alterações salvas.' });
        onSaved();
      } else {
        const created = await createProduct(input, trackStock ? stock : 0);
        navigate(`/admin/cardapio/${created.id}`, { replace: true });
      }
    } catch (err) {
      setStatus({ kind: 'error', text: adminErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="card admin-section" onSubmit={onSubmit} noValidate>
      <h2>Dados do produto</h2>
      <label className="field">
        <span>Nome</span>
        <input value={name} maxLength={80} aria-invalid={errors.name ? true : undefined} onChange={(e) => setName(e.target.value)} />
        {errors.name && <small className="field-error">{errors.name}</small>}
      </label>
      <div className="field-row">
        <label className="field">
          <span>Categoria</span>
          <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Preço (R$)</span>
          <input
            inputMode="decimal"
            placeholder="0,00"
            value={price}
            aria-invalid={errors.price ? true : undefined}
            onChange={(e) => setPrice(e.target.value)}
          />
          {errors.price && <small className="field-error">{errors.price}</small>}
        </label>
      </div>
      <DiscountField
        value={discount}
        onChange={setDiscount}
        error={errors.discount}
        price={parseBRL(price)}
        category={categories.find((c) => c.id === categoryId)}
      />
      <label className="field">
        <span>Descrição</span>
        <textarea rows={3} maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} />
      </label>
      <label className="field">
        <span>Ingredientes</span>
        <textarea rows={3} maxLength={2000} value={ingredients} onChange={(e) => setIngredients(e.target.value)} />
      </label>
      <label className="field">
        <span>Palavras-chave do card</span>
        <input
          value={tagsText}
          maxLength={120}
          placeholder="Serve 4, Congelável, Vai ao forno"
          aria-invalid={errors.tags ? true : undefined}
          aria-describedby="tags-hint"
          onChange={(e) => setTagsText(e.target.value)}
        />
        <small id="tags-hint" className="form-hint">
          Até 4, separadas por vírgula. Aparecem no cardápio para ajudar o cliente a escolher.
        </small>
        {errors.tags && <small className="field-error">{errors.tags}</small>}
      </label>
      <div className="field-row">
        <label className="field">
          <span>Ordem no cardápio</span>
          <input type="number" step={1} value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} />
          {errors.sort && <small className="field-error">{errors.sort}</small>}
        </label>
        {!product && trackStock && (
          <label className="field">
            <span>Estoque inicial</span>
            <input type="number" min={0} step={1} value={initialStock} onChange={(e) => setInitialStock(e.target.value)} />
            {errors.stock && <small className="field-error">{errors.stock}</small>}
          </label>
        )}
      </div>
      <label className="check">
        <input type="checkbox" checked={trackStock} onChange={(e) => setTrackStock(e.target.checked)} />
        Controlar estoque (desmarque para itens feitos sob demanda)
      </label>
      <label className="check">
        <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
        Ativo — aparece no cardápio
      </label>
      {status && (
        <p className={`notice ${status.kind === 'ok' ? 'notice-success' : 'notice-error'}`} role="status">
          {status.text}
        </p>
      )}
      <button type="submit" className="btn" disabled={busy}>
        {busy ? 'Salvando…' : product ? 'Salvar alterações' : 'Criar produto'}
      </button>
      {!product && <p className="form-hint">As fotos podem ser enviadas depois de criar o produto.</p>}
    </form>
  );
}

const REASON_LABEL = { order_reserve: 'Pedido', order_cancel_release: 'Cancelamento', manual_adjust: 'Ajuste manual' };

function StockPanel({ product, onChanged }: { product: AdminProduct; onChanged: () => void }) {
  const [value, setValue] = useState(String(product.stock_quantity));
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const moves = useAsync(() => listStockMovements(product.id), [product.id, product.stock_quantity]);

  if (!product.track_stock) {
    return (
      <section className="card admin-section">
        <h2>Estoque</h2>
        <p className="form-hint">Este produto não tem controle de estoque.</p>
      </section>
    );
  }

  const save = async (next: number) => {
    if (!Number.isInteger(next) || next < 0) {
      setMsg({ kind: 'error', text: 'Informe um número inteiro, 0 ou mais.' });
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const ok = await setStock(product.id, product.stock_quantity, next);
      setMsg(
        ok
          ? { kind: 'ok', text: 'Estoque atualizado.' }
          : { kind: 'error', text: 'O estoque mudou (pedido novo?) enquanto a tela estava aberta. Confira e tente de novo.' },
      );
      onChanged();
    } catch (err) {
      setMsg({ kind: 'error', text: adminErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card admin-section" aria-labelledby="estoque-produto">
      <h2 id="estoque-produto">Estoque</h2>
      <p>
        Disponível agora: <strong>{product.stock_quantity}</strong> unidade(s)
      </p>
      <form
        className="inline-form"
        onSubmit={(e) => {
          e.preventDefault();
          void save(Number(value));
        }}
      >
        <label className="sr-only" htmlFor="novo-estoque">
          Novo estoque
        </label>
        <input id="novo-estoque" type="number" min={0} step={1} value={value} onChange={(e) => setValue(e.target.value)} />
        <button type="submit" className="btn btn-small" disabled={busy}>
          Definir estoque
        </button>
      </form>
      {msg && (
        <p className={`notice ${msg.kind === 'ok' ? 'notice-success' : 'notice-error'}`} role="status">
          {msg.text}
        </p>
      )}
      <h3 className="h-small">Últimas movimentações</h3>
      {moves.status === 'success' && moves.data.length === 0 && <p className="form-hint">Nenhuma movimentação.</p>}
      {moves.status === 'success' && moves.data.length > 0 && (
        <ul className="summary-list small-list">
          {moves.data.map((m) => (
            <li key={m.id}>
              <span>
                {REASON_LABEL[m.reason]} ·{' '}
                {new Date(m.created_at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
              </span>
              <span className={m.delta < 0 ? 'text-danger' : undefined}>{m.delta > 0 ? `+${m.delta}` : m.delta}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function PhotosPanel({ product, onChanged }: { product: AdminProduct; onChanged: () => void }) {
  const [alt, setAlt] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const images = [...product.product_images].sort((a, b) => a.sort_order - b.sort_order);

  const act = async (fn: () => Promise<void>) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      onChanged();
    } catch (err) {
      setMsg((err as Error).message === 'NOT_IMAGE' ? 'Escolha um arquivo de imagem.' : adminErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card admin-section" aria-labelledby="fotos-produto">
      <h2 id="fotos-produto">Fotos</h2>
      {images.length === 0 && <p className="form-hint">Sem fotos. O cardápio mostra um espaço “Sem foto”.</p>}
      <ul className="photo-grid">
        {images.map((img, i) => (
          <li key={img.id}>
            <img src={imageUrl(img.storage_path)} alt={img.alt_text || product.name} loading="lazy" />
            {i === 0 && <span className="badge badge-confirmed photo-cover">Capa</span>}
            <div className="photo-actions">
              {i > 0 && (
                <button type="button" disabled={busy} onClick={() => void act(() => makeCover(product, img))}>
                  Tornar capa
                </button>
              )}
              <button
                type="button"
                className="danger"
                disabled={busy}
                onClick={() => {
                  if (window.confirm('Remover esta foto?')) void act(() => deleteProductImage(img));
                }}
              >
                Remover
              </button>
            </div>
          </li>
        ))}
      </ul>
      <label className="field">
        <span>Descrição da foto (para leitores de tela, opcional)</span>
        <input value={alt} maxLength={200} placeholder={product.name} onChange={(e) => setAlt(e.target.value)} />
      </label>
      <label className={`btn btn-secondary${busy ? ' is-disabled' : ''}`}>
        {busy ? 'Enviando…' : 'Enviar fotos'}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          className="sr-only"
          disabled={busy}
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = '';
            if (files.length === 0) return;
            void act(async () => {
              await uploadProductImages(product, files, alt);
              setAlt('');
            });
          }}
        />
      </label>
      <p className="form-hint">JPEG, PNG ou WebP. Fotos grandes são reduzidas automaticamente antes do envio.</p>
      {msg && (
        <p className="notice notice-error" role="alert">
          {msg}
        </p>
      )}
    </section>
  );
}

function DangerZone({ product }: { product: AdminProduct }) {
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  return (
    <section className="card admin-section danger-zone">
      <h2>Remover produto</h2>
      <p className="form-hint">
        Para tirar do cardápio sem perder o histórico, prefira desmarcar “Ativo”. Remover apaga o produto, as fotos e o
        histórico de estoque; pedidos antigos continuam com nome e preço registrados.
      </p>
      <button
        type="button"
        className="btn btn-small btn-danger"
        onClick={async () => {
          if (!window.confirm(`Remover "${product.name}" definitivamente? Isso não pode ser desfeito.`)) return;
          try {
            await deleteProduct(product);
            navigate('/admin/cardapio', { replace: true });
          } catch (err) {
            setError(adminErrorMessage(err));
          }
        }}
      >
        Remover produto
      </button>
      {error && (
        <p className="notice notice-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

function DiscountField({
  value,
  onChange,
  error,
  price,
  category,
}: {
  value: string;
  onChange: (v: string) => void;
  error?: string;
  price: number | null;
  category?: AdminCategory;
}) {
  const parsed = parseDiscount(value);
  const own = 'percent' in parsed ? parsed.percent : null;
  const catPct = category?.discount_percent ?? null;
  const pct = own ?? catPct;
  return (
    <label className="field">
      <span>Desconto (%)</span>
      <input
        inputMode="numeric"
        placeholder={catPct ? `${catPct} (da categoria)` : 'Sem desconto'}
        value={value}
        maxLength={3}
        aria-invalid={error ? true : undefined}
        aria-describedby="discount-hint"
        onChange={(e) => onChange(e.target.value)}
      />
      <small id="discount-hint" className="form-hint">
        Vazio = sem desconto próprio{catPct ? ` (vale o da categoria, ${catPct}%)` : ''}. Com desconto, o produto aparece
        sozinho em “Promoções”.
        {pct && price !== null ? ` O cliente paga ${formatBRL(discountedPrice(price, pct))} em vez de ${formatBRL(price)}.` : ''}
      </small>
      {error && <small className="field-error">{error}</small>}
    </label>
  );
}
