import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { fileURLToPath } from 'node:url';
import makeWASocket, {
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys';
import { createClient } from '@supabase/supabase-js';
import pino from 'pino';
import QRCode from 'qrcode';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const AUTH_DIR = path.join(__dirname, 'auth_session');

const SUPABASE_URL =
  process.env.SUPABASE_URL || 'https://lfgnhqumpongyqndwajn.supabase.co';
const SUPABASE_ANON_KEY =
  process.env.SUPABASE_ANON_KEY ||
  'sb_publishable_H0kHFlw7KzFZ9a9tKztb-A_qFmUtmCl';
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

const supabase = createClient(
  SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY || SUPABASE_ANON_KEY,
  { auth: { persistSession: false } }
);

let sock = null;
let isShuttingDown = false;
let isSendingQueue = false;
let heartbeatTimer = null;
let pollTimer = null;

async function authenticateStaff() {
  if (SUPABASE_SERVICE_ROLE_KEY) {
    console.log('[RevTec] Autenticado via Service Role Key.');
    return;
  }

  let email = (process.env.STAFF_EMAIL || '').trim();
  let password = (process.env.STAFF_PASSWORD || '').trim();

  if (!email || !password) {
    const rl = readline.createInterface({ input, output });
    try {
      if (!email) {
        email = (await rl.question('E-mail do ADM/Operador RevTec: ')).trim();
      }
      if (!password) {
        password = (await rl.question('Senha da conta RevTec: ')).trim();
      }
    } finally {
      rl.close();
    }
  }

  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    throw new Error(`Falha no login Supabase: ${error.message}`);
  }
  console.log(`[RevTec] Conectado ao Supabase como ${email}`);
}

async function updateSession(patch) {
  const { error } = await supabase
    .from('whatsapp_session')
    .update({
      ...patch,
      last_heartbeat_at: new Date().toISOString(),
    })
    .eq('id', 1);

  if (error) {
    console.error('[RevTec] Erro ao atualizar whatsapp_session:', error.message);
  }
}

async function syncGroups() {
  if (!sock) return;
  try {
    const groupsObj = await sock.groupFetchAllParticipating();
    const groups = Object.values(groupsObj)
      .map((g) => ({
        jid: g.id,
        subject: g.subject || 'Grupo sem nome',
        participantsCount: Array.isArray(g.participants) ? g.participants.length : 0,
      }))
      .sort((a, b) => a.subject.localeCompare(b.subject));

    await updateSession({ available_groups: groups });
    console.log(`[RevTec] ${groups.length} grupo(s) sincronizado(s).`);
  } catch (err) {
    console.error('[RevTec] Erro ao buscar grupos:', err?.message || err);
  }
}

async function drainOutbox() {
  if (!sock || isSendingQueue) return;
  isSendingQueue = true;

  try {
    const { data: pending, error } = await supabase
      .from('whatsapp_outbox')
      .select('*')
      .eq('status', 'pending')
      .order('created_at', { ascending: true })
      .limit(10);

    if (error || !pending || pending.length === 0) return;

    for (const item of pending) {
      try {
        await sock.sendMessage(item.target_jid, { text: item.message });
        await supabase
          .from('whatsapp_outbox')
          .update({
            status: 'sent',
            sent_at: new Date().toISOString(),
            error_message: null,
          })
          .eq('id', item.id);
        console.log(`[RevTec] Mensagem #${item.id} enviada para ${item.target_jid}`);
      } catch (sendErr) {
        const errMsg = sendErr?.message || String(sendErr);
        await supabase
          .from('whatsapp_outbox')
          .update({
            status: 'failed',
            error_message: errMsg.slice(0, 300),
          })
          .eq('id', item.id);
        console.error(`[RevTec] Falha ao enviar #${item.id}:`, errMsg);
      }
    }
  } finally {
    isSendingQueue = false;
  }
}

async function handleRequestedAction(action) {
  if (!action) return;
  await updateSession({ requested_action: null });

  if (action === 'sync_groups') {
    await syncGroups();
  } else if (action === 'reconnect') {
    console.log('[RevTec] Reconexão solicitada pelo painel...');
    if (sock) {
      sock.end(undefined);
    }
  } else if (action === 'logout') {
    console.log('[RevTec] Logout solicitado pelo painel...');
    try {
      if (sock) await sock.logout();
    } catch {
      // ignore
    }
    fs.rmSync(AUTH_DIR, { recursive: true, force: true });
    await updateSession({
      status: 'logged_out',
      qr_data_url: null,
      connected_phone: null,
      connected_name: null,
    });
    setTimeout(() => startWhatsApp(), 1500);
  }
}

async function startWhatsApp() {
  if (isShuttingDown) return;

  const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
  const { version } = await fetchLatestBaileysVersion();

  sock = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: 'silent' }),
    browser: ['RevTec Painel', 'Chrome', '1.0.0'],
    printQRInTerminal: false,
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      const qrDataUrl = await QRCode.toDataURL(qr, { width: 320, margin: 2 });
      await updateSession({
        status: 'qr_ready',
        qr_data_url: qrDataUrl,
        last_error: null,
      });
      console.log('[RevTec] QR Code atualizado na página /adm/whatsapp!');
    }

    if (connection === 'open') {
      const rawId = sock.user?.id || '';
      const phone = rawId.split(':')[0].split('@')[0];
      const name = sock.user?.name || 'WhatsApp RevTec';

      await updateSession({
        status: 'connected',
        qr_data_url: null,
        connected_phone: phone,
        connected_name: name,
        last_error: null,
      });
      console.log(`[RevTec] WhatsApp conectado: +${phone} (${name})`);
      await syncGroups();
      await drainOutbox();
    }

    if (connection === 'close') {
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      const isLoggedOut = statusCode === DisconnectReason.loggedOut;

      if (isShuttingDown) return;

      if (isLoggedOut) {
        console.log('[RevTec] Sessão desconectada no celular. Gerando novo QR...');
        fs.rmSync(AUTH_DIR, { recursive: true, force: true });
        await updateSession({
          status: 'logged_out',
          qr_data_url: null,
          connected_phone: null,
          connected_name: null,
        });
        setTimeout(() => startWhatsApp(), 2000);
      } else {
        console.log('[RevTec] Conexão caiu, reconectando em 3s...');
        await updateSession({ status: 'connecting' });
        setTimeout(() => startWhatsApp(), 3000);
      }
    }
  });
}

async function main() {
  await authenticateStaff();
  await updateSession({ status: 'connecting', last_error: null });

  supabase
    .channel('bot-bridge-watcher')
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'whatsapp_outbox' },
      () => drainOutbox()
    )
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'whatsapp_session' },
      (payload) => {
        const action = payload.new?.requested_action;
        if (action) handleRequestedAction(action);
      }
    )
    .subscribe();

  heartbeatTimer = setInterval(() => {
    updateSession({});
  }, 25_000);

  pollTimer = setInterval(() => {
    drainOutbox();
  }, 15_000);

  await startWhatsApp();
}

process.on('SIGINT', async () => {
  isShuttingDown = true;
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  if (pollTimer) clearInterval(pollTimer);
  await updateSession({ status: 'offline' });
  process.exit(0);
});

main().catch(async (err) => {
  console.error('[RevTec] Erro fatal:', err?.message || err);
  await updateSession({
    status: 'offline',
    last_error: err?.message || String(err),
  });
  process.exit(1);
});
