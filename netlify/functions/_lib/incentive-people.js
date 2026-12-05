// netlify/functions/_lib/incentive-people.js
//
// Mini-Dashboard für Partnerinnen aus den Teams der Leaderinnen, die auf das
// Athen Incentive und das Business Start Incentive arbeiten (/stand/<slug>).
// Die Zahlen kommen aus Dominiks täglichem FLP360-Export (flp_exports).
//
// Neue Person: Eintrag hier ergänzen. Der Slug hat einen zufälligen Anhang,
// damit niemand die Seite einer anderen Person erraten kann.
//   name   : Name wie in FLP360 (alle Wörter müssen im Export vorkommen)
//   flp_id : FBO-ID, falls der Name nicht eindeutig ist (geht vor dem Namen)
//   incentives : welche Incentives die Seite zeigt ('athen', 'business_start')

const PEOPLE = {
  'ramona-0e5651': { name: 'Ramona Klotz', flp_id: null, incentives: ['athen', 'business_start'] },
};

module.exports = { PEOPLE };
