// netlify/functions/_lib/incentive-people.js
//
// Mini-Dashboard für Partnerinnen aus den Teams der Leaderinnen, die auf das
// Athen Incentive und das Business Start Incentive arbeiten (/stand/<slug>).
// Die Zahlen kommen aus Dominiks täglichem FLP360-Export (flp_exports).
//
// Neue Person: Eintrag hier ergänzen. Die Seite zeigt erst nach Eingabe des
// persönlichen Zugangscodes etwas an. Hier steht nur der SHA-256 des Codes
// (Code: 12 zufällige Zeichen, z. B. K7QD-X9PM-3RTW; Dominik gibt ihn weiter).
//   name   : Name wie in FLP360 (alle Wörter müssen im Export vorkommen)
//   flp_id : FBO-ID, falls der Name nicht eindeutig ist (geht vor dem Namen)
//   code_sha256 : SHA-256 (hex) des Zugangscodes in Großbuchstaben mit Bindestrichen
//   incentives : welche Incentives die Seite zeigt ('athen', 'business_start')

const PEOPLE = {
  'ramona-0e5651': { name: 'Ramona Klotz', flp_id: null, code_sha256: '60737786a1d5f5728f467ed84ad0b44fc10eb6e0c4b36db29e57fc144d5dfada', incentives: ['athen', 'business_start'] },
};

module.exports = { PEOPLE };
