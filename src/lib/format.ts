import type { FulfillmentStatus, PaymentStatus, ShippingAddressSnapshot, SupplierPurchaseStatus } from '../types/database';

export function formatBRL(value: number | null | undefined): string {
  const numeric = Number(value ?? 0);
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(Number.isFinite(numeric) ? numeric : 0);
}

export function formatDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return '—';
  return new Intl.DateTimeFormat('pt-BR').format(parsed);
}

export function formatDateTime(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(parsed);
}

export function getEffectivePrice(salePrice: number, promoPrice: number | null, isPromo: boolean): number {
  if (isPromo && promoPrice !== null && promoPrice > 0 && promoPrice < salePrice) {
    return Number(promoPrice);
  }
  return Number(salePrice);
}

export function calcDiscountPercent(salePrice: number, promoPrice: number | null): number {
  if (!promoPrice || promoPrice <= 0 || promoPrice >= salePrice) return 0;
  return Math.round(((salePrice - promoPrice) / salePrice) * 100);
}

export function calcMargin(sellPrice: number, costPrice: number): { profit: number; marginPct: number } {
  const profit = sellPrice - costPrice;
  const marginPct = sellPrice > 0 ? (profit / sellPrice) * 100 : 0;
  return { profit, marginPct };
}

export function formatCep(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 5) return digits;
  return `${digits.slice(0, 5)}-${digits.slice(5)}`;
}

export function formatPhone(value: string): string {
  const d = value.replace(/\D/g, '').slice(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export function formatCpf(value: string): string {
  const d = value.replace(/\D/g, '').slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

export function formatFullAddress(addr: ShippingAddressSnapshot): string {
  const lines = [
    `Destinatário: ${addr.recipient_name}`,
    `Telefone: ${addr.recipient_phone}`,
    addr.recipient_cpf ? `CPF: ${addr.recipient_cpf}` : null,
    `CEP: ${addr.zip_code}`,
    `Endereço: ${addr.street}, Nº ${addr.number}${addr.complement ? ` - ${addr.complement}` : ''}`,
    `Bairro: ${addr.neighborhood}`,
    `Cidade/UF: ${addr.city} - ${addr.state}`,
  ].filter(Boolean);
  return lines.join('\n');
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export const FULFILLMENT_LABELS: Record<FulfillmentStatus, { clientLabel: string; adminLabel: string; badgeClass: string; step: number }> = {
  aguardando_pagamento: {
    clientLabel: 'Aguardando Pagamento',
    adminLabel: 'Aguardando Pagamento',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-200',
    step: 1,
  },
  aguardando_compra_fornecedor: {
    clientLabel: 'Em Preparação',
    adminLabel: 'Aguardando Compra no Fornecedor',
    badgeClass: 'bg-orange-100 text-orange-800 border-orange-200',
    step: 2,
  },
  comprado_fornecedor: {
    clientLabel: 'Confirmado no Parceiro',
    adminLabel: 'Comprado no Fornecedor',
    badgeClass: 'bg-indigo-100 text-indigo-800 border-indigo-200',
    step: 3,
  },
  em_transito: {
    clientLabel: 'Em Trânsito',
    adminLabel: 'Em Trânsito',
    badgeClass: 'bg-sky-100 text-sky-800 border-sky-200',
    step: 4,
  },
  saiu_para_entrega: {
    clientLabel: 'Saiu para Entrega',
    adminLabel: 'Saiu para Entrega',
    badgeClass: 'bg-violet-100 text-violet-800 border-violet-200',
    step: 5,
  },
  entregue: {
    clientLabel: 'Entregue',
    adminLabel: 'Entregue',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    step: 6,
  },
  cancelado: {
    clientLabel: 'Cancelado',
    adminLabel: 'Cancelado',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-200',
    step: 0,
  },
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, { label: string; badgeClass: string }> = {
  pending: { label: 'Pendente', badgeClass: 'bg-amber-100 text-amber-800' },
  paid: { label: 'Pago', badgeClass: 'bg-emerald-100 text-emerald-800' },
  failed: { label: 'Recusado', badgeClass: 'bg-rose-100 text-rose-800' },
  refunded: { label: 'Estornado', badgeClass: 'bg-slate-200 text-slate-700' },
};

export const SUPPLIER_PURCHASE_LABELS: Record<SupplierPurchaseStatus, { label: string; badgeClass: string }> = {
  pendente: { label: 'Pendente de Compra', badgeClass: 'bg-orange-100 text-orange-800' },
  comprado: { label: 'Comprado no Site Oficial', badgeClass: 'bg-indigo-100 text-indigo-800' },
  enviado: { label: 'Enviado pelo Fornecedor', badgeClass: 'bg-sky-100 text-sky-800' },
  problema: { label: 'Atenção / Problema', badgeClass: 'bg-rose-100 text-rose-800' },
  cancelado: { label: 'Cancelado', badgeClass: 'bg-slate-200 text-slate-700' },
};
