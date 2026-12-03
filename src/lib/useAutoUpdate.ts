import { useEffect } from 'react';

const CHECK_EVERY_MS = 5 * 60 * 1000;
const RELOADED_KEY = 'cdt.reloadedFor';

/**
 * Celulares guardam o site antigo por um tempo (cache do navegador e do GitHub
 * Pages). O app confere /version.json sem cache ao abrir, ao voltar para a aba
 * e a cada 5 minutos; se houver publicação nova, recarrega uma vez com um
 * endereço novo (?v=...), o que força o navegador a buscar a página atual.
 */
export function useAutoUpdate() {
  useEffect(() => {
    if (!import.meta.env.PROD) return;
    let stopped = false;

    const check = async () => {
      try {
        const res = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) return;
        const { build } = (await res.json()) as { build?: string };
        if (stopped || !build || build === __BUILD_ID__) return;
        // Uma tentativa por versão: se o cache ainda servir a página antiga, não entra em ciclo.
        if (sessionStorage.getItem(RELOADED_KEY) === build) return;
        sessionStorage.setItem(RELOADED_KEY, build);
        window.location.replace(`${window.location.pathname}?v=${encodeURIComponent(build)}${window.location.hash}`);
      } catch {
        // Sem conexão: tenta de novo mais tarde.
      }
    };

    void check();
    const onVisible = () => document.visibilityState === 'visible' && void check();
    document.addEventListener('visibilitychange', onVisible);
    const id = window.setInterval(() => void check(), CHECK_EVERY_MS);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(id);
    };
  }, []);
}
