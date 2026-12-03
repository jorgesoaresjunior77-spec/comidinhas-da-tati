import { Link, NavLink, Outlet } from 'react-router-dom';
import { brand } from '../config/brand';
import { useCart } from '../features/cart/CartContext';

export function Layout() {
  const { itemCount } = useCart();
  return (
    <div className="app-shell">
      <header className="site-header">
        <div className="container">
          <Link to="/" className="brand-link" aria-label={`${brand.name} — início`}>
            {brand.logoSrc ? <img src={brand.logoSrc} alt={brand.name} /> : brand.name}
          </Link>
          <nav className="site-nav" aria-label="Principal">
            <NavLink to="/cardapio">Cardápio</NavLink>
            <NavLink to="/carrinho" className="cart-pill">
              Carrinho
              <span className="count" aria-label={`${itemCount} itens`}>
                {itemCount}
              </span>
            </NavLink>
          </nav>
        </div>
      </header>
      <main>
        <div className="container">
          <Outlet />
        </div>
      </main>
      <footer className="site-footer">
        <div className="container">
          {brand.name} · Pedidos para retirada no local
          {brand.visualIdentityIsProvisional && (
            <>
              {' '}
              · <span title="Cores, logotipo e fotos ainda serão substituídos pelos oficiais">identidade visual provisória</span>
            </>
          )}
        </div>
      </footer>
    </div>
  );
}
