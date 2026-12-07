import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

function LoadingBox({ text }: { text: string }) {
  return (
    <div className="min-h-[60vh] flex items-center justify-center">
      <div className="flex items-center gap-3 text-slate-600">
        <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
        <span className="text-sm font-medium">{text}</span>
      </div>
    </div>
  );
}

export function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <LoadingBox text="Carregando sua conta..." />;
  if (!user) {
    return <Navigate to={`/conta?redirect=${encodeURIComponent(location.pathname)}`} replace />;
  }
  return <>{children}</>;
}

/** Somente Administradores (financeiro e gestão de equipe). */
export function AdminRoute({ children }: { children: React.ReactNode }) {
  const { user, isAdmin, isStaff, loading } = useAuth();
  const location = useLocation();

  if (loading) return <LoadingBox text="Verificando permissões ADM..." />;
  if (!user) {
    return <Navigate to={`/conta?redirect=${encodeURIComponent(location.pathname)}`} replace />;
  }
  if (!isAdmin) {
    return <Navigate to={isStaff ? '/adm/compras-fornecedor' : '/produtos'} replace />;
  }
  return <>{children}</>;
}

/** Administradores e Operadores (cadastro de produtos e fila de compras). */
export function StaffRoute({ children }: { children: React.ReactNode }) {
  const { user, isStaff, loading } = useAuth();
  const location = useLocation();

  if (loading) return <LoadingBox text="Verificando permissões da equipe..." />;
  if (!user) {
    return <Navigate to={`/conta?redirect=${encodeURIComponent(location.pathname)}`} replace />;
  }
  if (!isStaff) return <Navigate to="/produtos" replace />;
  return <>{children}</>;
}
