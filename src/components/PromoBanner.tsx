import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { FitImage } from './FitImage';
import type { SiteImage } from '../features/catalog/catalogApi';

const INTERVAL_MS = 10_000;

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Banners de promoção (até 6). Passam sozinhos a cada 10 s, e o cliente arrasta
 * com o dedo (rolagem horizontal com "snap"). Para enquanto o cliente toca,
 * passa o mouse ou navega pelo teclado; o botão de pausa atende quem precisa
 * parar o movimento. Com "reduzir movimento" ligado, começa parado.
 */
export function PromoBanner({ banners }: { banners: SiteImage[] }) {
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(prefersReducedMotion);
  const [holding, setHolding] = useState(false);
  const many = banners.length > 1;

  const goTo = useCallback((i: number) => {
    const el = track.current;
    if (!el) return;
    el.scrollTo({ left: i * el.clientWidth, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }, []);

  // Índice atual acompanha a rolagem (inclusive quando o cliente arrasta).
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const onScroll = () => setIndex(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!many || paused || holding) return;
    const id = window.setInterval(() => {
      if (document.hidden) return;
      goTo((index + 1) % banners.length);
    }, INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [many, paused, holding, index, banners.length, goTo]);

  if (banners.length === 0) return null;

  return (
    <section
      className="promo"
      aria-roledescription="carrossel"
      aria-label="Promoções"
      onPointerEnter={() => setHolding(true)}
      onPointerLeave={() => setHolding(false)}
      onFocus={() => setHolding(true)}
      onBlur={() => setHolding(false)}
      onTouchStart={() => setHolding(true)}
      onTouchEnd={() => window.setTimeout(() => setHolding(false), INTERVAL_MS)}
    >
      <div className="promo-track" ref={track}>
        {banners.map((b, i) => {
          const img = <FitImage src={b.url} alt={b.alt} loading={i === 0 ? 'eager' : 'lazy'} draggable={false} />;
          return (
            <div
              key={b.id}
              className="promo-slide"
              role="group"
              aria-roledescription="slide"
              aria-label={`${i + 1} de ${banners.length}`}
            >
              {b.link ? (
                <Link to={b.link} tabIndex={i === index ? 0 : -1}>
                  {img}
                </Link>
              ) : (
                img
              )}
            </div>
          );
        })}
      </div>
      {many && (
        <div className="promo-controls">
          <div className="promo-dots">
            {banners.map((b, i) => (
              <button
                key={b.id}
                type="button"
                className="promo-dot"
                aria-label={`Ver promoção ${i + 1}`}
                aria-current={i === index ? 'true' : undefined}
                onClick={() => goTo(i)}
              />
            ))}
          </div>
          <button
            type="button"
            className="promo-pause"
            aria-label={paused ? 'Continuar passando as promoções' : 'Pausar as promoções'}
            onClick={() => setPaused((p) => !p)}
          >
            <span aria-hidden="true">{paused ? '▶' : '❚❚'}</span>
          </button>
        </div>
      )}
    </section>
  );
}
