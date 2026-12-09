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

function translateCardRejection(detail?: string | null): string {
  switch (detail) {
    case "cc_rejected_insufficient_amount":
      return "Saldo ou limite insuficiente no cartão.";
    case "cc_rejected_bad_filled_security_code":
      return "Código de segurança (CVV) inválido.";
    case "cc_rejected_bad_filled_date":
      return "Data de validade do cartão inválida.";
    case "cc_rejected_bad_filled_card_number":
    case "cc_rejected_bad_filled_other":
      return "Confira os dados do cartão digitados.";
    case "cc_rejected_call_for_authorize":
      return "O banco pediu autorização para essa compra. Tente outro cartão ou Pix.";
    case "cc_rejected_high_risk":
      return "Pagamento recusado por segurança. Tente outro cartão ou Pix.";
    case "cc_rejected_duplicated_payment":
      return "Pagamento duplicado detectado. Aguarde alguns minutos.";
    default:
      return "Pagamento não autorizado pelo cartão. Tente outro cartão ou pague via Pix.";
  }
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
    const mpAccessToken = Deno.env.get("MERCADOPAGO_ACCESS_TOKEN");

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

    const adminClient = createClient(supabaseUrl, serviceRoleKey);
    const body = await req.json();

    // =======================================================================
    // AÇÃO 1: Verificar status de pagamento (usado pelo polling do Pix)
    // =======================================================================
    if (body?.action === "check_status") {
      const orderId = Number(body?.order_id);
      if (!Number.isFinite(orderId) || orderId <= 0) {
        return new Response(JSON.stringify({ error: "Pedido inválido." }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const { data: order, error: ordErr } = await adminClient
        .from("orders")
        .select("id, order_code, user_id, payment_status, fulfillment_status, payment_external_id")
        .eq("id", orderId)
        .eq("user_id", user.id)
        .single();

      if (ordErr || !order) {
        return new Response(JSON.stringify({ error: "Pedido não encontrado." }), {
          status: 404,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      if (order.payment_status === "paid") {
        return new Response(
          JSON.stringify({ status: "approved", paid: true, order_code: order.order_code }),
          { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      if (mpAccessToken && order.payment_external_id) {
        const mpResp = await fetch(
          `https://api.mercadopago.com/v1/payments/${order.payment_external_id}`,
          { headers: { Authorization: `Bearer ${mpAccessToken}` } }
        );
        if (mpResp.ok) {
          const payment = await mpResp.json();
          if (payment?.status === "approved") {
            const nextFulfillment =
              order.fulfillment_status === "aguardando_pagamento"
                ? "aguardando_compra_fornecedor"
                : order.fulfillment_status;

            const { data: updatedRows } = await adminClient
              .from("orders")
              .update({
                payment_status: "paid",
                fulfillment_status: nextFulfillment,
              })
              .eq("id", order.id)
              .neq("payment_status", "paid")
              .select("id");

            if (updatedRows && updatedRows.length > 0) {
              await adminClient.from("order_status_history").insert({
                order_id: order.id,
                status: nextFulfillment,
                description: "Pagamento aprovado via Mercado Pago! Seu pedido já está em preparação.",
              });
            }

            return new Response(
              JSON.stringify({ status: "approved", paid: true, order_code: order.order_code }),
              { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
            );
          }
          return new Response(
            JSON.stringify({
              status: payment?.status || "pending",
              paid: false,
              order_code: order.order_code,
            }),
            { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }
      }

      return new Response(
        JSON.stringify({ status: "pending", paid: false, order_code: order.order_code }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // =======================================================================
    // AÇÃO 1.5: Cancelar pedido pendente (Pix não pago)
    // =======================================================================
    if (body?.action === "cancel_unpaid_order") {
      const orderId = Number(body?.order_id);
      if (!Number.isFinite(orderId) || orderId <= 0) {
        return new Response(JSON.stringify({ error: "Pedido inválido." }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const { data: order, error: ordErr } = await adminClient
        .from("orders")
        .select("id, order_code, user_id, payment_status, fulfillment_status")
        .eq("id", orderId)
        .eq("user_id", user.id)
        .single();

      if (ordErr || !order) {
        return new Response(JSON.stringify({ error: "Pedido não encontrado." }), {
          status: 404,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      if (order.payment_status !== "pending" || order.fulfillment_status !== "aguardando_pagamento") {
        return new Response(
          JSON.stringify({ error: "Apenas pedidos aguardando pagamento podem ser cancelados aqui." }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const { data: cancelledRows } = await adminClient
        .from("orders")
        .update({
          fulfillment_status: "cancelado",
          payment_status: "failed",
        })
        .eq("id", order.id)
        .eq("payment_status", "pending")
        .select("id");

      if (cancelledRows && cancelledRows.length > 0) {
        await adminClient.from("order_status_history").insert({
          order_id: order.id,
          status: "cancelado",
          description: "Pedido cancelado pelo cliente antes do pagamento.",
        });
      }

      return new Response(
        JSON.stringify({ success: true, order_code: order.order_code }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // =======================================================================
    // AÇÃO 2: Criar pedido + pagamento transparente (Pix ou Cartão)
    // =======================================================================
    const items = (body?.items ?? []) as CheckoutItemInput[];
    const addressId = Number(body?.address_id);
    const paymentMethod = body?.payment_method === "card" ? "card" : "pix";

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

    const productIds = [
      ...new Set(items.map((i) => Number(i.product_id)).filter((id) => Number.isFinite(id) && id > 0)),
    ];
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

    const gatewayName = mpAccessToken
      ? mpAccessToken.startsWith("TEST-")
        ? "mercadopago_sandbox"
        : "mercadopago"
      : "mercadopago_sandbox_local";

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

    // Fallback se MERCADOPAGO_ACCESS_TOKEN não estiver configurado
    if (!mpAccessToken) {
      return new Response(
        JSON.stringify({
          mode: "sandbox_local",
          order_id: order.id,
          order_code: order.order_code,
          total_amount: totalAmount,
          message:
            "Modo Simulador Local ativo. Configure MERCADOPAGO_ACCESS_TOKEN no Supabase para gerar Pix e Cartão reais.",
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const cardData = body?.card_form_data ?? {};
    const payerEmail = String(
      cardData?.payer?.email || body?.payer_email || profile?.email || user.email || "cliente@revtec.online"
    ).trim();
    const fullName = (profile?.full_name || address.recipient_name || "Cliente RevTec").trim();
    const nameParts = fullName.split(/\s+/);
    const firstName = nameParts[0] || "Cliente";
    const lastName = nameParts.slice(1).join(" ") || "RevTec";
    const cpfDigits = String(
      body?.payer_cpf || cardData?.payer?.identification?.number || profile?.cpf || ""
    ).replace(/\D/g, "");
    const deviceId =
      typeof body?.device_id === "string" && body.device_id.trim()
        ? body.device_id.trim()
        : null;

    const additionalInfo = {
      items: preparedItems.map((it) => ({
        id: String(it.product_id),
        title: it.product_title.slice(0, 250),
        description: it.product_title.slice(0, 250),
        category_id: "others",
        quantity: it.quantity,
        unit_price: it.unit_sale_price,
      })),
      payer: {
        first_name: firstName,
        last_name: lastName,
        address: {
          zip_code: String(address.zip_code || "").replace(/\D/g, ""),
          street_name: address.street,
          street_number: address.number,
        },
      },
      shipments: {
        receiver_address: {
          zip_code: String(address.zip_code || "").replace(/\D/g, ""),
          street_name: address.street,
          street_number: address.number,
          city_name: address.city,
          state_name: address.state,
        },
      },
    };

    // =======================================================================
    // PIX TRANSPARENTE (QR CODE + COPIA E COLA)
    // =======================================================================
    if (paymentMethod === "pix") {
      const pixPayload = {
        transaction_amount: totalAmount,
        description: `Pedido ${orderCode} — RevTec`,
        payment_method_id: "pix",
        external_reference: String(order.id),
        notification_url: `${supabaseUrl}/functions/v1/mercadopago-webhook`,
        additional_info: additionalInfo,
        payer: {
          email: payerEmail,
          first_name: firstName,
          last_name: lastName,
          ...(cpfDigits.length === 11
            ? { identification: { type: "CPF", number: cpfDigits } }
            : {}),
        },
      };

      const mpResp = await fetch("https://api.mercadopago.com/v1/payments", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${mpAccessToken}`,
          "Content-Type": "application/json",
          "X-Idempotency-Key": crypto.randomUUID(),
          ...(deviceId ? { "X-meli-session-id": deviceId } : {}),
        },
        body: JSON.stringify(pixPayload),
      });

      const mpData = await mpResp.json();
      if (!mpResp.ok) {
        const rawMsg = String(mpData?.message || mpResp.statusText || "");
        const friendly = rawMsg.toLowerCase().includes("payer") && rawMsg.toLowerCase().includes("collector")
          ? "O Mercado Pago não permite pagar para a própria conta usando o mesmo e-mail do vendedor. Altere o e-mail do pagador no formulário para testar."
          : `Erro ao gerar Pix: ${rawMsg}`;
        return new Response(JSON.stringify({ error: friendly }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      await adminClient
        .from("orders")
        .update({
          payment_external_id: String(mpData.id),
          payment_method: "pix",
        })
        .eq("id", order.id);

      return new Response(
        JSON.stringify({
          mode: "mercadopago_pix",
          order_id: order.id,
          order_code: order.order_code,
          total_amount: totalAmount,
          payment_id: String(mpData.id),
          qr_code: mpData.point_of_interaction?.transaction_data?.qr_code ?? null,
          qr_code_base64: mpData.point_of_interaction?.transaction_data?.qr_code_base64 ?? null,
          ticket_url: mpData.point_of_interaction?.transaction_data?.ticket_url ?? null,
          date_of_expiration: mpData.date_of_expiration ?? null,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // =======================================================================
    // CARTÃO DE CRÉDITO TRANSPARENTE (CARD PAYMENT BRICK)
    // =======================================================================
    if (!cardData?.token || !cardData?.payment_method_id) {
      return new Response(
        JSON.stringify({ error: "Dados do cartão incompletos. Tente novamente." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const cardPayload = {
      transaction_amount: totalAmount,
      token: String(cardData.token),
      description: `Pedido ${orderCode} — RevTec`,
      installments: Math.max(1, Number(cardData.installments) || 1),
      payment_method_id: String(cardData.payment_method_id),
      ...(cardData.issuer_id ? { issuer_id: Number(cardData.issuer_id) } : {}),
      external_reference: String(order.id),
      notification_url: `${supabaseUrl}/functions/v1/mercadopago-webhook`,
      additional_info: additionalInfo,
      payer: {
        email: payerEmail,
        ...(cardData.payer?.identification?.number
          ? {
              identification: {
                type: String(cardData.payer.identification.type || "CPF"),
                number: String(cardData.payer.identification.number).replace(/\D/g, ""),
              },
            }
          : cpfDigits.length === 11
            ? { identification: { type: "CPF", number: cpfDigits } }
            : {}),
      },
    };

    const mpResp = await fetch("https://api.mercadopago.com/v1/payments", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${mpAccessToken}`,
        "Content-Type": "application/json",
        "X-Idempotency-Key": crypto.randomUUID(),
        ...(deviceId ? { "X-meli-session-id": deviceId } : {}),
      },
      body: JSON.stringify(cardPayload),
    });

    const mpData = await mpResp.json();
    if (!mpResp.ok) {
      await adminClient.from("orders").update({ payment_status: "failed" }).eq("id", order.id);
      return new Response(
        JSON.stringify({ error: `Erro no pagamento: ${mpData?.message || mpResp.statusText}` }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (mpData.status === "approved") {
      await adminClient
        .from("orders")
        .update({
          payment_status: "paid",
          payment_method: "credit_card",
          payment_external_id: String(mpData.id),
          fulfillment_status: "aguardando_compra_fornecedor",
        })
        .eq("id", order.id);

      await adminClient.from("order_status_history").insert({
        order_id: order.id,
        status: "aguardando_compra_fornecedor",
        description: "Pagamento aprovado via Cartão de Crédito! Seu pedido já está em preparação.",
      });

      return new Response(
        JSON.stringify({
          mode: "mercadopago_card",
          status: "approved",
          order_id: order.id,
          order_code: order.order_code,
          total_amount: totalAmount,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (mpData.status === "in_process" || mpData.status === "pending") {
      await adminClient
        .from("orders")
        .update({
          payment_external_id: String(mpData.id),
          payment_method: "credit_card",
        })
        .eq("id", order.id);

      return new Response(
        JSON.stringify({
          mode: "mercadopago_card",
          status: mpData.status,
          order_id: order.id,
          order_code: order.order_code,
          total_amount: totalAmount,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    await adminClient.from("orders").update({ payment_status: "failed" }).eq("id", order.id);
    return new Response(
      JSON.stringify({ error: translateCardRejection(mpData.status_detail) }),
      { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro interno no checkout.";
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
