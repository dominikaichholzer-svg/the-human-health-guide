// netlify/functions/admin-medals.js
//
// GET  ?month=2026-11            -> vergebene Medaillen des Monats
// POST { month, force:true }     -> Medaillen des Monats (neu) berechnen und vergeben

const { pgrest } = require('./_lib/supabase');
const { requireAdmin, json } = require('./_lib/auth');
const { awardMonth, publicMedal } = require('./_lib/medals');
const { monthsBack, viennaTodayStr } = require('./_lib/ranks');

const MONTH = /^\d{4}-\d{2}$/;

exports.handler = async function (event) {
  let p = {};
  if (event.httpMethod === 'POST') { try { p = JSON.parse(event.body || '{}'); } catch (e) { return json(400, { error: 'Ungültiger Request' }); } }
  const adminCheck = await requireAdmin(event, p);
  if (!adminCheck.ok) return adminCheck.response;
  const today = viennaTodayStr();
  const allowed = monthsBack(today, 4).slice(0, 3); // abgeschlossene Monate (ohne den laufenden)
  try {
    if (event.httpMethod === 'GET') {
      const month = (event.queryStringParameters || {}).month;
      if (!MONTH.test(month || '')) return json(400, { error: 'month fehlt' });
      const rows = (await pgrest('leader_medals', { query: `month=eq.${month}-01&select=*` })) || [];
      return json(200, { month, medals: rows.map((r) => ({ leader_id: r.leader_id, ...publicMedal(r) })) });
    }
    if (event.httpMethod === 'POST') {
      if (!MONTH.test(p.month || '') || !allowed.includes(p.month)) return json(400, { error: 'Medaillen gibt es nur für abgeschlossene Monate.' });
      const r = await awardMonth(p.month, { force: true });
      return json(200, { ok: true, month: r.month, count: r.count });
    }
    return json(405, { error: 'Method Not Allowed' });
  } catch (err) {
    console.error('admin-medals', err.message, err.data || '');
    return json(500, { error: 'Medaillen gerade nicht möglich. Ist supabase/medals.sql ausgeführt?' });
  }
};
