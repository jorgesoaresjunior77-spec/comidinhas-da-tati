import { useEffect, useRef, useState } from 'react';
import { FitImage } from './FitImage';
import { Link } from 'react-router-dom';
import { brand } from '../config/brand';
import type { MenuSection } from '../features/catalog/catalogLogic';

const STEP_MS = 2600;
const PAUSE_AFTER_TOUCH_MS = 8000;

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/**
 * Fileira de categorias que anda sozinha para a esquerda, uma por vez, e volta
 * ao início no fim. A categoria do meio dá um pulinho leve. Para quando o cliente
 * toca ou passa o mouse; com "reduzir movimento" ligado, fica parada.
 */
export function CategoryRow({ sections }: { sections: MenuSection[] }) {
  const row = useRef<HTMLUListElement>(null);
  const [center, setCenter] = useState(0);
  const pausedUntil = useRef(0);
  const hovering = useRef(false);

  // Qual item está mais perto do meio da fileira.
  useEffect(() => {
    const el = row.current;
    if (!el) return;
    const update = () => {
      const mid = el.scrollLeft + el.clientWidth / 2;
      let best = 0;
      let bestDist = Infinity;
      [...el.children].forEach((li, i) => {
        const c = (li as HTMLElement).offsetLeft + (li as HTMLElement).offsetWidth / 2;
        const d = Math.abs(c - mid);
        if (d < bestDist) {
          bestDist = d;
          best = i;
        }
      });
      setCenter(best);
    };
    update();
    el.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      el.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [sections.length]);

  useEffect(() => {
    if (reducedMotion()) return;
    const id = window.setInterval(() => {
      const el = row.current;
      if (!el || hovering.current || Date.now() < pausedUntil.current || document.hidden) return;
      const first = el.children[0] as HTMLElement | undefined;
      const second = el.children[1] as HTMLElement | undefined;
      if (!first) return;
      const step = second ? second.offsetLeft - first.offsetLeft : first.offsetWidth;
      const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4;
      el.scrollTo({ left: atEnd ? 0 : el.scrollLeft + step, behavior: 'smooth' });
    }, STEP_MS);
    return () => window.clearInterval(id);
  }, []);

  const pause = () => {
    pausedUntil.current = Date.now() + PAUSE_AFTER_TOUCH_MS;
  };

  return (
    <ul
      className="category-row"
      ref={row}
      onTouchStart={pause}
      onPointerDown={pause}
      onFocus={pause}
      onPointerEnter={() => (hovering.current = true)}
      onPointerLeave={() => (hovering.current = false)}
    >
      {sections.map((s, i) => {
        const img = s.category.imageUrl ?? s.products.find((p) => p.images[0])?.images[0]?.url ?? null;
        return (
          <li key={s.category.id} className={i === center ? 'is-center' : undefined}>
            <Link to={`/cardapio?categoria=${s.category.id}`} className="category-item">
              <span className="category-circle">
                {img ? (
                  <FitImage src={img} alt="" />
                ) : brand.logoSrc ? (
                  <img src={brand.logoSrc} alt="" className="is-logo" />
                ) : null}
              </span>
              <span className="category-name">{s.category.name}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
