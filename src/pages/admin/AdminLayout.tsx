import { Suspense } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { Loading } from '../../components/LoadError';
import { useAuth } from '../../features/auth/AuthContext';
import { alertTitle } from '../../features/admin/adminLogic';
import { useOrderAlerts } from '../../features/admin/useOrderAlerts';

/** Moldura do painel: navegação, avisos de pedido novo e saída. */
export function AdminLayout() {
  const { session, signOut } = useAuth();
  const alerts = useOrderAlerts();
  return (
    <div className="admin">
      <div className="admin-top">
        <nav className="admin-nav" aria-label="Painel">
          <NavLink to="/admin" end>
            Início
          </NavLink>
          <NavLink to="/admin/pedidos">Pedidos</NavLink>
          <NavLink to="/admin/cardapio">Produtos</NavLink>
          <NavLink to="/admin/imagens">Imagens e banners</NavLink>
          <NavLink to="/admin/eventos">Espaço para eventos</NavLink>
          <NavLink to="/admin/agenda">Horários de retirada</NavLink>
          <NavLink to="/admin/pix">Chave Pix</NavLink>
        </nav>
        <div className="admin-user">
          {alerts.soundOn ? (
            <button type="button" className="link-button" onClick={alerts.disable} aria-pressed="true">
              Som de aviso: ligado
            </button>
          ) : (
            <button type="button" className="btn btn-small" onClick={() => void alerts.enable()}>
              Ativar aviso de pedido
            </button>
          )}
          <span>{session?.user.email}</span>
          <button type="button" className="link-button" onClick={() => void signOut()}>
            Sair
          </button>
        </div>
      </div>

      <div aria-live="polite" role="status">
        {alerts.items.length > 0 && (
          <section className="alert-banner" aria-label="Avisos novos">
            <strong>{alertTitle(alerts.items)}</strong>
            <ul>
              {alerts.items.slice(-5).map((a) => (
                <li key={`${a.kind}:${a.id}`}>
                  <Link to={`/admin/pedidos/${a.id}`} onClick={() => alerts.dismiss(a.id)}>
                    {a.kind === 'order' ? 'Pedido' : 'Pix avisado'} {a.code} · {a.customer_name}
                  </Link>
                </li>
              ))}
            </ul>
            <div className="alert-actions">
              <Link to="/admin/pedidos" className="btn btn-small" onClick={() => alerts.dismiss()}>
                Ver pedidos
              </Link>
              <button type="button" className="link-button" onClick={() => alerts.dismiss()}>
                Dispensar
              </button>
            </div>
          </section>
        )}
      </div>

      <Suspense fallback={<Loading />}>
        <Outlet />
      </Suspense>
    </div>
  );
}
