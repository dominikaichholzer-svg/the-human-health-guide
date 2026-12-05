// netlify/functions/_lib/flp-sync.js
//
// Täglicher FLP360-Import: Aus Dominiks Downline-Export (flp.parseExport)
// werden die Zahlen aller Leaderinnen automatisch gefüllt, damit niemand
// mehr CC von Hand abtippt.
//
// Je Leaderin (gefunden über leaders.flp_id, sonst über den Namen):
//   - persönliche CC je Monat (eigene + FPC, wie "Total aktive CC" in FLP360)
//                               -> weekly_entries.cc_stand (Monatsstand) und monthly_actuals.personal_cc
//   - Global gesamt CC je Monat -> monthly_actuals.global_cc
//       aus der Spalte "TOTAL CC - Monat", wenn der Export sie hat, sonst berechnet:
//       eigene CC + CC der Downline bis zur nächsten Managerin (deren Team zählt bei ihr)
//   - ihr ganzes Team           -> team_members (Name, Rang aus dem Titel, Startdatum,
//       Sponsorin) und team_member_cc (persönliche CC jeder Partnerin je Monat)
// Damit füllen sich Mein Team, Rang-Fortschritt und die Incentives von selbst.
//
// Leaderinnen, die nicht im Export stehen (z. B. Chris' Team), bleiben unverändert.
// Partnerinnen, die eine Leaderin selbst angelegt hat, werden über den Namen
// verknüpft und nicht doppelt angelegt.

const { pgrest } = require('./supabase');
const { viennaTodayStr } = require('./ranks');

const round3 = (n) => Math.round(n * 1000) / 1000;
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

// ---------- reine Berechnung (ohne Datenbank, testbar) ----------

// FLP-Titel -> Rang in "Mein Team"
function rankFromTitle(title) {
  const t = norm(title);
  if (/customer|kunde/.test(t)) return 'fpc'; // Preferred / Novus Customer = VIP-Kundin
  if (/eagle/.test(t)) return 'eagle_manager';
  if (/assistant supervisor/.test(t)) return 'assistant_supervisor';
  if (/assistant manager/.test(t)) return 'assistant_manager';
  if (/supervisor/.test(t)) return 'supervisor';
  if (/manager|sapphire|diamond|chairman/.test(t)) return 'manager';
  return 'partner';
}
const isManagerPlus = (title) => ['manager', 'eagle_manager'].includes(rankFromTitle(title));

// Startdatum aus SPONSOR DATE: 2026-10-15, 15.10.2026, 10/15/2026 oder Excel-Seriennummer
function parseDate(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return iso(m[1], m[2], m[3]);
  m = s.match(/^(\d{1,2})[.-](\d{1,2})[.-](\d{4})/); // 15.10.2026 oder 15-10-2026 (FLP360)
  if (m) return iso(m[3], m[2], m[1]);
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return Number(m[1]) > 12 ? iso(m[3], m[2], m[1]) : iso(m[3], m[1], m[2]);
  m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2})\b/);
  if (m) return iso('20' + m[3], m[2], m[1]);
  // 15-Oct-2026, 15 Oct 2026, Oct 15, 2026
  const MON = { jan: 1, feb: 2, mar: 3, mär: 3, apr: 4, may: 5, mai: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, okt: 10, nov: 11, dec: 12, dez: 12 };
  m = s.toLowerCase().match(/^(\d{1,2})[-. ]+([a-zä]{3})[a-zä]*[-. ,]+(\d{4})/);
  if (m && MON[m[2]]) return iso(m[3], MON[m[2]], m[1]);
  m = s.toLowerCase().match(/^([a-zä]{3})[a-zä]*[ .]+(\d{1,2}),? +(\d{4})/);
  if (m && MON[m[1]]) return iso(m[3], MON[m[1]], m[2]);
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 86400000);
    return d.toISOString().slice(0, 10);
  }
  return null;
}
function iso(y, mo, d) {
  const out = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return Number.isNaN(Date.parse(out + 'T00:00:00Z')) ? null : out;
}

