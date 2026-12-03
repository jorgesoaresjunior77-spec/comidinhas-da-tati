import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { EmptyState } from '../../components/EmptyState';
import { LoadError, Loading } from '../../components/LoadError';
import { listOrders, type OrderFilter } from '../../features/admin/adminApi';
import { localISODate } from '../../features/admin/adminLogic';
import { formatDay } from '../../features/checkout/checkoutLogic';
import { formatBRL } from '../../lib/money';
import { useAsync } from '../../lib/useAsync';
import { useOnOrdersChanged } from '../../features/admin/useOrderAlerts';
import { ORDER_STATUSES, ORDER_STATUS_LABEL, PAYMENT_STATUS_LABEL, type OrderStatus } from '../../types/domain';

type View = 'abertos' | 'hoje' | 'pix' | 'historico';

const VIEWS: { id: View; label: string }[] = [
  { id: 'abertos', label: 'Em andamento' },
  { id: 'hoje', label: 'Retirada hoje' },
  { id: 'pix', label: 'Pix a conferir' },
  { id: 'historico', label: 'Histórico' },
];

export function AdminOrdersPage() {
  const [params, setParams] = useSearchParams();
  const view = (params.get('ver') as View | null) ?? 'abertos';
  const statusFilter = (params.get('status') as OrderStatus | null) ?? undefined;
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');

  const filter: OrderFilter =
    view === 'hoje'
      ? { kind: 'date', date: localISODate() }
      : view === 'pix'
        ? { kind: 'payment' }
        : view === 'historico'
          ? { kind: 'history', status: statusFilter }
          : { kind: 'open' };

  const orders = useAsync(() => listOrders(filter, query), [view, statusFilter, query]);

  // Atualiza sozinho a cada minuto para novos pedidos aparecerem.
  const { reload } = orders;
  useEffect(() => {
    const t = window.setInterval(reload, 60_000);
    return () => window.clearInterval(t);
  }, [reload]);
  useOnOrdersChanged(reload);

  const setView = (v: View) => setParams(v === 'abertos' ? {} : { ver: v });

  return (
    <>
      <div className="admin-head">
        <h1>Pedidos</h1>
        <button type="button" className="btn btn-secondary btn-small" onClick={reload}>
          Atualizar
        </button>
      </div>

      <nav className="chips" aria-label="Filtro de pedidos">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            type="button"
            className="chip"
            aria-pressed={view === v.id}
            onClick={() => setView(v.id)}
          >
            {v.label}
          </button>
        ))}
      </nav>

      <form
        className="admin-search"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          setQuery(search);
        }}
      >
        <label className="sr-only" htmlFor="busca-pedido">
          Buscar por código, nome ou telefone
        </label>
        <input
          id="busca-pedido"
          type="search"
          placeholder="Código, nome ou telefone"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {view === 'historico' && (
          <select
            aria-label="Status"
            value={statusFilter ?? ''}
            onChange={(e) => setParams(e.target.value ? { ver: 'historico', status: e.target.value } : { ver: 'historico' })}
          >
            <option value="">Todos os status</option>
            {ORDER_STATUSES.map((s) => (
              <option key={s} value={s}>
                {ORDER_STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        )}
        <button type="submit" className="btn btn-small">
          Buscar
        </button>
      </form>

      {orders.status === 'loading' && <Loading label="Carregando pedidos…" />}
      {orders.status === 'error' && <LoadError onRetry={reload} what="os pedidos" />}
      {orders.status === 'success' &&
        (orders.data.length === 0 ? (
          <EmptyState icon="📭" title="Nenhum pedido aqui" />
        ) : (
          <ul className="order-list">
            {orders.data.map((o) => (
              <li key={o.id}>
                <Link to={`/admin/pedidos/${o.id}`} className={`order-row status-${o.status}`}>
                  <div className="order-row-main">
                    <strong>{o.code}</strong> · {o.customer_name}
                    <div className="order-row-sub">
                      Retirada {formatDay(o.pickup_date)} às {o.pickup_start.slice(0, 5)} ·{' '}
                      {o.order_items.reduce((n, i) => n + i.quantity, 0)} itens
                    </div>
                  </div>
                  <div className="order-row-side">
                    <span className="price">{formatBRL(o.total_cents)}</span>
                    <span className={`badge badge-${o.status}`}>{ORDER_STATUS_LABEL[o.status]}</span>
                    <span className={`badge badge-pay-${o.payment_status}`}>{PAYMENT_STATUS_LABEL[o.payment_status]}</span>
                    {o.payment_receipt_path && <span className="badge">Comprovante anexado</span>}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        ))}
      {orders.status === 'success' && orders.data.length === 100 && (
        <p className="form-hint">Mostrando os 100 primeiros. Use a busca para encontrar pedidos mais antigos.</p>
      )}
    </>
  );
}
