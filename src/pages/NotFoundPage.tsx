import { Link } from 'react-router-dom';
import { EmptyState } from '../components/EmptyState';

export function NotFoundPage() {
  return (
    <EmptyState icon="🤔" title="Página não encontrada" level={1}>
      <Link to="/" className="btn">
        Ir para o início
      </Link>
    </EmptyState>
  );
}
