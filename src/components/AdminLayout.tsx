import React, { useEffect, useState } from 'react';
import { NavLink, Link } from 'react-router-dom';
import {
  BarChart3,
  PackagePlus,
  ShoppingBasket,
  ShoppingBag,
  Tag,
  Truck,
  History,
  User,
  ShieldCheck,
  ArrowLeft,
  Users,
  QrCode,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';

export function AdminLayout({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  const [pendingCount, setPendingCount] = useState(0);
  const { isAdmin } = useAuth();

  useEffect(() => {
    const fetchPending = async () => {
      const { count } = await supabase
        .from('orders')
        .select('id', { count: 'exact', head: true })
        .eq('fulfillment_status', 'aguardando_compra_fornecedor');
      setPendingCount(count ?? 0);
    };

    fetchPending();
    const channel = supabase
      .channel('admin-sidebar-pending')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => {
        fetchPending();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
      isActive
        ? 'bg-indigo-600 text-white shadow-sm'
        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
    }`;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
      <div className="grid lg:grid-cols-[260px_1fr] gap-6 items-start">
        {/* Sidebar ADM */}
        <aside className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs lg:sticky lg:top-20 space-y-5">
          <div className="flex items-center gap-2.5 px-2 pb-3 border-b border-slate-100">
            <div className="w-9 h-9 rounded-xl bg-slate-900 text-emerald-400 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <p className="font-display font-bold text-sm text-slate-900">
                {isAdmin ? 'Painel ADM' : 'Painel de Operação'}
              </p>
              <p className="text-xs text-slate-500">
                {isAdmin ? 'Administrador' : 'Operador'} • RevTec
              </p>
            </div>
          </div>

          <div>
            <p className="px-2 mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Gestão & Operação
            </p>
            <nav className="space-y-1">
              <NavLink to="/adm/compras-fornecedor" className={linkClass}>
                <span className="flex items-center gap-2">
                  <ShoppingBasket className="w-4 h-4" />
                  Compras no Fornecedor
                </span>
                {pendingCount > 0 && (
                  <span className="px-2 py-0.5 text-[11px] font-bold rounded-full bg-orange-500 text-white">
                    {pendingCount}
                  </span>
                )}
              </NavLink>
              <NavLink to="/adm/produtos" className={linkClass}>
                <span className="flex items-center gap-2">
                  <PackagePlus className="w-4 h-4" />
                  Cadastro de Produtos
                </span>
              </NavLink>
              <NavLink to="/adm/whatsapp" className={linkClass}>
                <span className="flex items-center gap-2">
                  <QrCode className="w-4 h-4" />
                  WhatsApp (QR Code)
                </span>
              </NavLink>
              {isAdmin && (
                <>
                  <NavLink to="/adm/dashboard" className={linkClass}>
                    <span className="flex items-center gap-2">
                      <BarChart3 className="w-4 h-4" />
                      Visão Analítica
                    </span>
                  </NavLink>
                  <NavLink to="/adm/equipe" className={linkClass}>
                    <span className="flex items-center gap-2">
                      <Users className="w-4 h-4" />
                      Equipe & Acessos
                    </span>
                  </NavLink>
                </>
              )}
            </nav>
          </div>

          <div className="pt-3 border-t border-slate-100">
            <p className="px-2 mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Telas do Cliente
            </p>
            <nav className="space-y-1">
              <NavLink to="/produtos" className={linkClass}>
                <span className="flex items-center gap-2">
                  <ShoppingBag className="w-4 h-4" />
                  Produtos
                </span>
              </NavLink>
              <NavLink to="/promocoes" className={linkClass}>
                <span className="flex items-center gap-2">
                  <Tag className="w-4 h-4" />
                  Promoções
                </span>
              </NavLink>
              <NavLink to="/a-caminho" className={linkClass}>
                <span className="flex items-center gap-2">
                  <Truck className="w-4 h-4" />
                  A Caminho
                </span>
              </NavLink>
              <NavLink to="/historico" className={linkClass}>
                <span className="flex items-center gap-2">
                  <History className="w-4 h-4" />
                  Histórico
                </span>
              </NavLink>
              <NavLink to="/conta" className={linkClass}>
                <span className="flex items-center gap-2">
                  <User className="w-4 h-4" />
                  Minha Conta
                </span>
              </NavLink>
            </nav>
          </div>

          <Link
            to="/produtos"
            className="flex items-center gap-2 px-3 py-2 text-xs font-semibold text-slate-500 hover:text-indigo-600 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Voltar para a vitrine
          </Link>
        </aside>

        {/* Conteúdo principal */}
        <section className="min-w-0 space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 px-6 py-5 shadow-xs">
            <h1 className="font-display font-extrabold text-2xl text-slate-900">{title}</h1>
            {subtitle && <p className="text-sm text-slate-500 mt-1">{subtitle}</p>}
          </div>
          {children}
        </section>
      </div>
    </div>
  );
}
