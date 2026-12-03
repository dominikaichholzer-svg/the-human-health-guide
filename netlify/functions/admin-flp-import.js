// netlify/functions/admin-flp-import.js
//
// Täglicher FLP360-Import (nur Admin). Dominik lädt seinen Downline-Export
// (.xlsx aus FLP360 → Downline → Download) hoch, das Dashboard füllt daraus
// die Zahlen aller Leaderinnen und ihrer Teams (siehe _lib/flp-sync.js).
// Derselbe Abgleich läuft auch, wenn er die Datei per Telegram an JARVIS schickt.
//
// GET                              -> letzter Import mit Bericht
// POST { file_base64, file_name }  -> einlesen, speichern, abgleichen
// POST { url }                     -> Datei über den Link aus der FLP360-Mail
//                                     holen, dann wie oben. Dominik bekommt die
//                                     Zusammenfassung zusätzlich per Telegram.
//                                     So läuft auch der tägliche Abruf um 9:00.

const { pgrest } = require('./_lib/supabase');
const { requireAdmin, json } = require('./_lib/auth');
const flp = require('./_lib/flp');
const { syncAll, reportText } = require('./_lib/flp-sync');
const { download } = require('./_lib/flp-download');
const { sendMessage } = require('./_lib/telegram');

const MAX_BYTES = 4 * 1024 * 1024; // Netlify-Limit für den Request-Body ist 6 MB (base64)

exports.handler = async function (event) {
  let payload = null;
  if (event.httpMethod === 'POST') {
    try { payload = JSON.parse(event.body || '{}'); } catch (e) { return json(400, { error: 'Ungültiges JSON' }); }
  } else if (event.httpMethod !== 'GET') {
    return json(405, { error: 'Method Not Allowed' });
  }
  const adminCheck = await requireAdmin(event, payload);
  if (!adminCheck.ok) return adminCheck.response;

  try {
    if (event.httpMethod === 'GET') {
      let rows = [];
      try {
        rows = (await pgrest('flp_exports', { query: 'order=id.desc&limit=1&select=created_at,filename,months,sync_report' })) || [];
      } catch (e) {
        // Spalte sync_report fehlt noch (supabase/flp-sync.sql)
        rows = (await pgrest('flp_exports', { query: 'order=id.desc&limit=1&select=created_at,filename,months' })) || [];
      }
      return json(200, { last: rows[0] || null });
    }

    let buffer, fileName = String(payload.file_name || '');
    const viaLink = !!payload.url;
    if (viaLink) {
      try {
        const f = await download(String(payload.url).trim());
        buffer = f.buffer; fileName = f.name;
      } catch (e) {
        return json(400, { error: e.message });
      }
    } else {
      buffer = Buffer.from(String(payload.file_base64 || ''), 'base64');
    }
    if (!buffer.length) return json(400, { error: 'Keine Datei erhalten.' });
    if (buffer.length > MAX_BYTES) return json(400, { error: 'Die Datei ist zu groß (max. 4 MB).' });
    let parsed;
    try {
      parsed = flp.parseExport(buffer);
    } catch (e) {
      return json(400, { error: e.message });
    }
    const saved = await flp.saveExport(fileName.slice(0, 120), parsed);
    const report = await syncAll(parsed, saved && saved.id);
    if (viaLink && process.env.TELEGRAM_CHAT_ID) {
      try {
        await sendMessage(process.env.TELEGRAM_CHAT_ID, `☀️ FLP360-Abruf (${parsed.partners.length} Partner)\n\n${reportText(report)}`);
      } catch (e) { console.error('admin-flp-import telegram', e.message); }
    }
    return json(200, { ok: true, partners: parsed.partners.length, report });
  } catch (err) {
    console.error('admin-flp-import', err.message, err.data || '');
    return json(500, { error: 'Import gerade nicht möglich.' });
  }
};
