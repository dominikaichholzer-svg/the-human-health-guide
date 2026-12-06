// netlify/functions/challenge-feedback.js
//
// Feedback von der Teilnehmerseite der C9 Neujahrs-Challenge (challenge.html, /challenge/<kurzname>).
// POST { p, day, mood (1-5), help, hard, weiter, name? } -> { ok: true }
// Schickt Dominik eine E-Mail (wie die Neujahrs-Umfrage, über Resend). Es wird nichts gespeichert.

const { pgrest } = require('./_lib/supabase');

const SLUG = /^[a-z0-9-]{2,40}$/;
const WEITER = ['Mit F15', 'Mit Vital5', 'Ich mach erst mal selbst weiter', 'Weiß ich noch nicht'];
const MOOD = ['', '😣 1', '😕 2', '🙂 3', '😊 4', '🤩 5'];
const json = (status, obj) => ({ statusCode: status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(obj) });
const clean = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').trim().slice(0, n);
const esc = (t) => String(t || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/\n/g, '<br>');

exports.handler = async function (event) {
  if (event.httpMethod !== 'POST') return json(405, { error: 'method' });
  let b;
  try { b = JSON.parse(event.body || '{}'); } catch (e) { return json(400, { error: 'json' }); }
  const mood = Number.isInteger(b.mood) || /^[1-5]$/.test(String(b.mood)) ? Math.min(5, Math.max(1, Number(b.mood))) : 0;
  const help = clean(b.help, 800);
  const hard = clean(b.hard, 800);
  const weiter = WEITER.includes(b.weiter) ? b.weiter : '';
  const name = clean(b.name, 60);
  const day = Number.isFinite(+b.day) ? Math.round(+b.day) : null;
  if (!mood && !help && !hard && !weiter) return json(400, { error: 'leer' });

  let partner = '';
  const slug = String(b.p || '').toLowerCase();
  if (SLUG.test(slug)) {
    try {
      const rows = await pgrest('c9_partners', { query: `slug=eq.${slug}&select=name` });
      partner = rows && rows[0] ? rows[0].name : '';
    } catch (e) { /* ohne Partnername weiter */ }
  }

  const key = process.env.RESEND_API_KEY;
  const to = process.env.NOTIFY_EMAIL_DOMINIK || process.env.NOTIFY_EMAIL || 'dominikaichholzer@gmail.com';
  if (!key) return json(500, { error: 'mail' });
  const dayTxt = day >= 1 && day <= 9 ? `Tag ${day}` : (day > 9 ? 'nach der Challenge' : 'vor dem Start');
  const html = `<p>Neues Feedback zur C9 Neujahrs-Challenge${name ? ` von <b>${esc(name)}</b>` : ''}${partner ? ` (über ${esc(partner)})` : ''}, ${dayTxt}.</p>
<p><b>1. Wie geht's dir?</b> ${mood ? MOOD[mood] : '–'}<br>
<b>2. Am meisten geholfen:</b> ${esc(help) || '–'}<br>
<b>3. Am schwierigsten:</b> ${esc(hard) || '–'}<br>
<b>4. Weitermachen:</b> ${esc(weiter) || '–'}</p>`;
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({ from: 'C9 Challenge <onboarding@resend.dev>', to: [to], subject: `💬 Challenge-Feedback${name ? ': ' + name : ''}${partner ? ' (' + partner + ')' : ''}`, html }),
    });
    if (!r.ok) return json(502, { error: 'mail' });
  } catch (e) { return json(502, { error: 'mail' }); }
  return json(200, { ok: true });
};
