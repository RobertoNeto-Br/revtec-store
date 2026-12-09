import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { CartProvider } from './contexts/CartContext';
import { ToastProvider } from './contexts/ToastContext';
import { Navbar } from './components/Navbar';
import { CartDrawer } from './components/CartDrawer';
import { AdminRoute, ProtectedRoute, StaffRoute } from './components/ProtectedRoute';

import { ProductsPage } from './pages/client/ProductsPage';
import { ProductDetailPage } from './pages/client/ProductDetailPage';
import { PromotionsPage } from './pages/client/PromotionsPage';
import { AccountPage } from './pages/client/AccountPage';
import { CheckoutPage } from './pages/client/CheckoutPage';
import { OnTheWayPage } from './pages/client/OnTheWayPage';
import { HistoryPage } from './pages/client/HistoryPage';

import { AdminAnalyticsPage } from './pages/admin/AdminAnalyticsPage';
import { AdminSupplierQueuePage } from './pages/admin/AdminSupplierQueuePage';
import { AdminProductsPage } from './pages/admin/AdminProductsPage';
import { AdminTeamPage } from './pages/admin/AdminTeamPage';
import { AdminWhatsAppPage } from './pages/admin/AdminWhatsAppPage';

export function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <CartProvider>
            <div className="min-h-screen flex flex-col bg-slate-50">
              <Navbar />
              <CartDrawer />

              <main className="flex-1">
                <Routes>
                  <Route path="/" element={<ProductsPage />} />
                  <Route path="/produtos" element={<ProductsPage />} />
                  <Route path="/produto/:id" element={<ProductDetailPage />} />
                  <Route path="/promocoes" element={<PromotionsPage />} />
                  <Route path="/conta" element={<AccountPage />} />

                  <Route
                    path="/checkout"
                    element={
                      <ProtectedRoute>
                        <CheckoutPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/a-caminho"
                    element={
                      <ProtectedRoute>
                        <OnTheWayPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/historico"
                    element={
                      <ProtectedRoute>
                        <HistoryPage />
                      </ProtectedRoute>
                    }
                  />

                  <Route
                    path="/adm"
                    element={<Navigate to="/adm/compras-fornecedor" replace />}
                  />
                  <Route
                    path="/adm/compras-fornecedor"
                    element={
                      <StaffRoute>
                        <AdminSupplierQueuePage />
                      </StaffRoute>
                    }
                  />
                  <Route
                    path="/adm/dashboard"
                    element={
                      <AdminRoute>
                        <AdminAnalyticsPage />
                      </AdminRoute>
                    }
                  />
                  <Route
                    path="/adm/produtos"
                    element={
                      <StaffRoute>
                        <AdminProductsPage />
                      </StaffRoute>
                    }
                  />
                  <Route
                    path="/adm/whatsapp"
                    element={
                      <StaffRoute>
                        <AdminWhatsAppPage />
                      </StaffRoute>
                    }
                  />
                  <Route
                    path="/adm/equipe"
                    element={
                      <AdminRoute>
                        <AdminTeamPage />
                      </AdminRoute>
                    }
                  />

                  <Route path="*" element={<Navigate to="/produtos" replace />} />
                </Routes>
              </main>

              <footer className="border-t border-slate-200 bg-white mt-12">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
                  <p className="flex items-center gap-2">
                    <img src="/logo-icon.png" alt="RevTec" className="w-6 h-6 object-contain" />
                    <span>
                      <strong className="text-slate-900">RevTec</strong> (revtec.online) — Plataforma
                      de Revenda e Tecnologia
                    </span>
                  </p>
                  <p>Pagamentos processados via Mercado Pago • Rastreamento em tempo real</p>
                </div>
              </footer>
            </div>
          </CartProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}

export default App;
