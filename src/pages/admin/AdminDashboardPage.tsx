import { Link } from 'react-router-dom';
import { LoadError, Loading } from '../../components/LoadError';
import { fetchDashboard, getSettings, listCategories, listProducts, listWindows } from '../../features/admin/adminApi';
import { localISODate } from '../../features/admin/adminLogic';
import { useAsync } from '../../lib/useAsync';
import { useOnOrdersChanged } from '../../features/admin/useOrderAlerts';

async function load() {
  const [dash, cats, prods, windows, settings] = await Promise.all([
    fetchDashboard(localISODate()),
    listCategories(),
    listProducts(),
    listWindows(),
    getSettings(),
  ]);
  return {
    dash,
    setup: [
      { done: cats.length > 0, label: 'Cadastrar categorias', to: '/admin/cardapio' },
      { done: prods.some((p) => p.is_active), label: 'Cadastrar e ativar produtos', to: '/admin/cardapio' },
      { done: prods.some((p) => p.product_images.length > 0), label: 'Enviar fotos dos produtos', to: '/admin/cardapio' },
      { done: windows.length > 0, label: 'Definir horários de retirada', to: '/admin/agenda' },
      { done: Boolean(settings.pix_key), label: 'Cadastrar a chave Pix (opcional)', to: '/admin/pix' },
    ],
  };
}

export function AdminDashboardPage() {
  const res = useAsync(load, []);
  useOnOrdersChanged(res.reload);
  if (res.status === 'loading') return <Loading />;
  if (res.status === 'error') return <LoadError onRetry={res.reload} what="o painel" />;
  const { dash, setup } = res.data;
  const pending = setup.filter((s) => !s.done);

  return (
    <>
      <h1>Painel</h1>
      <nav className="admin-shortcuts" aria-label="Atalhos">
        <Link to="/admin/cardapio/novo" className="admin-shortcut is-main">
          <span aria-hidden="true">＋</span>
          Cadastrar produto
        </Link>
        <Link to="/admin/cardapio" className="admin-shortcut">
          <span aria-hidden="true">🍽️</span>
          Produtos, preços e descontos
        </Link>
        <Link to="/admin/pedidos" className="admin-shortcut">
          <span aria-hidden="true">🧾</span>
          Pedidos
        </Link>
        <Link to="/admin/imagens" className="admin-shortcut">
          <span aria-hidden="true">🖼️</span>
          Imagens e banners
        </Link>
        <Link to="/admin/eventos" className="admin-shortcut">
          <span aria-hidden="true">🎉</span>
          Espaço para eventos
        </Link>
        <Link to="/admin/agenda" className="admin-shortcut">
          <span aria-hidden="true">🕒</span>
          Horários de retirada
        </Link>
        <Link to="/admin/pix" className="admin-shortcut">
          <span aria-hidden="true">💠</span>
          Chave Pix
        </Link>
      </nav>
      <div className="stat-grid">
        <Link to="/admin/pedidos?ver=hoje" className="stat">
          <span className="stat-value">{dash.today}</span>
          <span className="stat-label">retiradas hoje</span>
        </Link>
        <Link to="/admin/pedidos" className={`stat${dash.awaiting ? ' stat-alert' : ''}`}>
          <span className="stat-value">{dash.awaiting}</span>
          <span className="stat-label">aguardando confirmação</span>
        </Link>
        <Link to="/admin/pedidos?ver=pix" className={`stat${dash.paymentsToCheck ? ' stat-alert' : ''}`}>
          <span className="stat-value">{dash.paymentsToCheck}</span>
          <span className="stat-label">Pix para conferir</span>
        </Link>
      </div>

      {pending.length > 0 && (
        <section className="card admin-section" aria-labelledby="primeiros-passos">
          <h2 id="primeiros-passos">Primeiros passos</h2>
          <ul className="checklist">
            {setup.map((s) => (
              <li key={s.label} className={s.done ? 'done' : undefined}>
                <span aria-hidden="true">{s.done ? '✓' : '○'}</span>
                {s.done ? s.label : <Link to={s.to}>{s.label}</Link>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card admin-section" aria-labelledby="estoque-baixo">
        <h2 id="estoque-baixo">Estoque baixo</h2>
        {dash.lowStock.length === 0 ? (
          <p className="form-hint">Nenhum produto ativo com 5 unidades ou menos.</p>
        ) : (
          <ul className="summary-list">
            {dash.lowStock.map((p) => (
              <li key={p.id}>
                <Link to={`/admin/cardapio/${p.id}`}>{p.name}</Link>
                <span className={p.stock_quantity === 0 ? 'text-danger' : undefined}>
                  {p.stock_quantity === 0 ? 'Esgotado' : `${p.stock_quantity} un.`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
