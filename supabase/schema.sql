-- RevTec (revtec.online) — Schema completo PostgreSQL + RLS + Storage + Realtime + Seed
-- Executado no projeto Supabase: lfgnhqumpongyqndwajn

-- 1. Schema privado para funções auxiliares privilegiadas
create schema if not exists private;

-- 2. Função de timestamp automático (search_path travado por segurança)
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 3. Tabela de Perfis
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text not null,
  phone text,
  cpf text,
  role text not null default 'customer' check (role in ('customer', 'operator', 'admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- 4. Função helper admin no schema privado (evita recursão e não expõe na API)
create or replace function private.is_admin()
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'admin'
  );
$$;

revoke all on function private.is_admin() from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.is_admin() to authenticated;

create or replace function private.is_staff()
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role in ('admin', 'operator')
  );
$$;

revoke all on function private.is_staff() from public, anon;
grant execute on function private.is_staff() to authenticated;

-- Pré-autorização de equipe por e-mail
create table if not exists public.team_invites (
  email text primary key,
  role text not null check (role in ('operator', 'admin')),
  invited_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists team_invites_invited_by_idx on public.team_invites (invited_by);

alter table public.team_invites enable row level security;

drop policy if exists "team_invites_admin_all" on public.team_invites;
create policy "team_invites_admin_all"
  on public.team_invites for all
  to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

-- 5. Proteção contra escalação de privilégio em profiles.role
create or replace function public.prevent_role_escalation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role is distinct from old.role then
    if current_user not in ('postgres', 'supabase_admin', 'service_role')
       and not private.is_admin() then
      raise exception 'Permissão negada para alterar o papel do usuário.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_prevent_role_escalation on public.profiles;
create trigger trg_prevent_role_escalation
  before update on public.profiles
  for each row execute function public.prevent_role_escalation();

revoke execute on function public.prevent_role_escalation() from public, anon, authenticated;

-- 6. Criação automática de perfil no signup (ADM inicial: roberto.vasconcellos.morais@gmail.com)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  assigned_role text;
  invited_role text;
begin
  select role into invited_role
  from public.team_invites
  where lower(email) = lower(coalesce(new.email, ''))
  limit 1;

  assigned_role := case
    when lower(coalesce(new.email, '')) = 'roberto.vasconcellos.morais@gmail.com' then 'admin'
    when invited_role in ('operator', 'admin') then invited_role
    else 'customer'
  end;

  insert into public.profiles (id, full_name, email, phone, cpf, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    coalesce(new.email, ''),
    nullif(new.raw_user_meta_data ->> 'phone', ''),
    nullif(new.raw_user_meta_data ->> 'cpf', ''),
    assigned_role
  )
  on conflict (id) do update
    set email = excluded.email;

  if invited_role is not null then
    delete from public.team_invites where lower(email) = lower(coalesce(new.email, ''));
  end if;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- Backfill de usuários pré-existentes (se houver)
insert into public.profiles (id, full_name, email, role)
select
  u.id,
  coalesce(u.raw_user_meta_data ->> 'full_name', ''),
  coalesce(u.email, ''),
  case
    when lower(coalesce(u.email, '')) = 'roberto.vasconcellos.morais@gmail.com' then 'admin'
    else 'customer'
  end
from auth.users u
on conflict (id) do update
  set role = case
    when lower(public.profiles.email) = 'roberto.vasconcellos.morais@gmail.com' then 'admin'
    else public.profiles.role
  end;

-- Políticas RLS de profiles
drop policy if exists "profiles_select_own_or_admin" on public.profiles;
drop policy if exists "profiles_select_own_or_staff" on public.profiles;
create policy "profiles_select_own_or_staff"
  on public.profiles for select
  to authenticated
  using ((select auth.uid()) = id or (select private.is_staff()));

drop policy if exists "profiles_update_own_or_admin" on public.profiles;
create policy "profiles_update_own_or_admin"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id or (select private.is_admin()))
  with check ((select auth.uid()) = id or (select private.is_admin()));

