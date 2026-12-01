// ms-test-questions.js
//
// Anonymer Mini-Test für die More-Success-Infoseite (feiertags-tief.html).
// Die Auswertung sieht nur die Person selbst. Gespeichert werden nur die
// Antworten (ohne Name, Nummer oder Geräte-Kennung), damit Dominik im Admin
// sieht, was am häufigsten gewählt wird. Der Admin liest die Labels von hier.

window.MS_TEST = {
  questions: [
    { id: 'ziel', multi: true, title: 'Mit welchem Gefühl möchtest du ins neue Jahr starten?', hint: 'Mehrere Antworten möglich', options: [
      { value: 'wohlfuehlen', ic: '🌿', label: 'Mich in meinem Körper wieder wohlfühlen' },
      { value: 'energie',     ic: '⚡', label: 'Mehr Energie, weniger müde sein' },
      { value: 'bauch',       ic: '🫶', label: 'Ein leichteres Bauchgefühl' },
      { value: 'essen',       ic: '🥗', label: 'Gesünder essen ohne Heißhunger' },
      { value: 'bewegung',    ic: '🏃‍♀️', label: 'Mehr Bewegung, die auch bleibt' },
    ]},
    { id: 'hindernis', multi: true, title: 'Was hat dich bisher am meisten davon abgehalten?', hint: 'Mehrere Antworten möglich', options: [
      { value: 'heisshunger', ic: '🍫', label: 'Heißhunger, vor allem am Abend' },
      { value: 'zeit',        ic: '⏰', label: 'Zu wenig Zeit, zu viel Stress' },
      { value: 'allein',      ic: '🙈', label: 'Allein höre ich nach ein, zwei Wochen auf' },
      { value: 'anfang',      ic: '🤔', label: 'Ich weiß nicht, wo ich anfangen soll' },
      { value: 'muede',       ic: '😴', label: 'Mir fehlt die Energie dafür' },
    ]},
    { id: 'alltag', multi: true, title: 'Wann fällt es dir im Alltag am schwersten?', hint: 'Mehrere Antworten möglich', options: [
      { value: 'fruehstueck', ic: '☕', label: 'Morgens, das Frühstück fällt oft aus' },
      { value: 'nachmittag',  ic: '📉', label: 'Beim Tief am Nachmittag' },
      { value: 'abends',      ic: '🛋️', label: 'Abends auf der Couch' },
      { value: 'wasser',      ic: '💧', label: 'Ich trinke viel zu wenig' },
      { value: 'passt',       ic: '🙂', label: 'Eigentlich läuft es ganz gut' },
    ]},
    { id: 'start', title: 'Wie würdest du am liebsten ins neue Jahr starten?', options: [
      { value: 'gruppe',   ic: '🤝', label: 'In einer Gruppe mit Begleitung' },
      { value: 'freundin', ic: '👯', label: 'Zusammen mit einer Freundin' },
      { value: 'allein',   ic: '🧘‍♀️', label: 'Für mich, in meinem Tempo' },
      { value: 'plan',     ic: '🗺️', label: 'Mit einem klaren Plan für jeden Tag' },
    ]},
  ],
  goals: {
    wohlfuehlen: { title: 'Dein Ziel: dich in deinem Körper <em>wieder wohlfühlen</em>.', tips: ['Eiweiß zum Frühstück hält länger satt als ein süßer Start.', 'Zwischen den Mahlzeiten etwa 4 Stunden Pause, ohne Naschen.', 'Trink über den Tag verteilt, beim Essen selbst nur wenig.'] },
    energie: { title: 'Dein Ziel: <em>mehr Energie</em> im Alltag.', tips: ['Iss regelmäßig und bau in jede Mahlzeit etwas Eiweiß ein.', '10 Minuten an der frischen Luft nach dem Mittagessen.', 'Lass beim nächsten Blutbild auch deinen Vitamin-D-Wert prüfen.'] },
    bauch: { title: 'Dein Ziel: ein <em>leichteres Bauchgefühl</em>.', tips: ['Öfter warm und gekocht essen, gerade im Winter.', 'Iss in Ruhe und ohne Handy.', 'Mehr Ballaststoffe, zum Beispiel Haferflocken mit Leinsamen.'] },
    essen: { title: 'Dein Ziel: <em>gesünder essen</em>, ohne Verzichtsgefühl.', tips: ['Leg dir 3 einfache Standard-Mahlzeiten zurecht.', 'Heißhunger kommt oft, wenn tagsüber Eiweiß und Ballaststoffe fehlen.', 'Zucker Schritt für Schritt reduzieren statt von heute auf morgen.'] },
    bewegung: { title: 'Dein Ziel: <em>Bewegung, die bleibt</em>.', tips: ['Klein anfangen: 10 Minuten jeden Tag.', 'Trag Bewegung als fixen Termin in den Kalender ein.', 'Verabrede dich mit jemandem, das macht verbindlich.'] },
  },
  obstacles: {
    heisshunger: 'Heißhunger ist kein Zeichen fehlender Disziplin. Oft fehlt tagsüber einfach etwas Sättigendes.',
    zeit: 'Wenig Zeit heißt nicht, dass es nicht geht. Du brauchst einfache Lösungen statt perfekter Pläne.',
    allein: 'Allein durchhalten ist schwer, das geht fast allen so. Genau deshalb starten wir gemeinsam in der Gruppe.',
    anfang: 'Zu viele Möglichkeiten lähmen. Ein klarer Plan für 9 Tage nimmt dir die Entscheidungen ab.',
    muede: 'Wer müde ist, braucht zuerst Energie und dann Sport. Fang bei Essen, Trinken und Schlaf an.',
  },
  levers: {
    fruehstueck: 'ein Frühstück, das schnell geht und lange satt hält',
    nachmittag: 'das Nachmittagstief mit Wasser, frischer Luft und etwas Eiweiß abfangen',
    abends: 'ein fixes Ritual am Abend, zum Beispiel ein warmer Tee statt Naschen',
    wasser: 'eine Flasche Wasser sichtbar auf den Tisch stellen und bis Mittag leer trinken',
    passt: 'jetzt den nächsten Schritt gehen',
  },
};
