import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { WhatsAppIcon } from '../components/LineIcon';
import { FitImage } from '../components/FitImage';
import { LoadError, Loading } from '../components/LoadError';
import { brand } from '../config/brand';
import { localISODate } from '../features/admin/adminLogic';
import { createEventRequest, fetchEventInfo, fetchSiteImages, type EventInfo } from '../features/catalog/catalogApi';
import { fetchCheckoutInfo } from '../features/checkout/checkoutApi';
import { formatDayLong, validateCustomer } from '../features/checkout/checkoutLogic';
import { useCustomer } from '../features/customer/CustomerContext';
import { formatMobile } from '../features/customer/customerProfile';
import { EventCalendar } from '../features/events/EventCalendar';
import {
  DAY_STATE_LABEL,
  EVENT_PAYMENT_LABEL,
  dayState,
  eventRequestMessage,
  eventTotal,
  type EventCartLine,
  type EventMenuItem,
  type EventPayment,
} from '../features/events/eventsLogic';
import { formatBRL } from '../lib/money';
import { useAsync } from '../lib/useAsync';

const load = () => Promise.all([fetchSiteImages(), fetchEventInfo()]);

/** Espaço para eventos: apresentação, valores, cardápio, calendário, reserva e fotos. */
export function EventsPage() {
  const res = useAsync(load, []);
  const [open, setOpen] = useState<number | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const bookingRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (open === null) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (res.status === 'loading') return <Loading />;
  if (res.status === 'error') return <LoadError onRetry={res.reload} what="o espaço para eventos" />;
  const [{ eventCover, eventPhotos }, info] = res.data;
  const text = info.description.trim() || brand.events.defaultDescription;
  const waUrl = `${brand.contact.whatsappUrl}?text=${encodeURIComponent(brand.events.whatsappMessage)}`;
  const current = open !== null ? eventPhotos[open] : undefined;
  const today = localISODate();
  const dateMap = new Map(info.dates.map((d) => [d.date, d]));
  const selState = selected ? dayState(selected, today, info.settings.openWeekdays, dateMap) : null;
  const food = info.menu.filter((m) => m.kind === 'food');
  const drinks = info.menu.filter((m) => m.kind === 'drink');

  return (
    <article className="events-page">
      <header className="hero events-hero">
        {eventCover ? (
          <FitImage className="hero-img" src={eventCover.url} alt={eventCover.alt} loading="eager" />
        ) : (
          <span className="event-teaser-placeholder hero-img" aria-hidden="true">
            {brand.logoSrc && <img src={brand.logoSrc} alt="" />}
          </span>
        )}
        <div className="hero-overlay">
          <p className="overline">{brand.storeName}</p>
          <h1 className="hero-title">{brand.events.title}</h1>
        </div>
      </header>

      <section className="card">
        <h2>O espaço</h2>
        {text.split(/\n{2,}/).map((p, i) => (
          <p key={i} className="events-text">
            {p}
          </p>
        ))}
        <a href={waUrl} className="btn btn-secondary btn-block" target="_blank" rel="noreferrer">
          <WhatsAppIcon size={20} /> Tirar dúvidas pelo WhatsApp
        </a>
      </section>

      {info.info.map((b) => (
        <section key={b.id} className="card">
          <h2>{b.title}</h2>
          {b.body.split(/\n{2,}/).map((p, i) => (
            <p key={i} className="events-text">
              {p}
            </p>
          ))}
        </section>
      ))}

      <section className="card" aria-labelledby="valores">
        <h2 id="valores">Valores</h2>
        <div className="event-price-row">
          <span>
            <strong>Só o espaço</strong> (sem comida e bebida)
            {info.settings.spacePriceNote && <small>{info.settings.spacePriceNote}</small>}
          </span>
          <strong>{info.settings.spacePriceCents === null ? 'A combinar' : formatBRL(info.settings.spacePriceCents)}</strong>
        </div>
        <MenuList title="Cardápio" items={food} empty="O cardápio do evento chega em breve." />
        <MenuList title="Bebidas" items={drinks} empty="As bebidas chegam em breve." />
      </section>

      <section className="card" aria-labelledby="agenda">
        <h2 id="agenda">Agenda</h2>
        <p className="form-hint">Toque num dia para ver os detalhes.</p>
        <EventCalendar
          today={today}
          openWeekdays={info.settings.openWeekdays}
          dates={dateMap}
          selected={selected}
          onSelect={setSelected}
        />
        {selected && selState && (
          <div className={`event-day-detail is-${selState}`} role="status">
            <strong>{formatDayLong(selected)}</strong>
            <span className="event-day-state">{DAY_STATE_LABEL[selState]}</span>
            {dateMap.get(selected)?.note && <p>{dateMap.get(selected)!.note}</p>}
            {selState === 'free' && (
              <button
                type="button"
                className="btn btn-small"
                onClick={() => bookingRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              >
                Reservar este dia
              </button>
            )}
          </div>
        )}
      </section>

      <section className="card" aria-labelledby="reservar" ref={bookingRef}>
        <h2 id="reservar">Pedido de reserva</h2>
        <EventBooking info={info} date={selState === 'free' ? selected : null} />
      </section>

      <section className="card" aria-labelledby="galeria">
        <h2 id="galeria">Fotos</h2>
        {eventPhotos.length === 0 ? (
          <p className="form-hint">As fotos do espaço chegam em breve.</p>
        ) : (
          <ul className="gallery">
            {eventPhotos.map((p, i) => (
              <li key={p.id}>
                <button type="button" className="gallery-item" onClick={() => setOpen(i)}>
                  <FitImage src={p.url} alt={p.alt} />
                </button>
                {p.alt && <p className="gallery-caption">{p.alt}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>

      {current && (
        <div className="lightbox" role="dialog" aria-modal="true" aria-label={current.alt || 'Foto do espaço'} onClick={() => setOpen(null)}>
          <img src={current.url} alt={current.alt} />
          {current.alt && <p>{current.alt}</p>}
          <button type="button" className="lightbox-close" onClick={() => setOpen(null)} autoFocus>
            Fechar
          </button>
        </div>
      )}
    </article>
  );
}

function MenuList({ title, items, empty }: { title: string; items: EventMenuItem[]; empty: string }) {
  return (
    <>
      <h3 className="h-small event-menu-title">{title}</h3>
      {items.length === 0 ? (
        <p className="form-hint">{empty}</p>
      ) : (
        <ul className="event-menu">
          {items.map((m) => (
            <li key={m.id} className="event-price-row">
              <span>
                <strong>{m.name}</strong>
                {m.description && <small>{m.description}</small>}
              </span>
              <strong>
                {formatBRL(m.priceCents)}
                {m.unit && <small> {m.unit}</small>}
              </strong>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

type Sent = { code: string; total: number; message: string; payment: EventPayment };

/** Orçamento + envio: espaço, comidas, bebidas, total, pagamento, nome e WhatsApp. */
function EventBooking({ info, date }: { info: EventInfo; date: string | null }) {
  const [withSpace, setWithSpace] = useState(true);
  const [guests, setGuests] = useState('');
  const [qty, setQty] = useState<Record<string, number>>({});
  const [payment, setPayment] = useState<EventPayment>('pix');
  const { profile } = useCustomer();
  const [name, setName] = useState(profile?.name ?? '');
  const [phone, setPhone] = useState(profile ? formatMobile(profile.phone) : '');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sent, setSent] = useState<Sent | null>(null);
  const key = useRef(crypto.randomUUID());
  const pix = useAsync(fetchCheckoutInfo, []);

  const lines: EventCartLine[] = useMemo(
    () => info.menu.filter((m) => (qty[m.id] ?? 0) > 0).map((item) => ({ item, quantity: qty[item.id]! })),
    [info.menu, qty],
  );
  const total = eventTotal(withSpace, info.settings.spacePriceCents, lines);
  const setQ = (id: string, n: number) => setQty((q) => ({ ...q, [id]: Math.max(0, Math.min(9999, n)) }));

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (sending) return;
    const errs: Record<string, string> = { ...validateCustomer({ name, phone, notes }) };
    if (!date) errs.date = 'Escolha um dia livre (verde) no calendário acima.';
    const g = guests.trim() ? Number(guests) : null;
    if (g !== null && (!Number.isInteger(g) || g < 1 || g > 1000)) errs.guests = 'Número de 1 a 1000.';
    if (!withSpace && lines.length === 0) errs.items = 'Escolha o espaço ou ao menos um item.';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSending(true);
    setSendError(null);
    try {
      const r = await createEventRequest({
        idempotencyKey: key.current,
        name: name.trim(),
        phone,
        date: date!,
        guests: g,
        withSpace,
        items: lines.map((l) => ({ item_id: l.item.id, quantity: l.quantity })),
        payment,
        notes: notes.trim(),
      });
      setSent({
        code: r.code,
        total: r.total_cents,
        payment,
        message: eventRequestMessage({
          code: r.code,
          name: name.trim(),
          dateLabel: formatDayLong(date!),
          guests: g,
          withSpace,
          spacePriceCents: info.settings.spacePriceCents,
          lines,
          totalCents: r.total_cents,
          payment,
          notes,
        }),
      });
    } catch (err) {
      const hint = (err as { hint?: string } | null)?.hint;
      setSendError(hint || 'Não foi possível enviar. Confira a conexão e tente de novo.');
      key.current = crypto.randomUUID();
    } finally {
      setSending(false);
    }
  };

  if (sent) {
    const pixKey = pix.status === 'success' ? pix.data.pix_key : null;
    return (
      <div className="event-sent">
        <p className="notice notice-success" role="status">
          <strong>Pedido de reserva {sent.code} enviado!</strong> Total: {formatBRL(sent.total)}. A Tati confere a data e
          confirma com você pelo WhatsApp.
        </p>
        {sent.payment === 'pix' && pixKey && (
          <div className="pix-preview">
            Depois da confirmação, faça o Pix para a chave:
            <code>{pixKey}</code>
            {pix.status === 'success' && pix.data.pix_receiver_name && <small>Favorecido: {pix.data.pix_receiver_name}</small>}
          </div>
        )}
        <a
          className="btn btn-block"
          href={`${brand.contact.whatsappUrl}?text=${encodeURIComponent(sent.message)}`}
          target="_blank"
          rel="noreferrer"
        >
          <WhatsAppIcon size={20} /> Enviar resumo para a Tati no WhatsApp
        </a>
      </div>
    );
  }

  const stepper = (m: EventMenuItem) => {
    const n = qty[m.id] ?? 0;
    return (
      <li key={m.id} className="event-pick">
        <span>
          <strong>{m.name}</strong>
          <small>
            {formatBRL(m.priceCents)}
            {m.unit ? ` ${m.unit}` : ''}
          </small>
        </span>
        <span className="event-stepper">
          <button type="button" onClick={() => setQ(m.id, n - 1)} disabled={n === 0} aria-label={`Menos ${m.name}`}>
            −
          </button>
          <input
            inputMode="numeric"
            value={n}
            aria-label={`Quantidade de ${m.name}`}
            onChange={(e) => setQ(m.id, Number(e.target.value.replace(/\D/g, '')) || 0)}
          />
          <button type="button" onClick={() => setQ(m.id, n + 1)} aria-label={`Mais ${m.name}`}>
            +
          </button>
        </span>
      </li>
    );
  };
  const food = info.menu.filter((m) => m.kind === 'food');
  const drinks = info.menu.filter((m) => m.kind === 'drink');

  return (
    <form onSubmit={onSubmit} noValidate className="event-booking">
      <div className={`event-chosen-date${date ? '' : ' is-empty'}`}>
        <span>Data</span>
        <strong>{date ? formatDayLong(date) : 'Escolha um dia livre no calendário'}</strong>
      </div>
      {errors.date && <small className="field-error">{errors.date}</small>}

      <label className="field">
        <span>Número de convidados (aproximado)</span>
        <input inputMode="numeric" value={guests} maxLength={4} onChange={(e) => setGuests(e.target.value.replace(/\D/g, ''))} />
        {errors.guests && <small className="field-error">{errors.guests}</small>}
      </label>

      <label className="checkbox-option">
        <input type="checkbox" checked={withSpace} onChange={(e) => setWithSpace(e.target.checked)} />
        <span>
          Aluguel do espaço ·{' '}
          <strong>{info.settings.spacePriceCents === null ? 'valor a combinar' : formatBRL(info.settings.spacePriceCents)}</strong>
        </span>
      </label>

      {food.length > 0 && (
        <>
          <h3 className="h-small">Comidas</h3>
          <ul className="event-picks">{food.map(stepper)}</ul>
        </>
      )}
      {drinks.length > 0 && (
        <>
          <h3 className="h-small">Bebidas</h3>
          <ul className="event-picks">{drinks.map(stepper)}</ul>
        </>
      )}
      {errors.items && <small className="field-error">{errors.items}</small>}

      <div className="event-summary">
        {withSpace && (
          <div>
            <span>Espaço</span>
            <span>{info.settings.spacePriceCents === null ? 'a combinar' : formatBRL(info.settings.spacePriceCents)}</span>
          </div>
        )}
        {lines.map((l) => (
          <div key={l.item.id}>
            <span>
              {l.quantity}× {l.item.name}
            </span>
            <span>{formatBRL(l.item.priceCents * l.quantity)}</span>
          </div>
        ))}
        <div className="event-summary-total">
          <span>Total</span>
          <strong>{formatBRL(total)}</strong>
        </div>
      </div>

      <fieldset className="field">
        <legend>Forma de pagamento</legend>
        {(Object.keys(EVENT_PAYMENT_LABEL) as EventPayment[]).map((p) => (
          <label key={p} className="radio-option">
            <input type="radio" name="event-payment" checked={payment === p} onChange={() => setPayment(p)} />
            <span>
              <strong>{EVENT_PAYMENT_LABEL[p]}</strong>
            </span>
          </label>
        ))}
      </fieldset>

      <label className="field">
        <span>Seu nome</span>
        <input value={name} maxLength={80} autoComplete="name" onChange={(e) => setName(e.target.value)} />
        {errors.name && <small className="field-error">{errors.name}</small>}
      </label>
      <label className="field">
        <span>WhatsApp com DDD</span>
        <input value={phone} inputMode="tel" autoComplete="tel" maxLength={20} onChange={(e) => setPhone(e.target.value)} />
        {errors.phone && <small className="field-error">{errors.phone}</small>}
      </label>
      <label className="field">
        <span>Observações (tipo de festa, horário…)</span>
        <textarea rows={3} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
        {errors.notes && <small className="field-error">{errors.notes}</small>}
      </label>

      {sendError && (
        <p className="notice notice-error" role="alert">
          {sendError}
        </p>
      )}
      <button type="submit" className="btn btn-block" disabled={sending}>
        {sending ? 'Enviando…' : `Enviar pedido de reserva · ${formatBRL(total)}`}
      </button>
      <p className="form-hint">Nada é cobrado agora. A Tati confirma a data e o valor final com você.</p>
    </form>
  );
}
