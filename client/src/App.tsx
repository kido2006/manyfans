import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { StoreProvider } from './context/StoreContext';
import { LangProvider } from './context/LangContext';

import { Navbar } from './components/Navbar';
import { CartDrawer } from './components/CartDrawer';
import { CompareModal } from './components/CompareModal';
import { AuthModal } from './components/AuthModal';
import { DevSandboxDrawer } from './components/DevSandboxDrawer';
import { ToastContainer } from './components/Toast';

import { HomePage } from './pages/HomePage';
import { VerifyEmailPage } from './pages/VerifyEmailPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { ProfilePage } from './pages/ProfilePage';
import { CheckoutPage } from './pages/CheckoutPage';
import { BankTransferPage } from './pages/BankTransferPage';
import { OrderConfirmationPage } from './pages/OrderConfirmationPage';
import { MyOrdersPage } from './pages/MyOrdersPage';

import { AdminLayout } from './pages/admin/AdminLayout';
import { ProductsPage } from './pages/admin/ProductsPage';
import { InventoryPage } from './pages/admin/InventoryPage';
import { OrdersPage } from './pages/admin/OrdersPage';
import { ReturnsPage } from './pages/admin/ReturnsPage';
import { AccountsPage } from './pages/admin/AccountsPage';
import { PoliciesPage } from './pages/admin/PoliciesPage';
import { ReportsPage } from './pages/admin/ReportsPage';

function StorefrontLayout() {
  return (
    <div className="min-h-screen flex flex-col bg-white">
      <Navbar />
      <main className="flex-1">
        <Outlet />
      </main>
    </div>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <LangProvider>
        <AuthProvider>
          <StoreProvider>
            <Routes>
              {/* Public & Customer Storefront Routes */}
              <Route element={<StorefrontLayout />}>
                <Route path="/" element={<HomePage />} />
                <Route path="/verify-email" element={<VerifyEmailPage />} />
                <Route path="/reset-password" element={<ResetPasswordPage />} />
                <Route path="/profile" element={<ProfilePage />} />
                <Route path="/checkout" element={<CheckoutPage />} />
                <Route path="/orders" element={<MyOrdersPage />} />
                <Route path="/orders/:orderNo/transfer" element={<BankTransferPage />} />
                <Route path="/orders/:orderNo/confirmed" element={<OrderConfirmationPage />} />
              </Route>

              {/* Administrator Console Routes (A1 - A7) */}
              <Route path="/admin" element={<AdminLayout />}>
                <Route index element={<Navigate to="/admin/products" replace />} />
                <Route path="products" element={<ProductsPage />} />
                <Route path="inventory" element={<InventoryPage />} />
                <Route path="orders" element={<OrdersPage />} />
                <Route path="returns" element={<ReturnsPage />} />
                <Route path="accounts" element={<AccountsPage />} />
                <Route path="policies" element={<PoliciesPage />} />
                <Route path="reports" element={<ReportsPage />} />
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>

            {/* Global overlays */}
            <CartDrawer />
            <CompareModal />
            <AuthModal />
            <DevSandboxDrawer />
            <ToastContainer />
          </StoreProvider>
        </AuthProvider>
      </LangProvider>
    </BrowserRouter>
  );
}

export default App;
