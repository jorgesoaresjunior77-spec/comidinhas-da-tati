import { useEffect, useState } from 'react';
import { WhatsAppIcon } from '../components/LineIcon';
import { LoadError, Loading } from '../components/LoadError';
import { brand } from '../config/brand';
import { fetchEventInfo, fetchSiteImages } from '../features/catalog/catalogApi';
import { formatDayLong } from '../features/checkout/checkoutLogic';
import { useAsync } from '../lib/useAsync';

const load = () => Promise.all([fetchSiteImages(), fetchEventInfo()]);

/** Espaço para eventos: capa, galeria com descrições, apresentação e agenda. */
export function EventsPage() {
  const res = useAsync(load, []);
  const [open, setOpen] = useState<number | null>(null);
  useEffect(() => {
    if (open === null) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (res.status === 'loading') return <Loading />;
  if (res.status === 'error') return <LoadError onRetry={res.reload} what="o espaço para eventos" />;
  const [{ eventCover, eventPhotos }, { description, dates }] = res.data;
  const text = description.trim() || brand.events.defaultDescription;
  const waUrl = `${brand.contact.whatsappUrl}?text=${encodeURIComponent(brand.events.whatsappMessage)}`;
  const current = open !== null ? eventPhotos[open] : undefined;

  return (
    <article className="events-page">
      <header className="hero events-hero">
        {eventCover ? (
          <img className="hero-img" src={eventCover.url} alt={eventCover.alt} />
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
        <a href={waUrl} className="btn btn-block" target="_blank" rel="noreferrer">
          <WhatsAppIcon size={20} /> Reservar pelo WhatsApp
        </a>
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
                  <img src={p.url} alt={p.alt} loading="lazy" />
                </button>
                {p.alt && <p className="gallery-caption">{p.alt}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card" aria-labelledby="agenda">
        <h2 id="agenda">Agenda</h2>
        {dates.length === 0 ? (
          <p className="form-hint">Fale pelo WhatsApp para consultar as datas livres.</p>
        ) : (
          <ul className="event-dates">
            {dates.map((d) => (
              <li key={d.id}>
                <span className="event-date">{formatDayLong(d.date)}</span>
                {d.note && <span className="event-note">{d.note}</span>}
                <span className={`event-status ${d.status}`}>{d.status === 'reserved' ? 'Reservado' : 'Disponível'}</span>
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
