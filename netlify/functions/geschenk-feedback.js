// netlify/functions/geschenk-feedback.js
//
// Geschenk aus Türchen 6 (geschenk.html, /geschenk): nur Dominiks eigene Seite.
// POST { event: 'visit' | 'wa' }                                   -> anonymer Zähler
// POST { answers: { geschenk:1-5, favorit, kalender, wunsch:[..] }, name?, message?, website:'' }
//      -> speichert die Umfrage und schickt Dominik eine E-Mail
// Gespeichert in ms_test_answers (supabase/ms-test.sql) mit source 'geschenk6' bzw. 'geschenk6:<event>',
// damit keine neue Tabelle angelegt werden muss.

const { pgrest } = require('./_lib/supabase');
const { json } = require('./_lib/auth');

const ALLOWED = {
  favorit: ['fiber', 'collagen', 'argi', 'alle'],
  kalender: ['liebe', 'gut', 'ok', 'selten'],
  wunsch: ['infos', 'erzaehlen', 'tipps', 'geniessen'],
};
const LABELS = {
  favorit: { fiber: 'Fiber Fusion', collagen: 'Marine Collagen', argi: 'ARGI+', alle: 'Alle drei' },
  kalender: { liebe: 'Ich liebe ihn', gut: 'Richtig schön', ok: 'Ganz nett', selten: 'Komm kaum dazu' },
  wunsch: { infos: 'Mehr Infos zu einem Produkt', erzaehlen: 'Erzählt nach dem Testen', tipps: 'Mehr Tipps im Kalender', geniessen: 'Erstmal nur genießen' },
};
const clean = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').trim().slice(0, n);
const esc = (t) => String(t || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

async function notify(a) {
  const key = process.env.RESEND_API_KEY;
  const to = process.env.NOTIFY_EMAIL_DOMINIK || process.env.NOTIFY_EMAIL || 'dominikaichholzer@gmail.com';
  if (!key) return;
  const html = `<p><b>${esc(a.name || 'Jemand ohne Namen')}</b> hat die Umfrage zum Geschenk aus Türchen 6 ausgefüllt.</p>
<p>Geschenk: ${'⭐'.repeat(a.geschenk)} (${a.geschenk}/5)<br>Am meisten gespannt auf: ${esc(LABELS.favorit[a.favorit])}<br>Adventskalender: ${esc(LABELS.kalender[a.kalender])}<br>Wünscht sich: ${esc(a.wunsch.map((w) => LABELS.wunsch[w]).join(', '))}</p>
${a.message ? `<p>Nachricht:<br><i>${esc(a.message).replace(/\n/g, '<br>')}</i></p>` : ''}
<p>Alle Antworten siehst du im Admin-Dashboard unter „Geschenk Türchen 6“.</p>`;
  try {
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({ from: 'Coach Oaki Team <onboarding@resend.dev>', to: [to], subject: `🎅 Geschenk-Feedback: ${a.name || 'ohne Namen'} (${a.geschenk}/5)`, html }),
    });
  } catch (e) { /* Benachrichtigung darf das Speichern nicht verhindern */ }
}

exports.handler = async function (event) {
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method Not Allowed' });
  let p;
  try { p = JSON.parse(event.body || '{}'); } catch (e) { return json(400, { error: 'Ungültig' }); }
  if (p.website) return json(200, { ok: true }); // Spam-Falle
  if (p.event) {
    if (!['visit', 'wa'].includes(p.event)) return json(400, { error: 'Ungültig' });
    try { await pgrest('ms_test_answers', { method: 'POST', body: [{ answers: {}, source: 'geschenk6:' + p.event }] }); } catch (e) { /* still */ }
    return json(200, { ok: true });
  }
  const a = p.answers || {};
  const geschenk = Number(a.geschenk);
  if (!(Number.isInteger(geschenk) && geschenk >= 1 && geschenk <= 5)) return json(400, { error: 'Antworten unvollständig' });
  if (!ALLOWED.favorit.includes(a.favorit) || !ALLOWED.kalender.includes(a.kalender)) return json(400, { error: 'Antworten unvollständig' });
  const wunsch = Array.isArray(a.wunsch) ? [...new Set(a.wunsch.filter((v) => ALLOWED.wunsch.includes(v)))] : [];
  if (!wunsch.length) return json(400, { error: 'Antworten unvollständig' });
  const row = { geschenk, favorit: a.favorit, kalender: a.kalender, wunsch, name: clean(p.name, 60), message: clean(p.message, 600) };
  try {
    await pgrest('ms_test_answers', { method: 'POST', body: [{ answers: row, source: 'geschenk6' }] });
  } catch (err) {
    console.error('geschenk-feedback', err.message);
    return json(500, { ok: false, error: 'Speichern fehlgeschlagen' });
  }
  await notify(row);
  return json(200, { ok: true });
};
