// medal-badges.js
//
// Monats-Medaillen für Platz 1, 2, 3 in den vier Rankings:
// Platin (1), Gold (2), Silber (3). Medaille mit Band, Metallglanz,
// Ranking-Motiv in der Mitte und Platzzahl auf dem Band-Knoten.
//   MEDAL_BADGE('personal_cc', 1, 96)  -> SVG-Text
// Ranking-Schlüssel entsprechen netlify/functions/admin-rankings.js.

(function () {
  const METAL = {
    1: { name: 'Platin', hi: '#FFFFFF', mid: '#CFE3F5', lo: '#4D6C8F', rim: '#EEF7FF', ink: '#2C4560', sparkle: true },
    2: { name: 'Gold',   hi: '#FFF1C2', mid: '#E2B44C', lo: '#8A5F16', rim: '#F7D987', ink: '#5C3E0B' },
    3: { name: 'Silber', hi: '#EDEDED', mid: '#A9A9A9', lo: '#555555', rim: '#CFCFCF', ink: '#3A3A3A' },
  };

  // Band-Farben je Ranking
  const RIBBON = {
    personal_cc:  ['#1F7A55', '#0F3D2B'],
    calls:        ['#2F5FA8', '#152B52'],
    eigen_cc:     ['#B23A48', '#561A22'],
    four_cc:      ['#7A4BB5', '#36205A'],
  };

  // Motive im Bereich um die Mitte (60/78), Radius ~20
  const ICONS = {
    personal_cc: // Diamant
      '<path d="M48 70 L54 63 L66 63 L72 70 L60 92 Z" fill="url(#MI)"/>' +
      '<path d="M48 70 L72 70 M54 63 L57 70 L60 92 L63 70 L66 63" fill="none" stroke="url(#ME)" stroke-width="1.3" stroke-linejoin="round" opacity="0.75"/>',
    calls: // Headset
      '<path d="M44 82 C44 68 51 61 60 61 C69 61 76 68 76 82" fill="none" stroke="url(#MI)" stroke-width="4" stroke-linecap="round"/>' +
      '<rect x="40" y="78" width="9" height="13" rx="3" fill="url(#MI)"/>' +
      '<rect x="71" y="78" width="9" height="13" rx="3" fill="url(#MI)"/>' +
      '<path d="M75 90 C74 95 69 96 64 96" fill="none" stroke="url(#MI)" stroke-width="2.4" stroke-linecap="round"/>',
    eigen_cc: // Aloe-Blatt im Tropfen
      '<path d="M60 60 C67 70 73 77 73 84 C73 91 67 96 60 96 C53 96 47 91 47 84 C47 77 53 70 60 60 Z" fill="url(#MI)"/>' +
      '<path d="M60 93 C58 86 58 79 61 71 M60 86 C64 84 66 81 67 78 M60 81 C56 79 54 77 53 74" fill="none" stroke="url(#ME)" stroke-width="1.6" stroke-linecap="round" opacity="0.8"/>',
    four_cc: // vier Personen / Krone
      '<path d="M44 74 L50 82 L60 66 L70 82 L76 74 L73 92 L47 92 Z" fill="url(#MI)"/>' +
      '<circle cx="44" cy="72" r="3" fill="url(#MI)"/><circle cx="60" cy="63" r="3.4" fill="url(#MI)"/><circle cx="76" cy="72" r="3" fill="url(#MI)"/>' +
      '<path d="M50 87 L70 87" stroke="url(#ME)" stroke-width="1.5" opacity="0.7"/>',
  };

  let seq = 0;
  function MEDAL_BADGE(key, place, size, opts) {
    const m = METAL[place] || METAL[3];
    const r = RIBBON[key] || RIBBON.personal_cc;
    const id = 'md' + (++seq);
    const dim = opts && opts.dim;
    const icon = (ICONS[key] || ICONS.personal_cc).replace(/url\(#MI\)/g, `url(#${id}i)`).replace(/url\(#ME\)/g, `url(#${id}e)`);
    const h = Math.round(size * 1.12);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${h}" viewBox="0 0 120 134" role="img" aria-label="${m.name}-Medaille Platz ${place}"${dim ? ' style="opacity:.35;filter:grayscale(1)"' : ''}>
<defs>
  <radialGradient id="${id}m" cx="38%" cy="30%" r="75%"><stop offset="0" stop-color="${m.hi}"/><stop offset="0.45" stop-color="${m.mid}"/><stop offset="1" stop-color="${m.lo}"/></radialGradient>
  <linearGradient id="${id}r" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${m.hi}"/><stop offset="0.5" stop-color="${m.rim}"/><stop offset="1" stop-color="${m.lo}"/></linearGradient>
  <linearGradient id="${id}i" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${m.ink}" stop-opacity="0.95"/><stop offset="1" stop-color="${m.ink}"/></linearGradient>
  <linearGradient id="${id}e" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${m.hi}"/><stop offset="1" stop-color="${m.rim}"/></linearGradient>
  <linearGradient id="${id}b" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${r[1]}"/><stop offset="0.5" stop-color="${r[0]}"/><stop offset="1" stop-color="${r[1]}"/></linearGradient>
</defs>
<path d="M34 0 L56 0 L66 46 L46 50 Z" fill="url(#${id}b)"/>
<path d="M86 0 L64 0 L54 46 L74 50 Z" fill="url(#${id}b)"/>
<path d="M40 0 L44 0 L57 46 L53 47 Z M80 0 L76 0 L63 46 L67 47 Z" fill="${m.rim}" opacity="0.55"/>
<ellipse cx="60" cy="122" rx="30" ry="5" fill="#000" opacity="0.28"/>
<circle cx="60" cy="80" r="40" fill="url(#${id}r)"/>
<circle cx="60" cy="80" r="34" fill="url(#${id}m)"/>
<circle cx="60" cy="80" r="30.5" fill="none" stroke="${m.lo}" stroke-opacity="0.35" stroke-width="1.2" stroke-dasharray="2 3"/>
${icon}
<path d="M33 64 C40 50 54 44 68 46" fill="none" stroke="#fff" stroke-opacity="0.55" stroke-width="3" stroke-linecap="round"/>
<circle cx="60" cy="42" r="11" fill="url(#${id}r)"/>
${m.sparkle ? `<g fill="#fff"><path d="M97 52 l2 6 6 2 -6 2 -2 6 -2 -6 -6 -2 6 -2z" opacity="0.95"/><path d="M22 92 l1.4 4 4 1.4 -4 1.4 -1.4 4 -1.4 -4 -4 -1.4 4 -1.4z" opacity="0.85"/><path d="M90 104 l1 3 3 1 -3 1 -1 3 -1 -3 -3 -1 3 -1z" opacity="0.8"/></g><circle cx="60" cy="80" r="40" fill="none" stroke="#BFE3FF" stroke-opacity="0.55" stroke-width="1.5"/>` : ''}
<text x="60" y="47" text-anchor="middle" font-family="Georgia, serif" font-weight="700" font-size="14" fill="${m.ink}">${place}</text>
</svg>`;
  }

  MEDAL_BADGE.metal = (place) => (METAL[place] || METAL[3]).name;
  window.MEDAL_BADGE = MEDAL_BADGE;
})();
