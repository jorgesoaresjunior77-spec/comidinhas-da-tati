import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { LoadError, Loading } from '../../components/LoadError';
import { brand } from '../../config/brand';
import {
  MAX_EVENT_PHOTOS,
  addEventDate,
  addSiteImage,
  confirmEventRequest,
  deleteEventDate,
  deleteEventInfoBlock,
  deleteEventMenuItem,
  deleteSiteImage,
  getEventDescription,
  getEventSettings,
  imageUrl,
  listEventDates,
  listEventInfoBlocks,
  listEventMenuItems,
  listEventRequests,
  listSiteImages,
  saveEventDescription,
  saveEventInfoBlock,
  saveEventMenuItem,
  setEventRequestStatus,
  setSingleImage,
  updateEventSettings,
  updateSiteImage,
  type AdminEventDate,
  type AdminEventInfoBlock,
  type AdminEventMenuItem,
  type AdminEventRequest,
  type AdminEventSettings,
  type AdminSiteImage,
} from '../../features/admin/adminApi';
import { adminErrorMessage, localISODate } from '../../features/admin/adminLogic';
import { formatDayLong } from '../../features/checkout/checkoutLogic';
import { EventCalendar } from '../../features/events/EventCalendar';
import { DAY_STATE_LABEL, EVENT_PAYMENT_LABEL, WEEKDAY_LONG, dayState, type EventDate } from '../../features/events/eventsLogic';
import { centsToInput, formatBRL, parseBRL } from '../../lib/money';
import { useAsync } from '../../lib/useAsync';
import { FileButton } from './AdminImagesPage';

type Msg = { kind: 'ok' | 'error'; text: string } | null;
type Act = (fn: () => Promise<void>, ok: string) => Promise<void>;

const load = () =>
  Promise.all([
    listSiteImages(),
    getEventDescription(),
    listEventDates(),
    getEventSettings(),
    listEventMenuItems(),
    listEventInfoBlocks(),
    listEventRequests(),
  ]);

const TABS = [
  ['pedidos', 'Pedidos de reserva'],
  ['calendario', 'Calendário'],
  ['cardapio', 'Comidas e bebidas'],
  ['valores', 'Valores e informações'],
  ['fotos', 'Fotos e texto'],
] as const;
type Tab = (typeof TABS)[number][0];

/** Espaço para eventos, em abas: pedidos, calendário, cardápio, valores e fotos. */
export function AdminEventsPage() {
  const res = useAsync(load, []);
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Tab>('pedidos');

  if (res.status === 'loading') return <Loading />;
  if (res.status === 'error') return <LoadError onRetry={res.reload} what="o espaço para eventos" />;
  const [images, description, dates, settings, menu, info, requests] = res.data;
  const cover = images.find((i) => i.kind === 'event_cover') ?? null;
  const photos = images.filter((i) => i.kind === 'event_photo');
  const newCount = requests.filter((r) => r.status === 'new').length;

  const act: Act = async (fn, ok) => {
    if (busy) return;
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      setMsg({ kind: 'ok', text: ok });
    } catch (err) {
      setMsg({ kind: 'error', text: adminErrorMessage(err) });
    } finally {
      setBusy(false);
      res.reload();
    }
  };

  return (
    <>
      <h1>Espaço para eventos</h1>
      <p className="form-hint">
        Tudo aqui aparece na página <Link to="/eventos">Espaço para eventos</Link> do site.
      </p>
      <div className="admin-tabs" role="tablist">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={tab === id ? 'is-active' : undefined}
            onClick={() => {
              setTab(id);
              setMsg(null);
            }}
          >
            {label}
            {id === 'pedidos' && newCount > 0 && <span className="admin-tab-count">{newCount}</span>}
          </button>
        ))}
      </div>
      {msg && (
        <p className={`notice ${msg.kind === 'ok' ? 'notice-success' : 'notice-error'}`} role="status">
          {msg.text}
        </p>
      )}
      {tab === 'pedidos' && <RequestsSection requests={requests} busy={busy} act={act} />}
      {tab === 'calendario' && <CalendarSection dates={dates} settings={settings} busy={busy} act={act} />}
      {tab === 'cardapio' && (
        <>
          <MenuItemsSection kind="food" items={menu.filter((m) => m.kind === 'food')} busy={busy} act={act} />
          <MenuItemsSection kind="drink" items={menu.filter((m) => m.kind === 'drink')} busy={busy} act={act} />
        </>
      )}
      {tab === 'valores' && (
        <>
          <SpacePriceSection key={`${settings.space_price_cents}|${settings.space_price_note}`} settings={settings} busy={busy} act={act} />
          <InfoBlocksSection blocks={info} busy={busy} act={act} />
        </>
      )}
      {tab === 'fotos' && (
        <>
          <CoverSection cover={cover} busy={busy} act={act} />
          <DescriptionSection key={description} initial={description} busy={busy} act={act} />
          <GallerySection photos={photos} busy={busy} act={act} />
        </>
      )}
    </>
  );
}