-- 7. Tabela de Endereços
create table if not exists public.addresses (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  label text not null default 'Principal',
  recipient_name text not null,
  recipient_phone text not null,
  zip_code text not null,
  street text not null,
  number text not null,
  complement text,
  neighborhood text not null,
  city text not null,
  state text not null,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists addresses_user_id_idx on public.addresses (user_id);

alter table public.addresses enable row level security;

drop trigger if exists trg_addresses_updated_at on public.addresses;
create trigger trg_addresses_updated_at
  before update on public.addresses
  for each row execute function public.set_updated_at();

drop policy if exists "addresses_select_own_or_admin" on public.addresses;
drop policy if exists "addresses_select_own_or_staff" on public.addresses;
create policy "addresses_select_own_or_staff"
  on public.addresses for select
  to authenticated
  using ((select auth.uid()) = user_id or (select private.is_staff()));

drop policy if exists "addresses_insert_own" on public.addresses;
create policy "addresses_insert_own"
  on public.addresses for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "addresses_update_own" on public.addresses;
create policy "addresses_update_own"
  on public.addresses for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "addresses_delete_own" on public.addresses;
create policy "addresses_delete_own"
  on public.addresses for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- 8. Tabela de Produtos (Vitrine Pública — SEM dados de fornecedor ou custo)
create table if not exists public.products (
  id bigint generated always as identity primary key,
  title text not null,
  description text not null default '',
  category text not null,
  image_url text not null,
  gallery_urls text[] not null default '{}',
  sale_price numeric(10,2) not null check (sale_price >= 0),
  promo_price numeric(10,2) check (promo_price is null or promo_price >= 0),
  is_promo boolean not null default false,
  promo_badge text,
  stock_status text not null default 'available' check (stock_status in ('available', 'low_stock', 'out_of_stock')),
  is_active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists products_active_promo_idx on public.products (is_active, is_promo);
create index if not exists products_category_idx on public.products (category);
create index if not exists products_created_by_idx on public.products (created_by);

alter table public.products enable row level security;

drop trigger if exists trg_products_updated_at on public.products;
create trigger trg_products_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

drop policy if exists "products_select_public_active" on public.products;
drop policy if exists "products_select_anon_active" on public.products;
create policy "products_select_anon_active"
  on public.products for select
  to anon
  using (is_active = true);

drop policy if exists "products_select_auth_active_or_admin" on public.products;
drop policy if exists "products_select_auth_active_or_staff" on public.products;
create policy "products_select_auth_active_or_staff"
  on public.products for select
  to authenticated
  using (is_active = true or (select private.is_staff()));

drop policy if exists "products_admin_insert" on public.products;
drop policy if exists "products_staff_insert" on public.products;
create policy "products_staff_insert"
  on public.products for insert
  to authenticated
  with check ((select private.is_staff()));

drop policy if exists "products_admin_update" on public.products;
drop policy if exists "products_staff_update" on public.products;
create policy "products_staff_update"
  on public.products for update
  to authenticated
  using ((select private.is_staff()))
  with check ((select private.is_staff()));

drop policy if exists "products_admin_delete" on public.products;
drop policy if exists "products_staff_delete" on public.products;
create policy "products_staff_delete"
  on public.products for delete
  to authenticated
  using ((select private.is_staff()));

-- 9. Tabela Privada de Fornecedores (SOMENTE ADM)
create table if not exists public.product_sourcing (
  product_id bigint primary key references public.products(id) on delete cascade,
  supplier_name text not null,
  supplier_url text not null,
  supplier_sku text,
  cost_price numeric(10,2) not null check (cost_price >= 0),
  notes text,
  updated_at timestamptz not null default now()
);

alter table public.product_sourcing enable row level security;

drop trigger if exists trg_product_sourcing_updated_at on public.product_sourcing;
create trigger trg_product_sourcing_updated_at
  before update on public.product_sourcing
  for each row execute function public.set_updated_at();

drop policy if exists "product_sourcing_admin_all" on public.product_sourcing;
drop policy if exists "product_sourcing_staff_all" on public.product_sourcing;
create policy "product_sourcing_staff_all"
  on public.product_sourcing for all
  to authenticated
  using ((select private.is_staff()))
  with check ((select private.is_staff()));

-- 10. Tabela de Pedidos
create table if not exists public.orders (
  id bigint generated always as identity primary key,
  order_code text not null unique,
  user_id uuid not null references public.profiles(id) on delete restrict,
  payment_gateway text not null default 'mercadopago',
  payment_method text,
  payment_external_id text,
  payment_status text not null default 'pending' check (payment_status in ('pending', 'paid', 'failed', 'refunded')),
  fulfillment_status text not null default 'aguardando_pagamento' check (
    fulfillment_status in (
      'aguardando_pagamento',
      'aguardando_compra_fornecedor',
      'comprado_fornecedor',
      'em_transito',
      'saiu_para_entrega',
      'entregue',
      'cancelado'
    )
  ),
  subtotal numeric(10,2) not null check (subtotal >= 0),
  shipping_cost numeric(10,2) not null default 0 check (shipping_cost >= 0),
  discount_amount numeric(10,2) not null default 0 check (discount_amount >= 0),
  total_amount numeric(10,2) not null check (total_amount >= 0),
  shipping_address jsonb not null,
  tracking_code text,
  carrier text,
  estimated_delivery_date date,
  assigned_to uuid references public.profiles(id) on delete set null,
  assigned_at timestamptz,
  is_test boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists orders_user_created_idx on public.orders (user_id, created_at desc);
create index if not exists orders_fulfillment_idx on public.orders (fulfillment_status);
create index if not exists orders_payment_status_idx on public.orders (payment_status);
create index if not exists orders_assigned_to_idx on public.orders (assigned_to);
create index if not exists orders_is_test_idx on public.orders (is_test);

alter table public.orders enable row level security;

drop trigger if exists trg_orders_updated_at on public.orders;
create trigger trg_orders_updated_at
  before update on public.orders
  for each row execute function public.set_updated_at();

drop policy if exists "orders_select_own_or_admin" on public.orders;
create policy "orders_select_own_or_admin"
  on public.orders for select
  to authenticated
  using ((select auth.uid()) = user_id or (select private.is_staff()));

drop policy if exists "orders_update_admin" on public.orders;
create policy "orders_update_admin"
  on public.orders for update
  to authenticated
  using ((select private.is_staff()))
  with check ((select private.is_staff()));

-- 11. Itens do Pedido
create table if not exists public.order_items (
  id bigint generated always as identity primary key,
  order_id bigint not null references public.orders(id) on delete cascade,
  product_id bigint references public.products(id) on delete set null,
  product_title text not null,
  product_image_url text not null,
  quantity integer not null check (quantity > 0),
  unit_sale_price numeric(10,2) not null check (unit_sale_price >= 0),
  line_total numeric(10,2) not null check (line_total >= 0)
);

create index if not exists order_items_order_id_idx on public.order_items (order_id);
create index if not exists order_items_product_id_idx on public.order_items (product_id);

alter table public.order_items enable row level security;

drop policy if exists "order_items_select_own_or_admin" on public.order_items;
create policy "order_items_select_own_or_admin"
  on public.order_items for select
  to authenticated
  using (
    (select private.is_staff())
    or exists (
      select 1
      from public.orders o
      where o.id = order_items.order_id
        and o.user_id = (select auth.uid())
    )
  );

-- 12. Fila de Compras no Fornecedor (SOMENTE ADM)
create table if not exists public.supplier_purchases (
  id bigint generated always as identity primary key,
  order_id bigint not null references public.orders(id) on delete cascade,
  order_item_id bigint not null references public.order_items(id) on delete cascade,
  supplier_name text not null,
  supplier_url text not null,
  expected_unit_cost numeric(10,2) not null check (expected_unit_cost >= 0),
  actual_total_cost numeric(10,2) check (actual_total_cost is null or actual_total_cost >= 0),
  supplier_order_number text,
  purchase_status text not null default 'pendente' check (
    purchase_status in ('pendente', 'comprado', 'enviado', 'problema', 'cancelado')
  ),
  purchased_by uuid references public.profiles(id) on delete set null,
  purchased_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists supplier_purchases_order_id_idx on public.supplier_purchases (order_id);
create index if not exists supplier_purchases_item_id_idx on public.supplier_purchases (order_item_id);
create index if not exists supplier_purchases_status_idx on public.supplier_purchases (purchase_status);
create index if not exists supplier_purchases_purchased_by_idx on public.supplier_purchases (purchased_by);

alter table public.supplier_purchases enable row level security;

drop trigger if exists trg_supplier_purchases_updated_at on public.supplier_purchases;
create trigger trg_supplier_purchases_updated_at
  before update on public.supplier_purchases
  for each row execute function public.set_updated_at();

drop policy if exists "supplier_purchases_admin_all" on public.supplier_purchases;
create policy "supplier_purchases_admin_all"
  on public.supplier_purchases for all
  to authenticated
  using ((select private.is_staff()))
  with check ((select private.is_staff()));

-- 13. Histórico de Status dos Pedidos (Timeline A Caminho)
create table if not exists public.order_status_history (
  id bigint generated always as identity primary key,
  order_id bigint not null references public.orders(id) on delete cascade,
  status text not null,
  description text not null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists order_status_history_order_idx on public.order_status_history (order_id, created_at desc);
create index if not exists order_status_history_created_by_idx on public.order_status_history (created_by);

alter table public.order_status_history enable row level security;

drop policy if exists "order_status_history_select_own_or_admin" on public.order_status_history;
create policy "order_status_history_select_own_or_admin"
  on public.order_status_history for select
  to authenticated
  using (
    (select private.is_staff())
    or exists (
      select 1
      from public.orders o
      where o.id = order_status_history.order_id
        and o.user_id = (select auth.uid())
    )
  );

drop policy if exists "order_status_history_insert_admin" on public.order_status_history;
create policy "order_status_history_insert_admin"
  on public.order_status_history for insert
  to authenticated
  with check ((select private.is_staff()));

-- 14. Permissões explícitas de Data API (RLS continua controlando as linhas)
grant select on public.products to anon, authenticated;
grant select, insert, update, delete on
  public.profiles,
  public.team_invites,
  public.addresses,
  public.products,
  public.product_sourcing,
  public.orders,
  public.order_items,
  public.supplier_purchases,
  public.order_status_history
  to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- 15. Storage Bucket para imagens dos produtos
insert into storage.buckets (id, name, public)
values ('product-images', 'product-images', true)
on conflict (id) do nothing;

drop policy if exists "product_images_public_read" on storage.objects;
create policy "product_images_public_read"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'product-images');

drop policy if exists "product_images_admin_insert" on storage.objects;
create policy "product_images_admin_insert"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'product-images' and (select private.is_staff()));

drop policy if exists "product_images_admin_update" on storage.objects;
create policy "product_images_admin_update"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'product-images' and (select private.is_staff()))
  with check (bucket_id = 'product-images' and (select private.is_staff()));

drop policy if exists "product_images_admin_delete" on storage.objects;
create policy "product_images_admin_delete"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'product-images' and (select private.is_staff()));

-- 16. Realtime em orders e supplier_purchases
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'orders'
  ) then
    alter publication supabase_realtime add table public.orders;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'supplier_purchases'
  ) then
    alter publication supabase_realtime add table public.supplier_purchases;
  end if;
