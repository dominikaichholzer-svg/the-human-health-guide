// netlify/functions/leader-submit-week.js
//
// POST /.netlify/functions/leader-submit-week
// Body: {
//   "token": "...",
//   "week_start": "2026-10-05",   // Montag der aktuellen oder vorherigen ISO-Woche
//   "cc_stand": 12,
//   "geschaeftspraesentationen_versendet": 3,
//   "produkte_verschenkt": 5,
//   "naechstes_event_mitgebracht": 1,
//   "offline_events_eingeladen": 4,
//   "kontakte_gesamt": 20,
//   "nachgefasst": 6,
//   "reflexion_1..3": optional, nur noch für alte Einträge (siehe unten)
//   "gesundheit_supplemente": true, "gesundheit_sport": false, "gesundheit_ernaehrung": true
// }
//
// Löst das Token server-seitig zur leader_id auf (nie eine vom Client
// gesendete leader_id vertrauen), validiert week_start, und speichert den
// Eintrag per Upsert (ein Eintrag pro Leaderin pro Woche).

const { pgrest } = require('./_lib/supabase');
const { requireLeader } = require('./_lib/auth');
const { viennaTodayStr } = require('./_lib/ranks');

function mondayOf(dateStr) {
  const d = new Date(dateStr + 'T00:00:00Z');
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() - (day - 1));
  return d.toISOString().slice(0, 10);
}

exports.handler = async function (event) {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed' };
  }

  let payload;
  try {
    payload = JSON.parse(event.body);
  } catch (e) {
    return { statusCode: 400, body: JSON.stringify({ error: 'Ungültiger Request-Body' }) };
  }

  const { token, week_start } = payload;
  if (!week_start || isNaN(Date.parse(week_start))) {
    return { statusCode: 400, body: JSON.stringify({ error: 'week_start fehlt oder ungültig' }) };
  }

  // week_start muss die aktuelle oder vorherige Montags-Woche sein, kein
  // beliebiges Datum (Schutz vor versehentlicher Datenverfälschung)
  const today = viennaTodayStr();
  const thisMonday = mondayOf(today);
  const lastMonday = (() => {
    const d = new Date(thisMonday + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() - 7);
    return d.toISOString().slice(0, 10);
  })();
  if (week_start !== thisMonday && week_start !== lastMonday) {
    return { statusCode: 400, body: JSON.stringify({ error: 'week_start muss die aktuelle oder vorherige Woche sein' }) };
  }

  try {
    const auth = await requireLeader(event, payload);
    if (!auth.ok) return auth.response;
    const leaders = [auth.leader];
    const leaderId = leaders[0].id;

    const numOrNull = (v) => (v === '' || v === undefined || v === null ? null : Number(v));
    // CC mit bis zu 3 Nachkommastellen (Komma wird als Dezimalzeichen akzeptiert)
    const ccOrNull = (v) => {
      if (v === '' || v === undefined || v === null) return null;
      const n = Number(String(v).replace(',', '.'));
      return Number.isFinite(n) ? Math.round(n * 1000) / 1000 : null;
    };

    const row = {
      leader_id: leaderId,
      week_start,
      cc_stand: ccOrNull(payload.cc_stand),
      team_cc_stand: ccOrNull(payload.team_cc_stand),
      geschaeftspraesentationen_versendet: numOrNull(payload.geschaeftspraesentationen_versendet),
      produkte_verschenkt: numOrNull(payload.produkte_verschenkt),
      naechstes_event_mitgebracht: numOrNull(payload.naechstes_event_mitgebracht),
      offline_events_eingeladen: numOrNull(payload.offline_events_eingeladen),
      kontakte_gesamt: numOrNull(payload.kontakte_gesamt),
      nachgefasst: numOrNull(payload.nachgefasst),
      gesundheit_supplemente: payload.gesundheit_supplemente === true,
      gesundheit_sport: payload.gesundheit_sport === true,
      gesundheit_ernaehrung: payload.gesundheit_ernaehrung === true,
      call_montag: payload.call_montag === true,
      call_dienstag: payload.call_dienstag === true,
    };

    // Seit Nov 2026 ersetzt das JARVIS-Wochen-Coaching die schriftliche
    // Wochenreflexion. Alte Antworten bleiben erhalten: nur speichern, wenn mitgeschickt.
    ['reflexion_1', 'reflexion_2', 'reflexion_3'].forEach((k) => {
      if (payload[k] !== undefined) row[k] = payload[k] || null;
    });

    const save = (body) =>
      pgrest('weekly_entries', {
        method: 'POST',
        query: 'on_conflict=leader_id,week_start',
        prefer: 'resolution=merge-duplicates,return=representation',
        body: [body],
      });

    // Solange neuere Spalten in Supabase noch nicht angelegt sind (PostgREST-Fehler
    // PGRST204), schrittweise ohne sie speichern statt den ganzen Eintrag zu verlieren:
    // erst ohne Call-Häkchen (supabase/rankings.sql), dann zusätzlich ohne
    // Gesundheit und Nachgefasst.
    const missingColumn = (err) => err.data && err.data.code === 'PGRST204';
    const { team_cc_stand, ...withoutTeamCc } = row;
    const { call_montag, call_dienstag, ...withoutCalls } = withoutTeamCc;
    const { gesundheit_supplemente, gesundheit_sport, gesundheit_ernaehrung, nachgefasst, ...basic } = withoutCalls;
    let teamCcSaved = true;
    try {
      await save(row);
    } catch (err0) {
      if (!missingColumn(err0)) throw err0;
      // Spalte team_cc_stand fehlt noch (supabase/team-cc-stand.sql)
      teamCcSaved = team_cc_stand == null;
      try {
        await save(withoutTeamCc);
      } catch (err) {
      if (!missingColumn(err)) throw err;
      try {
        await save(withoutCalls);
      } catch (err2) {
        if (!missingColumn(err2)) throw err2;
        await save(basic);
      }
      }
    }

    return { statusCode: 200, body: JSON.stringify({ success: true, teamCcSaved }) };
  } catch (err) {
    return { statusCode: 500, body: JSON.stringify({ error: 'Serverfehler', detail: err.message }) };
  }
};
