import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import {
  ExternalLink,
  Copy,
  MapPin,
  Save,
  Loader2,
  PackageCheck,
  AlertTriangle,
  CheckCircle2,
  User,
  Hand,
  UserCheck,
  UserX,
  ArrowRight,
  Truck,
  Search,
  ChevronDown,
  ChevronUp,
  FlaskConical,
} from 'lucide-react';
import { AdminLayout } from '../../components/AdminLayout';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { supabase } from '../../lib/supabase';
import {
  copyToClipboard,
  formatBRL,
  formatDateTime,
  formatFullAddress,
  FULFILLMENT_LABELS,
  PAYMENT_STATUS_LABELS,
  SUPPLIER_PURCHASE_LABELS,
} from '../../lib/format';
import type {
  FulfillmentStatus,
  Order,
  SupplierPurchase,
  SupplierPurchaseStatus,
} from '../../types/database';

type QueueFilter = 'pendentes' | 'comprados' | 'transito' | 'entregues' | 'todos';

interface PurchaseDraft {
  supplier_order_number: string;
  actual_total_cost: string;
  purchase_status: SupplierPurchaseStatus;
  notes: string;
}

interface OrderDraft {
  fulfillment_status: FulfillmentStatus;
  carrier: string;
  tracking_code: string;
  estimated_delivery_date: string;
  timeline_note: string;
}

