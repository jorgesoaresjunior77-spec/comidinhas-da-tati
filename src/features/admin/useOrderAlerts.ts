import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchActivityMarks, fetchActivitySince, type ActivityMarks } from './adminApi';
import { advanceMarks, alertTitle, mergeAlerts, type AlertItem } from './adminLogic';

const POLL_MS = 30_000;
const PREF_KEY = 'cdt.admin.alerts.v1';
const ORDERS_CHANGED = 'cdt:orders-changed';

/** Telas do painel recarregam quando o aviso detecta novidade. */
export function useOnOrdersChanged(reload: () => void) {
  useEffect(() => {
    window.addEventListener(ORDERS_CHANGED, reload);
    return () => window.removeEventListener(ORDERS_CHANGED, reload);
  }, [reload]);
}

/** Dois bipes curtos, gerados no navegador (sem arquivo de áudio). */
function beep(ctx: AudioContext) {
  const now = ctx.currentTime;
  [0, 0.25].forEach((offset, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = i === 0 ? 880 : 1175;
    gain.gain.setValueAtTime(0.0001, now + offset);
    gain.gain.exponentialRampToValueAtTime(0.3, now + offset + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.2);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now + offset);
    osc.stop(now + offset + 0.22);
  });
}

/**
 * Enquanto o painel está aberto, confere a cada 30 s se chegaram pedidos novos
 * ou avisos de Pix. Avisa com som (se ativado), notificação do navegador (se
 * permitida) e contador no título da aba.
 */
export function useOrderAlerts() {
  const [items, setItems] = useState<AlertItem[]>([]);
  const [soundOn, setSoundOn] = useState(() => localStorage.getItem(PREF_KEY) === 'on');
  const marks = useRef<ActivityMarks | null>(null);
  const audio = useRef<AudioContext | null>(null);
  const soundRef = useRef(soundOn);
  soundRef.current = soundOn;

  const notify = useCallback((fresh: AlertItem[]) => {
    if (soundRef.current && audio.current) {
      void audio.current.resume().then(() => audio.current && beep(audio.current));
    }
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      const first = fresh[0]!;
      try {
        new Notification(`Comidinhas da Tati: ${alertTitle(fresh)}`, {
          body: fresh.map((a) => `${a.code} · ${a.customer_name}`).join('\n'),
          tag: `cdt-${first.kind}-${first.id}`,
        });
      } catch {
        // Alguns celulares só permitem notificação via service worker: fica a faixa e o som.
      }
    }
  }, []);

  useEffect(() => {
    let alive = true;
    let timer: number | undefined;
    const tick = async () => {
      try {
        if (!marks.current) {
          marks.current = await fetchActivityMarks();
        } else {
          const incoming = await fetchActivitySince(marks.current);
          if (!alive) return;
          if (incoming.length) {
            marks.current = advanceMarks(marks.current, incoming);
            window.dispatchEvent(new Event(ORDERS_CHANGED));
            setItems((cur) => {
              const next = mergeAlerts(cur, incoming);
              if (next.length > cur.length) notify(next.slice(cur.length));
              return next;
            });
          }
        }
      } catch {
        // Sem conexão: tenta de novo no próximo ciclo.
      }
      if (alive) timer = window.setTimeout(tick, POLL_MS);
    };
    void tick();
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [notify]);

  // Contador no título da aba.
  useEffect(() => {
    const base = document.title.replace(/^\(\d+\) /, '');
    document.title = items.length ? `(${items.length}) ${base}` : base;
    return () => {
      document.title = document.title.replace(/^\(\d+\) /, '');
    };
  }, [items.length]);

  /** Precisa de um toque/clique: navegadores só liberam som e notificação assim. */
  const enable = useCallback(async () => {
    try {
      audio.current ??= new AudioContext();
      await audio.current.resume();
      beep(audio.current);
    } catch {
      // Sem áudio neste navegador.
    }
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      try {
        await Notification.requestPermission();
      } catch {
        // ignora
      }
    }
    localStorage.setItem(PREF_KEY, 'on');
    setSoundOn(true);
  }, []);

  const disable = useCallback(() => {
    localStorage.setItem(PREF_KEY, 'off');
    setSoundOn(false);
  }, []);

  // Preferência salva: o áudio só "acorda" no primeiro toque na página.
  useEffect(() => {
    if (!soundOn || audio.current) return;
    const wake = () => {
      try {
        audio.current ??= new AudioContext();
        void audio.current.resume();
      } catch {
        // ignora
      }
    };
    window.addEventListener('pointerdown', wake, { once: true });
    window.addEventListener('keydown', wake, { once: true });
    return () => {
      window.removeEventListener('pointerdown', wake);
      window.removeEventListener('keydown', wake);
    };
  }, [soundOn]);

  const dismiss = useCallback((id?: string) => {
    setItems((cur) => (id ? cur.filter((a) => a.id !== id) : []));
  }, []);

  return { items, soundOn, enable, disable, dismiss };
}
