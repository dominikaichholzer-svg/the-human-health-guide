// netlify/functions/incentive-stand.js
//
// POST { p: <slug>, code }  ->  Stand einer Partnerin für das Athen Incentive und das
// Business Start Incentive, berechnet aus dem neuesten FLP360-Export.
// Nur mit dem persönlichen Zugangscode (Hash in _lib/incentive-people.js).
// Kontaktdaten stehen nie im Export (flp.js filtert sie).
//
// Gezählt wird wie bei den Leaderinnen (_lib/incentive.js), nur mit den Daten
// aus FLP360 statt aus "Mein Team":
//   eigene CC je Monat   = PERSONAL CC der Person
//   Team                 = alle Partnerinnen unter ihr im Export (ohne VIP-Kundinnen)
//   neu gestartet        = SPONSOR DATE ab Start des Incentives
//   persönlich gesponsert = direkt unter ihr (eine Generation tiefer)
//   persönliche CC       = eigene + FPC-CC (wie "Total aktive CC" in FLP360), gilt
//                          für sie selbst (aktiv, combo) und für jede Partnerin im Team

const crypto = require('crypto');
const { pgrest } = require('./_lib/supabase');
const { json } = require('./_lib/auth');
const { viennaTodayStr } = require('./_lib/ranks');
const { evalIncentive, isVisible } = require('./_lib/incentive');
const { findLeader, downline, rankFromTitle, parseDate, globalCc, activeCcMap } = require('./_lib/flp-sync');
const { PEOPLE } = require('./_lib/incentive-people');

const KINDS = {
  athen: (t) => /athen/i.test(t),
  business_start: (t) => /business start/i.test(t),
};

function personData(partners, index, monthList) {
  const me = partners[index];
  const months = monthList || Object.keys(me.cc || {}).sort().reverse(); // neuester Monat zuerst
  const fullTeam = downline(partners, index);
  const active = activeCcMap(me, fullTeam, months);
  const team = fullTeam.filter(({ p }) => rankFromTitle(p.titel) !== 'fpc');
  const members = team.map(({ p, key, sponsorKey, depth }) => ({
    id: key,
    name: p.name,
    rank: rankFromTitle(p.titel),
    // ohne Startdatum: zählt nicht als neu
    start_date: parseDate(p.sponsor_datum) || '1900-01-01',
    sponsor_id: depth === 1 ? null : sponsorKey,
  }));
  const cc = [];
  team.forEach(({ key }) => Object.entries(active.get(key)).forEach(([k, v]) => cc.push({ member_id: key, month: k + '-01', cc: v })));
  const ownCc = { ...active.get(null) };
  const totalCc = globalCc(me, fullTeam, months);
  const teamList = team.map(({ p, key, depth }) => ({
    name: p.name,
    rank: rankFromTitle(p.titel),
    title: p.titel || '',
    start: parseDate(p.sponsor_datum),
    startRaw: parseDate(p.sponsor_datum) ? undefined : String(p.sponsor_datum || ''),
    direct: depth === 1,
    cc: months.map((k) => ({ month: k, cc: Number(active.get(key)[k]) || 0 })),
  }));
  return {
    me,
    totalCc,
    teamList,
    data: { members, cc, ownCc, entries: {}, leader: { current_rank: rankFromTitle(me.titel) }, actNew: {}, actGlobal: {} },
  };
}

function codeOk(person, code) {
  if (!person || !person.code_sha256 || !code) return false;
  const norm = String(code).toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/(.{4})(?=.)/g, '$1-');
  const a = Buffer.from(crypto.createHash('sha256').update(norm).digest('hex'));
  const b = Buffer.from(String(person.code_sha256).toLowerCase());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

exports.handler = async function (event) {
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method Not Allowed' });
  let body;
  try { body = JSON.parse(event.body || '{}'); } catch (e) { return json(400, { error: 'Ungültige Anfrage' }); }
  const slug = String(body.p || '').toLowerCase().trim();
  const person = Object.prototype.hasOwnProperty.call(PEOPLE, slug) ? PEOPLE[slug] : null;
  if (!person) return json(404, { error: 'Diese Seite gibt es nicht.' });
  if (!codeOk(person, body.code)) return json(401, { error: 'Der Zugangscode stimmt nicht.' });

  try {
    const rows = (await pgrest('flp_exports', { query: 'order=id.desc&limit=1&select=created_at,months,partners' })) || [];
    const exp = rows[0];
    if (!exp) return json(503, { error: 'Noch keine FLP360-Zahlen da.' });

    const found = findLeader(exp.partners, { name: person.name, flp_id: person.flp_id });
    if (found.error) {
      console.error('incentive-stand', slug, found.error);
      return json(409, { error: 'Dein Stand kann gerade nicht zugeordnet werden. Dominik kümmert sich darum.' });
    }
    const { me, data, totalCc, teamList } = personData(exp.partners, found.index, exp.months);

    const today = viennaTodayStr();
    let incs = [];
    try {
      incs = (await pgrest('incentives', { query: 'active=is.true&order=start_date.asc&select=*' })) || [];
    } catch (e) { incs = []; }
    const wanted = person.incentives || Object.keys(KINDS);
    incs = incs.filter((i) => isVisible(i, today) && wanted.some((k) => KINDS[k] && KINDS[k](i.title)));

    const months = exp.months || [];
    return json(200, {
      firstName: String(person.name).split(' ')[0],
      title: me.titel || '',
      asOf: exp.created_at,
      today,
      ownCc: months.map((k) => ({ month: k, cc: Number(data.ownCc[k]) || 0 })),
      totalCc: months.map((k) => ({ month: k, cc: Number(totalCc[k]) || 0 })),
      team: teamList,
      incentives: incs.map((inc) => evalIncentive(inc, data, today)),
    }, { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
  } catch (e) {
    console.error('incentive-stand', e.message, e.data || '');
    return json(500, { error: 'Der Stand konnte gerade nicht geladen werden.' });
  }
};

module.exports.personData = personData;
