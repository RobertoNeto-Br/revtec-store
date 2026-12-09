import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Truck,
  Package,
  Copy,
  MapPin,
  Loader2,
  CheckCircle2,
  Clock,
  ShoppingBag,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { supabase } from '../../lib/supabase';
import {
  copyToClipboard,
  formatBRL,
  formatDate,
  formatDateTime,
  FULFILLMENT_LABELS,
} from '../../lib/format';
import type { Order } from '../../types/database';

const STEPS = [
  { key: 'aguardando_pagamento', label: 'Pagamento' },
  { key: 'aguardando_compra_fornecedor', label: 'Em Preparação' },
  { key: 'comprado_fornecedor', label: 'Confirmado' },
  { key: 'em_transito', label: 'Em Trânsito' },
  { key: 'saiu_para_entrega', label: 'Saiu p/ Entrega' },
];

export function OnTheWayPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [cancellingOrderId, setCancellingOrderId] = useState<number | null>(null);

  const loadActiveOrders = useCallback(async () => {
    if (!user) return;
    const { data, error } = await supabase
      .from('orders')
      .select('*, order_items(*), order_status_history(*)')
      .eq('user_id', user.id)
      .not('fulfillment_status', 'in', '("entregue","cancelado")')
      .order('created_at', { ascending: false });

    if (error) {
      showToast('Erro ao carregar pedidos em andamento.', 'error');
    } else {
      setOrders((data as Order[]) ?? []);
    }
    setLoading(false);
  }, [user, showToast]);

  useEffect(() => {
    loadActiveOrders();
    if (!user) return;

    const channel = supabase
      .channel(`client-orders-${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders', filter: `user_id=eq.${user.id}` },
        () => {
          loadActiveOrders();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, loadActiveOrders]);

  const handleCopyTracking = async (code: string) => {
    const ok = await copyToClipboard(code);
    if (ok) showToast(`Código de rastreio ${code} copiado!`);
  };

  const handleCancelUnpaid = async (order: Order) => {
    if (!window.confirm(`Deseja cancelar o pedido pendente ${order.order_code}?`)) return;
    setCancellingOrderId(order.id);
    try {
      const { data, error } = await supabase.functions.invoke('create-payment-checkout', {
        body: { action: 'cancel_unpaid_order', order_id: order.id },
      });
      if (error || data?.error) {
        throw new Error(data?.error || error?.message || 'Erro ao cancelar pedido.');
      }
      showToast(`Pedido ${order.order_code} cancelado.`);
      await loadActiveOrders();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao cancelar pedido.', 'error');
    } finally {
      setCancellingOrderId(null);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div>
        <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-slate-900 flex items-center gap-2.5">
          <Truck className="w-7 h-7 text-indigo-600" />
          Pedidos A Caminho
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Acompanhe em tempo real o processamento, envio e código de rastreio das suas compras ativas.
        </p>
      </div>

      {loading ? (
        <div className="py-20 flex justify-center">
          <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
        </div>
      ) : orders.length === 0 ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center">
          <Package className="w-12 h-12 text-slate-300 mx-auto mb-3" />
          <h2 className="font-display font-bold text-lg text-slate-900">
            Nenhum pedido em trânsito no momento
          </h2>
          <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
            Assim que você realizar uma compra, ela aparecerá aqui até a entrega no seu endereço.
          </p>
          <div className="mt-5 flex justify-center gap-3">
            <Link
              to="/produtos"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700"
            >
              <ShoppingBag className="w-4 h-4" />
              Ver Produtos
            </Link>
            <Link
              to="/historico"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-sm font-semibold hover:bg-slate-50"
            >
              Ver Histórico
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {orders.map((order) => {
            const statusInfo = FULFILLMENT_LABELS[order.fulfillment_status];
            const currentStep = statusInfo.step;
            const timeline = [...(order.order_status_history ?? [])].sort(
              (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
            );

            return (
              <div
                key={order.id}
                className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden"
              >
                {/* Cabeçalho */}
                <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="font-display font-bold text-base text-slate-900">
                        Pedido {order.order_code}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${statusInfo.badgeClass}`}
                      >
                        {statusInfo.clientLabel}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Realizado em {formatDateTime(order.created_at)} • Total{' '}
                      <strong className="text-slate-700">{formatBRL(order.total_amount)}</strong>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {order.payment_status === 'pending' &&
                      order.fulfillment_status === 'aguardando_pagamento' && (
                        <button
                          type="button"
                          disabled={cancellingOrderId === order.id}
                          onClick={() => handleCancelUnpaid(order)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 disabled:opacity-60 text-rose-700 text-xs font-semibold transition-colors"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          {cancellingOrderId === order.id ? 'Cancelando...' : 'Cancelar pedido pendente'}
                        </button>
                      )}
                    {order.tracking_code && (
                      <button
                        onClick={() => handleCopyTracking(order.tracking_code!)}
                        className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold transition-colors"
                      >
                        <span>Rastreio: {order.tracking_code}</span>
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="p-6 space-y-6">
                  {/* Stepper de progresso */}
                  <div>
                    <div className="grid grid-cols-5 gap-2">
                      {STEPS.map((step, idx) => {
                        const stepNumber = idx + 1;
                        const completed = currentStep >= stepNumber;
                        return (
                          <div key={step.key} className="flex flex-col items-center text-center">
                            <div
                              className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold border-2 transition-colors ${
                                completed
                                  ? 'bg-indigo-600 border-indigo-600 text-white'
                                  : 'bg-white border-slate-200 text-slate-400'
                              }`}
                            >
                              {completed ? <CheckCircle2 className="w-4 h-4" /> : stepNumber}
                            </div>
                            <span
                              className={`mt-1.5 text-[11px] font-semibold leading-tight ${
                                completed ? 'text-slate-900' : 'text-slate-400'
                              }`}
                            >
                              {step.label}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Itens e Endereço */}
                  <div className="grid md:grid-cols-2 gap-5 pt-4 border-t border-slate-100">
                    <div className="space-y-2.5">
                      <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                        Itens do Pedido
                      </p>
                      {(order.order_items ?? []).map((item) => (
                        <div key={item.id} className="flex items-center gap-3">
                          <img
                            src={item.product_image_url}
                            alt={item.product_title}
                            className="w-12 h-12 rounded-lg object-contain bg-white border border-slate-100 p-0.5 shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium text-slate-900 truncate">
                              {item.product_title}
                            </p>
                            <p className="text-xs text-slate-500">
                              {item.quantity}x {formatBRL(item.unit_sale_price)}
                            </p>
                          </div>
                          <span className="text-sm font-semibold text-slate-800">
                            {formatBRL(item.line_total)}
                          </span>
                        </div>
                      ))}
                    </div>

                    <div className="space-y-3">
                      <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                        <p className="font-bold text-slate-800 flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-indigo-600" />
                          Endereço de Entrega
                        </p>
                        <p className="text-slate-700 font-medium">
                          {order.shipping_address.recipient_name} •{' '}
                          {order.shipping_address.recipient_phone}
                        </p>
                        <p className="text-slate-600">
                          {order.shipping_address.street}, {order.shipping_address.number}
                          {order.shipping_address.complement
                            ? ` - ${order.shipping_address.complement}`
                            : ''}
                        </p>
                        <p className="text-slate-500">
                          {order.shipping_address.neighborhood} • {order.shipping_address.city}-
                          {order.shipping_address.state} • CEP {order.shipping_address.zip_code}
                        </p>
                      </div>

                      {(order.carrier || order.estimated_delivery_date) && (
                        <div className="flex flex-wrap gap-3 text-xs text-slate-600">
                          {order.carrier && (
                            <span>
                              Transportadora: <strong className="text-slate-900">{order.carrier}</strong>
                            </span>
                          )}
                          {order.estimated_delivery_date && (
                            <span>
                              Previsão:{' '}
                              <strong className="text-slate-900">
                                {formatDate(order.estimated_delivery_date)}
                              </strong>
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Timeline */}
                  {timeline.length > 0 && (
                    <div className="pt-4 border-t border-slate-100">
                      <p className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">
                        Atualizações
                      </p>
                      <div className="space-y-2.5">
                        {timeline.map((ev) => (
                          <div key={ev.id} className="flex items-start gap-2.5 text-xs">
                            <Clock className="w-3.5 h-3.5 text-indigo-500 shrink-0 mt-0.5" />
                            <div>
                              <span className="font-semibold text-slate-800">
                                {formatDateTime(ev.created_at)}
                              </span>{' '}
                              <span className="text-slate-600">— {ev.description}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
