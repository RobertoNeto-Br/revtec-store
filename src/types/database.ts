export type UserRole = 'customer' | 'operator' | 'admin';

export interface TeamInvite {
  email: string;
  role: 'operator' | 'admin';
  invited_by: string | null;
  created_at: string;
}

export type StockStatus = 'available' | 'low_stock' | 'out_of_stock';

export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'refunded';

export type FulfillmentStatus =
  | 'aguardando_pagamento'
  | 'aguardando_compra_fornecedor'
  | 'comprado_fornecedor'
  | 'em_transito'
  | 'saiu_para_entrega'
  | 'entregue'
  | 'cancelado';

export type SupplierPurchaseStatus =
  | 'pendente'
  | 'comprado'
  | 'enviado'
  | 'problema'
  | 'cancelado';

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  cpf: string | null;
  role: UserRole;
  created_at: string;
  updated_at: string;
}

export interface Address {
  id: number;
  user_id: string;
  label: string;
  recipient_name: string;
  recipient_phone: string;
  zip_code: string;
  street: string;
  number: string;
  complement: string | null;
  neighborhood: string;
  city: string;
  state: string;
  is_default: boolean;
  created_at: string;
  updated_at: string;
}

export interface ShippingAddressSnapshot {
  label?: string;
  recipient_name: string;
  recipient_phone: string;
  recipient_cpf?: string | null;
  recipient_email?: string | null;
  zip_code: string;
  street: string;
  number: string;
  complement?: string | null;
  neighborhood: string;
  city: string;
  state: string;
}

export interface Product {
  id: number;
  title: string;
  description: string;
  category: string;
  image_url: string;
  gallery_urls: string[];
  sale_price: number;
  promo_price: number | null;
  is_promo: boolean;
  promo_badge: string | null;
  stock_status: StockStatus;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProductSourcing {
  product_id: number;
  supplier_name: string;
  supplier_url: string;
  supplier_sku: string | null;
  cost_price: number;
  notes: string | null;
  updated_at: string;
}

export interface ProductWithSourcing extends Product {
  product_sourcing: ProductSourcing | null;
}

export interface OrderItem {
  id: number;
  order_id: number;
  product_id: number | null;
  product_title: string;
  product_image_url: string;
  quantity: number;
  unit_sale_price: number;
  line_total: number;
}

export interface OrderStatusHistory {
  id: number;
  order_id: number;
  status: string;
  description: string;
  created_by: string | null;
  created_at: string;
}

export interface SupplierPurchase {
  id: number;
  order_id: number;
  order_item_id: number;
  supplier_name: string;
  supplier_url: string;
  expected_unit_cost: number;
  actual_total_cost: number | null;
  supplier_order_number: string | null;
  purchase_status: SupplierPurchaseStatus;
  purchased_by: string | null;
  purchased_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface Order {
  id: number;
  order_code: string;
  user_id: string;
  payment_gateway: string;
  payment_method: string | null;
  payment_external_id: string | null;
  payment_status: PaymentStatus;
  fulfillment_status: FulfillmentStatus;
  subtotal: number;
  shipping_cost: number;
  discount_amount: number;
  total_amount: number;
  shipping_address: ShippingAddressSnapshot;
  tracking_code: string | null;
  carrier: string | null;
  estimated_delivery_date: string | null;
  assigned_to: string | null;
  assigned_at: string | null;
  is_test?: boolean;
  created_at: string;
  updated_at: string;
  order_items?: OrderItem[];
  order_status_history?: OrderStatusHistory[];
  supplier_purchases?: SupplierPurchase[];
}

export interface CartItem {
  product: Product;
  quantity: number;
}

export type WhatsAppSessionStatus = 'offline' | 'qr_ready' | 'connecting' | 'connected' | 'logged_out';

export interface WhatsAppRecipient {
  jid: string;
  label: string;
  type: 'number' | 'group';
}

export interface WhatsAppGroup {
  jid: string;
  subject: string;
  participantsCount?: number;
}

export interface WhatsAppSession {
  id: number;
  status: WhatsAppSessionStatus;
  qr_data_url: string | null;
  connected_phone: string | null;
  connected_name: string | null;
  alert_recipients: WhatsAppRecipient[];
  available_groups: WhatsAppGroup[];
  notify_on_paid_order: boolean;
  requested_action: 'reconnect' | 'logout' | 'sync_groups' | null;
  last_heartbeat_at: string | null;
  last_error: string | null;
  updated_at: string;
}

export interface WhatsAppOutboxItem {
  id: number;
  target_jid: string;
  message: string;
  order_id: number | null;
  status: 'pending' | 'sent' | 'failed';
  error_message: string | null;
  created_by: string | null;
  created_at: string;
  sent_at: string | null;
}
