// netlify/functions/_lib/medals.js
//
// Monats-Medaillen: Platz 1 Platin, Platz 2 Gold, Platz 3 Silber in jedem der
// vier Rankings (admin-rankings.js). Vergabe automatisch am 1. für den
// Vormonat (scheduled-medals), Dominik kann im Admin neu berechnen.
// Jede Leaderin sieht nur ihre eigenen Medaillen. Gleicher Wert = gleicher Platz.
// Wer 0 oder nichts eingetragen hat, bekommt keine Medaille.

const { pgrest } = require('./supabase');
const { monthsBack, viennaTodayStr } = require('./ranks');
const { dashboardUrl } = require('./pushlinks');

const METALS = { 1: 'Platin', 2: 'Gold', 3: 'Silber' };
const MEDALS = {
  personal_cc: { title: 'CC-Königin', what: 'Die meisten persönlichen CC im Leader-Team', unit: 'CC' },
  calls: { title: 'Call-Champion', what: 'Am häufigsten bei den Montag- und Dienstag-Calls dabei', unit: '%' },
  eigen_cc: { title: 'Produkt-Vorbild', what: 'Der höchste Eigenverbrauch im Leader-Team', unit: 'CC' },
  four_cc: { title: 'Leader-Macherin', what: 'Die meisten Partnerinnen mit mindestens 4 CC', unit: 'Partnerinnen' },
};

const prevMonthKey = (today) => monthsBack(today, 2)[0];
const fmt = (n) => Number(n).toLocaleString('de-AT', { maximumFractionDigits: 3 });

function valueText(key, value, detail) {
  const m = MEDALS[key];
  if (value == null) return '';
  if (key === 'calls') return detail || `${fmt(value)} %`;
  if (key === 'four_cc') return `${fmt(value)} ${value === 1 ? 'Partnerin' : 'Partnerinnen'}`;
  return `${fmt(value)} ${m.unit}`;
}

function publicMedal(row) {
  const m = MEDALS[row.ranking_key] || { title: row.ranking_key, what: '' };
  return {
    month: String(row.month).slice(0, 7), key: row.ranking_key, place: row.place, metal: METALS[row.place],
    title: m.title, what: m.what, valueText: valueText(row.ranking_key, row.value != null ? Number(row.value) : null, row.detail),
    seen: !!row.seen_at,
  };
}

// Top 3 je Ranking aus der fertigen Ranking-Berechnung
function winnersFrom(rankings) {
  const out = [];
  for (const r of rankings.rankings) {
    if (!MEDALS[r.key]) continue;
    for (const row of r.rows) {
      if (!row.id || row.place == null || row.place > 3 || !(Number(row.value) > 0)) continue;
      out.push({ leader_id: row.id, ranking_key: r.key, place: row.place, value: row.value, detail: row.detail || null });
    }
  }
  return out;
}

async function notify(leaderIds, medalsByLeader) {
  try {
    const { sendPush } = require('./webpush');
    const leaders = (await pgrest('leaders', { query: `id=in.(${leaderIds.join(',')})&select=id,token,password_set_at` })) || [];
    for (const l of leaders) {
      const list = medalsByLeader[l.id] || [];
      if (!list.length) continue;
      const best = list.slice().sort((a, b) => a.place - b.place)[0];
      const subs = (await pgrest('push_subscriptions', { query: `leader_id=eq.${l.id}` })) || [];
      for (const sub of subs) {
        try {
          await sendPush(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            { title: `🏅 Du hast eine ${METALS[best.place]}-Medaille!`, body: `${MEDALS[best.ranking_key].title}, Platz ${best.place}. Schau sie dir an!`, url: dashboardUrl(l) }
          );
        } catch (e) { /* einzelnes Gerät egal */ }
      }
    }
  } catch (e) { /* Push ist Zugabe */ }
}

// Vergibt die Medaillen eines Monats. force = vorhandene Medaillen dieses Monats ersetzen.
// Ohne force passiert nichts, wenn für den Monat schon Medaillen existieren.
async function awardMonth(monthKey, { force = false, push = true } = {}) {
  const { computeRankings } = require('../admin-rankings');
  const existing = (await pgrest('leader_medals', { query: `month=eq.${monthKey}-01&select=leader_id,ranking_key,place` })) || [];
  if (existing.length && !force) return { month: monthKey, skipped: true, count: existing.length };
  const rankings = await computeRankings(monthKey);
  if (rankings.month !== monthKey) throw new Error('Monat kann nicht ausgewertet werden');
  const winners = winnersFrom(rankings);
  if (existing.length) await pgrest('leader_medals', { method: 'DELETE', query: `month=eq.${monthKey}-01` });
  if (winners.length) {
    await pgrest('leader_medals', {
      method: 'POST',
      query: 'on_conflict=leader_id,month,ranking_key',
      prefer: 'resolution=merge-duplicates',
      body: winners.map((w) => ({ ...w, month: monthKey + '-01', awarded_at: new Date().toISOString() })),
    });
  }
  // Push nur für neue oder verbesserte Medaillen
  const had = new Map(existing.map((e) => [e.leader_id + '|' + e.ranking_key, e.place]));
  const fresh = winners.filter((w) => { const p = had.get(w.leader_id + '|' + w.ranking_key); return p == null || w.place < p; });
  if (push && fresh.length) {
    const by = {};
    for (const w of fresh) (by[w.leader_id] = by[w.leader_id] || []).push(w);
    await notify(Object.keys(by), by);
  }
  return { month: monthKey, count: winners.length, winners };
}

module.exports = { METALS, MEDALS, prevMonthKey, publicMedal, awardMonth, winnersFrom };
