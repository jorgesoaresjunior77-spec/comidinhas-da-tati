import { useEffect } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { brand } from '../config/brand';
import { useAuth } from '../features/auth/AuthContext';
import { useCart } from '../features/cart/CartContext';
import { useCustomer } from '../features/customer/CustomerContext';
import { CustomerSignupPage } from '../pages/CustomerSignupPage';
import { useAutoUpdate } from '../lib/useAutoUpdate';
import { LineIcon, WhatsAppIcon } from './LineIcon';
import { PullToRefresh } from './PullToRefresh';

export function Layout() {
  const { itemCount } = useCart();
  const { session, isAdmin, signOut } = useAuth();
  const navigate = useNavigate();
  const { profile } = useCustomer();
  const { pathname } = useLocation();
  // Cliente novo vê primeiro o cadastro rápido (sem senha). Painel, termos e o
  // acompanhamento de um pedido abrem direto.
  const needsSignup =
    !profile && !session && !pathname.startsWith('/admin') && pathname !== '/termos' && !pathname.startsWith('/pedido/');
  const isHome = pathname === '/' && !needsSignup;
  useAutoUpdate();
  // Cor da barra do navegador no celular: na capa, o tom escuro do alto da foto da Tati
  // (a foto parece começar no topo da tela); nas outras páginas, a cor do cabeçalho.
  useEffect(() => {
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', isHome ? '#2e1f1c' : '#a65f59');
  }, [isHome]);
  return (
    <div className="app-shell">
      <PullToRefresh />
      <header className={`site-header${isHome ? ' is-overlay' : ''}`}>
        {/* HashRouter: "#conteudo" mudaria a rota, então o atalho só move o foco. */}
        <a
          className="skip-link"
          href="#/"
          onClick={(e) => {
            e.preventDefault();
            document.getElementById('conteudo')?.focus();
          }}
        >
          Pular para o conteúdo
        </a>
        <div className="container">
          <Link to="/" className="brand-link" aria-label={`${brand.name} — início`}>
            {brand.logoSrc ? <img src={brand.logoSrc} alt={brand.storeName} width={124} height={122} /> : brand.name}
          </Link>
          <nav className="site-nav" aria-label="Principal">
            <NavLink to="/carrinho" className="cart-pill" aria-label={`Carrinho, ${itemCount} ${itemCount === 1 ? 'item' : 'itens'}`}>
              <LineIcon name="cart" size={22} />
              <span className="count" aria-hidden="true">
                {itemCount}
              </span>
            </NavLink>
            {isAdmin && (
              <Link to="/admin" className="nav-exit nav-admin">
                ADM
              </Link>
            )}
            {/* Sempre visível: "Sair" para quem entrou no painel neste aparelho, "Entrar" para os demais. */}
            {session ? (
              <button
                type="button"
                className="nav-exit"
                onClick={() => {
                  void signOut().then(() => navigate('/'));
                }}
              >
                <LineIcon name="logout" size={14} />
                Sair
              </button>
            ) : (
              <Link to="/admin/entrar" className="nav-exit">
                Entrar
              </Link>
            )}
          </nav>
        </div>
      </header>
      <main id="conteudo" tabIndex={-1} className={isHome ? 'is-home' : undefined}>
        <div className="container">
          {needsSignup ? <CustomerSignupPage /> : <Outlet />}
        </div>
      </main>
      <footer className="site-footer">
        <div className="container footer-grid">
          <div>
            <strong className="footer-brand">{brand.name}</strong>
            <span className="footer-script">Comida de casa, feita com carinho</span>
            <span>{brand.storeName} · pedidos para retirada no local</span>
          </div>
          <ul className="footer-contacts">
            <li>
              <WhatsAppIcon size={20} />
              <a href={brand.contact.whatsappUrl} target="_blank" rel="noreferrer">
                WhatsApp {brand.contact.whatsappDisplay}
              </a>
            </li>
            <li>
              <span className="footer-icon" aria-hidden="true">
                @
              </span>
              <a href={brand.contact.instagramUrl} target="_blank" rel="noreferrer">
                Instagram {brand.contact.instagramHandle}
              </a>
            </li>
            <li>
              <span className="footer-icon" aria-hidden="true">
                <LineIcon name="pin" size={16} />
              </span>
              <a href={brand.contact.mapsUrl} target="_blank" rel="noreferrer">
                {brand.contact.address}
              </a>
            </li>
          </ul>
        </div>
        <div className="container footer-legal">
          <span className="footer-links">
            {profile && <Link to="/meus-dados">Meus dados</Link>}
            <Link to="/termos">Termos de uso e privacidade</Link>
          </span>
          <span>
            App feito por <strong>Aura Lab</strong>
          </span>
        </div>
      </footer>
    </div>
  );
}