end $$;

-- 17. Produtos iniciais de demonstração (somente se tabela estiver vazia)
do $$
declare
  p1 bigint;
  p2 bigint;
  p3 bigint;
  p4 bigint;
  p5 bigint;
  p6 bigint;
begin
  if not exists (select 1 from public.products limit 1) then
    insert into public.products (title, description, category, image_url, sale_price, promo_price, is_promo, promo_badge, stock_status, is_active)
    values (
      'Fone Bluetooth ANC Pro Studio',
      'Cancelamento ativo de ruído híbrido até 42dB, bateria de 45 horas com carregamento rápido USB-C e modo transparência.',
      'Áudio',
      'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=900&q=80',
      389.90,
      279.90,
      true,
      'OFERTA RELÂMPAGO',
      'available',
      true
    ) returning id into p1;

    insert into public.product_sourcing (product_id, supplier_name, supplier_url, supplier_sku, cost_price, notes)
    values (p1, 'Mercado Livre', 'https://www.mercadolivre.com.br/', 'ML-ANC-PRO-01', 168.00, 'Fornecedor oficial com envio Full');

    insert into public.products (title, description, category, image_url, sale_price, promo_price, is_promo, promo_badge, stock_status, is_active)
    values (
      'Teclado Mecânico RGB Compacto 75%',
      'Switches táteis hot-swappable, conexão tri-mode (USB-C, 2.4GHz e Bluetooth 5.2), keycaps PBT double-shot.',
      'Periféricos',
      'https://images.unsplash.com/photo-1595225476474-87563907a212?auto=format&fit=crop&w=900&q=80',
      449.90,
      329.90,
      true,
      'MAIS VENDIDO',
      'available',
      true
    ) returning id into p2;

    insert into public.product_sourcing (product_id, supplier_name, supplier_url, supplier_sku, cost_price, notes)
    values (p2, 'Amazon Brasil', 'https://www.amazon.com.br/', 'AMZ-MECH-75', 209.00, 'Entrega Prime para endereço do cliente');

    insert into public.products (title, description, category, image_url, sale_price, promo_price, is_promo, promo_badge, stock_status, is_active)
    values (
      'Mouse Gamer Sem Fio 26K DPI Ultraleve',
      'Sensor óptico flagship de 26.000 DPI, apenas 54g, pés em PTFE puro e autonomia de 80 horas contínuas.',
      'Periféricos',
      'https://images.unsplash.com/photo-1527814050087-3793815479db?auto=format&fit=crop&w=900&q=80',
      299.90,
      null,
      false,
      null,
      'available',
      true
    ) returning id into p3;

    insert into public.product_sourcing (product_id, supplier_name, supplier_url, supplier_sku, cost_price, notes)
    values (p3, 'Kabum', 'https://www.kabum.com.br/', 'KBM-MOUSE-26K', 175.00, 'Checar cor preta disponível');

    insert into public.products (title, description, category, image_url, sale_price, promo_price, is_promo, promo_badge, stock_status, is_active)
    values (
      'Smartwatch AMOLED GPS Esportivo 46mm',
      'Tela AMOLED 1.43" de alto brilho, GPS integrado, resistência 5ATM, monitoramento cardíaco e chamadas Bluetooth.',
      'Wearables',
      'https://images.unsplash.com/photo-1579586337278-3befd40fd17a?auto=format&fit=crop&w=900&q=80',
      529.00,
      399.00,
      true,
      '25% OFF',
      'low_stock',
      true
    ) returning id into p4;

    insert into public.product_sourcing (product_id, supplier_name, supplier_url, supplier_sku, cost_price, notes)
    values (p4, 'Shopee Oficial', 'https://shopee.com.br/', 'SHP-WATCH-AMOLED', 245.00, 'Loja oficial verificada');

    insert into public.products (title, description, category, image_url, sale_price, promo_price, is_promo, promo_badge, stock_status, is_active)
    values (
      'Carregador GaN Turbo 65W 3 Portas USB-C',
      'Tecnologia GaN compacta que carrega notebooks, tablets e smartphones simultaneamente com proteção térmica.',
      'Acessórios',
      'https://images.unsplash.com/photo-1583863788434-e58a36330cf0?auto=format&fit=crop&w=900&q=80',
      189.90,
      null,
      false,
      null,
      'available',
      true
    ) returning id into p5;

    insert into public.product_sourcing (product_id, supplier_name, supplier_url, supplier_sku, cost_price, notes)
    values (p5, 'Mercado Livre', 'https://www.mercadolivre.com.br/', 'ML-GAN-65W', 105.00, 'Checar voltagem bivolt padrão BR');

    insert into public.products (title, description, category, image_url, sale_price, promo_price, is_promo, promo_badge, stock_status, is_active)
    values (
      'Webcam Full HD 1080p com Ring Light',
      'Foco automático rápido, microfone duplo com redução de ruído e anel de luz LED regulável por toque.',
      'Escritório & Setup',
      'https://images.unsplash.com/photo-1587826080692-f439cd0b70da?auto=format&fit=crop&w=900&q=80',
      259.00,
      null,
      false,
      null,
      'available',
      true
    ) returning id into p6;

    insert into public.product_sourcing (product_id, supplier_name, supplier_url, supplier_sku, cost_price, notes)
    values (p6, 'Amazon Brasil', 'https://www.amazon.com.br/', 'AMZ-WEBCAM-1080', 142.00, 'Fornecedor com estoque nacional');
  end if;
