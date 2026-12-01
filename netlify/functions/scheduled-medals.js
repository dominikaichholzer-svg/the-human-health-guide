// netlify/functions/scheduled-medals.js
//
// Am 1. jedes Monats (Wiener Datum): Medaillen für den Vormonat vergeben.
// Läuft täglich, arbeitet nur am 1. und nur, wenn der Monat noch nicht vergeben ist.

const { viennaTodayStr } = require('./_lib/ranks');
const { awardMonth, prevMonthKey } = require('./_lib/medals');

exports.handler = async function () {
  const today = viennaTodayStr();
  if (Number(today.slice(8, 10)) !== 1) return { statusCode: 200, body: 'not today' };
  try {
    const r = await awardMonth(prevMonthKey(today));
    return { statusCode: 200, body: JSON.stringify({ month: r.month, count: r.count, skipped: !!r.skipped }) };
  } catch (err) {
    console.error('scheduled-medals', err.message, err.data || '');
    return { statusCode: 500, body: 'error' };
  }
};
