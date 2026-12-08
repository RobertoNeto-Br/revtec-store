import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

interface CheckoutItemInput {
  product_id: number;
  quantity: number;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Autenticação obrigatória." }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const {
      data: { user },
      error: authError,
    } = await userClient.auth.getUser();

    if (authError || !user) {
      return new Response(JSON.stringify({ error: "Sessão inválida ou expirada." }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = await req.json();
    const items = (body?.items ?? []) as CheckoutItemInput[];
    const addressId = Number(body?.address_id);
    const originUrl = typeof body?.origin_url === "string" && body.origin_url ? body.origin_url : "https://revtec.online";

    if (!Array.isArray(items) || items.length === 0) {
      return new Response(JSON.stringify({ error: "Seu carrinho está vazio." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!Number.isFinite(addressId) || addressId <= 0) {
      return new Response(JSON.stringify({ error: "Selecione um endereço de entrega válido." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    // 1. Validar endereço pertencente ao usuário e buscar perfil
    const [{ data: address, error: addrErr }, { data: profile }] = await Promise.all([
      adminClient
        .from("addresses")
        .select("*")
        .eq("id", addressId)
        .eq("user_id", user.id)
        .single(),
      adminClient
        .from("profiles")
        .select("full_name, email, phone, cpf")
        .eq("id", user.id)
        .single(),
    ]);

    if (addrErr || !address) {
      return new Response(JSON.stringify({ error: "Endereço não encontrado para este usuário." }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // 2. Buscar produtos reais e dados de fornecedor no servidor
    const productIds = [...new Set(items.map((i) => Number(i.product_id)).filter((id) => Number.isFinite(id) && id > 0))];
    const { data: products, error: prodErr } = await adminClient
      .from("products")
      .select("id, title, image_url, sale_price, promo_price, is_promo, stock_status, is_active")
      .in("id", productIds);

    if (prodErr || !products || products.length === 0) {
      return new Response(JSON.stringify({ error: "Produtos não encontrados." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: sourcingRows } = await adminClient
      .from("product_sourcing")
      .select("product_id, supplier_name, supplier_url, cost_price")
      .in("product_id", productIds);

    const productMap = new Map(products.map((p) => [p.id, p]));
    const sourcingMap = new Map((sourcingRows ?? []).map((s) => [s.product_id, s]));

    let subtotal = 0;
    let discountAmount = 0;
    const preparedItems: Array<{
      product_id: number;
      product_title: string;
      product_image_url: string;
      quantity: number;
      unit_sale_price: number;
      line_total: number;
      supplier_name: string;
      supplier_url: string;
      expected_unit_cost: number;
    }> = [];

    for (const reqItem of items) {
      const qty = Math.max(1, Math.floor(Number(reqItem.quantity) || 1));
      const product = productMap.get(Number(reqItem.product_id));
      if (!product || !product.is_active || product.stock_status === "out_of_stock") {
        return new Response(
          JSON.stringify({ error: `Produto indisponível no momento (ID ${reqItem.product_id}).` }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const regularPrice = Number(product.sale_price);
      const hasPromo =
        Boolean(product.is_promo) &&
        product.promo_price !== null &&
        Number(product.promo_price) > 0 &&
        Number(product.promo_price) < regularPrice;
      const unitPrice = hasPromo ? Number(product.promo_price) : regularPrice;
      const lineTotal = Number((unitPrice * qty).toFixed(2));
      const itemDiscount = hasPromo ? Number(((regularPrice - unitPrice) * qty).toFixed(2)) : 0;

      subtotal = Number((subtotal + lineTotal).toFixed(2));
      discountAmount = Number((discountAmount + itemDiscount).toFixed(2));

      const sourcing = sourcingMap.get(product.id);
      preparedItems.push({
        product_id: product.id,
        product_title: product.title,
        product_image_url: product.image_url,
        quantity: qty,
        unit_sale_price: unitPrice,
        line_total: lineTotal,
        supplier_name: sourcing?.supplier_name ?? "Fornecedor Padrão",
        supplier_url: sourcing?.supplier_url ?? "https://revtec.online",
        expected_unit_cost: Number(sourcing?.cost_price ?? 0),
      });
    }

    const shippingCost = 0;
    const totalAmount = Number((subtotal + shippingCost).toFixed(2));

    const now = new Date();
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const orderCode = `REV-${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}${String(
      now.getDate()
    ).padStart(2, "0")}-${randomSuffix}`;

    const shippingSnapshot = {
      label: address.label,
      recipient_name: address.recipient_name,
      recipient_phone: address.recipient_phone,
      recipient_cpf: profile?.cpf ?? null,
      recipient_email: profile?.email ?? user.email ?? null,
      zip_code: address.zip_code,
      street: address.street,
      number: address.number,
      complement: address.complement,
      neighborhood: address.neighborhood,
      city: address.city,
      state: address.state,
    };

    const mpAccessToken = Deno.env.get("MERCADOPAGO_ACCESS_TOKEN");
    const gatewayName = mpAccessToken
      ? mpAccessToken.startsWith("TEST-")
        ? "mercadopago_sandbox"
        : "mercadopago"
      : "mercadopago_sandbox_local";

    // 3. Criar Pedido
    const { data: order, error: orderErr } = await adminClient
      .from("orders")
      .insert({
        order_code: orderCode,
        user_id: user.id,
        payment_gateway: gatewayName,
        payment_status: "pending",
        fulfillment_status: "aguardando_pagamento",
        subtotal,
        shipping_cost: shippingCost,
        discount_amount: discountAmount,
        total_amount: totalAmount,
        shipping_address: shippingSnapshot,
      })
      .select("*")
      .single();

    if (orderErr || !order) {
      throw new Error(`Erro ao criar pedido: ${orderErr?.message ?? "desconhecido"}`);
    }

    // 4. Criar order_items e supplier_purchases
    const { data: insertedItems, error: itemsErr } = await adminClient
      .from("order_items")
      .insert(
        preparedItems.map((it) => ({
          order_id: order.id,
          product_id: it.product_id,
          product_title: it.product_title,
          product_image_url: it.product_image_url,
          quantity: it.quantity,
          unit_sale_price: it.unit_sale_price,
          line_total: it.line_total,
        }))
      )
      .select("*");

    if (itemsErr || !insertedItems) {
      throw new Error(`Erro ao salvar itens do pedido: ${itemsErr?.message ?? "desconhecido"}`);
    }

    const supplierRows = insertedItems.map((itemRow, idx) => ({
      order_id: order.id,
      order_item_id: itemRow.id,
      supplier_name: preparedItems[idx].supplier_name,
      supplier_url: preparedItems[idx].supplier_url,
      expected_unit_cost: preparedItems[idx].expected_unit_cost,
      purchase_status: "pendente",
    }));

    const { error: spErr } = await adminClient.from("supplier_purchases").insert(supplierRows);
    if (spErr) {
      throw new Error(`Erro ao gerar fila de compra: ${spErr.message}`);
    }

    await adminClient.from("order_status_history").insert({
      order_id: order.id,
      status: "aguardando_pagamento",
      description: "Pedido registrado. Aguardando confirmação do pagamento.",
    });

    // 5. Se houver token do Mercado Pago, gerar Checkout Pro Preference
    if (mpAccessToken) {
      const mpItems = preparedItems.map((it) => ({
        id: String(it.product_id),
        title: it.product_title,
        quantity: it.quantity,
        unit_price: it.unit_sale_price,
        currency_id: "BRL",
      }));

      if (shippingCost > 0) {
        mpItems.push({
          id: "shipping",
          title: "Frete Nacional RevTec",
          quantity: 1,
          unit_price: shippingCost,
          currency_id: "BRL",
        });
      }

      const preferencePayload = {
        items: mpItems,
        payer: {
          email: profile?.email ?? user.email,
          name: profile?.full_name || address.recipient_name,
        },
        external_reference: String(order.id),
        back_urls: {
          success: `${originUrl}/a-caminho?order=${order.order_code}&mp_status=approved`,
          pending: `${originUrl}/a-caminho?order=${order.order_code}&mp_status=pending`,
          failure: `${originUrl}/checkout?mp_status=failure&order=${order.order_code}`,
        },
        auto_return: "approved",
        notification_url: `${supabaseUrl}/functions/v1/mercadopago-webhook`,
      };

      const mpResp = await fetch("https://api.mercadopago.com/checkout/preferences", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${mpAccessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(preferencePayload),
      });

      const mpData = await mpResp.json();
      if (!mpResp.ok) {
        throw new Error(`Erro Mercado Pago: ${mpData?.message || mpResp.statusText}`);
      }

      await adminClient
        .from("orders")
        .update({ payment_external_id: String(mpData.id) })
        .eq("id", order.id);

      const checkoutUrl = mpAccessToken.startsWith("TEST-")
        ? mpData.sandbox_init_point || mpData.init_point
        : mpData.init_point || mpData.sandbox_init_point;

      return new Response(
        JSON.stringify({
          mode: "mercadopago_checkout",
          order_id: order.id,
          order_code: order.order_code,
          total_amount: totalAmount,
          checkout_url: checkoutUrl,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // 6. Fallback explícito para Sandbox Local (sem segredo configurado ainda)
    return new Response(
      JSON.stringify({
        mode: "sandbox_local",
        order_id: order.id,
        order_code: order.order_code,
        total_amount: totalAmount,
        message:
          "Modo Sandbox Local ativo. Para usar o Checkout Pro oficial do Mercado Pago, configure o secret MERCADOPAGO_ACCESS_TOKEN no Supabase.",
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro interno no checkout.";
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
