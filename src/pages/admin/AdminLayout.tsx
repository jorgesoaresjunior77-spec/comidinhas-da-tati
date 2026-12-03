import { Suspense } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { Loading } from '../../components/LoadError';
import { useAuth } from '../../features/auth/AuthContext';

/** Moldura do painel: navegação entre as seções e saída. */
export function AdminLayout() {
  const { session, signOut } = useAuth();
  return (
    <div className="admin">
      <div className="admin-top">
        <nav className="admin-nav" aria-label="Painel">
          <NavLink to="/admin" end>
            Início
          </NavLink>
          <NavLink to="/admin/pedidos">Pedidos</NavLink>
          <NavLink to="/admin/cardapio">Cardápio</NavLink>
          <NavLink to="/admin/agenda">Agenda</NavLink>
          <NavLink to="/admin/pix">Pix</NavLink>
        </nav>
        <div className="admin-user">
          <span>{session?.user.email}</span>
          <button type="button" className="link-button" onClick={() => void signOut()}>
            Sair
          </button>
        </div>
      </div>
      <Suspense fallback={<Loading />}>
        <Outlet />
      </Suspense>
    </div>
  );
}
