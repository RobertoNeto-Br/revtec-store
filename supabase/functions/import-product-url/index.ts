import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function isBlockedHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (
    host === "localhost" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return true;
  }
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [, aStr, bStr] = ipv4Match;
    const a = Number(aStr);
    const b = Number(bStr);
    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 192 && b === 168) ||
      (a === 172 && b >= 16 && b <= 31)
    ) {
      return true;
    }
  }
  return false;
}

function inferSupplierName(urlStr: string): string {
  try {
    const host = new URL(urlStr).hostname.toLowerCase();
    if (host.includes("mercadolivre") || host.includes("mercadolibre")) return "Mercado Livre";
    if (host.includes("amazon") || host.includes("amzn.to")) return "Amazon Brasil";
    if (host.includes("shopee")) return "Shopee Oficial";
    if (host.includes("kabum")) return "Kabum";
    if (host.includes("magazineluiza") || host.includes("magalu")) return "Magalu";
    if (host.includes("aliexpress")) return "AliExpress";
    if (host.includes("pichau")) return "Pichau";
    if (host.includes("terabyteshop")) return "Terabyte";
    if (host.includes("casasbahia")) return "Casas Bahia";
    if (host.includes("americanas")) return "Americanas";
    const clean = host.replace(/^www\./, "").split(".")[0] || "Fornecedor";
    return clean.charAt(0).toUpperCase() + clean.slice(1);
  } catch {
    return "Fornecedor";
  }
}

