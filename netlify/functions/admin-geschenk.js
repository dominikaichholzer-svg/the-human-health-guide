// netlify/functions/admin-geschenk.js
//
// GET -> { visits, visits7, wa, total, avg, counts:{ favorit:{}, kalender:{}, wunsch:{} }, entries:[{ created_at, ...answers }] }
// Umfrage zum Geschenk aus Türchen 6 (geschenk.html), nur Admin.

const { pgrest } = require('./_lib/supabase');
const { requireAdmin, json } = require('./_lib/auth');

exports.handler = async function (event) {
  if (event.httpMethod !== 'GET') return json(405, { error: 'Method Not Allowed' });
  const adminCheck = await requireAdmin(event, null);
  if (!adminCheck.ok) return adminCheck.response;
  try {
    const since = Date.now() - 7 * 86400000;
    let visits = 0, visits7 = 0, wa = 0, sum = 0, offset = 0;
    const counts = { favorit: {}, kalender: {}, wunsch: {} };
    const entries = [];
    for (;;) {
      const rows = (await pgrest('ms_test_answers', { query: `source=like.geschenk6*&select=answers,source,created_at&order=id.desc&limit=1000&offset=${offset}` })) || [];
      for (const r of rows) {
        if (r.source === 'geschenk6:visit') { visits++; if (Date.parse(r.created_at) >= since) visits7++; continue; }
        if (r.source === 'geschenk6:wa') { wa++; continue; }
        if (r.source !== 'geschenk6') continue;
        const a = r.answers || {};
        entries.push({ created_at: r.created_at, ...a });
        sum += Number(a.geschenk) || 0;
        for (const k of ['favorit', 'kalender']) if (a[k]) counts[k][a[k]] = (counts[k][a[k]] || 0) + 1;
        for (const v of [].concat(a.wunsch || [])) counts.wunsch[v] = (counts.wunsch[v] || 0) + 1;
      }
      if (rows.length < 1000) break;
      offset += 1000;
    }
    return json(200, { visits, visits7, wa, total: entries.length, avg: entries.length ? Math.round(sum / entries.length * 10) / 10 : null, counts, entries });
  } catch (err) {
    return json(200, { missing: true });
  }
};
