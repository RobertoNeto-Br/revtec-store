# RevTec (`revtec.online`) — Plataforma de Revenda / Dropshipping Assistido

Aplicação full-stack em **React + Vite + TypeScript + Tailwind CSS v4** integrada ao **Supabase** (Auth, PostgreSQL 17 com RLS, Storage, Realtime e Edge Functions) e **Mercado Pago (Sandbox)**.

---

## 1. Como rodar localmente

```powershell
cd revenda-store
npm install
npm run dev
```

As variáveis de ambiente já estão configuradas em `.env.local` apontando para o projeto Supabase `Projeto-E-commerce` (`lfgnhqumpongyqndwajn`). Para referência, veja `.env.example`.

---

## 2. Como ativar o Mercado Pago Checkout Pro (Sandbox ou Produção)

Por padrão, enquanto o segredo `MERCADOPAGO_ACCESS_TOKEN` não estiver definido nas Edge Functions do Supabase, o checkout funciona em **Modo Sandbox Integrado**, permitindo testar Pix, Cartão e Boleto instantaneamente.

Para conectar o Checkout Pro oficial do Mercado Pago:

1. Acesse o painel de desenvolvedores do Mercado Pago e copie seu **Access Token de Teste (`TEST-...`)**.
2. No painel do Supabase (`lfgnhqumpongyqndwajn` → **Edge Functions** → **Secrets**), adicione:
   - `MERCADOPAGO_ACCESS_TOKEN` = `TEST-seu-token-aqui`
3. A partir desse momento, a função `create-payment-checkout` criará preferências reais no Mercado Pago e a função `mercadopago-webhook` receberá a confirmação automática para enviar o pedido direto para a **Fila de Compras no Fornecedor** do ADM.

---

## 3. Como publicar de graça na Cloudflare Pages (`revtec.online`)

1. Gere o build de produção:
   ```powershell
   npm run build
   ```
2. Na **Cloudflare Dashboard** → **Workers & Pages** → **Create** → **Pages** → faça upload da pasta `dist/` (ou conecte o repositório Git com build command `npm run build` e output `dist`).
3. Em **Settings → Environment Variables** na Cloudflare Pages, cadastre:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_PUBLISHABLE_KEY`
4. Em **Custom Domains**, adicione `revtec.online` e `www.revtec.online`.
5. No painel do seu domínio na **Hostinger**, altere os **Nameservers** para os 2 endereços fornecidos pela Cloudflare (o arquivo `public/_redirects` já está incluído para suportar todas as rotas do React Router).