function decodeHtmlEntities(input: string): string {
  const named: Record<string, string> = {
    "&amp;": "&",
    "&lt;": "<",
    "&gt;": ">",
    "&quot;": '"',
    "&#39;": "'",
    "&apos;": "'",
    "&nbsp;": " ",
  };

  return input
    .replace(/&(amp|lt|gt|quot|apos|nbsp);|&#39;/gi, (m) => named[m.toLowerCase()] ?? m)
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function cleanText(raw: string | null | undefined): string {
  if (!raw) return "";
  const stripped = raw.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  return decodeHtmlEntities(stripped);
}

function parsePrice(raw: unknown): number | null {
  if (typeof raw === "number") {
    return Number.isFinite(raw) && raw > 0 ? Number(raw.toFixed(2)) : null;
  }
  if (typeof raw !== "string") return null;
  const cleaned = raw.replace(/[^\d.,]/g, "").trim();
  if (!cleaned) return null;

  let normalized = cleaned;
  const hasComma = cleaned.includes(",");
  const hasDot = cleaned.includes(".");

  if (hasComma && hasDot) {
    // Decide qual separador é decimal pelo último caractere separador
    if (cleaned.lastIndexOf(",") > cleaned.lastIndexOf(".")) {
      normalized = cleaned.replace(/\./g, "").replace(",", ".");
    } else {
      normalized = cleaned.replace(/,/g, "");
    }
  } else if (hasComma) {
    const parts = cleaned.split(",");
    if (parts[parts.length - 1].length <= 2) {
      normalized = cleaned.replace(",", ".");
    } else {
      normalized = cleaned.replace(/,/g, "");
    }
  }

  const num = Number(normalized);
  return Number.isFinite(num) && num > 0 ? Number(num.toFixed(2)) : null;
}

function extractMeta(html: string, keys: string[]): string {
  const metaTags = html.match(/<meta\b[^>]*>/gi) ?? [];
  for (const tag of metaTags) {
    const attrMatches = [...tag.matchAll(/([a-zA-Z:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)];
    const attrs: Record<string, string> = {};
    for (const m of attrMatches) {
      attrs[m[1].toLowerCase()] = m[2] ?? m[3] ?? "";
    }
    const prop = (attrs.property || attrs.name || attrs.itemprop || "").toLowerCase();
    if (keys.includes(prop) && attrs.content) {
      return cleanText(attrs.content);
    }
  }
  return "";
}

function flattenJsonLd(node: unknown): Array<Record<string, unknown>> {
  if (!node) return [];
  if (Array.isArray(node)) {
    return node.flatMap(flattenJsonLd);
  }
  if (typeof node === "object") {
    const obj = node as Record<string, unknown>;
    const list: Array<Record<string, unknown>> = [obj];
    if (Array.isArray(obj["@graph"])) {
      list.push(...flattenJsonLd(obj["@graph"]));
    }
    return list;
  }
  return [];
}

function hasType(obj: Record<string, unknown>, target: string): boolean {
  const t = obj["@type"];
  if (typeof t === "string") return t.toLowerCase() === target.toLowerCase();
  if (Array.isArray(t)) return t.some((v) => String(v).toLowerCase() === target.toLowerCase());
  return false;
}

function extractAllImagesFromJsonLd(imageVal: unknown): string[] {
  if (!imageVal) return [];
  if (typeof imageVal === "string") return [imageVal.trim()].filter(Boolean);
  if (Array.isArray(imageVal)) {
    return imageVal.flatMap(extractAllImagesFromJsonLd);
  }
  if (typeof imageVal === "object") {
    const obj = imageVal as Record<string, unknown>;
    const candidate =
      typeof obj.url === "string"
        ? obj.url.trim()
        : typeof obj.contentUrl === "string"
        ? obj.contentUrl.trim()
        : "";
    return candidate ? [candidate] : [];
  }
  return [];
}

function isVerificationOrAuthRedirect(urlStr: string): boolean {
  const lower = urlStr.toLowerCase();
  return (
    lower.includes("account-verification") ||
    lower.includes("/login") ||
    lower.includes("/signin") ||
    lower.includes("/captcha") ||
    lower.includes("/challenge")
  );
}

function extractImageFromJsonLd(imageVal: unknown): string {
  if (!imageVal) return "";
  if (typeof imageVal === "string") return imageVal.trim();
  if (Array.isArray(imageVal)) {
    for (const item of imageVal) {
      const found = extractImageFromJsonLd(item);
      if (found) return found;
    }
    return "";
  }
  if (typeof imageVal === "object") {
    const obj = imageVal as Record<string, unknown>;
    if (typeof obj.url === "string") return obj.url.trim();
    if (typeof obj.contentUrl === "string") return obj.contentUrl.trim();
  }
  return "";
}

function extractPriceFromOffer(offers: unknown): number | null {
  if (!offers) return null;
  if (Array.isArray(offers)) {
    for (const o of offers) {
      const p = extractPriceFromOffer(o);
      if (p !== null) return p;
    }
    return null;
  }
  if (typeof offers === "object") {
    const obj = offers as Record<string, unknown>;
    return (
      parsePrice(obj.price) ??
      parsePrice(obj.lowPrice) ??
      parsePrice(obj.highPrice) ??
      extractPriceFromOffer(obj.offers)
    );
  }
  return null;
}

function inferCategoryText(rawCategory: string, title: string): string {
  const combined = `${rawCategory} ${title}`.toLowerCase();
  if (/(fone|headset|headphone|earbud|caixa de som|speaker|microfone|áudio|audio)/i.test(combined)) {
    return "Áudio";
  }
  if (/(teclado|mouse|mousepad|webcam|monitor|periférico|periferico|controle|gamepad)/i.test(combined)) {
    return "Periféricos";
  }
  if (/(smartwatch|relógio|relogio|pulseira|wearable|mi band)/i.test(combined)) {
    return "Wearables";
  }
  if (/(carregador|cabo|hub|adaptador|suporte|powerbank|ssd|pendrive|acessório)/i.test(combined)) {
    return "Acessórios";
  }
  if (/(notebook|pc|computador|cadeira|mesa|luminária|ring light|escritório)/i.test(combined)) {
    return "Escritório & Setup";
  }
  if (/(celular|smartphone|iphone|samsung|xiaomi|tablet)/i.test(combined)) {
    return "Smartphones & Tablets";
  }
  return rawCategory ? cleanText(rawCategory).slice(0, 40) : "Periféricos";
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
      return new Response(JSON.stringify({ error: "Sessão inválida." }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);
    const { data: profile } = await adminClient
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .single();

    if (!profile || !["admin", "operator"].includes(profile.role)) {
      return new Response(JSON.stringify({ error: "Acesso restrito à equipe da loja." }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = await req.json();
    const rawUrl = String(body?.url ?? "").trim();

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawUrl);
    } catch {
      return new Response(JSON.stringify({ error: "Informe uma URL válida (https://...)." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!["http:", "https:"].includes(parsedUrl.protocol) || isBlockedHostname(parsedUrl.hostname)) {
      return new Response(JSON.stringify({ error: "URL não permitida." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    let finalUrl = parsedUrl.toString();
    let supplierName = inferSupplierName(finalUrl);
    let title = "";
    let description = "";
    let rawCategory = "";
    let imageUrl = "";
    let galleryUrls: string[] = [];
    let costPrice: number | null = null;
    let supplierSku = "";
    let blockedBySite = false;

    // 1. Tentar buscar HTML público da URL
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);

    let html = "";
    let httpStatus = 0;

    try {
      const resp = await fetch(finalUrl, {
        method: "GET",
        redirect: "follow",
        signal: controller.signal,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8",
        },
      });
      httpStatus = resp.status;
      if (resp.url && !isVerificationOrAuthRedirect(resp.url)) {
        finalUrl = resp.url;
        supplierName = inferSupplierName(finalUrl);
      }
      if (resp.url && isVerificationOrAuthRedirect(resp.url)) {
        blockedBySite = true;
      } else if (resp.ok) {
        html = await resp.text();
      } else if ([403, 429, 503].includes(resp.status)) {
        blockedBySite = true;
      }
    } catch {
      // Continua para checar API pública do Mercado Livre se aplicável
    } finally {
      clearTimeout(timeoutId);
    }

    // 2. Se for Mercado Livre com ID MLB..., consultar API pública de itens como reforço
    const mlbMatch = finalUrl.match(/MLB-?(\d{6,14})/i);
    if (mlbMatch) {
      const mlbId = `MLB${mlbMatch[1]}`;
      supplierSku = mlbId;
      try {
        const mlCtrl = new AbortController();
        const mlTimer = setTimeout(() => mlCtrl.abort(), 4000);
        const mlResp = await fetch(`https://api.mercadolibre.com/items/${mlbId}`, {
          signal: mlCtrl.signal,
        });
        clearTimeout(mlTimer);
        if (mlResp.ok) {
          const mlData = await mlResp.json();
          if (typeof mlData.title === "string") title = cleanText(mlData.title);
          if (typeof mlData.price === "number" && mlData.price > 0) {
            costPrice = Number(mlData.price.toFixed(2));
          }
          if (Array.isArray(mlData.pictures) && mlData.pictures.length > 0) {
            const picUrls = mlData.pictures
              .map((pic: Record<string, unknown>) =>
                typeof pic?.secure_url === "string" ? pic.secure_url : ""
              )
              .filter(Boolean);
            if (picUrls[0]) imageUrl = picUrls[0];
            if (picUrls.length > 1) galleryUrls = picUrls.slice(1, 9);
          } else if (typeof mlData.thumbnail === "string") {
            imageUrl = mlData.thumbnail.replace("http://", "https://").replace("-I.jpg", "-O.jpg");
          }
          blockedBySite = false;
        }
      } catch {
        // Ignora erro da API pública
      }
    }

    // 3. Extrair JSON-LD + Open Graph / Meta tags do HTML obtido
    if (html) {
      const ldMatches = html.matchAll(
        /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
      );
      for (const m of ldMatches) {
        try {
          const parsed = JSON.parse(m[1].trim());
          const nodes = flattenJsonLd(parsed);
          for (const node of nodes) {
            if (hasType(node, "Product")) {
              if (!title && typeof node.name === "string") title = cleanText(node.name);
              if (!description && typeof node.description === "string") {
                description = cleanText(node.description);
              }
              if (!imageUrl) imageUrl = extractImageFromJsonLd(node.image);
              if (galleryUrls.length === 0) {
                const allLdImgs = extractAllImagesFromJsonLd(node.image);
                if (allLdImgs.length > 1) {
                  galleryUrls = allLdImgs.filter((u) => u !== imageUrl).slice(0, 8);
                }
              }
              if (costPrice === null) costPrice = extractPriceFromOffer(node.offers);
              if (!supplierSku && (typeof node.sku === "string" || typeof node.mpn === "string")) {
                supplierSku = String(node.sku || node.mpn);
              }
              if (!rawCategory && typeof node.category === "string") {
                rawCategory = cleanText(node.category);
              }
            }
            if (!rawCategory && hasType(node, "BreadcrumbList") && Array.isArray(node.itemListElement)) {
              const items = node.itemListElement as Array<Record<string, unknown>>;
              if (items.length >= 2) {
                const candidate = items[Math.min(1, items.length - 1)];
                const itemObj = (candidate.item as Record<string, unknown>) || candidate;
                if (typeof itemObj?.name === "string") {
                  rawCategory = cleanText(itemObj.name);
                }
              }
            }
          }
        } catch {
          // Ignora JSON-LD malformado
        }
      }

      if (!title) {
        title =
          extractMeta(html, ["og:title", "twitter:title"]) ||
          cleanText(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]);
      }

      // Limpar sufixos comuns de título (" | Mercado Livre", ": Amazon.com.br")
      title = title
        .replace(/\s*\|\s*(Mercado Livre|Shopee Brasil|KaBuM!|Magalu|Magazine Luiza).*$/i, "")
        .replace(/\s*:\s*Amazon\.com\.br.*$/i, "")
        .trim();

      if (!description) {
        description = extractMeta(html, ["og:description", "description", "twitter:description"]);
      }

      if (!imageUrl) {
        imageUrl = extractMeta(html, ["og:image", "og:image:secure_url", "twitter:image"]);
      }

      if (costPrice === null) {
        const metaPrice = extractMeta(html, [
          "product:price:amount",
          "og:price:amount",
          "price",
          "twitter:data1",
        ]);
        costPrice = parsePrice(metaPrice);
      }

      // Fallback específico de preços em meta/JSON embutido comum
      if (costPrice === null) {
        const priceJsonMatch =
          html.match(/"price"\s*:\s*(\d+(?:\.\d{1,2})?)/i) ||
          html.match(/"lowPrice"\s*:\s*(\d+(?:\.\d{1,2})?)/i);
        if (priceJsonMatch) {
          costPrice = parsePrice(priceJsonMatch[1]);
        }
      }

      const lowerHtml = html.toLowerCase();
      if (
        !title &&
        (lowerHtml.includes("captcha") ||
          lowerHtml.includes("robot check") ||
          lowerHtml.includes("cf-turnstile"))
      ) {
        blockedBySite = true;
      }
    }

    if (imageUrl && imageUrl.startsWith("//")) {
      imageUrl = `https:${imageUrl}`;
    } else if (imageUrl && imageUrl.startsWith("/")) {
      imageUrl = new URL(imageUrl, finalUrl).toString();
    }

    galleryUrls = Array.from(
      new Set(
        galleryUrls
          .map((u) => {
            if (u.startsWith("//")) return `https:${u}`;
            if (u.startsWith("/")) return new URL(u, finalUrl).toString();
            return u;
          })
          .filter((u) => Boolean(u) && u !== imageUrl)
      )
    ).slice(0, 8);

    const category = inferCategoryText(rawCategory, title);

    const fieldsFound = [title, description, imageUrl, costPrice !== null ? "price" : ""]
      .filter(Boolean).length;

    let warning: string | null = null;
    if (blockedBySite && fieldsFound === 0) {
      warning =
        "Este e-commerce bloqueou a leitura automática (proteção anti-robô). Preenchemos o fornecedor e o link — complete título, foto e custo manualmente.";
    } else if (fieldsFound === 0) {
      warning =
        httpStatus >= 400
          ? `O site retornou HTTP ${httpStatus}. Preenchemos o fornecedor e o link — complete os dados manualmente.`
          : "Não encontramos dados estruturados nessa página. Complete os campos manualmente.";
    } else if (costPrice === null) {
      warning = "Dados principais importados! Confira ou informe o preço de custo manualmente.";
    }

    return new Response(
      JSON.stringify({
        title,
        description: description.slice(0, 800),
        category,
        image_url: imageUrl,
        gallery_urls: galleryUrls,
        cost_price: costPrice,
        supplier_name: supplierName,
        supplier_url: finalUrl,
        supplier_sku: supplierSku,
        blocked_by_site: blockedBySite,
        fields_found: fieldsFound,
        warning,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro ao importar dados da URL.";
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
