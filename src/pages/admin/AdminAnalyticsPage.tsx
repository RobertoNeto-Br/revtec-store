import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  TrendingUp,
  DollarSign,
  ShoppingBasket,
  PackageCheck,
  Loader2,
  ArrowRight,
  Percent,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  BarChart,
  Bar,
  Cell,
} from 'recharts';
import { AdminLayout } from '../../components/AdminLayout';
import { supabase } from '../../lib/supabase';
import { formatBRL, formatDateTime, FULFILLMENT_LABELS } from '../../lib/format';
import type { Order } from '../../types/database';

type PeriodFilter = '7' | '30' | '90' | 'all';

const STATUS_COLORS: Record<string, string> = {
  aguardando_compra_fornecedor: '#f97316',
  comprado_fornecedor: '#6366f1',
  em_transito: '#0ea5e9',
  saiu_para_entrega: '#8b5cf6',
  entregue: '#10b981',
  cancelado: '#f43f5e',
};

export function AdminAnalyticsPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState<PeriodFilter>('30');
  const [includeTests, setIncludeTests] = useState(false);

  useEffect(() => {
    const loadAnalytics = async () => {
      setLoading(true);
      const { data } = await supabase
        .from('orders')
        .select('*, order_items(*), supplier_purchases(*)')
        .order('created_at', { ascending: true });

      setOrders((data as Order[]) ?? []);
      setLoading(false);
    };
    loadAnalytics();
  }, []);

  const testOrdersCount = useMemo(
    () => orders.filter((o) => Boolean(o.is_test)).length,
    [orders]
  );

  const filteredOrders = useMemo(() => {
    const base = includeTests ? orders : orders.filter((o) => !o.is_test);
    if (period === 'all') return base;
    const days = Number(period);
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
    return base.filter((o) => new Date(o.created_at).getTime() >= cutoff);
  }, [orders, period, includeTests]);

  const metrics = useMemo(() => {
    const paidOrders = filteredOrders.filter(
      (o) => o.payment_status === 'paid' && o.fulfillment_status !== 'cancelado'
    );

    let grossRevenue = 0;
    let totalCost = 0;

    const dailyMap = new Map<string, { date: string; faturamento: number; custo: number; lucro: number }>();
    const topProductMap = new Map<
      string,
      { title: string; units: number; revenue: number; cost: number }
    >();

    for (const order of paidOrders) {
      const orderRev = Number(order.total_amount);
      grossRevenue += orderRev;

      const itemsById = new Map((order.order_items ?? []).map((it) => [it.id, it]));
      let orderCost = 0;

      for (const sp of order.supplier_purchases ?? []) {
        const item = itemsById.get(sp.order_item_id);
        const qty = item?.quantity ?? 1;
        const cost =
          sp.actual_total_cost !== null && sp.actual_total_cost !== undefined
            ? Number(sp.actual_total_cost)
            : Number(sp.expected_unit_cost) * qty;
        orderCost += cost;

        if (item) {
          const prev = topProductMap.get(item.product_title) ?? {
            title: item.product_title,
            units: 0,
            revenue: 0,
            cost: 0,
          };
          prev.units += qty;
          prev.revenue += Number(item.line_total);
          prev.cost += cost;
          topProductMap.set(item.product_title, prev);
        }
      }

      totalCost += orderCost;

      const dayKey = new Date(order.created_at).toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
      });
      const dayEntry = dailyMap.get(dayKey) ?? {
        date: dayKey,
        faturamento: 0,
        custo: 0,
        lucro: 0,
      };
      dayEntry.faturamento = Number((dayEntry.faturamento + orderRev).toFixed(2));
      dayEntry.custo = Number((dayEntry.custo + orderCost).toFixed(2));
      dayEntry.lucro = Number((dayEntry.faturamento - dayEntry.custo).toFixed(2));
      dailyMap.set(dayKey, dayEntry);
    }

    const netProfit = grossRevenue - totalCost;
    const marginPct = grossRevenue > 0 ? (netProfit / grossRevenue) * 100 : 0;
    const avgTicket = paidOrders.length > 0 ? grossRevenue / paidOrders.length : 0;

    const pendingSupplier = orders.filter(
      (o) => o.fulfillment_status === 'aguardando_compra_fornecedor'
    ).length;
    const deliveredCount = paidOrders.filter((o) => o.fulfillment_status === 'entregue').length;

    const statusFunnel = Object.entries(FULFILLMENT_LABELS)
      .filter(([key]) => key !== 'aguardando_pagamento')
      .map(([key, info]) => ({
        key,
        name: info.adminLabel,
        quantidade: filteredOrders.filter((o) => o.fulfillment_status === key).length,
      }))
      .filter((s) => s.quantidade > 0);

    const topProducts = Array.from(topProductMap.values())
      .map((p) => ({
        ...p,
        profit: p.revenue - p.cost,
      }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 6);

    return {
      paidCount: paidOrders.length,
      grossRevenue,
      totalCost,
      netProfit,
      marginPct,
      avgTicket,
      pendingSupplier,
      deliveredCount,
      dailySeries: Array.from(dailyMap.values()),
      statusFunnel,
      topProducts,
      recentOrders: [...filteredOrders].reverse().slice(0, 8),
    };
  }, [filteredOrders, orders]);

  return (
    <AdminLayout
      title="Visão Analítica de Vendas"
      subtitle="Acompanhe faturamento, custo real nos fornecedores, lucro líquido e andamento do funil de entregas."
    >
      {/* Seletor de período */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: '7', label: '7 dias' },
            { id: '30', label: '30 dias' },
            { id: '90', label: '90 dias' },
            { id: 'all', label: 'Todo o período' },
          ].map((p) => (
            <button
              key={p.id}
              onClick={() => setPeriod(p.id as PeriodFilter)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
                period === p.id
                  ? 'bg-indigo-600 text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {p.label}
            </button>
          ))}
          {testOrdersCount > 0 && (
            <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={includeTests}
                onChange={(e) => setIncludeTests(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              Incluir pedidos de teste ({testOrdersCount})
            </label>
          )}
        </div>

        {metrics.pendingSupplier > 0 && (
          <Link
            to="/adm/compras-fornecedor"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold shadow-xs transition-colors"
          >
            <ShoppingBasket className="w-4 h-4" />
            {metrics.pendingSupplier} pedido(s) aguardando compra no site oficial
            <ArrowRight className="w-4 h-4" />
          </Link>
        )}
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-16 flex justify-center">
          <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
        </div>
      ) : (
        <>
          {/* KPIs */}
          <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>Faturamento Bruto</span>
                <DollarSign className="w-4 h-4 text-indigo-600" />
              </div>
              <p className="mt-2 font-display font-extrabold text-2xl text-slate-900">
                {formatBRL(metrics.grossRevenue)}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {metrics.paidCount} pedido(s) pago(s) • Ticket {formatBRL(metrics.avgTicket)}
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>Custo nos Fornecedores</span>
                <ShoppingBasket className="w-4 h-4 text-amber-600" />
              </div>
              <p className="mt-2 font-display font-extrabold text-2xl text-slate-900">
                {formatBRL(metrics.totalCost)}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Considera custo real pago quando informado
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-emerald-200 bg-emerald-50/30 p-5 shadow-xs">
              <div className="flex items-center justify-between text-xs font-semibold text-emerald-700">
                <span>Lucro Líquido Estimado</span>
                <TrendingUp className="w-4 h-4 text-emerald-600" />
              </div>
              <p className="mt-2 font-display font-extrabold text-2xl text-emerald-700">
                {formatBRL(metrics.netProfit)}
              </p>
              <p className="mt-1 text-xs text-emerald-700 font-semibold flex items-center gap-1">
                <Percent className="w-3.5 h-3.5" />
                Margem média de {metrics.marginPct.toFixed(1)}%
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>Entregas Concluídas</span>
                <PackageCheck className="w-4 h-4 text-sky-600" />
              </div>
              <p className="mt-2 font-display font-extrabold text-2xl text-slate-900">
                {metrics.deliveredCount}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {metrics.pendingSupplier} pendente(s) de compra agora
              </p>
            </div>
          </div>

          {/* Gráficos */}
          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
              <h2 className="font-display font-bold text-base text-slate-900 mb-4">
                Faturamento vs. Custo vs. Lucro (Diário)
              </h2>
              {metrics.dailySeries.length === 0 ? (
                <div className="h-64 flex items-center justify-center text-sm text-slate-400">
                  Sem vendas pagas neste período para exibir no gráfico.
                </div>
              ) : (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={metrics.dailySeries}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                      <YAxis tick={{ fontSize: 12 }} />
                      <Tooltip
                        formatter={(val) => formatBRL(Number(val ?? 0))}
                      />
                      <Area
                        type="monotone"
                        dataKey="faturamento"
                        name="Faturamento"
                        stroke="#4f46e5"
                        fill="#e0e7ff"
                        strokeWidth={2}
                      />
                      <Area
                        type="monotone"
                        dataKey="lucro"
                        name="Lucro"
                        stroke="#10b981"
                        fill="#d1fae5"
                        strokeWidth={2}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
              <h2 className="font-display font-bold text-base text-slate-900 mb-4">
                Andamento dos Pedidos por Etapa
              </h2>
              {metrics.statusFunnel.length === 0 ? (
                <div className="h-64 flex items-center justify-center text-sm text-slate-400">
                  Nenhum pedido registrado neste período.
                </div>
              ) : (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={metrics.statusFunnel} layout="vertical" margin={{ left: 16 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12 }} />
                      <YAxis type="category" dataKey="name" width={140} tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="quantidade" name="Pedidos" radius={[0, 6, 6, 0]}>
                        {metrics.statusFunnel.map((entry) => (
                          <Cell
                            key={entry.key}
                            fill={STATUS_COLORS[entry.key] || '#6366f1'}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          {/* Tabelas: Top Produtos + Últimos Pedidos */}
          <div className="grid lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
              <h2 className="font-display font-bold text-base text-slate-900 mb-3">
                Produtos Mais Lucrativos
              </h2>
              {metrics.topProducts.length === 0 ? (
                <p className="text-sm text-slate-400 py-6 text-center">Nenhuma venda registrada.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-left text-slate-400 border-b border-slate-100">
                        <th className="py-2 font-semibold">Produto</th>
                        <th className="py-2 font-semibold text-right">Qtd</th>
                        <th className="py-2 font-semibold text-right">Receita</th>
                        <th className="py-2 font-semibold text-right">Lucro</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {metrics.topProducts.map((p) => (
                        <tr key={p.title}>
                          <td className="py-2.5 font-medium text-slate-800 pr-2">{p.title}</td>
                          <td className="py-2.5 text-right text-slate-600">{p.units}</td>
                          <td className="py-2.5 text-right text-slate-800">{formatBRL(p.revenue)}</td>
                          <td className="py-2.5 text-right font-bold text-emerald-700">
                            {formatBRL(p.profit)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
              <h2 className="font-display font-bold text-base text-slate-900 mb-3">
                Pedidos Recentes
              </h2>
              {metrics.recentOrders.length === 0 ? (
                <p className="text-sm text-slate-400 py-6 text-center">Nenhum pedido encontrado.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-left text-slate-400 border-b border-slate-100">
                        <th className="py-2 font-semibold">Pedido</th>
                        <th className="py-2 font-semibold">Cliente</th>
                        <th className="py-2 font-semibold">Etapa</th>
                        <th className="py-2 font-semibold text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {metrics.recentOrders.map((o) => {
                        const info = FULFILLMENT_LABELS[o.fulfillment_status];
                        return (
                          <tr key={o.id}>
                            <td className="py-2.5 font-bold text-slate-800">
                              {o.order_code}
                              <span className="block text-[10px] font-normal text-slate-400">
                                {formatDateTime(o.created_at)}
                              </span>
                            </td>
                            <td className="py-2.5 text-slate-700">
                              {o.shipping_address?.recipient_name || 'Cliente'}
                            </td>
                            <td className="py-2.5">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${info.badgeClass}`}
                              >
                                {info.adminLabel}
                              </span>
                            </td>
                            <td className="py-2.5 text-right font-semibold text-slate-900">
                              {formatBRL(o.total_amount)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </AdminLayout>
  );
}
