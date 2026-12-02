// netlify/functions/flp-auto-import.js
//
// Halbautomatischer täglicher FLP360-Import (9:00 Uhr). Ein geplanter
// Claude-Lauf fordert in Dominiks Chrome (seine eigene FLP360-Anmeldung) den
// Downline-Export an. FLP360 erstellt die Excel-Datei im Hintergrund und
// schickt eine Mail "Dein FLP360-Bericht ist bereit" mit einem direkten
// Download-Link. Diesen Link schickt der Lauf hierher; die Function lädt die
// Datei selbst herunter und macht denselben Abgleich wie der Upload im
// Admin-Dashboard (_lib/flp-sync.js). Dominik bekommt die Zusammenfassung per
// Telegram.
//
// Aufruf aus dem Browser auf dieser Seite (gleiche Herkunft, kein Login-Cookie
// nötig), darum ein eigener Schlüssel. Im Code steht nur sein sha256-Hash, der
// Schlüssel selbst nur in der geplanten Aufgabe. Austauschen: neuen Hash in
// Netlify als FLP_IMPORT_TOKEN_SHA256 setzen.
//
// POST { token, url }          -> Datei vom FLP-Link holen und importieren
// POST { token, file_base64 }  -> Datei direkt importieren

const crypto = require('crypto');
const flp = require('./_lib/flp');
const { syncAll, reportText } = require('./_lib/flp-sync');
const { sendMessage } = require('./_lib/telegram');

const TOKEN_SHA256 = process.env.FLP_IMPORT_TOKEN_SHA256 || 'e34dc779ea5c9631fb582de2e0e134f9cf9ae2b8c53dd9f3ea37c0a1ed72c0ae';
const MAX_BYTES = 4 * 1024 * 1024;
// Nur Links von Forever (Klick-Tracking) und deren Datei-Ablage
const ALLOWED_HOST = /(^|\.)foreverliving\.com$|\.amazonaws\.com$|\.cloudfront\.net$|\.blob\.core\.windows\.net$/i;

const reply = (statusCode, obj) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  body: JSON.stringify(obj),
});

function tokenOk(token) {
  const a = Buffer.from(crypto.createHash('sha256').update(String(token || '')).digest('hex'));
  const b = Buffer.from(TOKEN_SHA256);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Weiterleitungen selbst folgen, damit jede Station auf der erlaubten Liste steht
async function download(url) {
  let current = url;
  for (let hop = 0; hop < 6; hop++) {
    const u = new URL(current);
    if (u.protocol !== 'https:' || !ALLOWED_HOST.test(u.hostname)) throw new Error(`Link zeigt auf ${u.hostname}, das ist kein FLP360-Download.`);
    const res = await fetch(current, { redirect: 'manual' });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      current = new URL(res.headers.get('location'), current).toString();
      continue;
    }
    if (!res.ok) throw new Error(`Download fehlgeschlagen (${res.status}). Der Link ist vielleicht abgelaufen.`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_BYTES) throw new Error('Die Datei ist zu groß.');
    const name = (res.headers.get('content-disposition') || '').match(/filename\*?=(?:UTF-8'')?"?([^";]+)/i);
    return { buffer: buf, name: name ? decodeURIComponent(name[1]) : 'flp360-auto.xlsx' };
  }
  throw new Error('Zu viele Weiterleitungen.');
}

exports.handler = async function (event) {
  if (event.httpMethod !== 'POST') return reply(405, { error: 'Method Not Allowed' });
  let p;
  try { p = JSON.parse(event.body || '{}'); } catch (e) { return reply(400, { error: 'Ungültiges JSON' }); }
  if (!tokenOk(p.token)) return reply(403, { error: 'Kein Zugriff' });

  let file;
  try {
    if (p.url) file = await download(String(p.url));
    else file = { buffer: Buffer.from(String(p.file_base64 || '').replace(/^data:[^,]*,/, ''), 'base64'), name: String(p.file_name || 'flp360-auto.xlsx') };
  } catch (e) {
    return reply(400, { error: e.message });
  }
  if (!file.buffer.length) return reply(400, { error: 'Keine Datei erhalten.' });

  try {
    let parsed;
    try { parsed = flp.parseExport(file.buffer); } catch (e) { return reply(400, { error: e.message }); }
    const saved = await flp.saveExport(file.name.slice(0, 120), parsed);
    const report = await syncAll(parsed, saved && saved.id);
    const text = reportText(report);
    try {
      if (process.env.TELEGRAM_CHAT_ID) await sendMessage(process.env.TELEGRAM_CHAT_ID, `☀️ Täglicher FLP360-Abruf (${parsed.partners.length} Partner)\n\n${text}`);
    } catch (e) { console.error('flp-auto-import telegram', e.message); }
    return reply(200, { ok: true, partners: parsed.partners.length, months: parsed.months, text });
  } catch (err) {
    console.error('flp-auto-import', err.message, err.data || '');
    return reply(500, { error: 'Import gerade nicht möglich.' });
  }
};
