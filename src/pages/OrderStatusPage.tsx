import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { EmptyState } from '../components/EmptyState';
import { LoadError, Loading } from '../components/LoadError';
import { fetchOrder } from '../features/checkout/checkoutApi';
import { formatDayLong } from '../features/checkout/checkoutLogic';
import { loadMyOrders } from '../features/orders/myOrders';
import { PixPaymentBox } from '../features/orders/PixPaymentBox';
import { formatBRL } from '../lib/money';
import { useAsync } from '../lib/useAsync';
import { ORDER_STATUS_LABEL, PAYMENT_METHOD_LABEL, PAYMENT_STATUS_LABEL } from '../types/domain';

/**
 * Acompanhamento do pedido. Só abre com código + token (o link recebido ao
 * enviar o pedido, também guardado neste aparelho).
 */
export function OrderStatusPage() {
  const { orderCode = '' } = useParams();
  const [params] = useSearchParams();
  const location = useLocation();
  const justCreated = (location.state as { justCreated?: boolean } | null)?.justCreated === true;
  const token = params.get('t') ?? loadMyOrders().find((o) => o.code === orderCode)?.token ?? '';
  const res = useAsync(() => fetchOrder(orderCode, token), [orderCode, token]);

  if (res.status === 'loading') return <Loading label="Carregando pedido…" />;
  if (res.status === 'error') return <LoadError onRetry={res.reload} what="o pedido" />;
  const order = res.data;
  if (!order) {
    return (
      <EmptyState icon="🔒" title="Pedido não encontrado" level={1}>
        <p>Abra o pedido pelo link recebido ao finalizar a compra, neste mesmo aparelho.</p>
        <Link to="/cardapio" className="btn btn-secondary">
          Ver cardápio
        </Link>
      </EmptyState>
    );
  }

  const cancelled = order.status === 'cancelled';

  return (
    <>
      {justCreated && (
        <div className="notice notice-success" role="status">
          <strong>Pedido enviado!</strong> Guarde o código <strong>{order.code}</strong>. Esta página mostra o andamento
          do pedido.
        </div>
      )}
      <h1>Pedido {order.code}</h1>

      <section className="card status-card" aria-labelledby="status">
        <h2 id="status" className="sr-only">
          Situação
        </h2>
        <dl className="status-list">
          <div>
            <dt>Pedido</dt>
            <dd className={cancelled ? 'text-danger' : undefined}>{ORDER_STATUS_LABEL[order.status]}</dd>
          </div>
          <div>
            <dt>Pagamento</dt>
            <dd>
              {PAYMENT_STATUS_LABEL[order.payment_status]}
              <small>{PAYMENT_METHOD_LABEL[order.payment_method]}</small>
            </dd>
          </div>
          <div>
            <dt>Retirada</dt>
            <dd>
              {formatDayLong(order.pickup_date)}
              <small>
                das {order.pickup_start.slice(0, 5)} às {order.pickup_end.slice(0, 5)}
              </small>
            </dd>
          </div>
        </dl>
        <button type="button" className="btn btn-secondary btn-small" onClick={res.reload}>
          Atualizar situação
        </button>
      </section>

      <div style={{ marginTop: 16 }}>
        <PixPaymentBox order={order} token={token} onChanged={res.reload} />
      </div>

      <section className="card" aria-labelledby="itens" style={{ marginTop: 16 }}>
        <h2 id="itens">Itens</h2>
        <ul className="summary-list">
          {order.items.map((i, idx) => (
            <li key={idx}>
              <span>
                {i.quantity}× {i.product_name}
                {i.notes && <small className="line-note">Obs.: {i.notes}</small>}
              </span>
              <span>{formatBRL(i.line_total_cents)}</span>
            </li>
          ))}
        </ul>
        <div className="summary-row total">
          <span>Total</span>
          <span>{formatBRL(order.total_cents)}</span>
        </div>
      </section>

      <p className="form-hint">
        Para acompanhar depois, guarde o link desta página. Ele dá acesso a este pedido, então não compartilhe.
      </p>
    </>
  );
}
