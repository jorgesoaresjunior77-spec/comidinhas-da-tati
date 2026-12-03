import { EmptyState } from './EmptyState';

export function LoadError({ onRetry, what = 'as informações' }: { onRetry: () => void; what?: string }) {
  return (
    <EmptyState icon="⚠️" title="Algo deu errado">
      <p role="alert">Não foi possível carregar {what}. Verifique sua conexão.</p>
      <button type="button" className="btn btn-secondary" onClick={onRetry}>
        Tentar novamente
      </button>
    </EmptyState>
  );
}

export function Loading({ label = 'Carregando…' }: { label?: string }) {
  return (
    <p className="empty-state" role="status">
      {label}
    </p>
  );
}
