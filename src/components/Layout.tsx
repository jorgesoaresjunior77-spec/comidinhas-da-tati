import { Link, NavLink, Outlet } from 'react-router-dom';
import { brand } from '../config/brand';
import { useCart } from '../features/cart/CartContext';

export function Layout() {
  const { itemCount } = useCart();
  return (
    <div className="app-shell">
      <header className="site-header">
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
            {brand.logoSrc ? <img src={brand.logoSrc} alt={brand.storeName} width={88} height={86} /> : brand.name}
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
      <main id="conteudo" tabIndex={-1}>
        <div className="container">
          <Outlet />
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
              WhatsApp:{' '}
              <a href={brand.contact.whatsappUrl} target="_blank" rel="noreferrer">
                {brand.contact.whatsappDisplay}
              </a>
            </li>
            <li>
              Instagram:{' '}
              <a href={brand.contact.instagramUrl} target="_blank" rel="noreferrer">
                {brand.contact.instagramHandle}
              </a>
            </li>
            <li>
              Retirada:{' '}
              <a
                href={brand.contact.mapsUrl}
                target="_blank"
                rel="noreferrer"
              >
                {brand.contact.address}
              </a>
            </li>
          </ul>
        </div>
      </footer>
    </div>
  );
}
