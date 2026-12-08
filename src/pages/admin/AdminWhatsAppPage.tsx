import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  QrCode,
  RefreshCw,
  LogOut,
  Users,
  Send,
  Plus,
  Trash2,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Loader2,
  Smartphone,
  Bell,
} from 'lucide-react';
import { AdminLayout } from '../../components/AdminLayout';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { supabase } from '../../lib/supabase';
import { formatDateTime } from '../../lib/format';
import type {
  WhatsAppOutboxItem,
  WhatsAppRecipient,
  WhatsAppSession,
} from '../../types/database';

export function AdminWhatsAppPage() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [session, setSession] = useState<WhatsAppSession | null>(null);
  const [outbox, setOutbox] = useState<WhatsAppOutboxItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [newPhone, setNewPhone] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [selectedGroupJid, setSelectedGroupJid] = useState('');
  const [testTargetJid, setTestTargetJid] = useState('');
  const [testMessage, setTestMessage] = useState(
    'Teste de alerta RevTec! WhatsApp via QR Code funcionando.'
  );
  const [sendingTest, setSendingTest] = useState(false);
  const [requestingAction, setRequestingAction] = useState(false);

  const loadData = useCallback(async () => {
    const [sessRes, outboxRes] = await Promise.all([
      supabase.from('whatsapp_session').select('*').eq('id', 1).maybeSingle(),
      supabase
        .from('whatsapp_outbox')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(10),
    ]);

    if (sessRes.data) {
      setSession(sessRes.data as WhatsAppSession);
    }
    if (outboxRes.data) {
      setOutbox(outboxRes.data as WhatsAppOutboxItem[]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadData();

    const channel = supabase
      .channel('adm-whatsapp-bridge')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'whatsapp_session' },
        () => loadData()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'whatsapp_outbox' },
        () => loadData()
      )
      .subscribe();

    const timer = window.setInterval(() => setNowMs(Date.now()), 10000);

    return () => {
      window.clearInterval(timer);
      supabase.removeChannel(channel);
    };
  }, [loadData]);

  const bridgeOnline = useMemo(() => {
    if (!session?.last_heartbeat_at) return false;
    const diff = nowMs - new Date(session.last_heartbeat_at).getTime();
    return diff <= 75_000;
  }, [session?.last_heartbeat_at, nowMs]);

  const recipients = useMemo<WhatsAppRecipient[]>(
    () => (Array.isArray(session?.alert_recipients) ? session.alert_recipients : []),
    [session?.alert_recipients]
  );

  const groups = useMemo(
    () => (Array.isArray(session?.available_groups) ? session.available_groups : []),
    [session?.available_groups]
  );

  useEffect(() => {
    if (testTargetJid) return;
    if (recipients.length > 0) {
      setTestTargetJid(recipients[0].jid);
    } else if (session?.connected_phone) {
      const digits = session.connected_phone.replace(/\D/g, '');
      if (digits) setTestTargetJid(`${digits}@s.whatsapp.net`);
    }
  }, [recipients, session?.connected_phone, testTargetJid]);

  const requestBridgeAction = async (action: 'reconnect' | 'logout' | 'sync_groups') => {
    if (
      action === 'logout' &&
      !window.confirm('Deseja desconectar este WhatsApp e gerar um novo QR Code?')
    ) {
      return;
    }
    setRequestingAction(true);
    const { error } = await supabase
      .from('whatsapp_session')
      .update({ requested_action: action })
      .eq('id', 1);
    setRequestingAction(false);

    if (error) {
      showToast('Erro ao enviar comando: ' + error.message, 'error');
      return;
    }
    showToast('Comando enviado para o conector!');
  };

  const handleToggleNotify = async () => {
    if (!session) return;
    const next = !session.notify_on_paid_order;
    const { error } = await supabase
      .from('whatsapp_session')
      .update({ notify_on_paid_order: next })
      .eq('id', 1);
    if (error) {
      showToast('Erro ao atualizar configuração: ' + error.message, 'error');
      return;
    }
    showToast(next ? 'Alertas de venda paga ativados!' : 'Alertas pausados.');
  };

  const saveRecipients = async (nextList: WhatsAppRecipient[]) => {
    const { error } = await supabase
      .from('whatsapp_session')
      .update({ alert_recipients: nextList })
      .eq('id', 1);
    if (error) {
      showToast('Erro ao salvar destinatários: ' + error.message, 'error');
      return false;
    }
    return true;
  };

  const handleAddPhoneRecipient = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawDigits = newPhone.replace(/\D/g, '');
    if (rawDigits.length < 10) {
      showToast('Informe um número com DDD (ex: 17 99122-9824).', 'error');
      return;
    }
    const fullDigits = rawDigits.startsWith('55') ? rawDigits : `55${rawDigits}`;
    const jid = `${fullDigits}@s.whatsapp.net`;

    if (recipients.some((r) => r.jid === jid)) {
      showToast('Este número já está na lista.', 'info');
      return;
    }

    const ok = await saveRecipients([
      ...recipients,
      {
        jid,
        label: newLabel.trim() || `+${fullDigits}`,
        type: 'number',
      },
    ]);
    if (ok) {
      setNewPhone('');
      setNewLabel('');
      showToast('Número adicionado aos alertas!');
    }
  };

  const handleAddGroupRecipient = async () => {
    if (!selectedGroupJid) return;
    if (recipients.some((r) => r.jid === selectedGroupJid)) {
      showToast('Este grupo já está na lista.', 'info');
      return;
    }
    const grp = groups.find((g) => g.jid === selectedGroupJid);
    if (!grp) return;

    const ok = await saveRecipients([
      ...recipients,
      { jid: grp.jid, label: `Grupo: ${grp.subject}`, type: 'group' },
    ]);
    if (ok) {
      setSelectedGroupJid('');
      showToast('Grupo adicionado aos alertas!');
    }
  };

  const handleRemoveRecipient = async (jid: string) => {
    const ok = await saveRecipients(recipients.filter((r) => r.jid !== jid));
    if (ok) showToast('Destinatário removido.');
  };

  const handleSendTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testTargetJid || !testMessage.trim()) {
      showToast('Selecione um destinatário e escreva a mensagem.', 'error');
      return;
    }

    setSendingTest(true);
    const { error } = await supabase.from('whatsapp_outbox').insert({
      target_jid: testTargetJid,
      message: testMessage.trim(),
      status: 'pending',
      created_by: user?.id ?? null,
    });
    setSendingTest(false);

    if (error) {
      showToast('Erro ao enfileirar teste: ' + error.message, 'error');
      return;
    }
    showToast('Mensagem de teste colocada na fila! Será enviada em instantes.');
  };

  return (
    <AdminLayout
      title="WhatsApp (QR Code)"
      subtitle="Vincule o WhatsApp do operador/ADM via QR Code diretamente nesta página para receber alertas automáticos de novas vendas (custo R$ 0)."
    >
      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-16 flex justify-center">
          <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
        </div>
      ) : (
        <div className="space-y-6">
          {/* Card 1: Conexão via QR Code */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <QrCode className="w-5 h-5 text-indigo-600" />
                <h2 className="font-display font-bold text-lg text-slate-900">
                  Conexão do Aparelho
                </h2>
              </div>

              {bridgeOnline && session?.status === 'connected' ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Conectado
                </span>
              ) : bridgeOnline && session?.status === 'qr_ready' ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-indigo-100 text-indigo-800">
                  <QrCode className="w-3.5 h-3.5" />
                  QR Code pronto para leitura
                </span>
              ) : bridgeOnline ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Conectando...
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-slate-200 text-slate-700">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Conector local offline
                </span>
              )}
            </div>

            {bridgeOnline && session?.status === 'qr_ready' && session.qr_data_url ? (
              <div className="flex flex-col md:flex-row items-center gap-6 p-5 rounded-2xl bg-indigo-50/60 border border-indigo-200">
                <img
                  src={session.qr_data_url}
                  alt="QR Code WhatsApp"
                  className="w-64 h-64 rounded-2xl border border-slate-200 bg-white p-2 shadow-xs shrink-0"
                />
                <div className="space-y-2 text-sm text-slate-700">
                  <p className="font-display font-bold text-slate-900 text-base">
                    Escaneie este QR Code com o WhatsApp da loja ou do operador
                  </p>
                  <ol className="list-decimal list-inside space-y-1 text-xs sm:text-sm text-slate-600">
                    <li>Abra o <strong>WhatsApp</strong> no celular.</li>
                    <li>Toque em <strong>Aparelhos conectados</strong> → <strong>Conectar aparelho</strong>.</li>
                    <li>Aponte a câmera para o QR Code ao lado.</li>
                  </ol>
                  <p className="text-xs text-slate-500 pt-1">
                    O QR Code atualiza automaticamente nesta página a cada poucos segundos.
                  </p>
                </div>
              </div>
            ) : bridgeOnline && session?.status === 'connected' ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                    <Smartphone className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="font-bold text-slate-900 text-sm">
                      {session.connected_name || 'WhatsApp Conectado'}
                    </p>
                    <p className="text-xs text-emerald-800 font-medium">
                      Número: +{session.connected_phone || '—'}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={requestingAction}
                    onClick={() => requestBridgeAction('sync_groups')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
                  >
                    <Users className="w-3.5 h-3.5" />
                    Atualizar Grupos
                  </button>
                  <button
                    type="button"
                    disabled={requestingAction}
                    onClick={() => requestBridgeAction('reconnect')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Reconectar
                  </button>
                  <button
                    type="button"
                    disabled={requestingAction}
                    onClick={() => requestBridgeAction('logout')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Desconectar / Trocar
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5 text-xs sm:text-sm text-slate-700">
                <p className="font-bold text-slate-900">
                  Como ativar o QR Code nesta página (100% gratuito, sem Meta):
                </p>
                <ol className="list-decimal list-inside space-y-1 text-slate-600">
                  <li>
                    Na pasta do projeto, abra{' '}
                    <code className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-800 font-mono text-xs">
                      whatsapp-bot\iniciar-bot-whatsapp.bat
                    </code>{' '}
                    (ou rode <code className="px-1.5 py-0.5 rounded bg-slate-200 text-xs">npm start</code> na pasta{' '}
                    <code className="px-1.5 py-0.5 rounded bg-slate-200 text-xs">whatsapp-bot</code>).
                  </li>
                  <li>
                    Na primeira vez, informe seu e-mail e senha de ADM/Operador da RevTec no terminal.
                  </li>
                  <li>
                    Em ~5 segundos o status acima muda para <strong>QR Code pronto</strong> e o QR aparece aqui automaticamente.
                  </li>
                </ol>
              </div>
            )}

            {session?.last_error && (
              <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                Último aviso do conector: {session.last_error}
              </p>
            )}
          </div>

          {/* Card 2: Destinatários dos alertas */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Bell className="w-5 h-5 text-indigo-600" />
                <h2 className="font-display font-bold text-lg text-slate-900">
                  Quem recebe os alertas de nova venda paga
                </h2>
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={session?.notify_on_paid_order ?? true}
                  onChange={handleToggleNotify}
                  className="rounded border-slate-300 text-indigo-600"
                />
                Avisar automaticamente quando pedido for pago
              </label>
            </div>

            <form onSubmit={handleAddPhoneRecipient} className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                placeholder="WhatsApp com DDD (ex: 17 99122-9824)"
                className="flex-1 px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
              />
              <input
                type="text"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="Nome (ex: Roberto ADM)"
                className="sm:w-52 px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
              />
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shrink-0"
              >
                <Plus className="w-4 h-4" />
                Adicionar Número
              </button>
            </form>

            {groups.length > 0 && (
              <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                <select
                  value={selectedGroupJid}
                  onChange={(e) => setSelectedGroupJid(e.target.value)}
                  className="flex-1 px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                >
                  <option value="">Selecione um grupo do WhatsApp conectado...</option>
                  {groups.map((g) => (
                    <option key={g.jid} value={g.jid}>
                      {g.subject}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleAddGroupRecipient}
                  disabled={!selectedGroupJid}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-bold shrink-0"
                >
                  <Users className="w-4 h-4" />
                  + Adicionar Grupo
                </button>
              </div>
            )}

            {recipients.length === 0 ? (
              <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
                Nenhum destinatário extra adicionado — enquanto a lista estiver vazia, os alertas vão
                automaticamente para o <strong>próprio número conectado</strong> no QR Code.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
                {recipients.map((r) => (
                  <div
                    key={r.jid}
                    className="px-4 py-2.5 bg-slate-50 flex items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <span className="font-bold text-slate-900">{r.label}</span>
                      <span className="ml-2 text-slate-500">{r.jid}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveRecipient(r.jid)}
                      className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                      title="Remover"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Card 3: Testar envio e histórico */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
            <h2 className="font-display font-bold text-lg text-slate-900 flex items-center gap-2">
              <Send className="w-5 h-5 text-indigo-600" />
              Testar Envio Agora
            </h2>

            <form onSubmit={handleSendTest} className="grid sm:grid-cols-12 gap-2.5">
              <select
                value={testTargetJid}
                onChange={(e) => setTestTargetJid(e.target.value)}
                className="sm:col-span-4 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium"
              >
                <option value="">Escolha o destino...</option>
                {session?.connected_phone && (
                  <option value={`${session.connected_phone.replace(/\D/g, '')}@s.whatsapp.net`}>
                    Próprio número (+{session.connected_phone})
                  </option>
                )}
                {recipients.map((r) => (
                  <option key={r.jid} value={r.jid}>
                    {r.label}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={testMessage}
                onChange={(e) => setTestMessage(e.target.value)}
                className="sm:col-span-6 px-3.5 py-2 rounded-xl border border-slate-300 text-xs"
              />
              <button
                type="submit"
                disabled={sendingTest || !testTargetJid}
                className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold"
              >
                {sendingTest ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                Enviar Teste
              </button>
            </form>

            {outbox.length > 0 && (
              <div className="pt-2 space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Últimos Alertas Disparados
                </p>
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
                  {outbox.map((item) => (
                    <div
                      key={item.id}
                      className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-slate-800 truncate">{item.message}</p>
                        <p className="text-[11px] text-slate-400">
                          Para: {item.target_jid} • {formatDateTime(item.created_at)}
                        </p>
                        {item.error_message && (
                          <p className="text-[11px] text-rose-600 mt-0.5">{item.error_message}</p>
                        )}
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                          item.status === 'sent'
                            ? 'bg-emerald-100 text-emerald-800'
                            : item.status === 'failed'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {item.status === 'sent' ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : item.status === 'failed' ? (
                          <AlertTriangle className="w-3 h-3" />
                        ) : (
                          <Clock className="w-3 h-3" />
                        )}
                        {item.status === 'sent'
                          ? 'Enviado'
                          : item.status === 'failed'
                            ? 'Erro'
                            : 'Na fila'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
