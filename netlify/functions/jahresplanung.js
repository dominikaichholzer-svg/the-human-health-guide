// netlify/functions/jahresplanung.js
//
// Jahresplanung 2027 für Dominik und Chris (Seite /jahresplanung).
// Zugang: Dominik über seinen Admin-Login (Cookie eagle_admin),
// Chris über ein eigenes Konto in jp_users (Cookie jp_session).
//
// GET                                         -> { me, items, users? }   (users nur für Dominik)
// POST { action:'login', username, password } -> Chris meldet sich an
// POST { action:'setup', token, password }    -> Chris setzt sein Passwort über den Einrichtungslink
// POST { action:'logout' }
// POST { action:'save', item }                -> anlegen (ohne id) oder ändern (mit id)
// POST { action:'delete', id }
// POST { action:'invite', username }          -> nur Dominik: neuer Einrichtungslink (14 Tage gültig)
// Tabellen: supabase/jahresplanung.sql

const { pgrest } = require('./_lib/supabase');
const {
  json, sha256, randomToken, readCookie, hashPassword, verifyPassword, passwordProblem,
  isLocked, recordFail, recordAttempt, requireAdmin,
} = require('./_lib/auth');

const COOKIE = 'jp_session';
const SESSION_DAYS = 180;
const SETUP_DAYS = 14;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TYPES = ['task', 'milestone', 'idea'];
const AREAS = ['Gruppen', 'Incentives', 'Events', 'Promo', 'C9', 'Kathrin', 'Sonstiges'];
const PRIOS = ['hoch', 'mittel', 'niedrig'];
const STATUS = ['offen', 'in_arbeit', 'erledigt'];
const OWNERS = ['Dominik', 'Chris', 'Beide'];

const clean = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').trim().slice(0, n);

function cookie(value, maxAgeSec) {
  return `${COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAgeSec}`;
}

async function createSession(userId) {
  const raw = randomToken(32);
  await pgrest('jp_sessions', {
    method: 'POST',
    body: [{ user_id: userId, token_hash: sha256(raw), expires_at: new Date(Date.now() + SESSION_DAYS * 86400000).toISOString() }],
  });
  return raw;
}

async function userFromSession(event) {
  const raw = readCookie(event, COOKIE);
  if (!raw || !/^[0-9a-f]{64}$/.test(raw)) return null;
  const rows = await pgrest('jp_sessions', {
    query: `token_hash=eq.${sha256(raw)}&revoked_at=is.null&select=expires_at,jp_users(id,name,active)`,
  });
  const s = rows && rows[0];
  if (!s || !s.jp_users || !s.jp_users.active || new Date(s.expires_at).getTime() < Date.now()) return null;
  return { id: s.jp_users.id, name: s.jp_users.name, raw };
}

// { name, admin } oder null
async function whoAmI(event) {
  const admin = await requireAdmin(event, null);
  if (admin.ok) return { name: 'Dominik', admin: true };
  const u = await userFromSession(event);
  if (u) return { name: u.name, admin: false, sessionRaw: u.raw };
  return null;
}

function validItem(it) {
  if (!it || typeof it !== 'object') return { error: 'Eintrag fehlt' };
  const type = TYPES.includes(it.type) ? it.type : null;
  if (!type) return { error: 'Unbekannte Art' };
  const title = clean(it.title, 200);
  if (!title) return { error: 'Titel fehlt' };
  const date = (d) => (d && DATE.test(d) && !isNaN(Date.parse(d)) ? d : null);
  const out = {
    type,
    title,
    detail: clean(it.detail, 2000) || null,
    area: AREAS.includes(it.area) ? it.area : 'Sonstiges',
    start_date: date(it.start_date),
    end_date: date(it.end_date),
    prio: PRIOS.includes(it.prio) ? it.prio : null,
    status: STATUS.includes(it.status) ? it.status : 'offen',
    owner: OWNERS.includes(it.owner) ? it.owner : null,
    highlight: !!it.highlight,
  };
  if (type === 'milestone' && out.start_date && !out.end_date) out.end_date = out.start_date;
  if (type === 'milestone' && out.start_date && out.end_date && out.end_date < out.start_date) {
    return { error: 'Das Ende liegt vor dem Beginn' };
  }
  return { item: out };
}