// Voller Name in FLP360, wo im Dashboard nur der Vorname steht (Schreibweise wie im Export).
// Schlüssel: Benutzername bzw. Name der Leaderin in Kleinbuchstaben.
const FLP_NAMES = {
  laura: 'Laura Rissi',
  sarah: 'Sarah Blenke',
  kathrin: 'Kathrin Samonig',
  alicia: 'Alicia Bretschneider',
  sandra: 'Sandra Riedeser', // in FLP360 mit einem s
  sandy: 'Sandra Özkaya',
};

// Leaderin im Export finden: zuerst über die FBO-ID, sonst über alle Namensteile
function findLeader(partners, leader) {
  if (leader.flp_id) {
    const i = partners.findIndex((p) => p.id && String(p.id) === String(leader.flp_id));
    if (i >= 0) return { index: i };
  }
  const full = FLP_NAMES[norm(leader.username)] || FLP_NAMES[norm(leader.name)];
  const words = norm(full || leader.name).split(' ').filter(Boolean);
  if (!words.length) return { error: 'kein Name' };
  const hits = partners
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => !/customer/i.test(p.titel) && words.every((w) => norm(p.name).split(' ').includes(w)));
  if (hits.length === 1) return { index: hits[0].i };
  if (hits.length > 1) return { error: `mehrdeutig: ${hits.map(({ p }) => p.name).join(', ')}` };
  return { error: 'nicht im Export' };
}

// Downline in Baumreihenfolge, mit der direkten Sponsorin jeder Person (Generationen-Stapel)
function downline(partners, index) {
  const leader = partners[index];
  if (leader.generation == null) throw new Error('Im Export fehlt die Spalte GENERATION.');
  const team = [];
  const stack = [{ gen: leader.generation, key: null }]; // key null = die Leaderin selbst
  for (let i = index + 1; i < partners.length && partners[i].generation > leader.generation; i++) {
    const p = partners[i];
    while (stack.length > 1 && stack[stack.length - 1].gen >= p.generation) stack.pop();
    const key = p.id || `row${i}`;
    team.push({ p, key, sponsorKey: stack[stack.length - 1].key, depth: p.generation - leader.generation });
    stack.push({ gen: p.generation, key });
  }
  return team;
}

// Global gesamt CC je Monat: eigene + Downline ohne Teams ab Manager (die "brechen weg")
function globalCc(leaderP, team, months) {
  const out = {};
  for (const k of months) {
    if (leaderP.total && leaderP.total[k] != null) { out[k] = leaderP.total[k]; continue; }
    let sum = Number(leaderP.cc[k]) || 0;
    let skipBelow = null; // Generation der Managerin, deren Team gerade übersprungen wird
    for (const { p } of team) {
      if (skipBelow != null && p.generation > skipBelow) continue;
      skipBelow = null;
      if (isManagerPlus(p.titel)) { skipBelow = p.generation; continue; }
      sum += Number(p.cc[k]) || 0;
    }
    out[k] = round3(sum);
  }
  return out;
}

// "Persönlich" wie in FLP360 = Total aktive CC (persönlich und FPC): eigene CC plus die
// CC der VIP-Kundinnen (FPC), die direkt unter der Person stehen. Gilt für die Leaderin
// (key null) und für jede Partnerin im Team (key = ihr Schlüssel).
function activeCcMap(leaderP, team, months) {
  const out = new Map();
  const base = (key, p) => { if (!out.has(key)) out.set(key, Object.fromEntries(months.map((k) => [k, Number(p.cc[k]) || 0]))); return out.get(key); };
  base(null, leaderP);
  team.forEach(({ p, key }) => base(key, p));
  for (const { p, sponsorKey } of team) {
    if (rankFromTitle(p.titel) !== 'fpc' || !out.has(sponsorKey)) continue;
    const t = out.get(sponsorKey);
    months.forEach((k) => { t[k] = round3(t[k] + (Number(p.cc[k]) || 0)); });
  }
  return out;
}

