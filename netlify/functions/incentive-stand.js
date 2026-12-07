// netlify/functions/incentive-stand.js
//
// POST, Seite /stand. Anmeldung mit Namen + selbst gewähltem Passwort:
//   { action:'login', name, password }            -> { token } | 409 { setup:true }
//   { action:'setup', name, code, password }      -> { token }  (erstes Mal über den persönlichen
//                                                    Link /stand#k=<Zugangscode>, wie der Einmal-Link der Leaderinnen)
//   { action:'admin-list' } (Admin-Login)         -> alle Personen
//   { action:'data', admin:true, p:<slug> }       -> Ansicht für Dominik (Admin-Login), ohne ihr Passwort
//   { action:'data', token }                      -> Stand einer Partnerin für das Athen Incentive und das
// Business Start Incentive, berechnet aus dem neuesten FLP360-Export.
// Passwörter (scrypt) und Sitzungen in Supabase (supabase/stand-login.sql).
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
const { json, sha256, randomToken, hashPassword, verifyPassword, passwordProblem, isLocked, recordFail, requireAdmin } = require('./_lib/auth');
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

const SESSION_DAYS = 180;
const normName = (n) => String(n || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
function slugByName(name) {
  const n = normName(name);
  if (!n) return null;
  return Object.keys(PEOPLE).find((k) => normName(PEOPLE[k].name) === n) || null;
}

async function newSession(slug) {
  const raw = randomToken(32);
  const expires = new Date(Date.now() + SESSION_DAYS * 86400000).toISOString();
  await pgrest('stand_sessions', { method: 'POST', body: [{ token_hash: sha256(raw), slug, expires_at: expires }] });
  return raw;
}

async function slugFromToken(token) {
  if (!token || typeof token !== 'string' || token.length > 200) return null;
  const rows = (await pgrest('stand_sessions', { query: `token_hash=eq.${sha256(token)}&select=slug,expires_at` })) || [];
  const r = rows[0];
  if (!r || new Date(r.expires_at) < new Date()) return null;
  return Object.prototype.hasOwnProperty.call(PEOPLE, r.slug) ? r.slug : null;
}

const WRONG = 'Name oder Passwort stimmt nicht.';

async function login(event, body) {
  const slug = slugByName(body.name);
  const lockKey = 'stand:' + (slug || normName(body.name).slice(0, 60));
  if (await isLocked(event, lockKey)) return json(429, { error: 'Zu viele Versuche. Bitte in einer Viertelstunde nochmal.' });
  if (!slug) { await recordFail(event, lockKey); return json(401, { error: WRONG }); }
  const rows = (await pgrest('stand_logins', { query: `slug=eq.${encodeURIComponent(slug)}&select=password_hash` })) || [];
  if (!rows[0]) return json(409, { setup: true, firstName: String(PEOPLE[slug].name).split(' ')[0] });
  if (!(await verifyPassword(String(body.password || ''), rows[0].password_hash))) { await recordFail(event, lockKey); return json(401, { error: WRONG }); }
  return json(200, { token: await newSession(slug) });
}

async function setup(event, body) {
  const slug = slugByName(body.name);
  const lockKey = 'stand:' + (slug || normName(body.name).slice(0, 60));
  if (await isLocked(event, lockKey)) return json(429, { error: 'Zu viele Versuche. Bitte in einer Viertelstunde nochmal.' });
  if (!slug || !codeOk(PEOPLE[slug], body.code)) { await recordFail(event, lockKey); return json(401, { error: 'Der Zugangscode stimmt nicht.' }); }
  const existing = (await pgrest('stand_logins', { query: `slug=eq.${encodeURIComponent(slug)}&select=slug` })) || [];
  if (existing[0]) return json(409, { error: 'Du hast schon ein Passwort. Melde dich damit an.' });
  const problem = passwordProblem(body.password);
  if (problem) return json(400, { error: problem });
  await pgrest('stand_logins', { method: 'POST', body: [{ slug, password_hash: await hashPassword(body.password) }] });
  return json(200, { token: await newSession(slug) });
}

exports.handler = async function (event) {
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method Not Allowed' });
  let body;
  try { body = JSON.parse(event.body || '{}'); } catch (e) { return json(400, { error: 'Ungültige Anfrage' }); }
  try {
    if (body.action === 'login') return await login(event, body);
    if (body.action === 'setup') return await setup(event, body);
  } catch (e) {
    console.error('incentive-stand login', e.message, e.data || '');
    return json(500, { error: 'Anmelden geht gerade nicht. Bitte später nochmal.' });
  }
  let slug = null;
  if (body.action === 'admin-list' || body.admin) {
    const adm = await requireAdmin(event, body);
    if (!adm.ok) return adm.response;
    if (body.action === 'admin-list') {
      let set = [];
      try { set = ((await pgrest('stand_logins', { query: 'select=slug' })) || []).map((r) => r.slug); } catch (e) { set = []; }
      return json(200, { people: Object.keys(PEOPLE).map((k) => ({ p: k, name: PEOPLE[k].name, active: set.includes(k) })) });
    }
    slug = Object.prototype.hasOwnProperty.call(PEOPLE, String(body.p || '')) ? String(body.p) : null;
    if (!slug) return json(404, { error: 'Diese Person gibt es nicht.' });
  } else {
    try { slug = await slugFromToken(body.token); } catch (e) { slug = null; }
    if (!slug) return json(401, { error: 'Bitte melde dich an.' });
  }
  const person = PEOPLE[slug];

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
    // Von Dominik bestätigte Werte (z. B. AS, die im Export fehlen) gehen vor der Automatik
    const manual = person.manual || {};
    incs.forEach((i) => {
      const kind = Object.keys(KINDS).find((k) => KINDS[k](i.title));
      if (kind && manual[kind]) data.entries[`${i.id}|main`] = { ...manual[kind], updated_at: today };
    });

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
