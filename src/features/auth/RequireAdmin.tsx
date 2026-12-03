import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { EmptyState } from '../../components/EmptyState';
import { isSupabaseConfigured } from '../../lib/supabase';
import { useAuth } from './AuthContext';

/**
 * Protege as rotas do painel na interface. A proteção real dos dados é feita
 * no banco (RLS + public.is_admin()); isto só evita mostrar telas vazias.
 */
export function RequireAdmin() {
  const { loading, session, isAdmin, signOut } = useAuth();
  const location = useLocation();

  if (!isSupabaseConfigured) {
    return (
      <EmptyState icon="🔐" title="Painel da equipe" level={1}>
        <p>Configure o Supabase para habilitar o login de administradores.</p>
      </EmptyState>
    );
  }
  if (loading) {
    return (
      <p className="empty-state" role="status">
        Verificando acesso…
      </p>
    );
  }
  if (!session) {
    return <Navigate to="/admin/entrar" replace state={{ from: location.pathname }} />;
  }
  if (!isAdmin) {
    return (
      <EmptyState icon="⛔" title="Acesso não autorizado" level={1}>
        <p>Esta conta não tem permissão de administrador.</p>
        <button type="button" className="btn btn-secondary" onClick={() => void signOut()}>
          Sair
        </button>
      </EmptyState>
    );
  }
  return <Outlet />;
}
