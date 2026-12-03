import { useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { EmptyState } from '../components/EmptyState';
import { LoadError, Loading } from '../components/LoadError';
import { SetupNotice } from '../components/SetupNotice';
import { useCart } from '../features/cart/CartContext';
import { lineTotal } from '../features/cart/cartLogic';
import { createOrder, fetchCheckoutInfo, fetchSlots } from '../features/checkout/checkoutApi';
import {
  formatDay,
  formatPhone,
  groupSlots,
  mapOrderError,
  shouldKeepIdempotencyKey,
  toOrderItems,
  validateCustomer,
  type CustomerErrors,
  type OrderError,
} from '../features/checkout/checkoutLogic';
import { orderPath, saveMyOrder } from '../features/orders/myOrders';
import { isSupabaseConfigured } from '../lib/supabase';
import { formatBRL } from '../lib/money';
import { useAsync } from '../lib/useAsync';
import type { PaymentMethod } from '../types/domain';

export function CheckoutPage() {
  const { lines, totalCents, dispatch } = useCart();
  const navigate = useNavigate();
  const info = useAsync(fetchCheckoutInfo, []);
  const slots = useAsync(fetchSlots, []);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [day, setDay] = useState<string | null>(null);
  const [start, setStart] = useState<string | null>(null);
  const [payment, setPayment] = useState<PaymentMethod>('pay_at_pickup');
  const [fieldErrors, setFieldErrors] = useState<CustomerErrors>({});
  const [slotError, setSlotError] = useState<string | null>(null);
  const [orderError, setOrderError] = useState<OrderError | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const inFlight = useRef(false);
  // Mesma chave em reenvios do mesmo pedido: o banco devolve o pedido já criado.
  const idempotencyKey = useRef(crypto.randomUUID());

  if (!isSupabaseConfigured) {
    return (
      <>
        <SetupNotice />
        <EmptyState icon="🕒" title="Pedidos indisponíveis" level={1}>
          <p>O envio de pedidos será liberado quando o sistema estiver conectado.</p>
        </EmptyState>
      </>
    );
  }

  if (lines.length === 0) {
    return (
      <EmptyState icon="🛒" title="Seu carrinho está vazio" level={1}>
        <Link to="/cardapio" className="btn">
          Ver cardápio
        </Link>
      </EmptyState>
    );
  }

  if (info.status === 'loading' || slots.status === 'loading') return <Loading label="Carregando horários…" />;
  if (info.status === 'error') return <LoadError onRetry={info.reload} what="as opções de pedido" />;
  if (slots.status === 'error') return <LoadError onRetry={slots.reload} what="os horários de retirada" />;

  const days = groupSlots(slots.data);
  const selectedDay = days.find((d) => d.date === day) ?? days[0];
  const pixAvailable = Boolean(info.data.pix_key);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (inFlight.current) return;
    setOrderError(null);

    const errs = validateCustomer({ name, phone, notes });
    setFieldErrors(errs);
    const slotMissing = !selectedDay || !start;
    setSlotError(slotMissing ? 'Escolha um horário de retirada.' : null);
    if (Object.keys(errs).length > 0 || slotMissing) {
      // Depois do próximo render, leva o foco ao primeiro campo com erro.
      window.setTimeout(() => document.querySelector<HTMLElement>('[aria-invalid="true"], .slot-error')?.focus(), 0);
      return;
    }

    inFlight.current = true;
    setSubmitting(true);
    try {
      const created = await createOrder({
        idempotencyKey: idempotencyKey.current,
        name: name.trim(),
        phone,
        notes: notes.trim(),
        pickupDate: selectedDay.date,
        pickupStart: start,
        paymentMethod: payment,
        items: toOrderItems(lines),
      });
      saveMyOrder({ code: created.code, token: created.access_token, createdAt: new Date().toISOString() });
      dispatch({ type: 'clear' });
      navigate(orderPath(created.code, created.access_token), { replace: true, state: { justCreated: true } });
    } catch (err) {
      const mapped = mapOrderError(err);
      if (!shouldKeepIdempotencyKey(mapped)) idempotencyKey.current = crypto.randomUUID();
      if (mapped.kind === 'slot') {
        setStart(null);
        slots.reload();
      }
      setOrderError(mapped);
      inFlight.current = false;
      setSubmitting(false);
    }
  };

  const problemLine = orderError?.productId ? lines.find((l) => l.productId === orderError.productId) : undefined;

  return (
    <form className="checkout" onSubmit={onSubmit} noValidate>
      <h1>Finalizar pedido</h1>

      <section className="card" aria-labelledby="resumo">
        <h2 id="resumo">Seu pedido</h2>
        <ul className="summary-list">
          {lines.map((l) => (
            <li key={l.productId} className={l.productId === orderError?.productId ? 'has-error' : undefined}>
              <span>
                {l.quantity}× {l.name}
                {l.notes && <small className="line-note">Obs.: {l.notes}</small>}
              </span>
              <span>{formatBRL(lineTotal(l))}</span>
            </li>
          ))}
        </ul>
        <div className="summary-row total">
          <span>Total estimado</span>
          <span>{formatBRL(totalCents)}</span>
        </div>
        <Link to="/carrinho" className="small-link">
          Alterar itens
        </Link>
      </section>

      <section className="card" aria-labelledby="dados">
        <h2 id="dados">Seus dados</h2>
        <label className="field">
          <span>Nome</span>
          <input
            autoComplete="name"
            value={name}
            maxLength={80}
            aria-invalid={fieldErrors.name ? true : undefined}
            aria-describedby={fieldErrors.name ? 'err-name' : undefined}
            onChange={(e) => {
              setName(e.target.value);
              if (fieldErrors.name) setFieldErrors((f) => ({ ...f, name: undefined }));
            }}
          />
          {fieldErrors.name && (
            <small id="err-name" className="field-error">
              {fieldErrors.name}
            </small>
          )}
        </label>
        <label className="field">
          <span>Telefone / WhatsApp</span>
          <input
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            placeholder="(00) 00000-0000"
            value={phone}
            aria-invalid={fieldErrors.phone ? true : undefined}
            aria-describedby={fieldErrors.phone ? 'err-phone' : undefined}
            onChange={(e) => {
              setPhone(formatPhone(e.target.value));
              if (fieldErrors.phone) setFieldErrors((f) => ({ ...f, phone: undefined }));
            }}
          />
          {fieldErrors.phone && (
            <small id="err-phone" className="field-error">
              {fieldErrors.phone}
            </small>
          )}
        </label>
        <label className="field">
          <span>Observações gerais (opcional)</span>
          <textarea
            rows={2}
            maxLength={500}
            value={notes}
            aria-invalid={fieldErrors.notes ? true : undefined}
            onChange={(e) => setNotes(e.target.value)}
          />
        </label>
      </section>

      <section className="card" aria-labelledby="retirada">
        <h2 id="retirada">Retirada</h2>
        {days.length === 0 ? (
          <p className="notice">Ainda não há horários de retirada disponíveis. Tente novamente mais tarde.</p>
        ) : (
          <>
            <fieldset className="plain-fieldset">
              <legend className="field-label">Dia</legend>
              <div className="chips" role="radiogroup">
                {days.map((d) => (
                  <button
                    key={d.date}
                    type="button"
                    role="radio"
                    aria-checked={d.date === selectedDay?.date}
                    className="chip"
                    onClick={() => {
                      setDay(d.date);
                      setStart(null);
                    }}
                  >
                    {formatDay(d.date)}
                  </button>
                ))}
              </div>
            </fieldset>
            {selectedDay && (
              <fieldset className="plain-fieldset">
                <legend className="field-label">Horário</legend>
                <div className="slot-grid" role="radiogroup">
                  {selectedDay.slots.map((s) => (
                    <button
                      key={s.start}
                      type="button"
                      role="radio"
                      aria-checked={start === s.start}
                      className="slot"
                      onClick={() => {
                        setStart(s.start);
                        setSlotError(null);
                      }}
                    >
                      {s.start}
                      <small>até {s.end}</small>
                    </button>
                  ))}
                </div>
              </fieldset>
            )}
          </>
        )}
        {slotError && (
          <p className="field-error slot-error" tabIndex={-1} role="alert">
            {slotError}
          </p>
        )}
      </section>

      <section className="card" aria-labelledby="pagamento">
        <h2 id="pagamento">Pagamento</h2>
        <label className="radio-option">
          <input
            type="radio"
            name="payment"
            checked={payment === 'pay_at_pickup'}
            onChange={() => setPayment('pay_at_pickup')}
          />
          <span>
            <strong>Pagar na retirada</strong>
            <small>Você paga no momento em que buscar o pedido.</small>
          </span>
        </label>
        {pixAvailable && (
          <label className="radio-option">
            <input type="radio" name="payment" checked={payment === 'pix_key'} onChange={() => setPayment('pix_key')} />
            <span>
              <strong>Pix (chave para copiar)</strong>
              <small>Depois de enviar, você copia a chave e anexa a foto do comprovante.</small>
            </span>
          </label>
        )}
        {payment === 'pix_key' && pixAvailable && (
          <p className="pix-preview">
            Chave Pix: <code>{info.data.pix_key}</code>
            {info.data.pix_receiver_name && <small>Favorecido: {info.data.pix_receiver_name}</small>}
          </p>
        )}
      </section>

      {orderError && (
        <div className="notice notice-error" role="alert">
          <strong>Não foi possível enviar.</strong> {orderError.message}
          {problemLine && (
            <>
              {' '}
              <Link to="/carrinho">Ajustar “{problemLine.name}” no carrinho</Link>
            </>
          )}
        </div>
      )}

      <button type="submit" className="btn btn-block" disabled={submitting || days.length === 0}>
        {submitting ? 'Enviando pedido…' : `Enviar pedido · ${formatBRL(totalCents)}`}
      </button>
      <p className="form-hint">O valor final é calculado pelo sistema com os preços atuais.</p>
    </form>
  );
}
