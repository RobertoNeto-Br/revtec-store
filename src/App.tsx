import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom';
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

              <footer className="bg-[#0B1936] text-slate-300 border-t border-white/10 mt-16">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 grid sm:grid-cols-2 lg:grid-cols-3 gap-8">
                  <div className="space-y-3">
                    <Link to="/produtos" className="inline-flex items-center gap-2.5">
                      <img src="/logo-icon.png" alt="RevTec" className="w-9 h-9 object-contain" />
                      <span className="font-display font-extrabold text-xl tracking-tight">
                        <span className="bg-gradient-to-r from-[#00E676] to-[#06B6D4] bg-clip-text text-transparent">
                          Rev
                        </span>
                        <span className="text-white">Tec</span>
                      </span>
                    </Link>
                    <p className="text-xs text-slate-400 leading-relaxed max-w-xs">
                      Curadoria oficial de tecnologia com entrega rastreada em tempo real e checkout transparente.
                    </p>
                  </div>

                  <div className="space-y-2.5">
                    <p className="text-xs font-bold uppercase tracking-wider text-white">
                      Navegação Rápida
                    </p>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <Link to="/produtos" className="hover:text-[#00E676] transition-colors">
                        Produtos
                      </Link>
                      <Link to="/promocoes" className="hover:text-[#00E676] transition-colors">
                        Promoções
                      </Link>
                      <Link to="/a-caminho" className="hover:text-[#00E676] transition-colors">
                        A Caminho
                      </Link>
                      <Link to="/historico" className="hover:text-[#00E676] transition-colors">
                        Histórico
                      </Link>
                      <Link to="/conta" className="hover:text-[#00E676] transition-colors">
                        Minha Conta
                      </Link>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <p className="text-xs font-bold uppercase tracking-wider text-white">
                      Compra Segura
                    </p>
                    <div className="flex flex-wrap gap-2 text-[11px]">
                      <span className="px-2.5 py-1 rounded-lg bg-white/10 text-cyan-100 font-semibold">
                        Mercado Pago
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-white/10 text-emerald-300 font-semibold">
                        Pix Instantâneo
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-white/10 text-cyan-100 font-semibold">
                        Cartão até 12x
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-white/10 text-emerald-300 font-semibold">
                        Frete Grátis Nacional
                      </span>
                    </div>
                  </div>
                </div>
                <div className="border-t border-white/10">
                  <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-slate-400">
                    <p>© {new Date().getFullYear()} RevTec (revtec.online) • Todos os direitos reservados</p>
                    <p>Pagamentos protegidos • Rastreamento em tempo real</p>
                  </div>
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
