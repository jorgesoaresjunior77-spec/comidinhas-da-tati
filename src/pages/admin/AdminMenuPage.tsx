import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { LoadError, Loading } from '../../components/LoadError';
import {
  createCategory,
  deleteCategory,
  listCategories,
  listProducts,
  updateCategory,
  type AdminCategory,
} from '../../features/admin/adminApi';
import { adminErrorMessage, parseDiscount } from '../../features/admin/adminLogic';
import { formatBRL } from '../../lib/money';
import { useAsync } from '../../lib/useAsync';

const load = () => Promise.all([listCategories(), listProducts()]);

export function AdminMenuPage() {
  const res = useAsync(load, []);
  const [newCat, setNewCat] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (res.status === 'loading') return <Loading />;
  if (res.status === 'error') return <LoadError onRetry={res.reload} what="o cardápio" />;
  const [categories, products] = res.data;

  const act = async (fn: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await fn();
      res.reload();
    } catch (err) {
      setError(adminErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const onAddCategory = (e: FormEvent) => {
    e.preventDefault();
    const name = newCat.trim();
    if (!name) return;
    const sort_order = Math.max(-1, ...categories.map((c) => c.sort_order)) + 1;
    void act(async () => {
      await createCategory({ name, sort_order, is_visible: true });
      setNewCat('');
    });
  };

  const move = (cat: AdminCategory, dir: -1 | 1) => {
    const idx = categories.findIndex((c) => c.id === cat.id);
    const other = categories[idx + dir];
    if (!other) return;
    void act(async () => {
      // Reescreve a ordem de todas para evitar empates.
      const reordered = [...categories];
      reordered[idx] = other;
      reordered[idx + dir] = cat;
      await Promise.all(reordered.map((c, i) => (c.sort_order === i ? null : updateCategory(c.id, { sort_order: i }))));
    });
  };

  return (
    <>
      <div className="admin-head">
        <h1>Cardápio</h1>
        <Link to="/admin/cardapio/novo" className={`btn btn-small${categories.length === 0 ? ' is-disabled' : ''}`}>
          Novo produto
        </Link>
      </div>
      {error && (
        <p className="notice notice-error" role="alert">
          {error}
        </p>
      )}

      <section className="card admin-section" aria-labelledby="categorias-admin">
        <h2 id="categorias-admin">Categorias</h2>
        {categories.length === 0 && <p className="form-hint">Crie ao menos uma categoria antes dos produtos.</p>}
        <ul className="admin-list">
          {categories.map((c, i) => {
            const count = products.filter((p) => p.category_id === c.id).length;
            return (
              <li key={c.id}>
                <div className="admin-list-main">
                  <strong>{c.name}</strong>
                  <small>
                    {count} produto(s){c.discount_percent ? ` · ${c.discount_percent}% de desconto` : ''}
                    {c.is_visible ? '' : ' · oculta do cardápio'}
                  </small>
                </div>
                <div className="admin-list-actions">
                  <button type="button" aria-label={`Subir ${c.name}`} disabled={busy || i === 0} onClick={() => move(c, -1)}>
                    ↑
                  </button>
                  <button
                    type="button"
                    aria-label={`Descer ${c.name}`}
                    disabled={busy || i === categories.length - 1}
                    onClick={() => move(c, 1)}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      const name = window.prompt('Novo nome da categoria', c.name)?.trim();
                      if (name && name !== c.name) void act(() => updateCategory(c.id, { name }));
                    }}
                  >
                    Renomear
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      const raw = window.prompt(
                        `Desconto (%) para todos os produtos de "${c.name}". Deixe vazio para tirar o desconto.`,
                        c.discount_percent ? String(c.discount_percent) : '',
                      );
                      if (raw === null) return;
                      const parsed = parseDiscount(raw);
                      if ('error' in parsed) return window.alert(parsed.error);
                      if (parsed.percent !== (c.discount_percent ?? null))
                        void act(() => updateCategory(c.id, { discount_percent: parsed.percent }));
                    }}
                  >
                    Desconto
                  </button>
                  <button type="button" disabled={busy} onClick={() => void act(() => updateCategory(c.id, { is_visible: !c.is_visible }))}>
                    {c.is_visible ? 'Ocultar' : 'Mostrar'}
                  </button>
                  <button
                    type="button"
                    className="danger"
                    disabled={busy || count > 0}
                    title={count > 0 ? 'Mova ou remova os produtos antes' : undefined}
                    onClick={() => {
                      if (window.confirm(`Remover a categoria "${c.name}"?`)) void act(() => deleteCategory(c.id));
                    }}
                  >
                    Remover
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
        <form className="inline-form" onSubmit={onAddCategory}>
          <label className="sr-only" htmlFor="nova-categoria">
            Nome da nova categoria
          </label>
          <input
            id="nova-categoria"
            placeholder="Nova categoria"
            maxLength={60}
            value={newCat}
            onChange={(e) => setNewCat(e.target.value)}
          />
          <button type="submit" className="btn btn-small" disabled={busy || !newCat.trim()}>
            Adicionar
          </button>
        </form>
      </section>

      <section className="card admin-section" aria-labelledby="produtos-admin">
        <h2 id="produtos-admin">Produtos</h2>
        {products.length === 0 && <p className="form-hint">Nenhum produto cadastrado.</p>}
        {categories.map((c) => {
          const list = products.filter((p) => p.category_id === c.id);
          if (list.length === 0) return null;
          return (
            <div key={c.id} className="admin-group">
              <h3>{c.name}</h3>
              <ul className="admin-list">
                {list.map((p) => (
                  <li key={p.id}>
                    <Link to={`/admin/cardapio/${p.id}`} className="admin-list-main">
                      <strong>{p.name}</strong>
                      <small>
                        {formatBRL(p.price_cents)}
                        {(p.discount_percent ?? c.discount_percent) ? ` (-${p.discount_percent ?? c.discount_percent}%)` : ''} ·{' '}
                        {p.track_stock ? (p.stock_quantity === 0 ? 'esgotado' : `${p.stock_quantity} em estoque`) : 'sem controle de estoque'}{' '}
                        · {p.product_images.length} foto(s)
                      </small>
                    </Link>
                    <span className={`badge ${p.is_active ? 'badge-confirmed' : 'badge-muted'}`}>
                      {p.is_active ? 'Ativo' : 'Inativo'}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </section>
    </>
  );
}
