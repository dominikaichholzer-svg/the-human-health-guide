// netlify/functions/admin-lp-stats.js
//
// GET ?days=N (optional, 0 = alles) -> Auswertung der Landingpage Kathrin & Dominik (nur Admin).
// Liest die anonymen Ereignisse aus ms_test_answers (source 'lp:*'), seitenweise in 1000er-Schritten.

const { pgrest } = require('./_lib/supabase');
const { requireAdmin, json } = require('./_lib/auth');

const SECTIONS = ['hero', 'videos', 'wir', 'galerie', 'firma', 'community', 'kontakt'];

exports.handler = async function (event) {
  if (event.httpMethod !== 'GET') return json(405, { error: 'Method Not Allowed' });
  const adminCheck = await requireAdmin(event, null);
  if (!adminCheck.ok) return adminCheck.response;
  const days = Math.max(0, Math.min(365, parseInt((event.queryStringParameters || {}).days || '0', 10) || 0));
  try {
    let filter = 'source=like.lp:*';
    if (days) filter += '&created_at=gte.' + new Date(Date.now() - days * 86400000).toISOString();
    const visits = new Map(); // sid -> { via, sections:Set, created_at }
    const dwell = {}; const dwellN = {}; let totalTime = 0, totalTimeN = 0;
    const plays = {}; const watch = {}; // v -> Map(sid -> {sec, dur})
    const imgs = {}; const imgVisitors = new Set();
    const wa = {}; const waVisitors = new Set();
    let offset = 0;
    for (;;) {
      const rows = (await pgrest('ms_test_answers', { query: `select=answers,source,created_at&${filter}&order=id.asc&limit=1000&offset=${offset}` })) || [];
      for (const r of rows) {
        const a = r.answers || {}; const e = r.source.slice(3); const sid = a.sid;
        if (!sid) continue;
        if (!visits.has(sid)) visits.set(sid, { via: null, sections: new Set(), at: r.created_at });
        const v = visits.get(sid);
        if (e === 'visit') { v.via = a.via; v.at = r.created_at; v.sections.add('hero'); }
        else if (e === 'sec') v.sections.add(a.s);
        else if (e === 'dwell') { if (!v.dwell || (a.total || 0) >= (v.dwell.total || 0)) v.dwell = a; }
        else if (e === 'play') { plays[a.v] = plays[a.v] || new Set(); plays[a.v].add(sid); }
        else if (e === 'watch') {
          watch[a.v] = watch[a.v] || new Map();
          const prev = watch[a.v].get(sid);
          if (!prev || a.sec > prev.sec) watch[a.v].set(sid, { sec: a.sec, dur: a.dur || (prev && prev.dur) || 0 });
        }
        else if (e === 'img') { imgs[a.f] = (imgs[a.f] || 0) + 1; imgVisitors.add(sid); }
        else if (e === 'wa') { wa[a.w] = (wa[a.w] || 0) + 1; waVisitors.add(sid); }
      }
      if (rows.length < 1000) break;
      offset += 1000;
    }
    const realVisits = [...visits.values()].filter((v) => v.via);
    for (const v of realVisits) {
      if (!v.dwell) continue;
      for (const [s, n] of Object.entries(v.dwell.t || {})) { dwell[s] = (dwell[s] || 0) + n; dwellN[s] = (dwellN[s] || 0) + 1; }
      if (v.dwell.total) { totalTime += v.dwell.total; totalTimeN++; }
    }
    const n = realVisits.length;
    const since7 = Date.now() - 7 * 86400000;
    const reached = {}; const lastStop = {};
    for (const s of SECTIONS) reached[s] = 0;
    for (const v of realVisits) {
      let last = 'hero';
      for (const s of SECTIONS) if (v.sections.has(s)) { reached[s]++; last = s; }
      lastStop[last] = (lastStop[last] || 0) + 1;
    }
    const videos = {};
    for (const key of new Set([...Object.keys(plays), ...Object.keys(watch)])) {
      const list = [...(watch[key] || new Map()).values()];
      const secs = list.map((x) => x.sec).sort((a, b) => a - b);
      const dur = Math.max(0, ...list.map((x) => x.dur || 0));
      videos[key] = {
        plays: plays[key] ? plays[key].size : list.length,
        avgSec: secs.length ? Math.round(secs.reduce((a, b) => a + b, 0) / secs.length) : 0,
        medianSec: secs.length ? secs[Math.floor(secs.length / 2)] : 0,
        dur,
        half: dur ? list.filter((x) => x.sec >= dur / 2).length : 0,
        full: dur ? list.filter((x) => x.sec >= dur * 0.9).length : 0,
      };
    }
    const avgDwell = {};
    for (const s of SECTIONS) avgDwell[s] = dwellN[s] ? Math.round(dwell[s] / dwellN[s]) : 0;
    return json(200, {
      days,
      visits: n,
      visits7: realVisits.filter((v) => Date.parse(v.at) >= since7).length,
      viaCouple: realVisits.filter((v) => v.via === 'couple-mission').length,
      avgTime: totalTimeN ? Math.round(totalTime / totalTimeN) : 0,
      sections: SECTIONS, reached, lastStop, avgDwell,
      videos, imgs, imgVisitors: imgVisitors.size, wa, waVisitors: waVisitors.size,
    });
  } catch (err) {
    return json(200, { missing: true });
  }
};