// Alles, was für eine Leaderin geschrieben wird
function planLeader(parsed, leader) {
  const found = findLeader(parsed.partners, leader);
  if (found.error) return { leaderId: leader.id, name: leader.name, error: found.error };
  const lp = parsed.partners[found.index];
  const team = downline(parsed.partners, found.index);
  const active = activeCcMap(lp, team, parsed.months);
  return {
    leaderId: leader.id,
    name: leader.name,
    flpId: lp.id || null,
    flpName: lp.name,
    title: lp.titel,
    personal: active.get(null),
    global: globalCc(lp, team, parsed.months),
    members: team.map(({ p, key, sponsorKey, depth }) => ({
      key,
      sponsorKey,
      depth,
      flpId: p.id || null,
      name: p.name,
      title: p.titel,
      rank: rankFromTitle(p.titel),
      startDate: parseDate(p.sponsor_datum),
      cc: active.get(key),
    })),
  };
}

// ---------- Datenbank ----------

function firstMondayOf(monthKey) {
  const d = new Date(monthKey + '-01T00:00:00Z');
  while (d.getUTCDay() !== 1) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}
function mondayOf(dateStr) {
  const d = new Date(dateStr + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() || 7) - 1));
  return d.toISOString().slice(0, 10);
}
const nextMonthFirst = (monthKey) => {
  const [y, m] = monthKey.split('-').map(Number);
  return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
};
const chunks = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));

// Persönliche CC als Monatsstand in die Wochenzahlen (wie "persönliche CC nachtragen"):
// höhere Stände auf den FLP-Wert, der jüngste Eintrag des Monats bekommt den FLP-Wert.
// Gibt es im Monat noch keinen Eintrag, wird einer am ersten Montag angelegt, aber nie
// für die laufende Woche (sonst gälte die Wochenreflexion als erledigt).
async function writePersonal(leaderId, personal, today) {
  const thisMonday = mondayOf(today);
  for (const [k, v] of Object.entries(personal)) {
    const from = k + '-01', to = nextMonthFirst(k);
    if (from > today) continue;
    await pgrest('weekly_entries', {
      method: 'PATCH',
      query: `leader_id=eq.${leaderId}&week_start=gte.${from}&week_start=lt.${to}&cc_stand=gt.${v}`,
      body: { cc_stand: v },
    });
    const rows = (await pgrest('weekly_entries', {
      query: `leader_id=eq.${leaderId}&week_start=gte.${from}&week_start=lt.${to}&select=week_start&order=week_start.desc&limit=1`,
    })) || [];
    if (rows.length) {
      await pgrest('weekly_entries', { method: 'PATCH', query: `leader_id=eq.${leaderId}&week_start=eq.${rows[0].week_start}`, body: { cc_stand: v } });
    } else if (v > 0 && firstMondayOf(k) < thisMonday) {
      await pgrest('weekly_entries', { method: 'POST', body: [{ leader_id: leaderId, week_start: firstMondayOf(k), cc_stand: v }] });
    }
  }
}

async function writeActuals(leaderId, plan, now) {
  const body = Object.keys(plan.personal).map((k) => ({
    leader_id: leaderId, month: k + '-01', personal_cc: plan.personal[k], global_cc: plan.global[k], flp_synced_at: now, updated_at: now,
  }));
  await pgrest('monthly_actuals', { method: 'POST', query: 'on_conflict=leader_id,month', prefer: 'resolution=merge-duplicates', body });
}

