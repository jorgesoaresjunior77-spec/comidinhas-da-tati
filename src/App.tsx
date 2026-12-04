import { lazy, Suspense, type ComponentType } from 'react';
import { Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { Loading } from './components/LoadError';
import { HomePage } from './pages/HomePage';
import { MenuPage } from './pages/MenuPage';
import { ProductPage } from './pages/ProductPage';
import { CartPage } from './pages/CartPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { OrderStatusPage } from './pages/OrderStatusPage';
import { AdminLoginPage } from './pages/admin/AdminLoginPage';
import { RequireAdmin } from './features/auth/RequireAdmin';
import { NotFoundPage } from './pages/NotFoundPage';
import { EventsPage } from './pages/EventsPage';
import { TermsPage } from './pages/TermsPage';
import { MyDataPage } from './pages/CustomerSignupPage';

// O painel é carregado sob demanda: clientes não baixam esse código.
const named = <K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) =>
  lazy(() => load().then((m) => ({ default: m[name] })));

const AdminLayout = named(() => import('./pages/admin/AdminLayout'), 'AdminLayout');
const AdminDashboardPage = named(() => import('./pages/admin/AdminDashboardPage'), 'AdminDashboardPage');
const AdminOrdersPage = named(() => import('./pages/admin/AdminOrdersPage'), 'AdminOrdersPage');
const AdminOrderDetailPage = named(() => import('./pages/admin/AdminOrderDetailPage'), 'AdminOrderDetailPage');
const AdminMenuPage = named(() => import('./pages/admin/AdminMenuPage'), 'AdminMenuPage');
const AdminProductEditPage = named(() => import('./pages/admin/AdminProductEditPage'), 'AdminProductEditPage');
const AdminAgendaPage = named(() => import('./pages/admin/AdminAgendaPage'), 'AdminAgendaPage');
const AdminImagesPage = named(() => import('./pages/admin/AdminImagesPage'), 'AdminImagesPage');
const AdminEventsPage = named(() => import('./pages/admin/AdminEventsPage'), 'AdminEventsPage');
const AdminPixPage = named(() => import('./pages/admin/AdminPixPage'), 'AdminPixPage');

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="cardapio" element={<MenuPage />} />
        <Route path="eventos" element={<EventsPage />} />
        <Route path="termos" element={<TermsPage />} />
        <Route path="meus-dados" element={<MyDataPage />} />
        <Route path="produto/:productId" element={<ProductPage />} />
        <Route path="carrinho" element={<CartPage />} />
        <Route path="finalizar" element={<CheckoutPage />} />
        <Route path="pedido/:orderCode" element={<OrderStatusPage />} />
        <Route path="admin/entrar" element={<AdminLoginPage />} />
        <Route path="admin" element={<RequireAdmin />}>
          <Route
            element={
              <Suspense fallback={<Loading />}>
                <AdminLayout />
              </Suspense>
            }
          >
            <Route index element={<AdminDashboardPage />} />
            <Route path="pedidos" element={<AdminOrdersPage />} />
            <Route path="pedidos/:orderId" element={<AdminOrderDetailPage />} />
            <Route path="cardapio" element={<AdminMenuPage />} />
            <Route path="cardapio/novo" element={<AdminProductEditPage />} />
            <Route path="cardapio/:productId" element={<AdminProductEditPage />} />
            <Route path="agenda" element={<AdminAgendaPage />} />
            <Route path="imagens" element={<AdminImagesPage />} />
            <Route path="eventos" element={<AdminEventsPage />} />
            <Route path="pix" element={<AdminPixPage />} />
          </Route>
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