end $$;

-- ============================================================================
-- 15. Conector WhatsApp via QR Code (Operador / ADM)
-- ============================================================================
create table if not exists public.whatsapp_session (
  id smallint primary key default 1 check (id = 1),
  status text not null default 'offline' check (status in ('offline', 'qr_ready', 'connecting', 'connected', 'logged_out')),
  qr_data_url text,
  connected_phone text,
  connected_name text,
  alert_recipients jsonb not null default '[]'::jsonb,
  available_groups jsonb not null default '[]'::jsonb,
  notify_on_paid_order boolean not null default true,
  requested_action text check (requested_action in ('reconnect', 'logout', 'sync_groups')),
  last_heartbeat_at timestamptz,
  last_error text,
  updated_at timestamptz not null default now()
);

alter table public.whatsapp_session enable row level security;

drop trigger if exists trg_whatsapp_session_updated_at on public.whatsapp_session;
create trigger trg_whatsapp_session_updated_at
  before update on public.whatsapp_session
  for each row execute function public.set_updated_at();

drop policy if exists "whatsapp_session_staff_all" on public.whatsapp_session;
create policy "whatsapp_session_staff_all"
  on public.whatsapp_session for all
  to authenticated
  using ((select private.is_staff()))
  with check ((select private.is_staff()));

