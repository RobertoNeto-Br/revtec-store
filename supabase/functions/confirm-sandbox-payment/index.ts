import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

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
      return new Response(JSON.stringify({ error: "Sessão inválida." }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = await req.json();
    const orderId = Number(body?.order_id);
    const paymentMethod = String(body?.payment_method || "pix");

    if (!Number.isFinite(orderId) || orderId <= 0) {
      return new Response(JSON.stringify({ error: "ID do pedido inválido." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    const { data: order, error: orderErr } = await adminClient
      .from("orders")
      .select("id, order_code, user_id, payment_gateway, payment_status, fulfillment_status")
      .eq("id", orderId)
      .eq("user_id", user.id)
      .single();

    if (orderErr || !order) {
      return new Response(JSON.stringify({ error: "Pedido não encontrado." }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (order.payment_gateway !== "mercadopago_sandbox_local") {
      return new Response(
        JSON.stringify({ error: "Este pedido exige confirmação via webhook do gateway oficial." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (order.payment_status === "paid") {
      return new Response(JSON.stringify({ success: true, order_code: order.order_code }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const nextStatus =
      order.fulfillment_status === "aguardando_pagamento"
        ? "aguardando_compra_fornecedor"
        : order.fulfillment_status;

    const { error: updateErr } = await adminClient
      .from("orders")
      .update({
        payment_status: "paid",
        payment_method: paymentMethod,
        payment_external_id: `SANDBOX-${Date.now()}`,
        fulfillment_status: nextStatus,
      })
      .eq("id", order.id);

    if (updateErr) {
      throw new Error(updateErr.message);
    }

    await adminClient.from("order_status_history").insert({
      order_id: order.id,
      status: nextStatus,
      description: `Pagamento aprovado via ${paymentMethod.toUpperCase()} (Sandbox). Pedido enviado para separação e compra no parceiro.`,
    });

    return new Response(
      JSON.stringify({ success: true, order_code: order.order_code }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro ao confirmar pagamento sandbox.";
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