exports.handler = async function (event) {
  let payload = {};
  if (event.httpMethod === 'POST') {
    try { payload = JSON.parse(event.body || '{}'); } catch (e) { return json(400, { error: 'Ungültiges JSON' }); }
  } else if (event.httpMethod !== 'GET') {
    return json(405, { error: 'Method Not Allowed' });
  }

  try {
    const action = event.httpMethod === 'GET' ? 'get' : payload.action;

    // ---------- ohne Anmeldung ----------
    if (action === 'login') {
      const username = clean(payload.username, 60).toLowerCase();
      const password = String(payload.password || '');
      if (await isLocked(event, 'jp:' + username)) return json(429, { error: 'Zu viele Versuche. Bitte in 15 Minuten nochmal.' });
      const rows = username ? await pgrest('jp_users', { query: `username=eq.${encodeURIComponent(username)}&active=eq.true&select=id,name,password_hash` }) : [];
      const u = rows && rows[0];
      if (!u || !u.password_hash || !(await verifyPassword(password, u.password_hash))) {
        await recordFail(event, 'jp:' + username);
        return json(401, { error: 'Benutzername oder Passwort stimmt nicht.' });
      }
      await recordAttempt('user:jp:' + username, true);
      const raw = await createSession(u.id);
      return json(200, { ok: true }, { 'Set-Cookie': cookie(raw, SESSION_DAYS * 86400) });
    }

    if (action === 'setup') {
      const token = String(payload.token || '');
      if (!/^[0-9a-f]{64}$/.test(token)) return json(400, { error: 'Der Link ist ungültig.' });
      const problem = passwordProblem(String(payload.password || ''));
      if (problem) return json(400, { error: problem });
      const rows = await pgrest('jp_users', { query: `setup_token_hash=eq.${sha256(token)}&active=eq.true&select=id,setup_expires_at` });
      const u = rows && rows[0];
      if (!u || !u.setup_expires_at || new Date(u.setup_expires_at).getTime() < Date.now()) {
        return json(400, { error: 'Der Link ist abgelaufen. Bitte Dominik um einen neuen.' });
      }
      await pgrest('jp_users', {
        method: 'PATCH',
        query: `id=eq.${u.id}`,
        body: { password_hash: await hashPassword(String(payload.password)), setup_token_hash: null, setup_expires_at: null },
      });
      // alte Sitzungen beenden, falls das Passwort neu gesetzt wurde
      await pgrest('jp_sessions', { method: 'PATCH', query: `user_id=eq.${u.id}&revoked_at=is.null`, body: { revoked_at: new Date().toISOString() } });
      const raw = await createSession(u.id);
      return json(200, { ok: true }, { 'Set-Cookie': cookie(raw, SESSION_DAYS * 86400) });
    }

    // ---------- ab hier nur angemeldet ----------
    const me = await whoAmI(event);

    if (action === 'logout') {
      if (me && me.sessionRaw) {
        await pgrest('jp_sessions', { method: 'PATCH', query: `token_hash=eq.${sha256(me.sessionRaw)}`, body: { revoked_at: new Date().toISOString() } });
      }
      return json(200, { ok: true }, { 'Set-Cookie': cookie('', 0) });
    }

    if (!me) return json(401, { error: 'Bitte anmelden', login: true });

    if (action === 'get') {
      const items = await pgrest('jp_items', { query: 'select=*&order=end_date.asc.nullslast,start_date.asc.nullslast,created_at.asc' });
      const out = { me: { name: me.name, admin: me.admin }, items: items || [] };
      if (me.admin) {
        const users = await pgrest('jp_users', { query: 'select=name,username,password_hash,setup_expires_at,active&order=created_at.asc' });
        out.users = (users || []).map((u) => ({
          name: u.name, username: u.username, active: u.active,
          eingerichtet: !!u.password_hash,
          link_offen: !!(u.setup_expires_at && new Date(u.setup_expires_at).getTime() > Date.now()),
        }));
      }
      return json(200, out);
    }

    if (action === 'save') {
      const v = validItem(payload.item);
      if (v.error) return json(400, { error: v.error });
      const row = { ...v.item, updated_by: me.name, updated_at: new Date().toISOString() };
      const id = payload.item && payload.item.id;
      if (id) {
        if (!UUID.test(id)) return json(400, { error: 'Ungültige ID' });
        const res = await pgrest('jp_items', { method: 'PATCH', query: `id=eq.${id}`, body: row, prefer: 'return=representation' });
        if (!res || !res[0]) return json(404, { error: 'Eintrag nicht gefunden' });
        return json(200, { item: res[0] });
      }
      const res = await pgrest('jp_items', { method: 'POST', body: [{ ...row, created_by: me.name }], prefer: 'return=representation' });
      return json(200, { item: res && res[0] });
    }

    if (action === 'delete') {
      const id = payload.id;
      if (!UUID.test(String(id || ''))) return json(400, { error: 'Ungültige ID' });
      await pgrest('jp_items', { method: 'DELETE', query: `id=eq.${id}` });
      return json(200, { ok: true });
    }

    if (action === 'invite') {
      if (!me.admin) return json(403, { error: 'Nur Dominik kann Zugänge vergeben' });
      const username = clean(payload.username || 'chris', 60).toLowerCase();
      const raw = randomToken(32);
      const res = await pgrest('jp_users', {
        method: 'PATCH',
        query: `username=eq.${encodeURIComponent(username)}`,
        body: { setup_token_hash: sha256(raw), setup_expires_at: new Date(Date.now() + SETUP_DAYS * 86400000).toISOString(), active: true },
        prefer: 'return=representation',
      });
      if (!res || !res[0]) return json(404, { error: 'Zugang nicht gefunden' });
      return json(200, { link: `/jahresplanung?setup=${raw}`, username, gueltig_tage: SETUP_DAYS });
    }

    return json(400, { error: 'Unbekannte Aktion' });
  } catch (e) {
    const missing = /jp_(items|users|sessions)/.test(String(e && e.message));
    return json(500, { error: missing ? 'Datenbank noch nicht eingerichtet (supabase/jahresplanung.sql ausführen)' : 'Serverfehler' });
  }
};
