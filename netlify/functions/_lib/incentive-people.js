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
//   manual : von Dominik bestätigte Werte je Incentive, gehen vor der Automatik,
//            z. B. { athen: { new_as: 3 }, business_start: { new_as: 3 } }
//   incentives : welche Incentives die Seite zeigt ('athen', 'business_start')

const PEOPLE = {
  'ramona-0e5651': { name: 'Ramona Klotz', flp_id: null, code_sha256: '60737786a1d5f5728f467ed84ad0b44fc10eb6e0c4b36db29e57fc144d5dfada', incentives: ['athen', 'business_start'],
    manual: { athen: { new_as: 3 }, business_start: { new_as: 3 } } }, // 06.12.2026 laut Dominik: 3 AS erreicht
  'alicia-ece5e8': { name: 'Alicia Bretschneider', flp_id: null, code_sha256: '8853d5c62b5f123f2ef22d6873b11c88da54329a0f98d9f7226c1f8281d97927', incentives: ['athen', 'business_start'] },
  'johanna-18176c': { name: 'Johanna Hillinger', flp_id: null, code_sha256: '4ef37b034c36cee4082af02330b9456df2021eeeca1384e6f6966570b42ea56e', incentives: ['athen', 'business_start'] },
  'boris-d5c23d': { name: 'Boris Jantyik-Schenker', flp_id: null, code_sha256: 'd3c74a1ef96b76abd744b7ea3af95d32ac5a17762e0b981db7c89034d54c7a2b', incentives: ['athen', 'business_start'] },
  'bianca-94408e': { name: 'Bianca Jankin', flp_id: null, code_sha256: 'f698156b089452a148f6a5c2c078f12a15daac2e0968db1a5eaa76a86f273777', incentives: ['athen', 'business_start'] },
};

module.exports = { PEOPLE };