grant select, insert, update on public.whatsapp_session to authenticated;

insert into public.whatsapp_session (id) values (1) on conflict (id) do nothing;

create table if not exists public.whatsapp_outbox (
  id bigint generated always as identity primary key,
  target_jid text not null,
  message text not null,
  order_id bigint references public.orders(id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed')),
  error_message text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

create index if not exists whatsapp_outbox_status_created_idx on public.whatsapp_outbox (status, created_at asc);
create index if not exists whatsapp_outbox_order_id_idx on public.whatsapp_outbox (order_id);

alter table public.whatsapp_outbox enable row level security;

drop policy if exists "whatsapp_outbox_staff_all" on public.whatsapp_outbox;
create policy "whatsapp_outbox_staff_all"
  on public.whatsapp_outbox for all
  to authenticated
  using ((select private.is_staff()))
  with check ((select private.is_staff()));

grant select, insert, update, delete on public.whatsapp_outbox to authenticated;

create or replace function public.enqueue_whatsapp_paid_order_alert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.whatsapp_session%rowtype;
  v_recipient jsonb;
  v_target_jid text;
  v_city text;
  v_state text;
  v_total_fmt text;
  v_msg text;
  v_sent_any boolean := false;
begin
  if new.payment_status <> 'paid' or coalesce(old.payment_status, '') = 'paid' then
    return new;
  end if;

  select * into v_session from public.whatsapp_session where id = 1;
  if not found or not v_session.notify_on_paid_order then
    return new;
  end if;

  v_city := coalesce(new.shipping_address->>'city', '');
  v_state := coalesce(new.shipping_address->>'state', '');
  v_total_fmt := replace(to_char(new.total_amount, 'FM999999990.00'), '.', ',');

  v_msg := E'🛒 *Nova Venda Paga — RevTec!*\n'
    || 'Pedido: *' || new.order_code || E'*\n'
    || 'Total pago: *R$ ' || v_total_fmt || E'*\n'
    || case when v_city <> '' then 'Destino: ' || v_city || case when v_state <> '' then ' - ' || v_state else '' end || E'\n' else '' end
    || E'Acesse a fila de compras:\nhttps://revtec.online/adm/compras-fornecedor';

  if jsonb_typeof(v_session.alert_recipients) = 'array' and jsonb_array_length(v_session.alert_recipients) > 0 then
    for v_recipient in select * from jsonb_array_elements(v_session.alert_recipients)
    loop
      v_target_jid := nullif(trim(coalesce(v_recipient->>'jid', '')), '');
      if v_target_jid is not null then
        insert into public.whatsapp_outbox (target_jid, message, order_id, status)
        values (v_target_jid, v_msg, new.id, 'pending');
        v_sent_any := true;
      end if;
    end loop;
  end if;

  if not v_sent_any and nullif(trim(coalesce(v_session.connected_phone, '')), '') is not null then
    insert into public.whatsapp_outbox (target_jid, message, order_id, status)
    values (regexp_replace(v_session.connected_phone, '\D', '', 'g') || '@s.whatsapp.net', v_msg, new.id, 'pending');
  end if;

  return new;
end;
$$;

revoke execute on function public.enqueue_whatsapp_paid_order_alert() from public, anon, authenticated;

drop trigger if exists trg_orders_whatsapp_paid_alert on public.orders;
create trigger trg_orders_whatsapp_paid_alert
  after update of payment_status on public.orders
  for each row execute function public.enqueue_whatsapp_paid_order_alert();

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'whatsapp_session'
  ) then
    alter publication supabase_realtime add table public.whatsapp_session;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'whatsapp_outbox'
  ) then
    alter publication supabase_realtime add table public.whatsapp_outbox;
  end if;
end;
$$;
