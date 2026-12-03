// netlify/functions/_lib/flp-download.js
//
// Holt den FLP360-Downline-Export über den Link aus der Mail
// "Dein FLP360-Bericht ist bereit" (clicks.foreverliving.com, funktioniert
// ohne FLP360-Login). Wird vom Admin-Dashboard benutzt: Link einfügen,
// "Link importieren".

const MAX_BYTES = 4 * 1024 * 1024;
// Nur Links von Forever (Klick-Tracking) und deren Datei-Ablage
const ALLOWED_HOST = /(^|\.)foreverliving\.com$|\.amazonaws\.com$|\.cloudfront\.net$|\.blob\.core\.windows\.net$/i;

// Weiterleitungen selbst folgen, damit jede Station auf der erlaubten Liste steht
async function download(url) {
  let current = url;
  for (let hop = 0; hop < 6; hop++) {
    const u = new URL(current);
    if (u.protocol !== 'https:' || !ALLOWED_HOST.test(u.hostname)) throw new Error(`Link zeigt auf ${u.hostname}, das ist kein FLP360-Download.`);
    const res = await fetch(current, { redirect: 'manual' });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      current = new URL(res.headers.get('location'), current).toString();
      continue;
    }
    if (!res.ok) throw new Error(`Download fehlgeschlagen (${res.status}). Der Link ist vielleicht abgelaufen.`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_BYTES) throw new Error('Die Datei ist zu groß.');
    const name = (res.headers.get('content-disposition') || '').match(/filename\*?=(?:UTF-8'')?"?([^";]+)/i);
    return { buffer: buf, name: name ? decodeURIComponent(name[1]) : 'flp360-auto.xlsx' };
  }
  throw new Error('Zu viele Weiterleitungen.');
}

module.exports = { download, ALLOWED_HOST };
