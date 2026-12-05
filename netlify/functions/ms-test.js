// netlify/functions/ms-test.js
//
// POST { answers: { ziel:[..], hindernis:[..], alltag:[..], start:'..' }, website:'' }
// POST { event: 'visit' | 'test_open' }  -> anonymer Zähler (Seitenaufruf / Umfrage geöffnet)
// Speichert die Antworten des anonymen Mini-Tests (feiertags-tief.html).
// Keine personenbezogenen Daten. Nur bekannte Antwort-Werte werden angenommen.

const { pgrest } = require('./_lib/supabase');
const { json } = require('./_lib/auth');

const ALLOWED = {
  ziel: ['wohlfuehlen', 'energie', 'bauch', 'essen', 'bewegung'],
  hindernis: ['heisshunger', 'zeit', 'allein', 'anfang', 'muede'],
  alltag: ['fruehstueck', 'nachmittag', 'abends', 'wasser', 'passt'],
  start: ['gruppe', 'freundin', 'allein', 'plan'],
};

exports.handler = async function (event) {
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method Not Allowed' });
  let p;
  try { p = JSON.parse(event.body || '{}'); } catch (e) { return json(400, { error: 'Ungültig' }); }
  if (p.website) return json(200, { ok: true }); // Honeypot
  if (p.event) {
    if (!['visit', 'test_open'].includes(p.event)) return json(400, { error: 'Ungültig' });
    try { await pgrest('ms_test_answers', { method: 'POST', body: [{ answers: {}, source: 'feiertags-tief:' + p.event }] }); } catch (e) { /* still */ }
    return json(200, { ok: true });
  }
  const a = p.answers || {};
  const clean = {};
  for (const k of ['ziel', 'hindernis', 'alltag']) {
    const list = Array.isArray(a[k]) ? [...new Set(a[k].filter((v) => ALLOWED[k].includes(v)))] : [];
    if (!list.length) return json(400, { error: 'Antworten unvollständig' });
    clean[k] = list;
  }
  if (!ALLOWED.start.includes(a.start)) return json(400, { error: 'Antworten unvollständig' });
  clean.start = a.start;
  try {
    await pgrest('ms_test_answers', { method: 'POST', body: [{ answers: clean, source: 'feiertags-tief' }] });
    return json(200, { ok: true });
  } catch (err) {
    console.error('ms-test', err.message);
    return json(200, { ok: false }); // Die Person sieht ihre Auswertung trotzdem
  }
};
