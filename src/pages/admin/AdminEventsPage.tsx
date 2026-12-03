import { useState } from 'react';
import { Link } from 'react-router-dom';
import { LoadError, Loading } from '../../components/LoadError';
import { brand } from '../../config/brand';
import {
  MAX_EVENT_PHOTOS,
  addEventDate,
  addSiteImage,
  deleteEventDate,
  deleteSiteImage,
  getEventDescription,
  imageUrl,
  listEventDates,
  listSiteImages,
  saveEventDescription,
  setSingleImage,
  updateSiteImage,
  type AdminEventDate,
  type AdminSiteImage,
} from '../../features/admin/adminApi';
import { adminErrorMessage, localISODate } from '../../features/admin/adminLogic';
import { formatDayLong } from '../../features/checkout/checkoutLogic';
import { useAsync } from '../../lib/useAsync';
import { FileButton } from './AdminImagesPage';

type Msg = { kind: 'ok' | 'error'; text: string } | null;
type Act = (fn: () => Promise<void>, ok: string) => Promise<void>;

const load = () => Promise.all([listSiteImages(), getEventDescription(), listEventDates()]);

/** Espaço para eventos: capa, texto de apresentação, galeria e agenda. */
export function AdminEventsPage() {
  const res = useAsync(load, []);
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);

  if (res.status === 'loading') return <Loading />;
  if (res.status === 'error') return <LoadError onRetry={res.reload} what="o espaço para eventos" />;
  const [images, description, dates] = res.data;
  const cover = images.find((i) => i.kind === 'event_cover') ?? null;
  const photos = images.filter((i) => i.kind === 'event_photo');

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
        Aparece na página inicial e na página <Link to="/eventos">Espaço para eventos</Link>.
      </p>
      {msg && (
        <p className={`notice ${msg.kind === 'ok' ? 'notice-success' : 'notice-error'}`} role="status">
          {msg.text}
        </p>
      )}
      <CoverSection cover={cover} busy={busy} act={act} />
      <DescriptionSection key={description} initial={description} busy={busy} act={act} />
      <GallerySection photos={photos} busy={busy} act={act} />
      <DatesSection dates={dates} busy={busy} act={act} />
    </>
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

function DatesSection({ dates, busy, act }: { dates: AdminEventDate[]; busy: boolean; act: Act }) {
  const today = localISODate();
  const [date, setDate] = useState(today);
  const [status, setStatus] = useState<AdminEventDate['status']>('reserved');
  const [note, setNote] = useState('');
  const upcoming = dates.filter((d) => d.event_date >= today);

  return (
    <section className="card admin-section" aria-labelledby="ev-agenda">
      <h2 id="ev-agenda">Agenda</h2>
      <p className="form-hint">
        Datas que aparecem para o cliente, de hoje em diante. A nota é pública: não coloque nome nem telefone de cliente.
      </p>
      {upcoming.length === 0 ? (
        <p className="form-hint">Nenhuma data cadastrada.</p>
      ) : (
        <ul className="event-dates">
          {upcoming.map((d) => (
            <li key={d.id}>
              <span className="event-date">{formatDayLong(d.event_date)}</span>
              {d.note && <span className="event-note">{d.note}</span>}
              <span className={`event-status ${d.status}`}>{d.status === 'reserved' ? 'Reservado' : 'Disponível'}</span>
              <button
                type="button"
                className="link-button"
                disabled={busy}
                onClick={() => void act(() => deleteEventDate(d.id), 'Data removida.')}
              >
                Remover
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="admin-banner-new">
        <div className="field-row">
          <label className="field">
            <span>Data</span>
            <input type="date" min={today} value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="field">
            <span>Situação</span>
            <select value={status} onChange={(e) => setStatus(e.target.value as AdminEventDate['status'])}>
              <option value="reserved">Reservado</option>
              <option value="available">Disponível</option>
            </select>
          </label>
        </div>
        <label className="field">
          <span>Nota (opcional, ex.: “Tarde livre”)</span>
          <input value={note} maxLength={80} onChange={(e) => setNote(e.target.value)} />
        </label>
        <button
          type="button"
          className="btn btn-small"
          disabled={busy || !date}
          onClick={() =>
            void act(async () => {
              await addEventDate({ event_date: date, status, note: note.trim() });
              setNote('');
            }, 'Data adicionada.')
          }
        >
          Adicionar data
        </button>
      </div>
    </section>
  );
}