// Team anlegen/aktualisieren. Bestehende Einträge: über flp_id, sonst über den Namen.
async function writeTeam(leaderId, plan, now) {
  const existing = (await pgrest('team_members', { query: `leader_id=eq.${leaderId}&select=id,name,flp_id` })) || [];
  const byFlp = new Map(existing.filter((m) => m.flp_id).map((m) => [String(m.flp_id), m]));
  const byName = new Map();
  for (const m of existing.filter((x) => !x.flp_id)) {
    const n = norm(m.name);
    byName.set(n, byName.has(n) ? null : m); // doppelte Namen nicht automatisch verknüpfen
  }
  const idByKey = new Map();
  let created = 0, updated = 0;
  // In Baumreihenfolge: die Sponsorin ist immer schon angelegt
  for (const mem of plan.members) {
    const match = (mem.flpId && byFlp.get(String(mem.flpId))) || byName.get(norm(mem.name)) || null;
    const row = {
      name: mem.name,
      rank: mem.rank,
      flp_title: mem.title || null,
      sponsor_id: mem.sponsorKey ? idByKey.get(mem.sponsorKey) || null : null,
      active: true,
      updated_at: now,
    };
    if (mem.flpId) row.flp_id = String(mem.flpId);
    if (mem.startDate) row.start_date = mem.startDate;
    if (match) {
      await pgrest('team_members', { method: 'PATCH', query: `id=eq.${match.id}`, body: row });
      idByKey.set(mem.key, match.id);
      if (byName.get(norm(mem.name)) === match) byName.delete(norm(mem.name));
      updated++;
    } else {
      const rows = await pgrest('team_members', { method: 'POST', prefer: 'return=representation', body: [{ leader_id: leaderId, source: 'flp', ...row }] });
      idByKey.set(mem.key, rows[0].id);
      created++;
    }
  }
  const ccRows = [];
  for (const mem of plan.members) {
    const id = idByKey.get(mem.key);
    for (const [k, v] of Object.entries(mem.cc)) ccRows.push({ member_id: id, month: k + '-01', cc: v, updated_at: now });
  }
  for (const part of chunks(ccRows, 500)) {
    await pgrest('team_member_cc', { method: 'POST', query: 'on_conflict=member_id,month', prefer: 'resolution=merge-duplicates', body: part });
  }
  return { created, updated };
}

// Hauptfunktion: nach jedem gespeicherten Export aufrufen
async function syncAll(parsed, exportId) {
  const today = viennaTodayStr();
  const now = new Date().toISOString();
  const leaders = (await pgrest('leaders', { query: 'select=*&order=sort_order.asc' })) || [];
  const report = { at: now, months: parsed.months, leaders: [] };
  for (const leader of leaders) {
    if (leader.role && leader.role !== 'leader') continue;
    const plan = planLeader(parsed, leader);
    if (plan.error) { report.leaders.push({ name: leader.name, ok: false, reason: plan.error }); continue; }
    try {
      if (!leader.flp_id && plan.flpId) await pgrest('leaders', { method: 'PATCH', query: `id=eq.${leader.id}`, body: { flp_id: String(plan.flpId) } });
      await writeActuals(leader.id, plan, now);
      await writePersonal(leader.id, plan.personal, today);
      const t = await writeTeam(leader.id, plan, now);
      const cur = parsed.months[0];
      report.leaders.push({
        name: leader.name, ok: true, flpName: plan.flpName, team: plan.members.length, ...t,
        personal: plan.personal[cur], global: plan.global[cur],
      });
    } catch (e) {
      console.error('flp-sync', leader.name, e.message, e.data || '');
      report.leaders.push({ name: leader.name, ok: false, reason: 'Fehler beim Speichern' });
    }
  }
  if (exportId) {
    try { await pgrest('flp_exports', { method: 'PATCH', query: `id=eq.${exportId}`, body: { sync_report: report } }); } catch (e) { /* Spalte fehlt noch */ }
  }
  return report;
}

// Kurztext für Telegram und Admin
function reportText(report) {
  const ok = report.leaders.filter((l) => l.ok);
  const bad = report.leaders.filter((l) => !l.ok);
  const lines = [`🔄 Dashboard aktualisiert: ${ok.length} Leaderinnen.`];
  for (const l of ok) lines.push(`• ${l.name}: ${l.personal} CC persönlich, ${l.global} CC global, ${l.team} im Team${l.created ? ` (${l.created} neu)` : ''}`);
  if (bad.length) lines.push('', `Nicht gefunden: ${bad.map((l) => `${l.name} (${l.reason})`).join(', ')}`);
  return lines.join('\n');
}

module.exports = { rankFromTitle, parseDate, findLeader, downline, globalCc, activeCcMap, planLeader, syncAll, reportText };
