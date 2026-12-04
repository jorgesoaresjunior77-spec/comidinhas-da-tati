import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import { App } from './App';
import { CartProvider } from './features/cart/CartContext';
import { AuthProvider } from './features/auth/AuthContext';
import { CustomerProvider } from './features/customer/CustomerContext';
import './styles/theme.css';
import './styles/global.css';

// HashRouter: as rotas ficam após "#" (ex.: /#/cardapio). Assim o GitHub Pages
// sempre serve o index.html e recarregar uma página interna não dá 404.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <AuthProvider>
        <CustomerProvider>
          <CartProvider>
            <App />
          </CartProvider>
        </CustomerProvider>
      </AuthProvider>
    </HashRouter>
  </StrictMode>,
);
