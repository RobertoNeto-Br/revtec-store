import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const mpAccessToken = Deno.env.get("MERCADOPAGO_ACCESS_TOKEN");
    if (!mpAccessToken) {
      return new Response(JSON.stringify({ received: true, info: "MERCADOPAGO_ACCESS_TOKEN não configurado." }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const url = new URL(req.url);
    let topic = url.searchParams.get("topic") || url.searchParams.get("type");
    let paymentId = url.searchParams.get("data.id") || url.searchParams.get("id");

    if (req.method === "POST") {
      try {
        const body = await req.json();
        topic = topic || body?.type || body?.topic;
        paymentId = paymentId || body?.data?.id || (body?.resource ? String(body.resource).split("/").pop() : null);
      } catch {
        // Ignora corpo vazio
      }
    }

    if (topic !== "payment" || !paymentId) {
      return new Response(JSON.stringify({ received: true, ignored: true }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const mpResp = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, {
      headers: { Authorization: `Bearer ${mpAccessToken}` },
    });

    if (!mpResp.ok) {
      return new Response(JSON.stringify({ error: "Falha ao consultar pagamento no Mercado Pago." }), {
        status: 502,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const payment = await mpResp.json();
    const orderId = Number(payment?.external_reference);
    if (!Number.isFinite(orderId) || orderId <= 0) {
      return new Response(JSON.stringify({ received: true, no_external_reference: true }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    const { data: order } = await adminClient
      .from("orders")
      .select("id, payment_status, fulfillment_status")
      .eq("id", orderId)
      .single();

    if (!order) {
      return new Response(JSON.stringify({ received: true, order_not_found: true }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (payment.status === "approved" && order.payment_status !== "paid") {
      const nextFulfillment =
        order.fulfillment_status === "aguardando_pagamento"
          ? "aguardando_compra_fornecedor"
          : order.fulfillment_status;

      await adminClient
        .from("orders")
        .update({
          payment_status: "paid",
          payment_method: String(payment.payment_type_id || "mercadopago"),
          payment_external_id: String(payment.id),
          fulfillment_status: nextFulfillment,
        })
        .eq("id", order.id);

      await adminClient.from("order_status_history").insert({
        order_id: order.id,
        status: nextFulfillment,
        description: "Pagamento aprovado no Mercado Pago. Pedido encaminhado para processamento e compra no parceiro.",
      });
    } else if ((payment.status === "rejected" || payment.status === "cancelled") && order.payment_status === "pending") {
      await adminClient
        .from("orders")
        .update({
          payment_status: "failed",
          payment_external_id: String(payment.id),
        })
        .eq("id", order.id);
    }

    return new Response(JSON.stringify({ received: true, status: payment.status }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro no webhook.";
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
