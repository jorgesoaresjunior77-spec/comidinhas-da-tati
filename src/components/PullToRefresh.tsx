import { useEffect, useRef, useState } from 'react';

const TRIGGER = 80; // px puxados para atualizar
const MAX = 120;

/**
 * Puxar a tela para baixo (no topo da página) recarrega o app. Só toque.
 * O "puxar" nativo do navegador fica desligado no CSS (overscroll-behavior)
 * para não atualizar duas vezes; este funciona também com o app instalado.
 */
export function PullToRefresh() {
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const pullRef = useRef(0);

  useEffect(() => {
    const onStart = (e: TouchEvent) => {
      if (window.scrollY > 0 || e.touches.length !== 1) return;
      const t = e.touches[0]!;
      start.current = { x: t.clientX, y: t.clientY };
    };
    const onMove = (e: TouchEvent) => {
      if (!start.current) return;
      const t = e.touches[0]!;
      const dy = t.clientY - start.current.y;
      const dx = Math.abs(t.clientX - start.current.x);
      if (dy <= 0 || dx > dy || window.scrollY > 0) {
        start.current = null;
        pullRef.current = 0;
        setPull(0);
        return;
      }
      // Resistência: quanto mais puxa, menos anda.
      const v = Math.min(MAX, dy * 0.5);
      pullRef.current = v;
      setPull(v);
    };
    const onEnd = () => {
      if (!start.current) return;
      start.current = null;
      if (pullRef.current >= TRIGGER) {
        setRefreshing(true);
        window.location.reload();
      } else {
        pullRef.current = 0;
        setPull(0);
      }
    };
    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchmove', onMove, { passive: true });
    window.addEventListener('touchend', onEnd);
    window.addEventListener('touchcancel', onEnd);
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', onEnd);
    };
  }, []);

  if (pull === 0 && !refreshing) return null;
  const ready = pull >= TRIGGER || refreshing;
  return (
    <div className="ptr" style={{ transform: `translate(-50%, ${refreshing ? TRIGGER : pull}px)` }} role="status">
      <span className={`ptr-spinner${refreshing ? ' is-spinning' : ''}`} style={{ transform: `rotate(${pull * 3}deg)` }} aria-hidden="true">
        ↻
      </span>
      <span className="sr-only">{refreshing ? 'Atualizando…' : ready ? 'Solte para atualizar' : 'Puxe para atualizar'}</span>
    </div>
  );
}
