// netlify/functions/admin-ms-test.js
//
// GET -> { total, last7, visits, visits7, opens, opens7, counts: { ziel:{wert:anzahl}, hindernis:{..}, alltag:{..}, start:{..} } }
// Häufigste Antworten des anonymen Mini-Tests (nur Admin).

const { pgrest } = require('./_lib/supabase');
const { requireAdmin, json } = require('./_lib/auth');

exports.handler = async function (event) {
  if (event.httpMethod !== 'GET') return json(405, { error: 'Method Not Allowed' });
  const adminCheck = await requireAdmin(event, null);
  if (!adminCheck.ok) return adminCheck.response;
  try {
    const counts = { ziel: {}, hindernis: {}, alltag: {}, start: {} };
    let total = 0, last7 = 0, visits = 0, visits7 = 0, opens = 0, opens7 = 0, offset = 0;
    const since = Date.now() - 7 * 86400000;
    for (;;) {
      const rows = (await pgrest('ms_test_answers', { query: `source=like.feiertags-tief*&select=answers,source,created_at&order=id.asc&limit=1000&offset=${offset}` })) || [];
      for (const r of rows) {
        const recent = Date.parse(r.created_at) >= since;
        if (r.source === 'feiertags-tief:visit') { visits++; if (recent) visits7++; continue; }
        if (r.source === 'feiertags-tief:test_open') { opens++; if (recent) opens7++; continue; }
        if (r.source !== 'feiertags-tief') continue; // andere Seiten (z. B. geschenk6) nutzen dieselbe Tabelle
        total++;
        if (recent) last7++;
        const a = r.answers || {};
        for (const k of ['ziel', 'hindernis', 'alltag']) for (const v of [].concat(a[k] || [])) counts[k][v] = (counts[k][v] || 0) + 1;
        if (a.start) counts.start[a.start] = (counts.start[a.start] || 0) + 1;
      }
      if (rows.length < 1000) break;
      offset += 1000;
    }
    return json(200, { total, last7, visits, visits7, opens, opens7, counts });
  } catch (err) {
    return json(200, { missing: true });
  }
};