export function AdminSupplierQueuePage() {
  const { user, isAdmin } = useAuth();
  const { showToast } = useToast();

  const [orders, setOrders] = useState<Order[]>([]);
  const [staffMap, setStaffMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<QueueFilter>('pendentes');
  const [search, setSearch] = useState('');
  const [expandedOrders, setExpandedOrders] = useState<Record<number, boolean>>({});
  const [savingOrderId, setSavingOrderId] = useState<number | null>(null);
  const [claimingOrderId, setClaimingOrderId] = useState<number | null>(null);

  const [orderDrafts, setOrderDrafts] = useState<Record<number, OrderDraft>>({});
  const [purchaseDrafts, setPurchaseDrafts] = useState<Record<number, PurchaseDraft>>({});

  const loadOrders = useCallback(async () => {
    const { data, error } = await supabase
      .from('orders')
      .select('*, order_items(*), supplier_purchases(*)')
      .eq('payment_status', 'paid')
      .order('created_at', { ascending: false });

    if (error) {
      showToast('Erro ao carregar fila de compras: ' + error.message, 'error');
      setLoading(false);
      return;
    }

    const loaded = (data as Order[]) ?? [];
    setOrders(loaded);

    const nextOrderDrafts: Record<number, OrderDraft> = {};
    const nextPurchaseDrafts: Record<number, PurchaseDraft> = {};

    for (const order of loaded) {
      nextOrderDrafts[order.id] = {
        fulfillment_status: order.fulfillment_status,
        carrier: order.carrier || '',
        tracking_code: order.tracking_code || '',
        estimated_delivery_date: order.estimated_delivery_date || '',
        timeline_note: '',
      };

      for (const sp of order.supplier_purchases ?? []) {
        nextPurchaseDrafts[sp.id] = {
          supplier_order_number: sp.supplier_order_number || '',
          actual_total_cost:
            sp.actual_total_cost !== null && sp.actual_total_cost !== undefined
              ? String(sp.actual_total_cost)
              : '',
          purchase_status: sp.purchase_status,
          notes: sp.notes || '',
        };
      }
    }

    setOrderDrafts(nextOrderDrafts);
    setPurchaseDrafts(nextPurchaseDrafts);
    setLoading(false);
  }, [showToast]);

  const loadStaff = useCallback(async () => {
    const { data } = await supabase
      .from('profiles')
      .select('id, full_name, email, role')
      .in('role', ['admin', 'operator']);

    const nextMap: Record<string, string> = {};
    for (const row of (data as Array<{ id: string; full_name: string | null; email: string }>) ?? []) {
      nextMap[row.id] = row.full_name?.trim() || row.email;
    }
    setStaffMap(nextMap);
  }, []);

  useEffect(() => {
    loadStaff();
    loadOrders();

    const channel = supabase
      .channel('adm-supplier-queue')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => {
        loadOrders();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'supplier_purchases' }, () => {
        loadOrders();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadOrders, loadStaff]);

  const counts = useMemo(() => {
    return {
      pendentes: orders.filter((o) => o.fulfillment_status === 'aguardando_compra_fornecedor')
        .length,
      comprados: orders.filter((o) => o.fulfillment_status === 'comprado_fornecedor').length,
      transito: orders.filter((o) =>
        ['em_transito', 'saiu_para_entrega'].includes(o.fulfillment_status)
      ).length,
      entregues: orders.filter((o) => o.fulfillment_status === 'entregue').length,
      todos: orders.length,
    };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    let base = orders;
    if (filter === 'pendentes') {
      base = orders.filter((o) => o.fulfillment_status === 'aguardando_compra_fornecedor');
    } else if (filter === 'comprados') {
      base = orders.filter((o) => o.fulfillment_status === 'comprado_fornecedor');
    } else if (filter === 'transito') {
      base = orders.filter((o) =>
        ['em_transito', 'saiu_para_entrega'].includes(o.fulfillment_status)
      );
    } else if (filter === 'entregues') {
      base = orders.filter((o) => o.fulfillment_status === 'entregue');
    }

    const q = search.trim().toLowerCase();
    if (!q) return base;
    return base.filter((o) => {
      const codeMatch = o.order_code.toLowerCase().includes(q);
      const nameMatch = (o.shipping_address.recipient_name || '').toLowerCase().includes(q);
      const itemMatch = (o.order_items ?? []).some((it) =>
        it.product_title.toLowerCase().includes(q)
      );
      return codeMatch || nameMatch || itemMatch;
    });
  }, [orders, filter, search]);

  const handleCopy = async (text: string, label: string) => {
    const ok = await copyToClipboard(text);
    if (ok) showToast(`${label} copiado!`);
  };

  const handleClaimOrder = async (order: Order) => {
    if (!user?.id) return;
    if (order.assigned_to && order.assigned_to !== user.id) {
      const currentOwner = staffMap[order.assigned_to] || 'outro membro da equipe';
      if (
        !window.confirm(
          `Este pedido já está em atendimento por ${currentOwner}. Deseja assumir mesmo assim?`
        )
      ) {
        return;
      }
    }

    setClaimingOrderId(order.id);
    const { error } = await supabase
      .from('orders')
      .update({
        assigned_to: user.id,
        assigned_at: new Date().toISOString(),
      })
      .eq('id', order.id);

    setClaimingOrderId(null);
    if (error) {
      showToast('Erro ao assumir pedido: ' + error.message, 'error');
      return;
    }
    showToast(`Pedido ${order.order_code} assumido por você!`);
    await loadOrders();
  };

  const handleReleaseOrder = async (order: Order) => {
    setClaimingOrderId(order.id);
    const { error } = await supabase
      .from('orders')
      .update({
        assigned_to: null,
        assigned_at: null,
      })
      .eq('id', order.id);

    setClaimingOrderId(null);
    if (error) {
      showToast('Erro ao liberar pedido: ' + error.message, 'error');
      return;
    }
    showToast(`Pedido ${order.order_code} liberado para a fila.`);
    await loadOrders();
  };

  const handleToggleTestOrder = async (order: Order) => {
    const nextVal = !order.is_test;
    const { error } = await supabase
      .from('orders')
      .update({ is_test: nextVal })
      .eq('id', order.id);
    if (error) {
      showToast('Erro ao atualizar marcação de teste: ' + error.message, 'error');
      return;
    }
    showToast(
      nextVal
        ? `Pedido ${order.order_code} marcado como TESTE (oculto dos gráficos financeiros).`
        : `Pedido ${order.order_code} restaurado como pedido real.`
    );
    await loadOrders();
  };

  const handleSaveOrderFulfillment = async (
    order: Order,
    overrides?: {
      fulfillmentStatus?: FulfillmentStatus;
      purchaseStatus?: SupplierPurchaseStatus;
      autoClaim?: boolean;
    }
  ) => {
    const oDraft = orderDrafts[order.id];
    if (!oDraft) return;
    setSavingOrderId(order.id);

    const targetFulfillmentStatus = overrides?.fulfillmentStatus ?? oDraft.fulfillment_status;

    try {
      const purchases = order.supplier_purchases ?? [];
      for (const sp of purchases) {
        const pDraft = purchaseDrafts[sp.id];
        if (!pDraft) continue;

        const targetPurchaseStatus = overrides?.purchaseStatus ?? pDraft.purchase_status;
        const parsedCost =
          pDraft.actual_total_cost.trim() === ''
            ? null
            : Number(pDraft.actual_total_cost.replace(',', '.'));

        const { error: spErr } = await supabase
          .from('supplier_purchases')
          .update({
            supplier_order_number: pDraft.supplier_order_number.trim() || null,
            actual_total_cost:
              parsedCost !== null && Number.isFinite(parsedCost) ? parsedCost : null,
            purchase_status: targetPurchaseStatus,
            notes: pDraft.notes.trim() || null,
            purchased_by:
              targetPurchaseStatus === 'comprado' || targetPurchaseStatus === 'enviado'
                ? user?.id ?? null
                : sp.purchased_by,
            purchased_at:
              (targetPurchaseStatus === 'comprado' || targetPurchaseStatus === 'enviado') &&
              !sp.purchased_at
                ? new Date().toISOString()
                : sp.purchased_at,
          })
          .eq('id', sp.id);

        if (spErr) throw spErr;
      }

      const orderUpdatePayload: Record<string, unknown> = {
        fulfillment_status: targetFulfillmentStatus,
        carrier: oDraft.carrier.trim() || null,
        tracking_code: oDraft.tracking_code.trim() || null,
        estimated_delivery_date: oDraft.estimated_delivery_date || null,
      };
      if (overrides?.autoClaim && !order.assigned_to && user?.id) {
        orderUpdatePayload.assigned_to = user.id;
        orderUpdatePayload.assigned_at = new Date().toISOString();
      }

      const { error: ordErr } = await supabase
        .from('orders')
        .update(orderUpdatePayload)
        .eq('id', order.id);

      if (ordErr) throw ordErr;

      // Registrar histórico na timeline do cliente se o status mudou ou houve observação
      const statusChanged = targetFulfillmentStatus !== order.fulfillment_status;
      const note = oDraft.timeline_note.trim();

      if (statusChanged || note) {
        const defaultDescriptions: Record<FulfillmentStatus, string> = {
          aguardando_pagamento: 'Aguardando confirmação de pagamento.',
          aguardando_compra_fornecedor: 'Pedido em fila de separação.',
          comprado_fornecedor: 'Pedido confirmado e em separação para envio.',
          em_transito: oDraft.tracking_code
            ? `Pedido enviado! Código de rastreio: ${oDraft.tracking_code.trim()}.`
            : 'Pedido em trânsito para o endereço de entrega.',
          saiu_para_entrega: 'Saiu para entrega no endereço cadastrado.',
          entregue: 'Pedido entregue ao destinatário.',
          cancelado: 'Pedido cancelado pela loja.',
        };

        await supabase.from('order_status_history').insert({
          order_id: order.id,
          status: targetFulfillmentStatus,
          description: note || defaultDescriptions[targetFulfillmentStatus],
          created_by: user?.id ?? null,
        });
      }

      showToast(`Pedido ${order.order_code} atualizado! O cliente já vê em A Caminho.`);
      await loadOrders();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao atualizar pedido.', 'error');
    } finally {
      setSavingOrderId(null);
    }
  };

  return (
    <AdminLayout
      title="Compras no Fornecedor"
      subtitle="Receba os pedidos pagos, copie o endereço do cliente com 1 clique, compre no site oficial e informe o rastreio."
    >
      {/* Filtros e Busca */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'pendentes', label: `Pendentes de Compra (${counts.pendentes})` },
            { id: 'comprados', label: `Comprados (${counts.comprados})` },
            { id: 'transito', label: `Em Trânsito (${counts.transito})` },
            { id: 'entregues', label: `Entregues (${counts.entregues})` },
            { id: 'todos', label: `Todos os Pagos (${counts.todos})` },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFilter(tab.id as QueueFilter)}
              className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors ${
                filter === tab.id
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar código, cliente ou produto..."
            className="w-full pl-9 pr-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs"
          />
        </div>
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-16 flex justify-center">
          <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
          <PackageCheck className="w-12 h-12 text-emerald-500 mx-auto mb-3" />
          <p className="font-display font-bold text-lg text-slate-900">
            Nenhum pedido nesta fila no momento
          </p>
          <p className="text-sm text-slate-500 mt-1">
            Assim que um cliente finalizar o pagamento, o pedido aparecerá aqui em tempo real.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {filteredOrders.map((order) => {
            const oDraft = orderDrafts[order.id];
            const statusInfo = FULFILLMENT_LABELS[order.fulfillment_status];
            const payInfo = PAYMENT_STATUS_LABELS[order.payment_status];
            const addr = order.shipping_address;
            const itemMap = new Map((order.order_items ?? []).map((it) => [it.id, it]));
            const isMine = Boolean(order.assigned_to && order.assigned_to === user?.id);
            const isClaimedByOther = Boolean(order.assigned_to && order.assigned_to !== user?.id);
            const assignedName = order.assigned_to ? staffMap[order.assigned_to] || 'Equipe' : null;
            const isFinished =
              order.fulfillment_status === 'entregue' ||
              order.fulfillment_status === 'cancelado';
            const isExpanded = !isFinished || Boolean(expandedOrders[order.id]);

            if (isFinished && !isExpanded) {
              return (
                <div
                  key={order.id}
                  className="bg-white rounded-2xl border border-slate-200 px-5 py-3.5 shadow-xs flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 flex-wrap text-xs">
                    <span className="font-display font-bold text-sm text-slate-900">
                      {order.order_code}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full font-bold border ${statusInfo.badgeClass}`}
                    >
                      {statusInfo.adminLabel}
                    </span>
                    {order.is_test && (
                      <span className="px-2 py-0.5 rounded-full font-bold bg-amber-100 text-amber-800 border border-amber-200">
                        TESTE
                      </span>
                    )}
                    <span className="text-slate-500">
                      {addr.recipient_name} • {order.order_items?.length ?? 1} item(ns) •{' '}
                      <strong className="text-slate-800">{formatBRL(order.total_amount)}</strong>
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => handleToggleTestOrder(order)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 text-xs font-semibold"
                      >
                        <FlaskConical className="w-3.5 h-3.5" />
                        {order.is_test ? 'Pedido Real' : 'Marcar como Teste'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedOrders((prev) => ({ ...prev, [order.id]: true }))
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold"
                    >
                      <ChevronDown className="w-3.5 h-3.5" />
                      Expandir detalhes
                    </button>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={order.id}
                className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden"
              >
                {/* Cabeçalho do pedido */}
                <div className="px-6 py-4 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="font-display font-bold text-lg">{order.order_code}</span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${statusInfo.badgeClass}`}
                      >
                        {statusInfo.adminLabel}
                      </span>
                      <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${payInfo.badgeClass}`}>
                        Pagamento: {payInfo.label}
                      </span>
                      {order.is_test && (
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-400 text-slate-950">
                          TESTE
                        </span>
                      )}
                      {!isFinished && (
                        assignedName ? (
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold ${
                              isMine
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                                : 'bg-amber-500/20 text-amber-300 border border-amber-400/40'
                            }`}
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            Em atendimento por {isMine ? 'você' : assignedName}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-800 text-slate-300 border border-slate-700">
                            Livre na fila
                          </span>
                        )
                      )}
                    </div>
                    <p className="text-xs text-slate-300 mt-1">
                      Pago em {formatDateTime(order.created_at)} • Venda total:{' '}
                      <strong className="text-white">{formatBRL(order.total_amount)}</strong>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => handleToggleTestOrder(order)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold transition-colors"
                      >
                        <FlaskConical className="w-3.5 h-3.5" />
                        {order.is_test ? 'Remover marca Teste' : 'Marcar como Teste'}
                      </button>
                    )}
                    {isFinished && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedOrders((prev) => ({ ...prev, [order.id]: false }))
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold transition-colors"
                      >
                        <ChevronUp className="w-3.5 h-3.5" />
                        Recolher
                      </button>
                    )}
                    {!isFinished && !order.assigned_to && (
                      <button
                        type="button"
                        onClick={() => handleClaimOrder(order)}
                        disabled={claimingOrderId === order.id}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-bold transition-colors"
                      >
                        <Hand className="w-3.5 h-3.5" />
                        Assumir Pedido
                      </button>
                    )}
                    {!isFinished && isMine && (
                      <button
                        type="button"
                        onClick={() => handleReleaseOrder(order)}
                        disabled={claimingOrderId === order.id}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 disabled:opacity-60 text-slate-200 text-xs font-semibold transition-colors"
                      >
                        <UserX className="w-3.5 h-3.5" />
                        Liberar Pedido
                      </button>
                    )}
                    {!isFinished && isClaimedByOther && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleClaimOrder(order)}
                          disabled={claimingOrderId === order.id}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-60 text-white text-xs font-bold transition-colors"
                        >
                          <Hand className="w-3.5 h-3.5" />
                          Assumir
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => handleReleaseOrder(order)}
                            disabled={claimingOrderId === order.id}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 disabled:opacity-60 text-slate-200 text-xs font-semibold transition-colors"
                          >
                            <UserX className="w-3.5 h-3.5" />
                            Liberar
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>

                <div className="p-6 space-y-6">
                  {isClaimedByOther && (
                    <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                      <span>
                        <strong>Atenção:</strong> este pedido está sendo atendido por{' '}
                        <strong>{assignedName}</strong>. Não compre no fornecedor em duplicidade.
                      </span>
                    </div>
                  )}

                  {/* Barra de Fluxo Rápido (1 clique) */}
                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {[
                        { label: '1. Pago', active: statusInfo.step >= 2 },
                        { label: '2. Comprado', active: statusInfo.step >= 3 },
                        { label: '3. Em Trânsito', active: statusInfo.step >= 4 },
                        { label: '4. Entregue', active: statusInfo.step >= 6 },
                      ].map((st, idx) => (
                        <Fragment key={st.label}>
                          {idx > 0 && <ArrowRight className="w-3.5 h-3.5 text-slate-300" />}
                          <span
                            className={`px-2.5 py-1 rounded-lg font-bold ${
                              st.active
                                ? 'bg-indigo-100 text-indigo-800'
                                : 'bg-white text-slate-400 border border-slate-200'
                            }`}
                          >
                            {st.label}
                          </span>
                        </Fragment>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {order.fulfillment_status === 'aguardando_compra_fornecedor' && (
                        <button
                          type="button"
                          disabled={savingOrderId === order.id}
                          onClick={() =>
                            handleSaveOrderFulfillment(order, {
                              fulfillmentStatus: 'comprado_fornecedor',
                              purchaseStatus: 'comprado',
                              autoClaim: true,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-bold shadow-xs transition-colors"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          Confirmar Compra no Fornecedor
                        </button>
                      )}
                      {order.fulfillment_status === 'comprado_fornecedor' && (
                        <button
                          type="button"
                          disabled={savingOrderId === order.id}
                          onClick={() =>
                            handleSaveOrderFulfillment(order, {
                              fulfillmentStatus: 'em_transito',
                              purchaseStatus: 'enviado',
                              autoClaim: true,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-xs font-bold shadow-xs transition-colors"
                        >
                          <Truck className="w-4 h-4" />
                          Marcar como Enviado (Em Trânsito)
                        </button>
                      )}
                      {(order.fulfillment_status === 'em_transito' ||
                        order.fulfillment_status === 'saiu_para_entrega') && (
                        <button
                          type="button"
                          disabled={savingOrderId === order.id}
                          onClick={() =>
                            handleSaveOrderFulfillment(order, {
                              fulfillmentStatus: 'entregue',
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold shadow-xs transition-colors"
                        >
                          <PackageCheck className="w-4 h-4" />
                          Confirmar Entrega (Finalizar)
                        </button>
                      )}
                    </div>
                  </div>
                  {/* Bloco 1: Endereço de Entrega para Copiar */}
                  <div className="p-4 rounded-2xl bg-indigo-50/70 border border-indigo-200">
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                      <h3 className="font-display font-bold text-sm text-indigo-950 flex items-center gap-2">
                        <MapPin className="w-4 h-4 text-indigo-600" />
                        Dados do Cliente & Endereço para Preencher no Site Oficial
                      </h3>
                      <button
                        type="button"
                        onClick={() => handleCopy(formatFullAddress(addr), 'Endereço completo')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        Copiar Endereço Completo
                      </button>
                    </div>

                    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                      {[
                        { label: 'Destinatário', value: addr.recipient_name },
                        { label: 'Telefone', value: addr.recipient_phone },
                        { label: 'CPF', value: addr.recipient_cpf || 'Não informado' },
                        { label: 'CEP', value: addr.zip_code },
                        {
                          label: 'Logradouro + Número',
                          value: `${addr.street}, ${addr.number}`,
                        },
                        { label: 'Complemento', value: addr.complement || '—' },
                        { label: 'Bairro', value: addr.neighborhood },
                        { label: 'Cidade / UF', value: `${addr.city} - ${addr.state}` },
                        { label: 'E-mail', value: addr.recipient_email || '—' },
                      ].map((field) => (
                        <div
                          key={field.label}
                          className="bg-white rounded-xl border border-indigo-100 px-3 py-2 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <span className="block text-[10px] uppercase font-bold text-slate-400">
                              {field.label}
                            </span>
                            <span className="font-semibold text-slate-800 truncate block">
                              {field.value}
                            </span>
                          </div>
                          {field.value && field.value !== '—' && (
                            <button
                              type="button"
                              onClick={() => handleCopy(field.value, field.label)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 shrink-0"
                              title={`Copiar ${field.label}`}
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Bloco 2: Itens para comprar no site oficial */}
                  <div className="space-y-3">
                    <h3 className="font-display font-bold text-sm text-slate-900 flex items-center gap-2">
                      <User className="w-4 h-4 text-slate-500" />
                      Itens para Comprar nos Sites Fornecedores
                    </h3>

                    {(order.supplier_purchases ?? []).map((sp: SupplierPurchase) => {
                      const item = itemMap.get(sp.order_item_id);
                      const pDraft = purchaseDrafts[sp.id];
                      if (!pDraft) return null;

                      const expectedTotalCost = Number(sp.expected_unit_cost) * (item?.quantity ?? 1);
                      const soldTotal = Number(item?.line_total ?? 0);
                      const actualCostNum = pDraft.actual_total_cost
                        ? Number(pDraft.actual_total_cost.replace(',', '.'))
                        : expectedTotalCost;
                      const estProfit = soldTotal - (Number.isFinite(actualCostNum) ? actualCostNum : 0);
                      const spBadge = SUPPLIER_PURCHASE_LABELS[pDraft.purchase_status];

                      return (
                        <div
                          key={sp.id}
                          className="p-4 rounded-2xl border border-slate-200 bg-slate-50 space-y-4"
                        >
                          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                            <div className="flex items-center gap-3">
                              {item && (
                                <img
                                  src={item.product_image_url}
                                  alt={item.product_title}
                                  className="w-16 h-16 rounded-xl object-contain p-1 bg-white border border-slate-200 shrink-0"
                                />
                              )}
                              <div>
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-slate-900 text-white">
                                    {sp.supplier_name}
                                  </span>
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${spBadge.badgeClass}`}
                                  >
                                    {spBadge.label}
                                  </span>
                                </div>
                                <p className="font-bold text-sm text-slate-900 mt-1">
                                  {item?.quantity ?? 1}x {item?.product_title ?? 'Produto'}
                                </p>
                                <div className="flex flex-wrap gap-3 text-xs text-slate-600 mt-1">
                                  <span>
                                    Vendido por: <strong className="text-slate-900">{formatBRL(soldTotal)}</strong>
                                  </span>
                                  <span>
                                    Custo previsto: <strong>{formatBRL(expectedTotalCost)}</strong>
                                  </span>
                                  <span
                                    className={
                                      estProfit >= 0
                                        ? 'text-emerald-700 font-bold'
                                        : 'text-rose-600 font-bold'
                                    }
                                  >
                                    Lucro estimado: {formatBRL(estProfit)}
                                  </span>
                                </div>
                              </div>
                            </div>

                            <a
                              href={sp.supplier_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs shrink-0 transition-colors"
                            >
                              Abrir no Site Oficial
                              <ExternalLink className="w-4 h-4" />
                            </a>
                          </div>

                          <div className="grid sm:grid-cols-4 gap-3 pt-3 border-t border-slate-200">
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                Status no Fornecedor
                              </label>
                              <select
                                value={pDraft.purchase_status}
                                onChange={(e) => {
                                  const nextSpStatus = e.target.value as SupplierPurchaseStatus;
                                  setPurchaseDrafts((prev) => ({
                                    ...prev,
                                    [sp.id]: {
                                      ...pDraft,
                                      purchase_status: nextSpStatus,
                                    },
                                  }));
                                  if (
                                    nextSpStatus === 'comprado' &&
                                    oDraft?.fulfillment_status === 'aguardando_compra_fornecedor'
                                  ) {
                                    setOrderDrafts((prev) => ({
                                      ...prev,
                                      [order.id]: {
                                        ...prev[order.id],
                                        fulfillment_status: 'comprado_fornecedor',
                                      },
                                    }));
                                  } else if (
                                    nextSpStatus === 'enviado' &&
                                    (oDraft?.fulfillment_status === 'aguardando_compra_fornecedor' ||
                                      oDraft?.fulfillment_status === 'comprado_fornecedor')
                                  ) {
                                    setOrderDrafts((prev) => ({
                                      ...prev,
                                      [order.id]: {
                                        ...prev[order.id],
                                        fulfillment_status: 'em_transito',
                                      },
                                    }));
                                  }
                                }}
                                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                              >
                                <option value="pendente">Pendente de Compra</option>
                                <option value="comprado">Comprado no Site Oficial</option>
                                <option value="enviado">Enviado pelo Fornecedor</option>
                                <option value="problema">Problema / Sem Estoque</option>
                                <option value="cancelado">Cancelado</option>
                              </select>
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                Nº Pedido no Site Oficial
                              </label>
                              <input
                                type="text"
                                value={pDraft.supplier_order_number}
                                onChange={(e) =>
                                  setPurchaseDrafts((prev) => ({
                                    ...prev,
                                    [sp.id]: { ...pDraft, supplier_order_number: e.target.value },
                                  }))
                                }
                                placeholder="Ex: MLB-987654321"
                                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                Custo Real Pago (R$)
                              </label>
                              <input
                                type="number"
                                step="0.01"
                                value={pDraft.actual_total_cost}
                                onChange={(e) =>
                                  setPurchaseDrafts((prev) => ({
                                    ...prev,
                                    [sp.id]: { ...pDraft, actual_total_cost: e.target.value },
                                  }))
                                }
                                placeholder={expectedTotalCost.toFixed(2)}
                                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                Observação interna
                              </label>
                              <input
                                type="text"
                                value={pDraft.notes}
                                onChange={(e) =>
                                  setPurchaseDrafts((prev) => ({
                                    ...prev,
                                    [sp.id]: { ...pDraft, notes: e.target.value },
                                  }))
                                }
                                placeholder="Frete, cupom aplicado..."
                                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Bloco 3: Status & Rastreio para o Cliente */}
                  {oDraft && (
                    <div className="p-4 rounded-2xl border border-slate-200 bg-white space-y-3">
                      <h3 className="font-display font-bold text-sm text-slate-900 flex items-center gap-2">
                        {oDraft.fulfillment_status === 'aguardando_compra_fornecedor' ? (
                          <AlertTriangle className="w-4 h-4 text-orange-500" />
                        ) : (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        )}
                        Atualização de Envio para o Cliente (Tela "A Caminho" / "Histórico")
                      </h3>

                      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Etapa do Pedido
                          </label>
                          <select
                            value={oDraft.fulfillment_status}
                            onChange={(e) =>
                              setOrderDrafts((prev) => ({
                                ...prev,
                                [order.id]: {
                                  ...oDraft,
                                  fulfillment_status: e.target.value as FulfillmentStatus,
                                },
                              }))
                            }
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium"
                          >
                            <option value="aguardando_compra_fornecedor">
                              Aguardando Compra no Fornecedor
                            </option>
                            <option value="comprado_fornecedor">Comprado no Fornecedor</option>
                            <option value="em_transito">Em Trânsito</option>
                            <option value="saiu_para_entrega">Saiu para Entrega</option>
                            <option value="entregue">Entregue (vai para Histórico)</option>
                            <option value="cancelado">Cancelado (vai para Histórico)</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Transportadora
                          </label>
                          <input
                            type="text"
                            value={oDraft.carrier}
                            onChange={(e) =>
                              setOrderDrafts((prev) => ({
                                ...prev,
                                [order.id]: { ...oDraft, carrier: e.target.value },
                              }))
                            }
                            placeholder="Correios, Jadlog, Full..."
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Código de Rastreio
                          </label>
                          <input
                            type="text"
                            value={oDraft.tracking_code}
                            onChange={(e) =>
                              setOrderDrafts((prev) => ({
                                ...prev,
                                [order.id]: { ...oDraft, tracking_code: e.target.value },
                              }))
                            }
                            placeholder="BR123456789XX"
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Previsão de Entrega
                          </label>
                          <input
                            type="date"
                            value={oDraft.estimated_delivery_date}
                            onChange={(e) =>
                              setOrderDrafts((prev) => ({
                                ...prev,
                                [order.id]: { ...oDraft, estimated_delivery_date: e.target.value },
                              }))
                            }
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                          />
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row gap-3 pt-1">
                        <input
                          type="text"
                          value={oDraft.timeline_note}
                          onChange={(e) =>
                            setOrderDrafts((prev) => ({
                              ...prev,
                              [order.id]: { ...oDraft, timeline_note: e.target.value },
                            }))
                          }
                          placeholder="Mensagem opcional para a linha do tempo do cliente..."
                          className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveOrderFulfillment(order)}
                          disabled={savingOrderId === order.id}
                          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-bold transition-colors shrink-0"
                        >
                          {savingOrderId === order.id ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Save className="w-4 h-4" />
                          )}
                          Salvar Compra e Atualizar Cliente
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </AdminLayout>
  );
}
