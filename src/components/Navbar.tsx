import { useEffect, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import {
  ShoppingBag,
  Tag,
  Truck,
  History,
  User,
  LogIn,
  ShieldCheck,
  Menu,
  X,
  ShoppingCart,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useCart } from '../contexts/CartContext';
import { supabase } from '../lib/supabase';

export function Navbar() {
  const { user, profile, isStaff, isAdmin } = useAuth();
  const { itemCount, openCart } = useCart();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [pendingSupplierCount, setPendingSupplierCount] = useState(0);

  useEffect(() => {
    if (!isStaff) {
      setPendingSupplierCount(0);
      return;
    }

    const loadCount = async () => {
      const { count } = await supabase
        .from('orders')
        .select('id', { count: 'exact', head: true })
        .eq('fulfillment_status', 'aguardando_compra_fornecedor');
      setPendingSupplierCount(count ?? 0);
    };

    loadCount();

    const channel = supabase
      .channel('navbar-admin-orders')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => {
        loadCount();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [isStaff]);

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
      isActive
        ? 'bg-indigo-50 text-indigo-700'
        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
    }`;

  const firstName = profile?.full_name?.trim().split(' ')[0] || 'Minha Conta';

  return (
    <header className="sticky top-0 z-40 bg-white/90 backdrop-blur-lg border-b border-slate-200">
      <div className="bg-[#0B1936] text-cyan-100 text-[11px] font-medium py-1.5 px-4 text-center flex items-center justify-center gap-2">
        <span className="w-1.5 h-1.5 rounded-full bg-[#00E676] animate-pulse shrink-0" />
        <span>Frete Grátis em todo o site • Pix com aprovação na hora • Rastreio em tempo real</span>
      </div>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 gap-4">
          {/* Logo */}
          <Link to="/produtos" className="flex items-center gap-2.5 shrink-0">
            <img
              src="/logo-icon.png"
              alt="RevTec"
              className="w-10 h-10 object-contain shrink-0"
            />
            <div>
              <span className="font-display font-extrabold text-xl tracking-tight">
                <span className="bg-gradient-to-r from-[#00E676] via-[#06D6A0] to-[#06B6D4] bg-clip-text text-transparent">
                  Rev
                </span>
                <span className="text-[#0B1936]">Tec</span>
              </span>
              <span className="hidden sm:block text-[10px] font-medium uppercase tracking-wider text-slate-400 -mt-1">
                revtec.online
              </span>
            </div>
          </Link>

          {/* Desktop Nav */}
          <nav className="hidden md:flex items-center gap-1">
            <NavLink to="/produtos" className={navLinkClass}>
              <ShoppingBag className="w-4 h-4" />
              Produtos
            </NavLink>
            <NavLink to="/promocoes" className={navLinkClass}>
              <Tag className="w-4 h-4 text-rose-500" />
              Promoções
            </NavLink>
            <NavLink to="/a-caminho" className={navLinkClass}>
              <Truck className="w-4 h-4" />
              A Caminho
            </NavLink>
            <NavLink to="/historico" className={navLinkClass}>
              <History className="w-4 h-4" />
              Histórico
            </NavLink>
          </nav>

          {/* Actions */}
          <div className="flex items-center gap-2">
            {isStaff && (
              <Link
                to="/adm/compras-fornecedor"
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 transition-colors"
              >
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                {isAdmin ? 'Painel ADM' : 'Operação'}
                {pendingSupplierCount > 0 && (
                  <span className="ml-1 px-1.5 py-0.5 text-[11px] font-bold rounded-full bg-orange-500 text-white">
                    {pendingSupplierCount}
                  </span>
                )}
              </Link>
            )}

            <button
              onClick={openCart}
              className="relative inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100 transition-colors"
              aria-label="Abrir carrinho"
            >
              <ShoppingCart className="w-5 h-5" />
              <span className="hidden sm:inline">Carrinho</span>
              {itemCount > 0 && (
                <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 text-xs font-bold rounded-full bg-indigo-600 text-white">
                  {itemCount}
                </span>
              )}
            </button>

            <Link
              to="/conta"
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                user
                  ? 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                  : 'bg-indigo-600 text-white hover:bg-indigo-700'
              }`}
            >
              {user ? (
                <>
                  <User className="w-4 h-4" />
                  <span className="max-w-[110px] truncate">{firstName}</span>
                </>
              ) : (
                <>
                  <LogIn className="w-4 h-4" />
                  <span>Entrar</span>
                </>
              )}
            </Link>

            <button
              onClick={() => setMobileOpen((prev) => !prev)}
              className="md:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Menu"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Nav */}
      {mobileOpen && (
        <div className="md:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-1">
          <NavLink to="/produtos" onClick={() => setMobileOpen(false)} className={navLinkClass}>
            <ShoppingBag className="w-4 h-4" />
            Produtos
          </NavLink>
          <NavLink to="/promocoes" onClick={() => setMobileOpen(false)} className={navLinkClass}>
            <Tag className="w-4 h-4 text-rose-500" />
            Promoções
          </NavLink>
          <NavLink to="/a-caminho" onClick={() => setMobileOpen(false)} className={navLinkClass}>
            <Truck className="w-4 h-4" />
            A Caminho
          </NavLink>
          <NavLink to="/historico" onClick={() => setMobileOpen(false)} className={navLinkClass}>
            <History className="w-4 h-4" />
            Histórico
          </NavLink>
          {isStaff && (
            <Link
              to="/adm/compras-fornecedor"
              onClick={() => setMobileOpen(false)}
              className="flex items-center justify-between px-3 py-2 rounded-lg text-sm font-semibold bg-slate-900 text-white mt-2"
            >
              <span className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                Painel ADM
              </span>
              {pendingSupplierCount > 0 && (
                <span className="px-2 py-0.5 text-xs rounded-full bg-orange-500 text-white">
                  {pendingSupplierCount} pendente(s)
                </span>
              )}
            </Link>
          )}
        </div>
      )}
    </header>
  );
}
