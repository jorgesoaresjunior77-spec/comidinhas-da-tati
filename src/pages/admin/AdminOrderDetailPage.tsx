import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { EmptyState } from '../../components/EmptyState';
import { WhatsAppIcon } from '../../components/LineIcon';
import { LoadError, Loading } from '../../components/LoadError';
import { getOrder, receiptUrl, setOrderStatus, setPaymentStatus, type AdminOrder } from '../../features/admin/adminApi';
import { adminErrorMessage, orderActions, paymentActions } from '../../features/admin/adminLogic';
import { formatDayLong, formatPhone } from '../../features/checkout/checkoutLogic';
import { formatBRL } from '../../lib/money';
import { useAsync } from '../../lib/useAsync';
import { ORDER_STATUS_LABEL, PAYMENT_METHOD_LABEL, PAYMENT_STATUS_LABEL } from '../../types/domain';

const dateTime = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export function AdminOrderDetailPage() {
  const { orderId = '' } = useParams();
  const res = useAsync(() => getOrder(orderId), [orderId]);
  if (res.status === 'loading') return <Loading />;
  if (res.status === 'error') return <LoadError onRetry={res.reload} what="o pedido" />;
  if (!res.data) {
    return (
      <EmptyState icon="🔎" title="Pedido não encontrado" level={1}>
        <Link to="/admin/pedidos">Voltar aos pedidos</Link>
      </EmptyState>
    );
  }
  return <OrderDetail order={res.data} reload={res.reload} />;
}

function OrderDetail({ order, reload }: { order: AdminOrder; reload: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const act = async (fn: () => Promise<void>, confirmText?: string) => {
    if (busy || (confirmText && !window.confirm(confirmText))) return;
    setBusy(true);
    setError(null);
    try {
      await fn();
      reload();
    } catch (err) {
      setError(adminErrorMessage(err));
      setBusy(false);
    }
  };

  const phone = order.customer_phone;
  const waNumber = phone.length <= 11 ? `55${phone}` : phone;

  return (
    <>
      <Link to="/admin/pedidos" className="small-link">
        ← Pedidos
      </Link>
      <div className="admin-head">
        <h1>Pedido {order.code}</h1>
        <span className={`badge badge-${order.status}`}>{ORDER_STATUS_LABEL[order.status]}</span>
      </div>

      {error && (
        <p className="notice notice-error" role="alert">
          {error}
        </p>
      )}

      <div className="admin-two-col">
        <section className="card admin-section" aria-labelledby="andamento">
          <h2 id="andamento">Andamento</h2>
          <dl className="status-list">
            <div>
              <dt>Retirada</dt>
              <dd>
                {formatDayLong(order.pickup_date)}
                <small>
                  das {order.pickup_start.slice(0, 5)} às {order.pickup_end.slice(0, 5)}
                </small>
              </dd>
            </div>
            <div>
              <dt>Recebido em</dt>
              <dd>{dateTime(order.created_at)}</dd>
            </div>
          </dl>
          <div className="action-row">
            {orderActions(order.status).map((a) => (
              <button
                key={a.to}
                type="button"
                className={`btn btn-small${a.danger ? ' btn-danger' : ''}`}
                disabled={busy}
                onClick={() =>
                  act(
                    () => setOrderStatus(order.id, a.to),
                    a.to === 'cancelled'
                      ? `Cancelar o pedido ${order.code}? O estoque reservado volta para o cardápio. Isso não pode ser desfeito.`
                      : undefined,
                  )
                }
              >
                {a.label}
              </button>
            ))}
          </div>
          {order.cancelled_at && <p className="form-hint">Cancelado em {dateTime(order.cancelled_at)}.</p>}
        </section>

        <section className="card admin-section" aria-labelledby="pagamento-admin">
          <h2 id="pagamento-admin">Pagamento</h2>
          <dl className="status-list">
            <div>
              <dt>Forma</dt>
              <dd>{PAYMENT_METHOD_LABEL[order.payment_method]}</dd>
            </div>
            <div>
              <dt>Situação</dt>
              <dd>
                {PAYMENT_STATUS_LABEL[order.payment_status]}
                {order.customer_reported_paid_at && (
                  <small>Cliente avisou que pagou em {dateTime(order.customer_reported_paid_at)}</small>
                )}
                {order.payment_confirmed_at && <small>Confirmado em {dateTime(order.payment_confirmed_at)}</small>}
              </dd>
            </div>
          </dl>
          {order.payment_receipt_path && <ReceiptView path={order.payment_receipt_path} at={order.payment_receipt_at} />}
          {order.payment_method === 'pix_key' && order.payment_status !== 'confirmed' && (
            <p className="form-hint">
              Confira no extrato do banco um Pix de <strong>{formatBRL(order.total_cents)}</strong> antes de confirmar.
            </p>
          )}
          {order.status !== 'cancelled' && (
            <div className="action-row">
              {paymentActions(order.payment_method, order.payment_status).map((a) => (
                <button
                  key={a.to}
                  type="button"
                  className={`btn btn-small${a.danger ? ' btn-danger-outline' : ''}`}
                  disabled={busy}
                  onClick={() =>
                    act(
                      () => setPaymentStatus(order.id, a.to),
                      a.to === 'confirmed' ? `Confirmar o pagamento de ${formatBRL(order.total_cents)}?` : undefined,
                    )
                  }
                >
                  {a.label}
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="card admin-section" aria-labelledby="cliente">
        <h2 id="cliente">Cliente</h2>
        <p>
          <strong>{order.customer_name}</strong>
          <br />
          <a href={`tel:+${waNumber}`}>{formatPhone(phone)}</a> ·{' '}
          <a href={`https://wa.me/${waNumber}`} target="_blank" rel="noopener noreferrer" className="wa-link">
            <WhatsAppIcon size={18} /> Abrir no WhatsApp
          </a>
        </p>
        {order.customer_address && (
          <p>
            <strong>Endereço:</strong> {order.customer_address}
          </p>
        )}
        {order.customer_notes && (
          <p className="notice">
            <strong>Observações:</strong> {order.customer_notes}
          </p>
        )}
      </section>

      <section className="card admin-section" aria-labelledby="itens-admin">
        <h2 id="itens-admin">Itens</h2>
        <ul className="summary-list">
          {order.order_items.map((i) => (
            <li key={i.id}>
              <span>
                {i.quantity}× {i.product_name} <small className="muted">({formatBRL(i.unit_price_cents)} cada)</small>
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
    </>
  );
}

/** Comprovante enviado pelo cliente (bucket privado, link temporário). */
function ReceiptView({ path, at }: { path: string; at: string | null }) {
  const url = useAsync(() => receiptUrl(path), [path]);
  return (
    <div className="receipt-view">
      <h3 className="h-small">Comprovante enviado pelo cliente{at ? ` · ${dateTime(at)}` : ''}</h3>
      {url.status === 'loading' && <p role="status">Carregando comprovante…</p>}
      {url.status === 'error' && <LoadError onRetry={url.reload} what="o comprovante" />}
      {url.status === 'success' && (
        <a href={url.data} target="_blank" rel="noopener noreferrer" title="Abrir em tamanho real">
          <img src={url.data} alt="Comprovante do Pix enviado pelo cliente" className="receipt-image" />
        </a>
      )}
      <p className="form-hint">O comprovante ajuda, mas confira o valor no extrato antes de confirmar.</p>
    </div>
  );
}
