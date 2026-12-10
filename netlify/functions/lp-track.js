// netlify/functions/lp-track.js
//
// POST { sid, e, d } -> anonyme Nutzungsdaten der Landingpage Kathrin & Dominik (oaki-kathrin.html).
// Keine personenbezogenen Daten: sid ist eine Zufalls-ID pro Seitenaufruf, keine IP, kein Cookie.
// Gespeichert in ms_test_answers mit source = 'lp:<event>'.

const { pgrest } = require('./_lib/supabase');
const { json } = require('./_lib/auth');

const SECTIONS = ['hero', 'videos', 'wir', 'galerie', 'firma', 'community', 'kontakt'];
const VIDEOS = ['info-dialekt', 'info-hochdeutsch', 'mama'];
const WA = ['videos', 'kontakt-dominik', 'kontakt-kathrin'];
const VIA = ['couple-mission', 'direkt'];
const IMG = /^[a-z0-9-]{2,40}$/;
const num = (v, max) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 0 ? Math.min(n, max) : null; };

function clean(e, d) {
  d = d || {};
  switch (e) {
    case 'visit': return { via: VIA.includes(d.via) ? d.via : 'direkt' };
    case 'sec': return SECTIONS.includes(d.s) ? { s: d.s } : null;
    case 'dwell': {
      const out = {};
      for (const s of SECTIONS) { const n = num((d.t || {})[s], 3600); if (n) out[s] = n; }
      const total = num(d.total, 7200);
      return { t: out, total: total || 0 };
    }
    case 'play': return VIDEOS.includes(d.v) ? { v: d.v } : null;
    case 'watch': {
      if (!VIDEOS.includes(d.v)) return null;
      const sec = num(d.sec, 7200); const dur = num(d.dur, 7200);
      return sec == null ? null : { v: d.v, sec, dur: dur || 0 };
    }
    case 'img': return IMG.test(String(d.f || '')) ? { f: d.f } : null;
    case 'wa': return WA.includes(d.w) ? { w: d.w } : null;
    default: return null;
  }
}

exports.handler = async function (event) {
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method Not Allowed' });
  let p;
  try { const raw = event.isBase64Encoded ? Buffer.from(event.body || '', 'base64').toString('utf8') : (event.body || '{}'); p = JSON.parse(raw); } catch (e) { return json(400, { error: 'Ungültig' }); }
  const sid = String(p.sid || '');
  if (!/^[a-z0-9]{8,24}$/.test(sid)) return json(400, { error: 'Ungültig' });
  const d = clean(p.e, p.d);
  if (!d) return json(400, { error: 'Ungültig' });
  try { await pgrest('ms_test_answers', { method: 'POST', body: [{ answers: { sid, ...d }, source: 'lp:' + p.e }] }); } catch (err) { /* still */ }
  return json(200, { ok: true });
};
