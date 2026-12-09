import { useEffect, useMemo, useState } from 'react';
import { History, RotateCcw, Loader2, PackageCheck, MapPin } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useCart } from '../../contexts/CartContext';
import { useToast } from '../../contexts/ToastContext';
import { supabase } from '../../lib/supabase';
import { formatBRL, formatDateTime, FULFILLMENT_LABELS } from '../../lib/format';
import type { Order, Product } from '../../types/database';

export function HistoryPage() {
  const { user } = useAuth();
  const { addItem, openCart } = useCart();
  const { showToast } = useToast();

  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'entregue' | 'cancelado'>('all');

  useEffect(() => {
    const loadHistory = async () => {
      if (!user) return;
      setLoading(true);
      const { data, error } = await supabase
        .from('orders')
        .select('*, order_items(*)')
        .eq('user_id', user.id)
        .in('fulfillment_status', ['entregue', 'cancelado'])
        .order('created_at', { ascending: false });

      if (error) {
        showToast('Erro ao carregar histórico de compras.', 'error');
      } else {
        setOrders((data as Order[]) ?? []);
      }
      setLoading(false);
    };

    loadHistory();
  }, [user, showToast]);

  const filtered = useMemo(() => {
    if (filter === 'all') return orders;
    return orders.filter((o) => o.fulfillment_status === filter);
  }, [orders, filter]);

  const handleBuyAgain = async (order: Order) => {
    const productIds = (order.order_items ?? [])
      .map((it) => it.product_id)
      .filter((id): id is number => typeof id === 'number');

    if (productIds.length === 0) {
      showToast('Os produtos deste pedido não estão mais disponíveis.', 'info');
      return;
    }

    const { data: availableProducts } = await supabase
      .from('products')
      .select('*')
      .in('id', productIds)
      .eq('is_active', true);

    if (!availableProducts || availableProducts.length === 0) {
      showToast('Os produtos deste pedido estão indisponíveis no momento.', 'info');
      return;
    }

    const prodMap = new Map((availableProducts as Product[]).map((p) => [p.id, p]));
    let addedCount = 0;

    for (const item of order.order_items ?? []) {
      if (item.product_id && prodMap.has(item.product_id)) {
        const prod = prodMap.get(item.product_id)!;
        if (prod.stock_status !== 'out_of_stock') {
          addItem(prod, item.quantity);
          addedCount++;
        }
      }
    }

    if (addedCount > 0) {
      showToast('Itens adicionados novamente ao seu carrinho!');
      openCart();
    } else {
      showToast('Produtos sem estoque no momento.', 'info');
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-slate-900 flex items-center gap-2.5">
            <History className="w-7 h-7 text-indigo-600" />
            Histórico de Compras
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Consulte seus pedidos já entregues ou cancelados e recompre com 1 clique.
          </p>
        </div>

        <div className="flex gap-2">
          {[
            { id: 'all', label: 'Todos' },
            { id: 'entregue', label: 'Entregues' },
            { id: 'cancelado', label: 'Cancelados' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFilter(tab.id as 'all' | 'entregue' | 'cancelado')}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
                filter === tab.id
                  ? 'bg-indigo-600 text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="py-20 flex justify-center">
          <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center">
          <PackageCheck className="w-12 h-12 text-slate-300 mx-auto mb-3" />
          <p className="font-display font-bold text-lg text-slate-900">
            Nenhum pedido no histórico ainda
          </p>
          <p className="text-sm text-slate-500 mt-1">
            Quando seus pedidos forem finalizados e entregues, eles aparecerão aqui.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((order) => {
            const statusInfo = FULFILLMENT_LABELS[order.fulfillment_status];
            return (
              <div
                key={order.id}
                className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                  <div>
                    <div className="flex items-center gap-2.5">
                      <span className="font-display font-bold text-slate-900">
                        {order.order_code}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${statusInfo.badgeClass}`}
                      >
                        {statusInfo.clientLabel}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Comprado em {formatDateTime(order.created_at)}
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="font-bold text-slate-900">
                      {formatBRL(order.total_amount)}
                    </span>
                    <button
                      onClick={() => handleBuyAgain(order)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Comprar novamente
                    </button>
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    {(order.order_items ?? []).map((item) => (
                      <div key={item.id} className="flex items-center gap-3 text-sm">
                        <img
                          src={item.product_image_url}
                          alt={item.product_title}
                          className="w-11 h-11 rounded-lg object-contain bg-white border border-slate-100 p-0.5 shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="font-medium text-slate-900 truncate">{item.product_title}</p>
                          <p className="text-xs text-slate-500">
                            {item.quantity}x {formatBRL(item.unit_sale_price)}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="text-xs text-slate-600 bg-slate-50 rounded-xl p-3 flex items-start gap-2">
                    <MapPin className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold text-slate-800">
                        {order.shipping_address.recipient_name}
                      </p>
                      <p>
                        {order.shipping_address.street}, {order.shipping_address.number} —{' '}
                        {order.shipping_address.city}/{order.shipping_address.state}
                      </p>
                      {order.tracking_code && (
                        <p className="mt-1 text-slate-500">Rastreio: {order.tracking_code}</p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
