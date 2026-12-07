import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Users,
  UserPlus,
  ShieldCheck,
  Search,
  Loader2,
  Trash2,
  Briefcase,
  Mail,
} from 'lucide-react';
import { AdminLayout } from '../../components/AdminLayout';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { supabase } from '../../lib/supabase';
import { formatDateTime } from '../../lib/format';
import type { Profile, TeamInvite, UserRole } from '../../types/database';

type RoleFilter = 'todos' | 'equipe' | 'clientes';

const ROLE_LABELS: Record<UserRole, { label: string; badgeClass: string }> = {
  admin: { label: 'Administrador', badgeClass: 'bg-slate-900 text-emerald-400' },
  operator: { label: 'Operador', badgeClass: 'bg-indigo-100 text-indigo-800' },
  customer: { label: 'Cliente', badgeClass: 'bg-slate-100 text-slate-600' },
};

export function AdminTeamPage() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [members, setMembers] = useState<Profile[]>([]);
  const [invites, setInvites] = useState<TeamInvite[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<RoleFilter>('todos');

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'operator' | 'admin'>('operator');
  const [submittingInvite, setSubmittingInvite] = useState(false);
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);

  const loadTeamData = useCallback(async () => {
    setLoading(true);
    const [profilesRes, invitesRes] = await Promise.all([
      supabase.from('profiles').select('*').order('created_at', { ascending: false }),
      supabase.from('team_invites').select('*').order('created_at', { ascending: false }),
    ]);

    if (profilesRes.error) {
      showToast('Erro ao carregar usuários: ' + profilesRes.error.message, 'error');
    } else {
      setMembers((profilesRes.data as Profile[]) ?? []);
    }

    if (invitesRes.error) {
      showToast('Erro ao carregar pré-autorizações: ' + invitesRes.error.message, 'error');
    } else {
      setInvites((invitesRes.data as TeamInvite[]) ?? []);
    }
    setLoading(false);
  }, [showToast]);

  useEffect(() => {
    loadTeamData();
  }, [loadTeamData]);

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members.filter((m) => {
      if (filter === 'equipe' && m.role === 'customer') return false;
      if (filter === 'clientes' && m.role !== 'customer') return false;
      if (!q) return true;
      return (
        m.full_name.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q)
      );
    });
  }, [members, search, filter]);

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedEmail = inviteEmail.trim().toLowerCase();
    if (!normalizedEmail) return;

    setSubmittingInvite(true);
    try {
      const existing = members.find((m) => m.email.toLowerCase() === normalizedEmail);
      if (existing) {
        if (existing.id === user?.id) {
          showToast('Você não pode alterar seu próprio nível de acesso.', 'error');
          setSubmittingInvite(false);
          return;
        }
        const { error: updErr } = await supabase
          .from('profiles')
          .update({ role: inviteRole })
          .eq('id', existing.id);
        if (updErr) throw updErr;

        await supabase.from('team_invites').delete().eq('email', normalizedEmail);
        showToast(`${existing.full_name || normalizedEmail} agora é ${ROLE_LABELS[inviteRole].label}!`);
      } else {
        const { error: invErr } = await supabase.from('team_invites').upsert(
          {
            email: normalizedEmail,
            role: inviteRole,
            invited_by: user?.id ?? null,
          },
          { onConflict: 'email' }
        );
        if (invErr) throw invErr;
        showToast(
          `Pré-autorizado! Quando ${normalizedEmail} criar a conta em /conta, receberá o acesso automaticamente.`
        );
      }

      setInviteEmail('');
      await loadTeamData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao pré-autorizar membro.', 'error');
    } finally {
      setSubmittingInvite(false);
    }
  };

  const handleCancelInvite = async (email: string) => {
    const { error } = await supabase.from('team_invites').delete().eq('email', email);
    if (error) {
      showToast('Erro ao cancelar pré-autorização: ' + error.message, 'error');
      return;
    }
    showToast('Pré-autorização removida.');
    await loadTeamData();
  };

  const handleChangeRole = async (member: Profile, nextRole: UserRole) => {
    if (member.id === user?.id) {
      showToast('Você não pode alterar seu próprio nível de acesso.', 'error');
      return;
    }
    if (member.role === nextRole) return;

    setUpdatingUserId(member.id);
    const { error } = await supabase
      .from('profiles')
      .update({ role: nextRole })
      .eq('id', member.id);

    setUpdatingUserId(null);
    if (error) {
      showToast('Erro ao atualizar nível de acesso: ' + error.message, 'error');
      return;
    }

    showToast(`Acesso de ${member.full_name || member.email} alterado para ${ROLE_LABELS[nextRole].label}.`);
    await loadTeamData();
  };

  return (
    <AdminLayout
      title="Equipe & Acessos"
      subtitle="Adicione administradores e operadores para cadastrar produtos e executar compras sem expor dados financeiros."
    >
      {/* Comparativo de papéis */}
      <div className="grid md:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl border border-indigo-200 p-5 shadow-xs space-y-2">
          <div className="flex items-center gap-2 text-indigo-800 font-display font-bold text-sm">
            <Briefcase className="w-4 h-4 text-indigo-600" />
            Operador (Equipe de Cadastro e Compras)
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Acessa <strong>Cadastro de Produtos</strong> e <strong>Compras no Fornecedor</strong>{' '}
            (assumir pedidos, copiar endereço do cliente, comprar no site oficial e salvar rastreio).{' '}
            <strong>Sem acesso</strong> à Visão Analítica (lucro/faturamento) nem à Equipe &amp; Acessos.
          </p>
        </div>
        <div className="bg-slate-900 text-white rounded-2xl border border-slate-800 p-5 shadow-xs space-y-2">
          <div className="flex items-center gap-2 text-emerald-400 font-display font-bold text-sm">
            <ShieldCheck className="w-4 h-4" />
            Administrador (Acesso Total)
          </div>
          <p className="text-xs text-slate-300 leading-relaxed">
            Acesso completo: financeiro (<strong>Visão Analítica</strong>), gestão de equipe (
            <strong>Equipe &amp; Acessos</strong>) e todas as telas operacionais da loja.
          </p>
        </div>
      </div>

      {/* Pré-autorizar por e-mail */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-2 font-display font-bold text-base text-slate-900">
          <UserPlus className="w-5 h-5 text-indigo-600" />
          Pré-autorizar Novo Membro por E-mail
        </div>
        <p className="text-xs text-slate-500">
          Se a pessoa já tiver conta na RevTec, o acesso é liberado na hora. Se ainda não tiver,
          basta ela criar a conta normalmente em <strong>/conta</strong> com esse e-mail.
        </p>

        <form onSubmit={handleInviteSubmit} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="email"
              required
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="email.do.colaborador@gmail.com"
              className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <select
            value={inviteRole}
            onChange={(e) => setInviteRole(e.target.value as 'operator' | 'admin')}
            className="px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-medium"
          >
            <option value="operator">Operador (Cadastro e Compras)</option>
            <option value="admin">Administrador (Acesso Total)</option>
          </select>
          <button
            type="submit"
            disabled={submittingInvite}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-semibold shrink-0"
          >
            {submittingInvite ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
            Pré-autorizar
          </button>
        </form>

        {invites.length > 0 && (
          <div className="pt-3 border-t border-slate-100 space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Pré-autorizações Pendentes ({invites.length})
            </p>
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
              {invites.map((inv) => {
                const badge = ROLE_LABELS[inv.role];
                return (
                  <div
                    key={inv.email}
                    className="px-4 py-2.5 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="font-semibold text-slate-800">{inv.email}</span>
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${badge.badgeClass}`}>
                        {badge.label}
                      </span>
                      <span className="text-slate-400">desde {formatDateTime(inv.created_at)}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCancelInvite(inv.email)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-rose-600 hover:bg-rose-50 font-semibold"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Cancelar
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Usuários Cadastrados */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-display font-bold text-base text-slate-900">
            <Users className="w-5 h-5 text-indigo-600" />
            Usuários Cadastrados ({members.length})
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'todos', label: 'Todos' },
              { id: 'equipe', label: 'Equipe (ADM / Operadores)' },
              { id: 'clientes', label: 'Clientes' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setFilter(t.id as RoleFilter)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  filter === t.id
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome ou e-mail..."
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-300 text-sm"
          />
        </div>

        {loading ? (
          <div className="py-12 flex justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="text-left px-4 py-3 font-semibold">Usuário</th>
                  <th className="text-left px-4 py-3 font-semibold">Cadastro</th>
                  <th className="text-left px-4 py-3 font-semibold">Nível Atual</th>
                  <th className="text-right px-4 py-3 font-semibold">Alterar Acesso</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredMembers.map((member) => {
                  const isSelf = member.id === user?.id;
                  const badge = ROLE_LABELS[member.role];

                  return (
                    <tr key={member.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">
                          {member.full_name || 'Sem nome'}{' '}
                          {isSelf && (
                            <span className="ml-1 text-[11px] font-bold text-indigo-600">
                              (Você)
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-slate-500">{member.email}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500">
                        {formatDateTime(member.created_at)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-bold ${badge.badgeClass}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <select
                          value={member.role}
                          disabled={isSelf || updatingUserId === member.id}
                          onChange={(e) => handleChangeRole(member, e.target.value as UserRole)}
                          className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium disabled:opacity-50"
                        >
                          <option value="customer">Cliente</option>
                          <option value="operator">Operador</option>
                          <option value="admin">Administrador</option>
                        </select>
                      </td>
                    </tr>
                  );
                })}
                {filteredMembers.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-xs text-slate-500">
                      Nenhum usuário encontrado.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}
