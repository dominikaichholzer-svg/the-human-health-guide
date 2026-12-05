// netlify/functions/incentive-stand.js
//
// GET ?p=<slug>  ->  Stand einer Partnerin für das Athen Incentive und das
// Business Start Incentive, berechnet aus dem neuesten FLP360-Export.
// Öffentlich (ohne Login), aber nur für die Slugs aus _lib/incentive-people.js.
// Kontaktdaten stehen nie im Export (flp.js filtert sie).
//
// Gezählt wird wie bei den Leaderinnen (_lib/incentive.js), nur mit den Daten
// aus FLP360 statt aus "Mein Team":
//   eigene CC je Monat   = PERSONAL CC der Person
//   Team                 = alle Partnerinnen unter ihr im Export (ohne VIP-Kundinnen)
//   neu gestartet        = SPONSOR DATE ab Start des Incentives
//   persönlich gesponsert = direkt unter ihr (eine Generation tiefer)
//   aktiv (4 CC)         = eigene CC + CC der Downline ohne Teams ab Manager
//                          (Gesamt-CC wie in FLP360, mind. 1 CC persönlich)

const { pgrest } = require('./_lib/supabase');
const { json } = require('./_lib/auth');
const { viennaTodayStr } = require('./_lib/ranks');
const { evalIncentive, isVisible } = require('./_lib/incentive');
const { findLeader, downline, rankFromTitle, parseDate, globalCc } = require('./_lib/flp-sync');
const { PEOPLE } = require('./_lib/incentive-people');

const KINDS = {
  athen: (t) => /athen/i.test(t),
  business_start: (t) => /business start/i.test(t),
};

function personData(partners, index) {
  const me = partners[index];
  const team = downline(partners, index).filter(({ p }) => rankFromTitle(p.titel) !== 'fpc');
  const members = team.map(({ p, key, sponsorKey, depth }) => ({
    id: key,
    name: p.name,
    rank: rankFromTitle(p.titel),
    // ohne Startdatum: zählt nicht als neu
    start_date: parseDate(p.sponsor_datum) || '1900-01-01',
    sponsor_id: depth === 1 ? null : sponsorKey,
  }));
  const cc = [];
  team.forEach(({ p, key }) => Object.entries(p.cc || {}).forEach(([k, v]) => cc.push({ member_id: key, month: k + '-01', cc: v })));
  const ownCc = { ...(me.cc || {}) };
  const months = Object.keys(me.cc || {});
  const fullTeam = downline(partners, index);
  const totalCc = globalCc(me, fullTeam, months);
  const teamList = team.map(({ p, depth }) => ({
    name: p.name,
    rank: rankFromTitle(p.titel),
    title: p.titel || '',
    start: parseDate(p.sponsor_datum),
    direct: depth === 1,
    cc: months.map((k) => ({ month: k, cc: Number(p.cc[k]) || 0 })),
  }));
  return {
    me,
    totalCc,
    teamList,
    data: { members, cc, ownCc, entries: {}, leader: { current_rank: rankFromTitle(me.titel) }, actNew: {}, actGlobal: {} },
  };
}

// "Aktiv" wie in FLP360: Gesamt-CC (eigene + Downline ohne Manager-Teams) >= Ziel,
// davon mind. 1 CC persönlich. Ersetzt die Monate des Ziels "aktiv" und die Folgen daraus.
function withActive(inc, me, totalCc, today) {
  const cur = today.slice(0, 7);
  inc.levels.forEach((lv) => {
    const g = lv.goals.find((x) => x.key === 'active');
    if (!g) return;
    const target = Number((g.label.match(/(\d+(?:[.,]\d+)?) CC/) || [])[1] || 4);
    g.months = g.months.map((m) => {
      const k = m.month;
      const has = Object.prototype.hasOwnProperty.call(totalCc, k);
      const v = has ? Number(totalCc[k]) : null;
      const ok = v != null && v >= target && (Number(me.cc[k]) || 0) >= 1;
      const state = ok ? 'ok' : (k > cur ? 'future' : k === cur ? 'open' : v == null ? 'unknown' : 'missed');
      return { month: k, cc: v, personal: has ? Number(me.cc[k]) || 0 : null, state };
    });
    g.value = g.months.filter((m) => m.state === 'ok').length;
    g.ok = g.value >= g.target;
    lv.missedActive = g.months.some((m) => m.state === 'missed');
    lv.reached = lv.goals.length > 0 && lv.goals.every((x) => x.ok);
  });
  return inc;
}

exports.handler = async function (event) {
  const slug = String((event.queryStringParameters || {}).p || '').toLowerCase().trim();
  const person = Object.prototype.hasOwnProperty.call(PEOPLE, slug) ? PEOPLE[slug] : null;
  if (!person) return json(404, { error: 'Diese Seite gibt es nicht.' });

  try {
    const rows = (await pgrest('flp_exports', { query: 'order=id.desc&limit=1&select=created_at,months,partners' })) || [];
    const exp = rows[0];
    if (!exp) return json(503, { error: 'Noch keine FLP360-Zahlen da.' });

    const found = findLeader(exp.partners, { name: person.name, flp_id: person.flp_id });
    if (found.error) {
      console.error('incentive-stand', slug, found.error);
      return json(409, { error: 'Dein Stand kann gerade nicht zugeordnet werden. Dominik kümmert sich darum.' });
    }
    const { me, data, totalCc, teamList } = personData(exp.partners, found.index);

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
      ownCc: months.map((k) => ({ month: k, cc: Number(me.cc[k]) || 0 })),
      totalCc: months.map((k) => ({ month: k, cc: Number(totalCc[k]) || 0 })),
      team: teamList,
      incentives: incs.map((inc) => withActive(evalIncentive(inc, data, today), me, totalCc, today)),
    }, { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
  } catch (e) {
    console.error('incentive-stand', e.message, e.data || '');
    return json(500, { error: 'Der Stand konnte gerade nicht geladen werden.' });
  }
};

module.exports.personData = personData;