const STATUS_LABEL: Record<AdminEventRequest['status'], string> = { new: 'Novo', confirmed: 'Confirmado', cancelled: 'Cancelado' };

function RequestsSection({ requests, busy, act }: { requests: AdminEventRequest[]; busy: boolean; act: Act }) {
  if (requests.length === 0) {
    return (
      <section className="card admin-section">
        <p className="form-hint">Nenhum pedido de reserva ainda. Eles chegam aqui quando o cliente envia pelo site.</p>
      </section>
    );
  }
  return (
    <ul className="event-requests">
      {requests.map((r) => {
        const wa = `https://wa.me/${r.customer_phone.length <= 11 ? '55' : ''}${r.customer_phone}`;
        return (
          <li key={r.id} className={`card admin-section event-request is-${r.status}`}>
            <div className="event-request-head">
              <strong>
                {r.code} · {formatDayLong(r.event_date)}
              </strong>
              <span className={`badge ${r.status === 'confirmed' ? 'badge-confirmed' : r.status === 'cancelled' ? 'badge-muted' : 'badge-awaiting'}`}>
                {STATUS_LABEL[r.status]}
              </span>
            </div>
            <p>
              {r.customer_name} ·{' '}
              <a href={wa} target="_blank" rel="noreferrer">
                WhatsApp {r.customer_phone}
              </a>
              {r.guests ? ` · ${r.guests} convidados` : ''}
            </p>
            <ul className="summary-list">
              {r.with_space && (
                <li>
                  <span>Espaço</span>
                  <span>{r.space_price_cents === null ? 'a combinar' : formatBRL(r.space_price_cents)}</span>
                </li>
              )}
              {r.items.map((i, k) => (
                <li key={k}>
                  <span>
                    {i.quantity}× {i.name}
                  </span>
                  <span>{formatBRL(i.unit_price_cents * i.quantity)}</span>
                </li>
              ))}
              <li>
                <strong>Total</strong>
                <strong>{formatBRL(r.total_cents)}</strong>
              </li>
            </ul>
            <p className="form-hint">
              Pagamento: {EVENT_PAYMENT_LABEL[r.payment_method]}
              {r.notes ? ` · Obs.: ${r.notes}` : ''}
            </p>
            {r.status === 'new' && (
              <div className="admin-actions">
                <button
                  type="button"
                  className="btn btn-small"
                  disabled={busy}
                  onClick={() => void act(() => confirmEventRequest(r), 'Reserva confirmada e data marcada em vermelho no calendário.')}
                >
                  Confirmar e reservar a data
                </button>
                <button
                  type="button"
                  className="link-button"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm(`Cancelar o pedido ${r.code}?`)) void act(() => setEventRequestStatus(r.id, 'cancelled'), 'Pedido cancelado.');
                  }}
                >
                  Cancelar
                </button>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function CalendarSection({ dates, settings, busy, act }: { dates: AdminEventDate[]; settings: AdminEventSettings; busy: boolean; act: Act }) {
  const today = localISODate();
  const [selected, setSelected] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const map = new Map<string, EventDate>(dates.map((d) => [d.event_date, { id: d.id, date: d.event_date, status: d.status, note: d.note }]));
  const state = selected ? dayState(selected, today, settings.open_weekdays, map) : null;
  const entry = selected ? map.get(selected) : undefined;

  const setDay = (status: 'reserved' | 'available' | null, ok: string) =>
    void act(async () => {
      if (entry) await deleteEventDate(entry.id);
      if (status) await addEventDate({ event_date: selected!, status, note: note.trim() });
      setNote('');
    }, ok);

  const toggleWeekday = (w: number) => {
    const next = settings.open_weekdays.includes(w) ? settings.open_weekdays.filter((x) => x !== w) : [...settings.open_weekdays, w].sort();
    void act(() => updateEventSettings({ open_weekdays: next }), 'Dias de funcionamento salvos.');
  };

  return (
    <>
      <section className="card admin-section" aria-labelledby="ev-cal">
        <h2 id="ev-cal">Calendário</h2>
        <p className="form-hint">Toque num dia para reservar, liberar ou abrir um dia que normalmente fica fechado.</p>
        <EventCalendar today={today} openWeekdays={settings.open_weekdays} dates={map} selected={selected} onSelect={(d) => {
          setSelected(d);
          setNote(map.get(d)?.note ?? '');
        }} allowClosed />
        {selected && state && (
          <div className={`event-day-detail is-${state}`}>
            <strong>{formatDayLong(selected)}</strong>
            <span className="event-day-state">{DAY_STATE_LABEL[state]}</span>
            <label className="field">
              <span>Descrição do dia (aparece para o cliente, sem nome nem telefone)</span>
              <input value={note} maxLength={80} placeholder="Ex.: Aniversário à tarde" onChange={(e) => setNote(e.target.value)} />
            </label>
            <div className="admin-actions">
              {state !== 'reserved' && (
                <button type="button" className="btn btn-small" disabled={busy} onClick={() => setDay('reserved', 'Dia reservado.')}>
                  Marcar como reservado
                </button>
              )}
              {state === 'reserved' && (
                <>
                  <button type="button" className="btn btn-small" disabled={busy} onClick={() => setDay('reserved', 'Descrição salva.')}>
                    Salvar descrição
                  </button>
                  <button type="button" className="btn btn-small btn-secondary" disabled={busy} onClick={() => setDay(null, 'Dia liberado.')}>
                    Liberar o dia
                  </button>
                </>
              )}
              {state === 'closed' && (
                <button type="button" className="btn btn-small btn-secondary" disabled={busy} onClick={() => setDay('available', 'Dia aberto.')}>
                  Abrir este dia
                </button>
              )}
              {state === 'free' && entry?.status === 'available' && (
                <button type="button" className="btn btn-small btn-secondary" disabled={busy} onClick={() => setDay(null, 'Dia volta ao normal.')}>
                  Voltar ao normal
                </button>
              )}
            </div>
          </div>
        )}
      </section>
      <section className="card admin-section" aria-labelledby="ev-dias">
        <h2 id="ev-dias">Dias em que o espaço abre</h2>
        <p className="form-hint">Os dias desmarcados ficam apagados no calendário e não aceitam reserva.</p>
        <div className="weekday-toggles">
          {WEEKDAY_LONG.map((w, i) => (
            <label key={w} className="checkbox-option">
              <input type="checkbox" checked={settings.open_weekdays.includes(i)} disabled={busy} onChange={() => toggleWeekday(i)} />
              <span>{w}</span>
            </label>
          ))}
        </div>
      </section>
    </>
  );
}

const KIND_TITLE = { food: 'Comidas (receitas servidas)', drink: 'Bebidas' } as const;
const EMPTY_ITEM = { name: '', description: '', price: '', unit: '' };

function MenuItemsSection({ kind, items, busy, act }: { kind: 'food' | 'drink'; items: AdminEventMenuItem[]; busy: boolean; act: Act }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_ITEM);
  const [error, setError] = useState<string | null>(null);

  const startEdit = (m: AdminEventMenuItem | null) => {
    setEditing(m ? m.id : 'new');
    setForm(m ? { name: m.name, description: m.description, price: centsToInput(m.price_cents), unit: m.unit } : EMPTY_ITEM);
    setError(null);
  };
  const onSave = (e: FormEvent) => {
    e.preventDefault();
    const price = parseBRL(form.price);
    if (!form.name.trim()) return setError('Informe o nome.');
    if (price === null) return setError('Preço no formato 12,50.');
    const current = items.find((i) => i.id === editing);
    void act(async () => {
      await saveEventMenuItem(editing === 'new' ? null : editing, {
        kind,
        name: form.name.trim(),
        description: form.description.trim(),
        price_cents: price,
        unit: form.unit.trim(),
        is_active: current?.is_active ?? true,
        sort_order: current?.sort_order ?? items.length,
      });
      setEditing(null);
    }, 'Item salvo.');
  };

  return (
    <section className="card admin-section" aria-labelledby={`ev-${kind}`}>
      <div className="admin-head">
        <h2 id={`ev-${kind}`}>{KIND_TITLE[kind]}</h2>
        {editing === null && (
          <button type="button" className="btn btn-small" onClick={() => startEdit(null)}>
            ＋ {kind === 'food' ? 'Cadastrar receita' : 'Cadastrar bebida'}
          </button>
        )}
      </div>
      {editing !== null && (
        <form className="admin-banner-new" onSubmit={onSave}>
          <div className="field-row">
            <label className="field">
              <span>Nome</span>
              <input value={form.name} maxLength={80} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus />
            </label>
            <label className="field">
              <span>Preço (R$)</span>
              <input inputMode="decimal" placeholder="0,00" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
            </label>
          </div>
          <label className="field">
            <span>Cobrado por (ex.: por pessoa, cento, unidade, kg)</span>
            <input value={form.unit} maxLength={30} onChange={(e) => setForm({ ...form, unit: e.target.value })} />
          </label>
          <label className="field">
            <span>Descrição (ingredientes, o que acompanha…)</span>
            <textarea rows={3} maxLength={500} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </label>
          {error && <p className="field-error">{error}</p>}
          <div className="admin-actions">
            <button type="submit" className="btn btn-small" disabled={busy}>
              Salvar
            </button>
            <button type="button" className="link-button" onClick={() => setEditing(null)}>
              Cancelar
            </button>
          </div>
        </form>
      )}
      {items.length === 0 && editing === null && <p className="form-hint">Nada cadastrado ainda.</p>}
      <ul className="admin-list">
        {items.map((m) => (
          <li key={m.id}>
            <div className="admin-list-main">
              <strong>{m.name}</strong>
              <small>
                {formatBRL(m.price_cents)}
                {m.unit ? ` ${m.unit}` : ''}
                {m.is_active ? '' : ' · oculto no site'}
              </small>
            </div>
            <div className="admin-list-actions">
              <button type="button" disabled={busy} onClick={() => startEdit(m)}>
                Editar
              </button>
              <button type="button" disabled={busy} onClick={() => void act(() => saveEventMenuItem(m.id, { ...m, is_active: !m.is_active }), m.is_active ? 'Item ocultado.' : 'Item visível.')}>
                {m.is_active ? 'Ocultar' : 'Mostrar'}
              </button>
              <button
                type="button"
                className="danger"
                disabled={busy}
                onClick={() => {
                  if (window.confirm(`Remover "${m.name}"?`)) void act(() => deleteEventMenuItem(m.id), 'Item removido.');
                }}
              >
                Remover
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function SpacePriceSection({ settings, busy, act }: { settings: AdminEventSettings; busy: boolean; act: Act }) {
  const [price, setPrice] = useState(settings.space_price_cents === null ? '' : centsToInput(settings.space_price_cents));
  const [note, setNote] = useState(settings.space_price_note);
  const [error, setError] = useState<string | null>(null);
  const onSave = (e: FormEvent) => {
    e.preventDefault();
    const cents = price.trim() ? parseBRL(price) : null;
    if (price.trim() && cents === null) return setError('Use o formato 500,00.');
    setError(null);
    void act(() => updateEventSettings({ space_price_cents: cents, space_price_note: note.trim() }), 'Valor do espaço salvo.');
  };
  return (
    <form className="card admin-section" onSubmit={onSave} aria-labelledby="ev-valor">
      <h2 id="ev-valor">Valor do espaço (sem comida e bebida)</h2>
      <div className="field-row">
        <label className="field">
          <span>Valor (R$) · vazio = “a combinar”</span>
          <input inputMode="decimal" placeholder="A combinar" value={price} onChange={(e) => setPrice(e.target.value)} />
        </label>
        <label className="field">
          <span>Detalhe (ex.: até 5 horas, 60 pessoas)</span>
          <input value={note} maxLength={160} onChange={(e) => setNote(e.target.value)} />
        </label>
      </div>
      {error && <p className="field-error">{error}</p>}
      <button type="submit" className="btn btn-small" disabled={busy}>
        Salvar valor
      </button>
    </form>
  );
}

function InfoBlocksSection({ blocks, busy, act }: { blocks: AdminEventInfoBlock[]; busy: boolean; act: Act }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const start = (b: AdminEventInfoBlock | null) => {
    setEditing(b ? b.id : 'new');
    setTitle(b?.title ?? '');
    setBody(b?.body ?? '');
  };
  return (
    <section className="card admin-section" aria-labelledby="ev-info">
      <div className="admin-head">
        <h2 id="ev-info">Informações</h2>
        {editing === null && (
          <button type="button" className="btn btn-small" onClick={() => start(null)}>
            ＋ Nova informação
          </button>
        )}
      </div>
      <p className="form-hint">Qualquer informação para o cliente: o que está incluso, regras, horários, decoração, formas de pagamento…</p>
      {editing !== null && (
        <form
          className="admin-banner-new"
          onSubmit={(e) => {
            e.preventDefault();
            if (!title.trim()) return;
            const cur = blocks.find((b) => b.id === editing);
            void act(async () => {
              await saveEventInfoBlock(editing === 'new' ? null : editing, {
                title: title.trim(),
                body: body.trim(),
                sort_order: cur?.sort_order ?? blocks.length,
              });
              setEditing(null);
            }, 'Informação salva.');
          }}
        >
          <label className="field">
            <span>Título</span>
            <input value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} autoFocus />
          </label>
          <label className="field">
            <span>Texto (linha em branco separa parágrafos)</span>
            <textarea rows={5} maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} />
          </label>
          <div className="admin-actions">
            <button type="submit" className="btn btn-small" disabled={busy || !title.trim()}>
              Salvar
            </button>
            <button type="button" className="link-button" onClick={() => setEditing(null)}>
              Cancelar
            </button>
          </div>
        </form>
      )}
      <ul className="admin-list">
        {blocks.map((b) => (
          <li key={b.id}>
            <div className="admin-list-main">
              <strong>{b.title}</strong>
              <small>{b.body.slice(0, 90)}{b.body.length > 90 ? '…' : ''}</small>
            </div>
            <div className="admin-list-actions">
              <button type="button" disabled={busy} onClick={() => start(b)}>
                Editar
              </button>
              <button
                type="button"
                className="danger"
                disabled={busy}
                onClick={() => {
                  if (window.confirm(`Remover "${b.title}"?`)) void act(() => deleteEventInfoBlock(b.id), 'Informação removida.');
                }}
              >
                Remover
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function CoverSection({ cover, busy, act }: { cover: AdminSiteImage | null; busy: boolean; act: Act }) {
  return (
    <section className="card admin-section" aria-labelledby="ev-capa">
      <h2 id="ev-capa">Foto de capa do espaço</h2>
      <p className="form-hint">Uma foto do salão arrumado, na horizontal.</p>
      {cover && <img className="admin-hero-preview" src={imageUrl(cover.storage_path)} alt="" />}
      <div className="admin-actions">
        <FileButton
          label={cover ? 'Trocar foto de capa' : 'Enviar foto de capa'}
          busy={busy}
          onFile={(f) => void act(() => setSingleImage('event_cover', f, 'Espaço para eventos da Tati', cover), 'Foto de capa salva.')}
        />
        {cover && (
          <button
            type="button"
            className="link-button"
            disabled={busy}
            onClick={() => {
              if (window.confirm('Remover a foto de capa do espaço?')) void act(() => deleteSiteImage(cover), 'Foto de capa removida.');
            }}
          >
            Remover
          </button>
        )}
      </div>
    </section>
  );
}

function DescriptionSection({ initial, busy, act }: { initial: string; busy: boolean; act: Act }) {
  const [text, setText] = useState(initial);
  return (
    <section className="card admin-section" aria-labelledby="ev-texto">
      <h2 id="ev-texto">Apresentação</h2>
      <label className="field">
        <span>Texto sobre o espaço (capacidade, o que está incluso, como reservar…)</span>
        <textarea rows={6} maxLength={2000} value={text} placeholder={brand.events.defaultDescription} onChange={(e) => setText(e.target.value)} />
      </label>
      <p className="form-hint">Deixe uma linha em branco para separar parágrafos. Vazio: o site mostra o texto de exemplo acima.</p>
      <button
        type="button"
        className="btn btn-small"
        disabled={busy || text === initial}
        onClick={() => void act(() => saveEventDescription(text), 'Apresentação salva.')}
      >
        Salvar texto
      </button>
    </section>
  );
}

function GallerySection({ photos, busy, act }: { photos: AdminSiteImage[]; busy: boolean; act: Act }) {
  const [caption, setCaption] = useState('');
  const full = photos.length >= MAX_EVENT_PHOTOS;

  const move = (i: number, dir: -1 | 1) =>
    void act(async () => {
      const order = [...photos];
      [order[i], order[i + dir]] = [order[i + dir]!, order[i]!];
      for (const [idx, img] of order.entries()) await updateSiteImage(img.id, { sort_order: idx });
    }, 'Ordem atualizada.');

  return (
    <section className="card admin-section" aria-labelledby="ev-fotos">
      <h2 id="ev-fotos">
        Fotos do espaço{' '}
        <span className="form-hint">
          ({photos.length} de {MAX_EVENT_PHOTOS})
        </span>
      </h2>
      {photos.length > 0 && (
        <ul className="admin-banner-list">
          {photos.map((p, i) => (
            <li key={p.id}>
              <img src={imageUrl(p.storage_path)} alt="" />
              <div className="admin-banner-fields">
                <CaptionField photo={p} busy={busy} act={act} />
                <div className="admin-actions">
                  <button type="button" className="btn btn-small btn-secondary" disabled={busy || i === 0} onClick={() => move(i, -1)}>
                    ↑ <span className="sr-only">Subir foto {i + 1}</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-small btn-secondary"
                    disabled={busy || i === photos.length - 1}
                    onClick={() => move(i, 1)}
                  >
                    ↓ <span className="sr-only">Descer foto {i + 1}</span>
                  </button>
                  <button
                    type="button"
                    className="link-button"
                    disabled={busy}
                    onClick={() => {
                      if (window.confirm('Remover esta foto?')) void act(() => deleteSiteImage(p), 'Foto removida.');
                    }}
                  >
                    Remover
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {full ? (
        <p className="notice">A galeria já tem {MAX_EVENT_PHOTOS} fotos. Remova uma para enviar outra.</p>
      ) : (
        <div className="admin-banner-new">
          <label className="field">
            <span>Descrição da próxima foto (ex.: “Mesa posta para 40 pessoas”)</span>
            <input value={caption} maxLength={200} onChange={(e) => setCaption(e.target.value)} />
          </label>
          <FileButton
            label="Enviar foto"
            busy={busy}
            onFile={(f) =>
              void act(async () => {
                await addSiteImage('event_photo', f, caption, null, photos.length);
                setCaption('');
              }, 'Foto adicionada.')
            }
          />
        </div>
      )}
    </section>
  );
}

function CaptionField({ photo, busy, act }: { photo: AdminSiteImage; busy: boolean; act: Act }) {
  const [text, setText] = useState(photo.alt_text);
  return (
    <div className="caption-field">
      <label className="field">
        <span className="sr-only">Descrição da foto</span>
        <input value={text} maxLength={200} placeholder="Descrição da foto" onChange={(e) => setText(e.target.value)} />
      </label>
      <button
        type="button"
        className="btn btn-small btn-secondary"
        disabled={busy || text === photo.alt_text}
        onClick={() => void act(() => updateSiteImage(photo.id, { alt_text: text.trim() }), 'Descrição salva.')}
      >
        Salvar
      </button>
    </div>
  );
}
