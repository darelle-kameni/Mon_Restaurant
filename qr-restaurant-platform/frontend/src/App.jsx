import { Link, matchPath, useLocation } from './router';
import RequireAuth from './components/RequireAuth';
import LandingPage from './pages/LandingPage';
import ScanPage from './pages/ScanPage';
import LoginPage from './pages/LoginPage';
import PublicMenuPage from './pages/PublicMenuPage';
import CheckoutPage from './pages/CheckoutPage';
import OrderTrackingPage from './pages/OrderTrackingPage';
import StaffHome from './pages/StaffHome';
import KitchenScreen from './pages/KitchenScreen';
import CashierScreen from './pages/CashierScreen';
import CashSessionPage from './pages/CashSessionPage';
import PaymentSettingsPage from './pages/PaymentSettingsPage';
import DashboardPage from './pages/DashboardPage';
import GoogleCallbackPage from './pages/GoogleCallbackPage';
import MenuManager from './pages/MenuManager';
import TablesManager from './pages/TablesManager';
import ReportsPage from './pages/ReportsPage';
import AppearancePage from './pages/AppearancePage';
import StaffManager from './pages/StaffManager';
import PlatformAdmin from './pages/PlatformAdmin';
import { Button } from './components/ui';

function NotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-5">
      <div className="card max-w-md p-6 text-center">
        <p className="eyebrow">Erreur 404</p>
        <h1 className="mt-2 font-display text-2xl font-bold text-ink">Page introuvable</h1>
        <p className="mt-2 text-sm text-muted">
          Le lien est peut-être incomplet ou la page a été déplacée.
        </p>
        <Button as={Link} to="/" className="mt-5">
          Retour à l’accueil
        </Button>
      </div>
    </div>
  );
}

export default function App() {
  const { pathname } = useLocation();

  if (pathname === '/') return <LandingPage />;
  if (pathname === '/scan') return <ScanPage />;
  if (pathname === '/login') return <LoginPage />;
  if (pathname === '/auth/google') return <GoogleCallbackPage />;
  if (pathname === '/cart') return <CheckoutPage />;

  let params = matchPath('/menu/:token', pathname);
  if (params) return <PublicMenuPage key={params.token} token={params.token} />;

  params = matchPath('/order/:trackingToken', pathname);
  if (params) return <OrderTrackingPage key={params.trackingToken} trackingToken={params.trackingToken} />;

  if (pathname === '/staff') {
    return (
      <RequireAuth roles={['manager', 'cook', 'server', 'cashier']}>
        <StaffHome />
      </RequireAuth>
    );
  }
  if (pathname === '/staff/dashboard') {
    return (
      <RequireAuth roles={['manager']}>
        <DashboardPage />
      </RequireAuth>
    );
  }
  if (pathname === '/staff/kitchen') {
    return (
      <RequireAuth roles={['manager', 'cook', 'server']}>
        <KitchenScreen />
      </RequireAuth>
    );
  }
  if (pathname === '/staff/cashier') {
    return (
      <RequireAuth roles={['manager', 'cashier']}>
        <CashierScreen />
      </RequireAuth>
    );
  }
  if (pathname === '/staff/caisse') {
    return (
      <RequireAuth roles={['manager', 'cashier']}>
        <CashSessionPage />
      </RequireAuth>
    );
  }
  if (pathname === '/staff/paiement') {
    return (
      <RequireAuth roles={['manager']}>
        <PaymentSettingsPage />
      </RequireAuth>
    );
  }
  if (pathname === '/staff/menu') {
    return (
      <RequireAuth roles={['manager', 'cook']}>
        <MenuManager />
      </RequireAuth>
    );
  }
  if (pathname === '/staff/tables') {
    return (
      <RequireAuth roles={['manager', 'server', 'cashier']}>
        <TablesManager />
      </RequireAuth>
    );
  }
  if (pathname === '/staff/reports') {
    return (
      <RequireAuth roles={['manager']}>
        <ReportsPage />
      </RequireAuth>
    );
  }
  if (pathname === '/staff/appearance') {
    return (
      <RequireAuth roles={['manager']}>
        <AppearancePage />
      </RequireAuth>
    );
  }
  if (pathname === '/staff/staff') {
    return (
      <RequireAuth roles={['manager']}>
        <StaffManager />
      </RequireAuth>
    );
  }
  if (pathname === '/admin') {
    return (
      <RequireAuth roles={['admin']}>
        <PlatformAdmin />
      </RequireAuth>
    );
  }
  return <NotFound />;
}
