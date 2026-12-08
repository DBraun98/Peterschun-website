'use strict';

/* ============================================================
   Büro für Peterschun Websites & IT-Beratung
   Angebote, Auftragsbestätigungen und Rechnungen.

   Daten: api.php im selben Ordner speichert alles als eine Datei
   auf dem eigenen Server. Wird index.html ohne PHP geöffnet
   (zum Beispiel direkt vom Rechner), läuft ein Testmodus, der nur
   in diesem Browser speichert.

   Ablauf: Entwurf > Festschreiben (Nummer wird vergeben, danach
   keine Änderung mehr) > PDF über den Druckdialog.
   Korrekturen an Rechnungen nur per Stornorechnung.
   ============================================================ */

// ---------- Kleine Hilfen ----------
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const h = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const umbruch = (s) => h(s).replace(/\n/g, '<br>');
const neueId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const zwei = (n) => String(n).padStart(2, '0');
const isoAus = (d) => `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`;
const heute = () => isoAus(new Date());
const aktJahr = () => new Date().getFullYear();
const datumDe = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('.') : '');
const jahrVon = (iso) => (iso ? Number(String(iso).slice(0, 4)) : 0);
const kopie = (o) => (o == null ? o : JSON.parse(JSON.stringify(o)));
const euro = (cent) => (cent / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
const mengeDe = (n) => Number(n || 0).toLocaleString('de-DE', { maximumFractionDigits: 2 });
const preisFeld = (cent) => (cent ? (cent / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '');
// Position: Betrag vor und nach ihrem Rabatt in Prozent (alles in Cent)
const bruttoPos = (p) => Math.round((Number(p.menge) || 0) * (Number(p.preisCent) || 0));
const rabattPos = (p) => Math.round((bruttoPos(p) * (Number(p.rabatt) || 0)) / 100);
const betragPos = (p) => bruttoPos(p) - rabattPos(p);

function plusTage(iso, tage) {
  if (!iso) return '';
  const [j, m, t] = iso.split('-').map(Number);
  return isoAus(new Date(j, m - 1, t + Number(tage || 0)));
}

// Liest deutsche Zahlen: 1.900 / 1.900,00 / 49,5 / 1,5. Leer gibt null, Unsinn NaN.
function zahlLesen(wert) {
  let s = String(wert ?? '').replace(/[€\s ]/g, '');
  if (s === '') return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

const ibanNormal = (s) => String(s || '').replace(/\s+/g, '').toUpperCase();
const ibanGruppen = (s) => ibanNormal(s).replace(/(.{4})/g, '$1 ').trim();
function ibanGueltig(s) {
  const i = ibanNormal(s);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(i)) return false;
  let rest = 0;
  for (const z of i.slice(4) + i.slice(0, 4)) {
    const wert = /[A-Z]/.test(z) ? z.charCodeAt(0) - 55 : Number(z);
    rest = Number(String(rest) + String(wert)) % 97;
  }
  return rest === 1;
}

function herunterladen(inhalt, name, typ) {
  const url = URL.createObjectURL(new Blob([inhalt], { type: typ }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------- Belegarten ----------
const ARTEN = {
  angebot: { name: 'Angebot', mehrzahl: 'Angebote', kreis: 'angebot', nummerName: 'Angebotsnummer' },
  auftrag: { name: 'Auftragsbestätigung', mehrzahl: 'Auftragsbestätigungen', kreis: 'auftrag', nummerName: 'Auftragsnummer' },
  rechnung: { name: 'Rechnung', mehrzahl: 'Rechnungen', kreis: 'rechnung', nummerName: 'Rechnungsnummer' },
  storno: { name: 'Stornorechnung', mehrzahl: 'Stornorechnungen', kreis: 'rechnung', nummerName: 'Rechnungsnummer' },
};
const KREISE = { angebot: 'Angebote', auftrag: 'Auftragsbestätigungen', rechnung: 'Rechnungen und Stornos' };
const istRechnungsart = (b) => b.art === 'rechnung' || b.art === 'storno';

const GRUSS = '\n\nViele Grüße\nDennis Peterschun';

function standardEinstellungen() {
  return {
    firma: 'Peterschun Websites & IT-Beratung',
    inhaber: 'Dennis Peterschun',
    strasse: 'Kirchstraße 1a',
    plz: '27211',
    ort: 'Bassum',
    telefon: '0177 7511060',
    email: 'dennis@peterschun.com',
    web: 'peterschun.com',
    steuernummer: '',
    kontoinhaber: 'Dennis Peterschun',
    bank: '',
    iban: '',
    bic: '',
    hinweisSteuer: 'Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.',
    zielTage: 14,
    gueltigTage: 30,
    praefix: { angebot: 'AN', auftrag: 'AB', rechnung: 'RE' },
    texte: {
      angebot: {
        einleitung: 'vielen Dank für Ihre Anfrage. Gern biete ich Ihnen folgende Leistungen an:',
        schluss: 'Das Angebot gilt bis zum {gueltig}. Passt alles, reicht mir eine kurze Antwort per E-Mail. Danach bekommen Sie von mir eine Auftragsbestätigung.' + GRUSS,
      },
      auftrag: {
        einleitung: 'vielen Dank für Ihren Auftrag. Hiermit bestätige ich die folgenden Leistungen:',
        schluss: 'Haben Sie Fragen, erreichen Sie mich per E-Mail oder Telefon.' + GRUSS,
      },
      rechnung: {
        einleitung: 'vielen Dank für Ihren Auftrag. Für meine Leistungen berechne ich Ihnen:',
        schluss: 'Bitte überweisen Sie den Betrag bis zum {faellig} auf das unten genannte Konto. Geben Sie dabei bitte die Rechnungsnummer {nummer} an.' + GRUSS,
      },
      storno: {
        einleitung: 'hiermit storniere ich die {bezug}. Die folgenden Beträge werden Ihnen gutgeschrieben:',
        schluss: 'Viele Grüße\nDennis Peterschun',
      },
    },
  };
}

const leererStand = () => ({ version: 1, einstellungen: standardEinstellungen(), kunden: [], belege: [], zaehler: {} });

// Bringt geladene Daten in die aktuelle Form, ergänzt fehlende Felder.
function normalisieren(d) {
  if (!d || typeof d !== 'object') return leererStand();
  const std = standardEinstellungen();
  const geladen = d.einstellungen && typeof d.einstellungen === 'object' ? d.einstellungen : {};
  const e = Object.assign({}, std, geladen);
  e.praefix = Object.assign({}, std.praefix, geladen.praefix || {});
  e.texte = {};
  for (const art of Object.keys(std.texte)) e.texte[art] = Object.assign({}, std.texte[art], (geladen.texte || {})[art] || {});
  return {
    version: 1,
    einstellungen: e,
    kunden: Array.isArray(d.kunden) ? d.kunden : [],
    belege: Array.isArray(d.belege) ? d.belege : [],
    zaehler: d.zaehler && typeof d.zaehler === 'object' && !Array.isArray(d.zaehler) ? d.zaehler : {},
  };
}

let stand = leererStand();
let aktuellerBeleg = null;
let belegFilter = 'alle';
let steuerJahr = aktJahr();

// ---------- Speichern ----------
const speicher = {
  modus: 'server',
  rev: 0,
  timer: null,
  laeuft: false,
  offen: false,
  gesperrt: false,
  aenderung: 0,

  async laden() {
    let antwort;
    try {
      antwort = await fetch('api.php', { headers: { 'X-Buero': '1' }, cache: 'no-store', credentials: 'same-origin' });
    } catch (e) {
      return this.lokalLaden();
    }
    const typ = antwort.headers.get('content-type') || '';
    if (!typ.includes('application/json')) return this.lokalLaden();
    const json = await antwort.json();
    if (antwort.status === 403 && json.fehler === 'schutz_fehlt') throw new Error('schutz_fehlt');
    if (!antwort.ok) throw new Error(json.fehler || `Status ${antwort.status}`);
    this.rev = Number(json.rev) || 0;
    return json.daten;
  },

  lokalLaden() {
    this.modus = 'lokal';
    try {
      return JSON.parse(localStorage.getItem('buero-stand') || 'null');
    } catch (e) {
      return null;
    }
  },

  merken() {
    this.offen = true;
    this.aenderung += 1;
    zeigeStatus('ungespeichert');
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.schreiben(), 700);
  },

  jetzt() {
    clearTimeout(this.timer);
    return this.schreiben();
  },

  async schreiben() {
    if (this.gesperrt) return false;
    if (this.laeuft) {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.schreiben(), 300);
      return false;
    }
    const nr = this.aenderung;
    if (this.modus === 'lokal') {
      try {
        localStorage.setItem('buero-stand', JSON.stringify(stand));
        this.offen = false;
        zeigeStatus('gespeichert');
        return true;
      } catch (e) {
        zeigeStatus('fehler', 'Nicht gespeichert: Speicher im Browser ist voll.');
        return false;
      }
    }
    this.laeuft = true;
    zeigeStatus('speichert');
    try {
      const antwort = await fetch('api.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Buero': '1' },
        credentials: 'same-origin',
        body: JSON.stringify({ basis: this.rev, daten: stand }),
      });
      const json = await antwort.json().catch(() => ({}));
      if (antwort.status === 409) {
        this.gesperrt = true;
        zeigeKonflikt();
        return false;
      }
      if (antwort.status === 403 && json.fehler === 'schutz_fehlt') {
        this.gesperrt = true;
        zeigeSchutzFehlt();
        return false;
      }
      if (!antwort.ok) throw new Error(json.fehler || `Status ${antwort.status}`);
      this.rev = Number(json.rev);
      if (this.aenderung === nr) {
        this.offen = false;
        zeigeStatus('gespeichert');
      } else {
        zeigeStatus('ungespeichert');
      }
      return true;
    } catch (e) {
      const grund = e.message === 'nicht_beschreibbar' ? 'Der Ordner daten ist auf dem Server nicht beschreibbar.' : 'Verbindung prüfen, ich versuche es gleich noch mal.';
      zeigeStatus('fehler', `Nicht gespeichert. ${grund}`);
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.schreiben(), 5000);
      return false;
    } finally {
      this.laeuft = false;
    }
  },
};

function zeigeStatus(art, text) {
  const el = $('#status');
  if (!el) return;
  const texte = {
    gespeichert: speicher.modus === 'lokal' ? 'Testmodus: speichert nur in diesem Browser' : 'Gespeichert',
    speichert: 'Speichert …',
    ungespeichert: 'Ungespeicherte Änderungen',
    fehler: text || 'Nicht gespeichert',
  };
  el.textContent = texte[art] || '';
  el.dataset.art = art;
}

window.addEventListener('beforeunload', (e) => {
  if (speicher.offen && !speicher.gesperrt) {
    e.preventDefault();
    e.returnValue = '';
  }
});

// ---------- Nachschlagen und Rechnen ----------
const findeBeleg = (id) => stand.belege.find((b) => b.id === id);
const findeKunde = (id) => stand.kunden.find((k) => k.id === id);
const zwischensumme = (b) => b.positionen.reduce((s, p) => s + betragPos(p), 0);
// Rabatt auf den ganzen Beleg: in Prozent oder als fester Betrag (Cent).
// Ein fester Betrag folgt dem Vorzeichen der Zwischensumme (wichtig für Stornos).
function gesamtRabatt(b) {
  const r = b.rabatt;
  const z = zwischensumme(b);
  if (!r || !Number(r.wert)) return 0;
  if (r.art === 'betrag') return Math.sign(z) * Math.min(Math.abs(Number(r.wert)), Math.abs(z));
  return Math.round((z * Number(r.wert)) / 100);
}
const summe = (b) => zwischensumme(b) - gesamtRabatt(b);
function rabattText(b) {
  const r = b.rabatt || {};
  const name = String(r.text || '').trim() || 'Rabatt';
  return r.art === 'betrag' ? name : `${name} ${mengeDe(r.wert)} %`;
}
const leererRabatt = () => ({ art: 'prozent', wert: 0, text: 'Rabatt' });
const faelligAm = (b) => plusTage(b.datum, b.zielTage ?? stand.einstellungen.zielTage);
const istOffen = (b) => b.art === 'rechnung' && b.status === 'fertig' && !b.bezahltAm && !b.storniertDurch;

function absenderAktuell() {
  const e = stand.einstellungen;
  const felder = ['firma', 'inhaber', 'strasse', 'plz', 'ort', 'telefon', 'email', 'web', 'steuernummer', 'kontoinhaber', 'bank', 'iban', 'bic', 'hinweisSteuer'];
  return Object.fromEntries(felder.map((f) => [f, e[f] || '']));
}
const absenderVon = (b) => (b.status === 'fertig' && b.fest ? b.fest.absender : absenderAktuell());
const empfaengerVon = (b) => (b.status === 'fertig' && b.fest ? b.fest.empfaenger : findeKunde(b.kundeId) || null);
const kundenName = (b) => (empfaengerVon(b) || {}).firma || 'Kein Kunde';
const belegName = (b) => (b.status === 'fertig' ? `${ARTEN[b.art].name} ${b.nummer}` : `${ARTEN[b.art].name} (Entwurf)`);

const nummerText = (p, jahr, n) => `${p}-${jahr}-${String(n).padStart(3, '0')}`;
function naechsteNummer(art, jahr) {
  const p = stand.einstellungen.praefix[ARTEN[art].kreis];
  const schluessel = `${p}-${jahr}`;
  const vergeben = new Set(stand.belege.map((b) => b.nummer).filter(Boolean));
  let n = (Number(stand.zaehler[schluessel]) || 0) + 1;
  while (vergeben.has(nummerText(p, jahr, n))) n += 1;
  return { schluessel, n, text: nummerText(p, jahr, n) };
}

function statusVon(b) {
  if (b.status !== 'fertig') return { text: 'Entwurf', art: 'entwurf' };
  if (b.art === 'rechnung') {
    if (b.storniertDurch) return { text: 'Storniert', art: 'still' };
    if (b.bezahltAm) return { text: `Bezahlt am ${datumDe(b.bezahltAm)}`, art: 'gut' };
    const f = faelligAm(b);
    if (f < heute()) return { text: `Überfällig seit ${datumDe(f)}`, art: 'warn' };
    return { text: `Offen, fällig am ${datumDe(f)}`, art: 'offen' };
  }
  if (b.art === 'storno') return b.bezahltAm ? { text: `Erstattet am ${datumDe(b.bezahltAm)}`, art: 'gut' } : { text: 'Storno', art: 'still' };
  const folgen = stand.belege.filter((x) => x.bezugId === b.id);
  if (b.art === 'angebot') {
    if (folgen.length) return { text: 'Angenommen', art: 'gut' };
    if (b.gueltigBis && b.gueltigBis < heute()) return { text: 'Abgelaufen', art: 'still' };
    return { text: b.gueltigBis ? `Gültig bis ${datumDe(b.gueltigBis)}` : 'Verschickt', art: 'offen' };
  }
  if (folgen.some((x) => x.art === 'rechnung')) return { text: 'Berechnet', art: 'gut' };
  return { text: 'Bestätigt', art: 'offen' };
}

// ---------- Ansicht wechseln ----------
function inhalt(html) {
  const m = $('#inhalt');
  m.innerHTML = html;
  return m;
}

function zeigen(fokus = false) {
  const [bereich = 'belege', id] = location.hash.replace(/^#\/?/, '').split('/');
  if (speicher.gesperrt) return;
  $$('.leiste nav a').forEach((a) => a.removeAttribute('aria-current'));
  const aktiv = $(`.leiste nav a[data-bereich="${bereich === 'beleg' ? 'belege' : bereich}"]`);
  if (aktiv) aktiv.setAttribute('aria-current', 'page');
  dialogZu();
  if (bereich === 'beleg') zeigeBeleg(id);
  else if (bereich === 'kunden') zeigeKunden();
  else if (bereich === 'einstellungen') zeigeEinstellungen();
  else zeigeBelege();
  if (fokus) {
    const t = $('#inhalt h1');
    if (t) {
      t.tabIndex = -1;
      t.focus();
    }
    window.scrollTo(0, 0);
  }
}

// ---------- Liste der Belege ----------
function zeigeBelege() {
  aktuellerBeleg = null;
  const e = stand.einstellungen;
  const fehlend = [];
  if (!e.strasse || !e.plz || !e.ort) fehlend.push('deine Anschrift');
  if (!e.iban) fehlend.push('IBAN');
  if (!e.steuernummer) fehlend.push('Steuernummer');

  const filter = { alle: 'Alle', entwurf: 'Entwürfe', angebot: 'Angebote', auftrag: 'Auftragsbestätigungen', rechnung: 'Rechnungen', offen: 'Offene Rechnungen' };
  const liste = stand.belege
    .filter((b) => {
      switch (belegFilter) {
        case 'entwurf': return b.status !== 'fertig';
        case 'angebot': return b.art === 'angebot';
        case 'auftrag': return b.art === 'auftrag';
        case 'rechnung': return istRechnungsart(b);
        case 'offen': return istOffen(b);
        default: return true;
      }
    })
    .sort((a, b) => (b.datum || '').localeCompare(a.datum || '') || (b.erstellt || '').localeCompare(a.erstellt || ''));

  const zeilen = liste.map((b) => {
    const s = statusVon(b);
    return `<tr>
      <td class="c-nr"><a href="#/beleg/${h(b.id)}">${h(b.status === 'fertig' ? b.nummer : 'Entwurf')}</a></td>
      <td class="c-art">${h(ARTEN[b.art].name)}</td>
      <td class="c-kunde">${h(kundenName(b))}</td>
      <td class="c-datum">${h(datumDe(b.datum))}</td>
      <td class="c-betrag zahl">${euro(summe(b))}</td>
      <td class="c-status"><span class="marke" data-art="${s.art}">${h(s.text)}</span></td>
    </tr>`;
  }).join('');

  const leerText = stand.belege.length
    ? 'In dieser Auswahl gibt es keine Belege.'
    : 'Noch keine Belege. Schreib dein erstes Angebot oder deine erste Rechnung.';

  const jahre = [...new Set([aktJahr(), steuerJahr, ...stand.belege.map((b) => jahrVon(b.bezahltAm)).filter(Boolean), ...stand.belege.map((b) => jahrVon(b.datum)).filter(Boolean)])].sort((a, b) => b - a);
  const eingang = stand.belege.filter((b) => istRechnungsart(b) && b.status === 'fertig' && jahrVon(b.bezahltAm) === steuerJahr).reduce((s, b) => s + summe(b), 0);
  const offen = stand.belege.filter(istOffen).reduce((s, b) => s + summe(b), 0);

  inhalt(`
    <div class="kopfzeile">
      <h1>Belege</h1>
      <div class="knopfreihe">
        <button type="button" class="knopf" data-aktion="neu" data-art="rechnung">Rechnung schreiben</button>
        <button type="button" class="knopf knopf-zweit" data-aktion="neu" data-art="angebot">Angebot schreiben</button>
        <button type="button" class="knopf knopf-zweit" data-aktion="neu" data-art="auftrag">Auftragsbestätigung schreiben</button>
      </div>
    </div>
    ${fehlend.length ? `<p class="hinweis-kasten">Für Rechnungen fehlen noch Angaben: ${h(fehlend.join(', '))}. <a href="#/einstellungen">Einstellungen öffnen</a></p>` : ''}
    <div class="filter" role="group" aria-label="Belege filtern">
      ${Object.entries(filter).map(([w, t]) => `<button type="button" data-aktion="filter" data-wert="${w}" aria-pressed="${belegFilter === w}">${t}</button>`).join('')}
    </div>
    ${liste.length ? `
    <table class="liste belegliste">
      <thead><tr><th>Nummer</th><th>Art</th><th>Kunde</th><th>Datum</th><th class="zahl">Betrag</th><th>Stand</th></tr></thead>
      <tbody>${zeilen}</tbody>
    </table>` : `<p class="leer">${leerText}</p>`}
    <section class="steuer" aria-labelledby="steuer-titel">
      <h2 id="steuer-titel">Für die Steuer</h2>
      <p>Eingegangen ${steuerJahr}: <b>${euro(eingang)}</b>. Gezählt wird der Tag, an dem das Geld kam. Offene Rechnungen insgesamt: <b>${euro(offen)}</b>.</p>
      <div class="reihe">
        <div class="feld"><label for="steuer-jahr">Jahr</label>
          <select id="steuer-jahr">${jahre.map((j) => `<option value="${j}"${j === steuerJahr ? ' selected' : ''}>${j}</option>`).join('')}</select>
        </div>
        <button type="button" class="knopf knopf-zweit" data-aktion="csv">Rechnungsliste ${steuerJahr} als CSV</button>
      </div>
    </section>
  `);
}

function csvHerunterladen(jahr) {
  const zeilen = [['Nummer', 'Art', 'Rechnungsdatum', 'Kunde', 'Betrag in EUR', 'Bezahlt oder erstattet am', 'Stand']];
  stand.belege
    .filter((b) => istRechnungsart(b) && b.status === 'fertig' && (jahrVon(b.datum) === jahr || jahrVon(b.bezahltAm) === jahr))
    .sort((a, b) => a.nummer.localeCompare(b.nummer))
    .forEach((b) => zeilen.push([b.nummer, ARTEN[b.art].name, datumDe(b.datum), kundenName(b), preisFeld(summe(b)) || '0,00', datumDe(b.bezahltAm), statusVon(b).text]));
  const csv = '﻿' + zeilen.map((z) => z.map((f) => `"${String(f).replace(/"/g, '""')}"`).join(';')).join('\r\n');
  herunterladen(csv, `Rechnungen-${jahr}.csv`, 'text/csv;charset=utf-8');
}

// ---------- Neuer Beleg ----------
const leerePosition = () => ({ id: neueId(), text: '', menge: 1, einheit: 'pauschal', preisCent: 0, rabatt: 0 });

function neuerBeleg(art, vorlage = {}) {
  const e = stand.einstellungen;
  const datum = heute();
  const jetzt = new Date().toISOString();
  const b = {
    id: neueId(),
    art,
    status: 'entwurf',
    nummer: '',
    datum,
    kundeId: vorlage.kundeId || null,
    betreff: vorlage.betreff || '',
    einleitung: e.texte[art].einleitung,
    schluss: e.texte[art].schluss,
    positionen: vorlage.positionen ? kopie(vorlage.positionen).map((p) => ({ ...p, id: neueId() })) : [leerePosition()],
    leistung: vorlage.leistung || '',
    rabatt: vorlage.rabatt ? kopie(vorlage.rabatt) : leererRabatt(),
    zielTage: e.zielTage,
    gueltigBis: art === 'angebot' ? plusTage(datum, e.gueltigTage) : '',
    bezug: vorlage.bezug || '',
    bezugId: vorlage.bezugId || null,
    bezahltAm: '',
    storniertDurch: null,
    erstellt: jetzt,
    geaendert: jetzt,
  };
  stand.belege.push(b);
  speicher.merken();
  location.hash = `#/beleg/${b.id}`;
}

function folgeBeleg(quelle, art) {
  const bezug = `${ARTEN[quelle.art].name} ${quelle.nummer} vom ${datumDe(quelle.datum)}`;
  neuerBeleg(art, { kundeId: quelle.kundeId, betreff: quelle.betreff, positionen: quelle.positionen, rabatt: quelle.rabatt, bezug, bezugId: quelle.id });
}

function stornieren(quelle) {
  const vorhanden = stand.belege.find((x) => x.art === 'storno' && x.bezugId === quelle.id);
  if (vorhanden) {
    location.hash = `#/beleg/${vorhanden.id}`;
    return;
  }
  neuerBeleg('storno', {
    kundeId: quelle.kundeId,
    betreff: quelle.betreff,
    positionen: quelle.positionen.map((p) => ({ ...p, preisCent: -p.preisCent })),
    rabatt: quelle.rabatt,
    leistung: quelle.leistung,
    bezug: `Rechnung ${quelle.nummer} vom ${datumDe(quelle.datum)}`,
    bezugId: quelle.id,
  });
}

// ---------- Ein Beleg ----------
function zeigeBeleg(id) {
  const b = findeBeleg(id);
  if (!b) {
    aktuellerBeleg = null;
    inhalt(`<p class="zurueck"><a href="#/belege">Alle Belege</a></p><h1>Beleg nicht gefunden</h1><p>Vielleicht wurde der Entwurf gelöscht.</p>`);
    return;
  }
  aktuellerBeleg = b.id;
  inhalt(b.status === 'fertig' ? fertigHtml(b) : entwurfHtml(b));
  vorschauNeu(b);
}

function positionenHtml(b) {
  return b.positionen.map((p, i) => {
    const pid = h(p.id);
    return `
    <div class="pos" data-pos="${pid}">
      <div class="feld">
        <label for="p-${pid}-text">Leistung ${i + 1}</label>
        <textarea id="p-${pid}-text" data-pos-feld="text" rows="2">${h(p.text)}</textarea>
      </div>
      <div class="pos-zahlen">
        <div class="feld"><label for="p-${pid}-menge">Menge</label><input id="p-${pid}-menge" data-pos-feld="menge" inputmode="decimal" autocomplete="off" value="${h(mengeDe(p.menge))}"></div>
        <div class="feld"><label for="p-${pid}-einheit">Einheit</label><input id="p-${pid}-einheit" data-pos-feld="einheit" list="einheiten" autocomplete="off" value="${h(p.einheit)}"></div>
        <div class="feld"><label for="p-${pid}-preis">Einzelpreis in €</label><input id="p-${pid}-preis" data-pos-feld="preis" inputmode="decimal" autocomplete="off" value="${h(preisFeld(p.preisCent))}"></div>
        <div class="feld"><label for="p-${pid}-rabatt">Rabatt in %</label><input id="p-${pid}-rabatt" data-pos-feld="rabatt" inputmode="decimal" autocomplete="off" placeholder="0" value="${h(Number(p.rabatt) ? mengeDe(p.rabatt) : '')}"></div>
      </div>
      <div class="pos-fuss">
        <div class="pos-werkzeug">${i > 0 ? '<button type="button" class="knopf-text" data-aktion="pos-hoch">Nach oben</button>' : ''}${b.positionen.length > 1 ? '<button type="button" class="knopf-text gefahr" data-aktion="pos-weg">Entfernen</button>' : ''}</div>
        <p class="pos-betrag">Betrag <b data-betrag>${euro(betragPos(p))}</b></p>
      </div>
    </div>`;
  }).join('');
}

function rabattFelderHtml(b) {
  const r = b.rabatt || leererRabatt();
  const wert = Number(r.wert) ? (r.art === 'betrag' ? preisFeld(r.wert) : mengeDe(r.wert)) : '';
  return `
      <fieldset class="rabatt-gesamt">
        <legend>Rabatt auf den Gesamtbetrag <span class="frei">(optional)</span></legend>
        <div class="rabatt-felder">
          <div class="feld"><label for="f-rabatt-text">Bezeichnung</label><input id="f-rabatt-text" data-rabatt="text" autocomplete="off" placeholder="Rabatt" value="${h(r.text)}"></div>
          <div class="feld"><label for="f-rabatt-wert">Höhe</label><input id="f-rabatt-wert" data-rabatt="wert" inputmode="decimal" autocomplete="off" placeholder="0" value="${h(wert)}"></div>
          <div class="feld"><label for="f-rabatt-art">Art</label>
            <select id="f-rabatt-art" data-rabatt="art">
              <option value="prozent"${r.art !== 'betrag' ? ' selected' : ''}>Prozent</option>
              <option value="betrag"${r.art === 'betrag' ? ' selected' : ''}>Euro</option>
            </select>
          </div>
        </div>
      </fieldset>`;
}

function summenHtml(b) {
  const gr = gesamtRabatt(b);
  const zeilen = gr
    ? `<p class="summen-zeile"><span>Zwischensumme</span><span>${euro(zwischensumme(b))}</span></p>
       <p class="summen-zeile"><span>${h(rabattText(b))}</span><span>${euro(-gr)}</span></p>`
    : '';
  return `${zeilen}<p class="summe"><span>Gesamt</span><b id="summe">${euro(summe(b))}</b></p>`;
}

function summenNeu(b) {
  const el = $('#summen');
  if (el) el.innerHTML = summenHtml(b);
}

function entwurfHtml(b) {
  const art = ARTEN[b.art];
  const kunden = [...stand.kunden].sort((x, y) => x.firma.localeCompare(y.firma, 'de'));
  const optionen = '<option value="">Kunde wählen</option>' + kunden.map((k) => `<option value="${h(k.id)}"${k.id === b.kundeId ? ' selected' : ''}>${h(k.firma)}${k.ort ? `, ${h(k.ort)}` : ''}</option>`).join('');
  return `
  <p class="zurueck"><a href="#/belege">Alle Belege</a></p>
  <div class="kopfzeile"><h1>${h(art.name)}, Entwurf</h1></div>
  <div class="bearbeiten">
    <form class="formular" novalidate onsubmit="return false">
      <div class="feld">
        <label for="f-kunde">Kunde</label>
        <div class="reihe">
          <select id="f-kunde" data-feld="kundeId">${optionen}</select>
          <button type="button" class="knopf knopf-zweit" data-aktion="kunde-neu-im-beleg">Neuer Kunde</button>
        </div>
      </div>
      <div class="felder-2">
        <div class="feld"><label for="f-datum">Datum</label><input type="date" id="f-datum" data-feld="datum" value="${h(b.datum)}"></div>
        ${b.art === 'angebot' ? `<div class="feld"><label for="f-gueltig">Gültig bis</label><input type="date" id="f-gueltig" data-feld="gueltigBis" value="${h(b.gueltigBis)}"></div>` : ''}
        ${b.art === 'rechnung' ? `<div class="feld"><label for="f-ziel">Zahlungsziel in Tagen</label><input id="f-ziel" data-feld="zielTage" inputmode="numeric" autocomplete="off" value="${h(b.zielTage)}"></div>` : ''}
      </div>
      ${istRechnungsart(b) ? `<div class="feld"><label for="f-leistung">Leistungszeitraum <span class="frei">(leer lassen, wenn gleich dem Datum)</span></label><input id="f-leistung" data-feld="leistung" value="${h(b.leistung)}" placeholder="z. B. 01.12.2026 bis 30.11.2027"></div>` : ''}
      ${b.art !== 'angebot' ? `<div class="feld"><label for="f-bezug">Bezug <span class="frei">(optional)</span></label><input id="f-bezug" data-feld="bezug" value="${h(b.bezug)}"></div>` : ''}
      <div class="feld"><label for="f-betreff">Betreff <span class="frei">(optional)</span></label><input id="f-betreff" data-feld="betreff" value="${h(b.betreff)}"></div>
      <div class="feld"><label for="f-einleitung">Einleitung</label><textarea id="f-einleitung" data-feld="einleitung" rows="3">${h(b.einleitung)}</textarea></div>
      <fieldset>
        <legend>Positionen</legend>
        <div id="positionen">${positionenHtml(b)}</div>
        <button type="button" class="knopf knopf-zweit" data-aktion="pos-neu">Position hinzufügen</button>
      </fieldset>
      ${rabattFelderHtml(b)}
      <div class="summen" id="summen">${summenHtml(b)}</div>
      <div class="feld">
        <label for="f-schluss">Schlusstext</label>
        <textarea id="f-schluss" data-feld="schluss" rows="6">${h(b.schluss)}</textarea>
        <p class="frei klein">Platzhalter: {nummer}, {faellig}, {gueltig}, {bezug}, {betrag}</p>
      </div>
      <div class="aktionen">
        <button type="button" class="knopf" data-aktion="festschreiben">Festschreiben</button>
        <button type="button" class="knopf knopf-zweit" data-aktion="pdf">Entwurf als PDF</button>
        <button type="button" class="knopf-text gefahr" data-aktion="entwurf-loeschen">Entwurf löschen</button>
      </div>
    </form>
    <section class="vorschau-spalte" aria-label="Vorschau"><div class="vorschau" id="vorschau" aria-hidden="true"></div></section>
  </div>`;
}

function fertigHtml(b) {
  const art = ARTEN[b.art];
  const s = statusVon(b);
  const quelle = b.bezugId ? findeBeleg(b.bezugId) : null;
  const folgen = stand.belege.filter((x) => x.bezugId === b.id);
  const festAm = b.festAm ? datumDe(isoAus(new Date(b.festAm))) : '';

  let zahlung = '';
  if (istRechnungsart(b) && !b.storniertDurch) {
    const storno = b.art === 'storno';
    zahlung = b.bezahltAm
      ? `<section class="block"><h2>Zahlung</h2><p>${storno ? 'Erstattet' : 'Bezahlt'} am ${h(datumDe(b.bezahltAm))}.</p><button type="button" class="knopf-text" data-aktion="zahlung-weg">Zahlung zurücknehmen</button></section>`
      : `<section class="block"><h2>Zahlung</h2>
          <div class="reihe reihe-unten">
            <div class="feld"><label for="f-bezahlt">${storno ? 'Geld erstattet am' : 'Geld eingegangen am'}</label><input type="date" id="f-bezahlt" value="${heute()}"></div>
            <button type="button" class="knopf knopf-zweit" data-aktion="zahlung-ok">${storno ? 'Als erstattet markieren' : 'Als bezahlt markieren'}</button>
          </div>
        </section>`;
  }

  const weiter = [];
  if (b.art === 'angebot') weiter.push(['folge-auftrag', 'Auftragsbestätigung erstellen'], ['folge-rechnung', 'Rechnung erstellen']);
  if (b.art === 'auftrag') weiter.push(['folge-rechnung', 'Rechnung erstellen']);
  if (b.art === 'rechnung' && !b.storniertDurch) weiter.push(['stornieren', 'Stornieren']);
  weiter.push(['kopieren', 'Als neuen Entwurf kopieren']);

  const verbunden = [
    quelle ? `<li>Bezug: <a href="#/beleg/${h(quelle.id)}">${h(belegName(quelle))}</a></li>` : '',
    ...folgen.map((f) => `<li>Daraus erstellt: <a href="#/beleg/${h(f.id)}">${h(belegName(f))}</a></li>`),
  ].join('');

  return `
  <p class="zurueck"><a href="#/belege">Alle Belege</a></p>
  <div class="kopfzeile">
    <div>
      <h1>${h(art.name)} ${h(b.nummer)}</h1>
      <p class="unterzeile">${h(kundenName(b))}, ${euro(summe(b))}. <span class="marke" data-art="${s.art}">${h(s.text)}</span></p>
    </div>
  </div>
  <div class="bearbeiten">
    <div class="formular">
      <div class="aktionen"><button type="button" class="knopf" data-aktion="pdf">PDF speichern</button></div>
      <p class="frei">Im Druckfenster „Als PDF sichern“ wählen und die Datei in den Kundenordner legen. Diese PDF ist dein Beleg. Festgeschrieben am ${h(festAm)}, ändern geht nicht mehr.</p>
      ${zahlung}
      <section class="block"><h2>Weiter</h2><div class="aktionen">${weiter.map(([a, t]) => `<button type="button" class="knopf knopf-zweit" data-aktion="${a}">${t}</button>`).join('')}</div></section>
      ${verbunden ? `<section class="block"><h2>Verbunden</h2><ul class="verbunden">${verbunden}</ul></section>` : ''}
    </div>
    <section class="vorschau-spalte" aria-label="Vorschau"><div class="vorschau" id="vorschau" aria-hidden="true"></div></section>
  </div>`;
}

// ---------- Das Dokument (Vorschau und Druck) ----------
function dokumentHtml(b) {
  const a = absenderVon(b);
  const k = empfaengerVon(b);
  const art = ARTEN[b.art];
  const entwurf = b.status !== 'fertig';
  const nr = entwurf ? '' : b.nummer;

  const ersetzen = (t) => String(t || '')
    .replace(/\{nummer\}/g, nr || '(folgt)')
    .replace(/\{faellig\}/g, datumDe(faelligAm(b)))
    .replace(/\{gueltig\}/g, datumDe(b.gueltigBis))
    .replace(/\{bezug\}/g, b.bezug || '')
    .replace(/\{betrag\}/g, euro(summe(b)));
  const absaetze = (t) => ersetzen(t).split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean).map((x) => `<p>${umbruch(x)}</p>`).join('');

  const info = [[art.nummerName, entwurf ? 'Entwurf' : b.nummer], ['Datum', datumDe(b.datum)]];
  if (istRechnungsart(b)) info.push(b.leistung ? ['Leistungszeitraum', b.leistung] : ['Leistungsdatum', datumDe(b.datum)]);
  if (b.art === 'rechnung') info.push(['Zahlbar bis', datumDe(faelligAm(b))]);
  if (b.art === 'angebot' && b.gueltigBis) info.push(['Gültig bis', datumDe(b.gueltigBis)]);

  const positionen = b.positionen.filter((p) => String(p.text).trim() || p.preisCent);
  const mitRabatt = positionen.some((p) => Number(p.rabatt));
  const spalten = mitRabatt ? 5 : 4;
  const zeilen = positionen.map((p, i) => `<tr>
      <td class="b-nr">${i + 1}</td>
      <td>${umbruch(p.text)}</td>
      <td class="b-zahl">${h(mengeDe(p.menge))} ${h(p.einheit)}</td>
      <td class="b-zahl">${euro(p.preisCent)}</td>
      ${mitRabatt ? `<td class="b-zahl">${Number(p.rabatt) ? `${h(mengeDe(p.rabatt))} %` : ''}</td>` : ''}
      <td class="b-zahl">${euro(betragPos(p))}</td>
    </tr>`).join('');
  const gr = gesamtRabatt(b);
  const summenZeilen = (gr
    ? `<tr class="b-zw"><th colspan="${spalten}">Zwischensumme</th><td class="b-zahl">${euro(zwischensumme(b))}</td></tr>
       <tr class="b-ra"><th colspan="${spalten}">${h(rabattText(b))}</th><td class="b-zahl">${euro(-gr)}</td></tr>`
    : '') + `<tr class="b-end"><th colspan="${spalten}">Gesamtbetrag</th><td class="b-zahl b-gesamt">${euro(summe(b))}</td></tr>`;

  const empf = k ? [k.firma, k.ansprechpartner, k.strasse, [k.plz, k.ort].filter(Boolean).join(' ')].filter(Boolean) : [];
  const anrede = (k && k.anrede) || 'Guten Tag,';
  const rueck = [a.inhaber || a.firma, a.strasse, [a.plz, a.ort].filter(Boolean).join(' ')].filter(Boolean).join(', ');

  const fuss1 = [`<b>${h(a.firma)}</b>`, a.inhaber && `Inhaber ${h(a.inhaber)}`, h(a.strasse), h([a.plz, a.ort].filter(Boolean).join(' '))].filter(Boolean);
  const fuss2 = [a.telefon && `Telefon ${h(a.telefon)}`, a.email && h(a.email), a.web && h(a.web)].filter(Boolean);
  // Kontoinhaber steht immer im Fuß, damit Überweisungen den richtigen Empfänger haben
  const kontoinhaber = a.kontoinhaber || a.inhaber;
  const fuss3 = [
    kontoinhaber && `Kontoinhaber ${h(kontoinhaber)}`,
    a.bank && h(a.bank),
    a.iban && `IBAN ${h(ibanGruppen(a.iban))}`,
    a.bic && `BIC ${h(a.bic)}`,
    a.steuernummer && `Steuernummer ${h(a.steuernummer)}`,
  ].filter(Boolean);

  return `
  <article class="blatt">
    <i class="b-falz b-falz-1"></i><i class="b-falz b-loch"></i><i class="b-falz b-falz-2"></i>
    <header class="b-kopf">
      <div class="b-marke"><strong>${h(a.inhaber || a.firma)}</strong>${a.inhaber && a.firma ? `<span>${h(a.firma)}</span>` : ''}</div>
      ${entwurf ? '<p class="b-entwurf">Entwurf, nicht versenden</p>' : ''}
    </header>
    <div class="b-oben">
      <div class="b-anschrift">
        <p class="b-ruecksende"><span>${h(rueck)}</span></p>
        <p class="b-empf">${empf.length ? empf.map(h).join('<br>') : '<span class="b-leer">Kunde fehlt</span>'}</p>
      </div>
      <dl class="b-info">${info.map(([l, w]) => `<dt>${h(l)}</dt><dd>${h(w)}</dd>`).join('')}</dl>
    </div>
    <p class="b-titel">${h(art.name)}</p>
    ${b.betreff ? `<p class="b-betreff">${h(b.betreff)}</p>` : ''}
    ${b.bezug ? `<p class="b-bezug">Bezug: ${h(b.bezug)}</p>` : ''}
    <div class="b-text"><p>${h(anrede)}</p>${absaetze(b.einleitung)}</div>
    <table class="b-pos">
      <thead><tr><th class="b-nr">Pos.</th><th>Leistung</th><th class="b-zahl">Menge</th><th class="b-zahl">Einzelpreis</th>${mitRabatt ? '<th class="b-zahl">Rabatt</th>' : ''}<th class="b-zahl">Betrag</th></tr></thead>
      <tbody>${zeilen}</tbody>
      <tfoot>${summenZeilen}</tfoot>
    </table>
    ${a.hinweisSteuer ? `<p class="b-hinweis">${h(a.hinweisSteuer)}</p>` : ''}
    <div class="b-text">${absaetze(b.schluss)}</div>
    <div class="b-luft"></div>
    <footer class="b-fuss"><p>${fuss1.join('<br>')}</p><p>${fuss2.join('<br>')}</p><p>${fuss3.join('<br>')}</p></footer>
  </article>`;
}

let vorschauRahmen = 0;
function vorschauNeu(b) {
  cancelAnimationFrame(vorschauRahmen);
  vorschauRahmen = requestAnimationFrame(() => {
    const v = $('#vorschau');
    if (!v) return;
    v.innerHTML = dokumentHtml(b);
    skaliere();
  });
}
function skaliere() {
  const v = $('#vorschau');
  const blatt = v && v.querySelector('.blatt');
  if (!blatt) return;
  const rand = 32; // Innenabstand der Vorschau, links und rechts je 16 px
  const faktor = Math.min(1, (v.clientWidth - rand) / blatt.offsetWidth);
  blatt.style.transform = `scale(${faktor})`;
  v.style.height = `${Math.ceil(blatt.offsetHeight * faktor) + rand}px`;
}
window.addEventListener('resize', skaliere);
if (document.fonts) document.fonts.ready.then(skaliere);

function drucken(b) {
  if (b.status === 'fertig' && speicher.offen) {
    speicher.jetzt();
    toast('Einen Moment, ich speichere noch. Dann noch mal auf „PDF speichern“.');
    return;
  }
  const alterTitel = document.title;
  const name = b.status === 'fertig' ? `${ARTEN[b.art].name} ${b.nummer} ${kundenName(b)}` : `${ARTEN[b.art].name} Entwurf ${kundenName(b)}`;
  document.title = name.replace(/[\\/:*?"<>|]/g, ' ');
  $('#druck').innerHTML = dokumentHtml(b);
  const zurueck = () => {
    document.title = alterTitel;
    window.removeEventListener('afterprint', zurueck);
  };
  window.addEventListener('afterprint', zurueck);
  const los = () => window.print();
  if (document.fonts) document.fonts.ready.then(los);
  else los();
}

// ---------- Entwurf bearbeiten ----------
function geaendert(b) {
  b.geaendert = new Date().toISOString();
  speicher.merken();
  vorschauNeu(b);
}

function feldFehler(el, text) {
  const fid = `${el.id || 'feld'}-fehler`;
  let p = document.getElementById(fid);
  if (!text) {
    el.removeAttribute('aria-invalid');
    el.removeAttribute('aria-describedby');
    if (p) p.remove();
    return;
  }
  el.setAttribute('aria-invalid', 'true');
  if (!p) {
    p = document.createElement('p');
    p.className = 'feld-fehler';
    p.id = fid;
    el.insertAdjacentElement('afterend', p);
  }
  p.textContent = text;
  el.setAttribute('aria-describedby', fid);
}

function belegFeld(el) {
  const b = findeBeleg(aktuellerBeleg);
  if (!b || b.status === 'fertig') return;
  const f = el.dataset.feld;
  if (f === 'zielTage') {
    const n = zahlLesen(el.value);
    const ok = n !== null && Number.isInteger(n) && n >= 0 && n <= 365;
    feldFehler(el, ok ? '' : 'Bitte eine ganze Zahl zwischen 0 und 365 eingeben.');
    if (!ok) return;
    b.zielTage = n;
  } else if (f === 'kundeId') {
    b.kundeId = el.value || null;
  } else {
    b[f] = el.value;
  }
  geaendert(b);
}

function posFeld(el) {
  const b = findeBeleg(aktuellerBeleg);
  if (!b || b.status === 'fertig') return;
  const box = el.closest('[data-pos]');
  const p = b.positionen.find((x) => x.id === box.dataset.pos);
  if (!p) return;
  const f = el.dataset.posFeld;
  if (f === 'text' || f === 'einheit') {
    p[f] = el.value;
  } else {
    const n = zahlLesen(el.value);
    const meldung = {
      menge: 'Menge als Zahl eingeben, z. B. 1 oder 1,5.',
      preis: 'Preis als Zahl eingeben, z. B. 1.900 oder 49,00.',
      rabatt: 'Rabatt in Prozent eingeben, zwischen 0 und 100.',
    }[f];
    if (Number.isNaN(n) || (f === 'rabatt' && n !== null && (n < 0 || n > 100))) {
      feldFehler(el, meldung);
      return;
    }
    feldFehler(el, '');
    if (f === 'menge') p.menge = n ?? 0;
    else if (f === 'rabatt') p.rabatt = n ?? 0;
    else p.preisCent = Math.round((n ?? 0) * 100);
    box.querySelector('[data-betrag]').textContent = euro(betragPos(p));
    summenNeu(b);
  }
  geaendert(b);
}

function rabattFeld(el) {
  const b = findeBeleg(aktuellerBeleg);
  if (!b || b.status === 'fertig') return;
  if (!b.rabatt) b.rabatt = leererRabatt();
  if (el.dataset.rabatt === 'text') {
    b.rabatt.text = el.value;
  } else {
    const feld = $('#f-rabatt-wert');
    const art = $('#f-rabatt-art').value;
    const n = zahlLesen(feld.value);
    const ok = !Number.isNaN(n) && (n === null || (n >= 0 && (art === 'betrag' || n <= 100)));
    feldFehler(feld, ok ? '' : art === 'betrag' ? 'Rabatt als Betrag eingeben, z. B. 50 oder 49,90.' : 'Rabatt in Prozent eingeben, zwischen 0 und 100.');
    if (!ok) return;
    b.rabatt.art = art;
    b.rabatt.wert = art === 'betrag' ? Math.round((n ?? 0) * 100) : n ?? 0;
  }
  summenNeu(b);
  geaendert(b);
}

function positionenNeu(b, fokusId) {
  $('#positionen').innerHTML = positionenHtml(b);
  summenNeu(b);
  if (fokusId) {
    const el = document.getElementById(`p-${fokusId}-text`);
    if (el) el.focus();
  }
  geaendert(b);
}

function pruefeBeleg(b) {
  const fehler = [];
  const warnung = [];
  const e = stand.einstellungen;
  const k = findeKunde(b.kundeId);
  if (!k) fehler.push('Wähl einen Kunden aus.');
  else if (!k.strasse || !k.plz || !k.ort) fehler.push(`Beim Kunden „${k.firma}“ fehlt die Anschrift. Ergänze sie unter Kunden.`);
  if (!e.firma || !e.strasse || !e.plz || !e.ort) fehler.push('Deine Absenderdaten sind unvollständig. Ergänze sie in den Einstellungen.');
  if (!b.datum) fehler.push('Das Datum fehlt.');
  if (!b.positionen.some((p) => String(p.text).trim())) fehler.push('Trag mindestens eine Leistung ein.');
  if (b.positionen.some((p) => !String(p.text).trim() && p.preisCent)) fehler.push('Eine Position hat einen Preis, aber keine Beschreibung.');
  if (istRechnungsart(b)) {
    if (!e.steuernummer) warnung.push('In den Einstellungen fehlt deine Steuernummer.');
    if (b.art === 'rechnung' && !e.iban) warnung.push('In den Einstellungen fehlt deine IBAN.');
  }
  if (e.iban && !ibanGueltig(e.iban)) warnung.push('Die IBAN in den Einstellungen stimmt nicht.');
  if (summe(b) === 0) warnung.push('Der Gesamtbetrag ist 0,00 €.');
  if (b.datum && jahrVon(b.datum) !== aktJahr()) warnung.push(`Das Datum liegt im Jahr ${jahrVon(b.datum)}. Die Nummer kommt aus dem Nummernkreis dieses Jahres.`);
  return { fehler, warnung };
}

function festschreibenFragen(b) {
  const { fehler, warnung } = pruefeBeleg(b);
  if (fehler.length) {
    dialog(`<h2>Noch nicht fertig</h2>
      <ul class="liste-fehler">${fehler.map((f) => `<li>${h(f)}</li>`).join('')}</ul>
      <div class="aktionen"><button type="button" class="knopf" data-aktion="dialog-zu">Verstanden</button></div>`);
    return;
  }
  const nr = naechsteNummer(b.art, jahrVon(b.datum)).text;
  const korrektur = istRechnungsart(b) ? 'Fehler korrigierst du danach mit einer Stornorechnung.' : 'Für Änderungen kopierst du den Beleg danach als neuen Entwurf.';
  dialog(`<h2>${h(ARTEN[b.art].name)} festschreiben</h2>
    <p>Der Beleg bekommt die Nummer <b>${h(nr)}</b> und lässt sich danach nicht mehr ändern. ${korrektur}</p>
    ${warnung.length ? `<p><b>Bitte prüfen:</b></p><ul>${warnung.map((w) => `<li>${h(w)}</li>`).join('')}</ul>` : ''}
    <div class="aktionen">
      <button type="button" class="knopf" data-aktion="festschreiben-ja">Festschreiben</button>
      <button type="button" class="knopf knopf-zweit" data-aktion="dialog-zu">Abbrechen</button>
    </div>`);
}

async function festschreiben(b) {
  b.positionen = b.positionen.filter((p) => String(p.text).trim());
  const n = naechsteNummer(b.art, jahrVon(b.datum));
  stand.zaehler[n.schluessel] = n.n;
  b.nummer = n.text;
  b.status = 'fertig';
  b.festAm = new Date().toISOString();
  b.fest = { absender: absenderAktuell(), empfaenger: kopie(findeKunde(b.kundeId)) };
  if (b.art === 'storno' && b.bezugId) {
    const original = findeBeleg(b.bezugId);
    if (original) original.storniertDurch = b.id;
  }
  dialogZu();
  speicher.merken();
  zeigeBeleg(b.id);
  const ok = await speicher.jetzt();
  toast(ok || speicher.modus === 'lokal'
    ? `${ARTEN[b.art].name} ${b.nummer} ist festgeschrieben.`
    : `${b.nummer} ist vergeben, aber noch nicht gespeichert. Erst die PDF machen, wenn oben „Gespeichert“ steht.`);
}

function entwurfLoeschen(b) {
  const i = stand.belege.indexOf(b);
  stand.belege.splice(i, 1);
  speicher.merken();
  location.hash = '#/belege';
  toast('Entwurf gelöscht.', 'Rückgängig', () => {
    stand.belege.splice(i, 0, b);
    speicher.merken();
    location.hash = `#/beleg/${b.id}`;
  });
}

// ---------- Kunden ----------
function zeigeKunden() {
  aktuellerBeleg = null;
  const liste = [...stand.kunden].sort((a, b) => a.firma.localeCompare(b.firma, 'de'));
  inhalt(`
    <div class="kopfzeile"><h1>Kunden</h1><button type="button" class="knopf" data-aktion="kunde-neu">Kunde anlegen</button></div>
    ${liste.length ? `
    <table class="liste kundenliste">
      <thead><tr><th>Firma oder Name</th><th>Ansprechpartner</th><th>Ort</th><th>E-Mail</th></tr></thead>
      <tbody>${liste.map((k) => `<tr>
        <td><button type="button" class="knopf-text" data-aktion="kunde-bearbeiten" data-id="${h(k.id)}">${h(k.firma)}</button></td>
        <td>${h(k.ansprechpartner)}</td>
        <td>${h([k.plz, k.ort].filter(Boolean).join(' '))}</td>
        <td>${h(k.email)}</td>
      </tr>`).join('')}</tbody>
    </table>` : '<p class="leer">Noch keine Kunden. Leg deinen ersten Kunden an.</p>'}
  `);
}

function kundeDialog(k, danach) {
  const neu = !k;
  const w = k || { firma: '', ansprechpartner: '', strasse: '', plz: '', ort: '', email: '', anrede: '', notiz: '' };
  const f = (name, label, opt = {}) => `
    <div class="feld">
      <label for="k-${name}">${h(label)}${opt.frei ? ` <span class="frei">(${h(opt.frei)})</span>` : ''}</label>
      ${opt.mehrzeilig
        ? `<textarea id="k-${name}" name="${name}" rows="3">${h(w[name])}</textarea>`
        : `<input id="k-${name}" name="${name}" value="${h(w[name])}"${opt.attr || ''}>`}
    </div>`;
  dialog(`
    <form class="formular" id="kunde-form" novalidate>
      <h2>${neu ? 'Kunde anlegen' : 'Kunde bearbeiten'}</h2>
      ${f('firma', 'Firma oder Name', { attr: ' autocomplete="off"' })}
      ${f('ansprechpartner', 'Ansprechpartner', { frei: 'optional', attr: ' autocomplete="off"' })}
      ${f('strasse', 'Straße und Hausnummer', { attr: ' autocomplete="off"' })}
      <div class="felder-2">
        ${f('plz', 'PLZ', { attr: ' inputmode="numeric" autocomplete="off"' })}
        ${f('ort', 'Ort', { attr: ' autocomplete="off"' })}
      </div>
      ${f('email', 'E-Mail', { frei: 'optional', attr: ' type="email" autocomplete="off"' })}
      ${f('anrede', 'Briefanrede', { frei: 'leer: Guten Tag,', attr: ' placeholder="z. B. Hallo Elfi, hallo Rita," autocomplete="off"' })}
      ${f('notiz', 'Notiz', { frei: 'nur für dich', mehrzeilig: true })}
      <div class="aktionen">
        <button type="submit" class="knopf">Speichern</button>
        <button type="button" class="knopf knopf-zweit" data-aktion="dialog-zu">Abbrechen</button>
        ${neu ? '' : '<button type="button" class="knopf-text gefahr" data-aktion="kunde-loeschen">Kunde löschen</button>'}
      </div>
    </form>`);
  const form = $('#kunde-form');
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const werte = Object.fromEntries([...new FormData(form)].map(([n, v]) => [n, String(v).trim()]));
    let ok = true;
    feldFehler(form.elements.firma, werte.firma ? '' : 'Bitte Firma oder Namen eintragen.');
    if (!werte.firma) ok = false;
    const mailOk = !werte.email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(werte.email);
    feldFehler(form.elements.email, mailOk ? '' : 'Die E-Mail-Adresse sieht unvollständig aus, z. B. name@firma.de.');
    if (!mailOk) ok = false;
    if (!ok) {
      form.querySelector('[aria-invalid="true"]').focus();
      return;
    }
    let kunde = k;
    if (neu) {
      kunde = { id: neueId(), ...werte };
      stand.kunden.push(kunde);
    } else {
      Object.assign(kunde, werte);
    }
    speicher.merken();
    dialogZu();
    if (danach) danach(kunde);
    else zeigeKunden();
    toast(neu ? `${kunde.firma} angelegt.` : `${kunde.firma} gespeichert.`);
  });
  form.dataset.kundeId = neu ? '' : k.id;
}

function kundeLoeschen(id) {
  const i = stand.kunden.findIndex((k) => k.id === id);
  if (i < 0) return;
  const [k] = stand.kunden.splice(i, 1);
  speicher.merken();
  dialogZu();
  zeigeKunden();
  toast(`${k.firma} gelöscht.`, 'Rückgängig', () => {
    stand.kunden.splice(i, 0, k);
    speicher.merken();
    zeigeKunden();
  });
}

// ---------- Einstellungen ----------
function eFeld(pfad, label, opt = {}) {
  const wert = pfad.split('.').reduce((o, k) => (o == null ? o : o[k]), stand.einstellungen) ?? '';
  const id = `e-${pfad.replace(/\./g, '-')}`;
  const frei = opt.frei ? ` <span class="frei">(${h(opt.frei)})</span>` : '';
  const feld = opt.mehrzeilig
    ? `<textarea id="${id}" data-einstellung="${pfad}" rows="${opt.zeilen || 3}">${h(wert)}</textarea>`
    : `<input id="${id}" data-einstellung="${pfad}" value="${h(wert)}"${opt.attr || ''}>`;
  return `<div class="feld"><label for="${id}">${h(label)}${frei}</label>${feld}</div>`;
}

function zeigeEinstellungen() {
  aktuellerBeleg = null;
  const jahr = aktJahr();
  const p = stand.einstellungen.praefix;
  const nummern = Object.entries(KREISE).map(([kreis, name]) => `
    <div class="felder-2">
      ${eFeld(`praefix.${kreis}`, `Kürzel ${name}`, { attr: ' autocomplete="off" maxlength="6"' })}
      <div class="feld"><label for="e-nr-${kreis}">Nächste Nummer ${jahr}</label><input id="e-nr-${kreis}" data-naechste="${kreis}" inputmode="numeric" autocomplete="off" value="${(Number(stand.zaehler[`${p[kreis]}-${jahr}`]) || 0) + 1}"></div>
    </div>`).join('');
  const texte = Object.entries(ARTEN).map(([art, a]) => `
    <h3>${h(a.name)}</h3>
    ${eFeld(`texte.${art}.einleitung`, 'Einleitung', { mehrzeilig: true, zeilen: 2 })}
    ${eFeld(`texte.${art}.schluss`, 'Schlusstext', { mehrzeilig: true, zeilen: 5 })}`).join('');

  inhalt(`
    <div class="kopfzeile"><h1>Einstellungen</h1></div>
    <div class="einstellungen">
      <section class="block">
        <h2>Absender</h2>
        ${eFeld('firma', 'Geschäftsbezeichnung')}
        ${eFeld('inhaber', 'Inhaber')}
        ${eFeld('strasse', 'Straße und Hausnummer')}
        <div class="felder-2">${eFeld('plz', 'PLZ', { attr: ' inputmode="numeric"' })}${eFeld('ort', 'Ort')}</div>
        ${eFeld('telefon', 'Telefon')}
        ${eFeld('email', 'E-Mail')}
        ${eFeld('web', 'Website')}
      </section>
      <section class="block">
        <h2>Steuer</h2>
        ${eFeld('steuernummer', 'Steuernummer', { frei: 'steht im Fuß jeder Rechnung', attr: ' autocomplete="off"' })}
        ${eFeld('hinweisSteuer', 'Hinweis zur Umsatzsteuer', { mehrzeilig: true, zeilen: 2 })}
      </section>
      <section class="block">
        <h2>Bankverbindung</h2>
        ${eFeld('kontoinhaber', 'Kontoinhaber')}
        ${eFeld('bank', 'Bank')}
        ${eFeld('iban', 'IBAN', { attr: ' autocomplete="off" spellcheck="false"' })}
        ${eFeld('bic', 'BIC', { attr: ' autocomplete="off" spellcheck="false"' })}
        <p class="frei klein">Diese Angaben liegen nur auf deinem Server und stehen im Fuß deiner Belege.</p>
      </section>
      <section class="block">
        <h2>Fristen</h2>
        <div class="felder-2">
          ${eFeld('zielTage', 'Zahlungsziel in Tagen', { attr: ' inputmode="numeric"' })}
          ${eFeld('gueltigTage', 'Angebote gültig für Tage', { attr: ' inputmode="numeric"' })}
        </div>
      </section>
      <section class="block">
        <h2>Nummern</h2>
        <p class="frei klein">Aufbau: Kürzel, Jahr, laufende Nummer. Beispiel: ${h(nummerText(p.rechnung, jahr, 1))}. Jedes Jahr beginnt wieder bei 001.</p>
        ${nummern}
      </section>
      <section class="block">
        <h2>Texte</h2>
        <p class="frei klein">Gelten für neue Entwürfe. Platzhalter: {nummer}, {faellig}, {gueltig}, {bezug}, {betrag}. Eine Leerzeile beginnt einen neuen Absatz.</p>
        ${texte}
      </section>
      <section class="block">
        <h2>Sicherung</h2>
        <p>Bei Änderungen legt der Server höchstens einmal pro Stunde eine Sicherung an und behält die letzten 72. Zusätzlich kannst du alles als Datei herunterladen, zum Beispiel einmal im Monat.</p>
        <div class="aktionen">
          <button type="button" class="knopf knopf-zweit" data-aktion="sicherung-runter">Sicherung herunterladen</button>
          <button type="button" class="knopf-text" data-aktion="sicherung-rein">Sicherung einspielen</button>
          <input type="file" id="sicherung-datei" accept=".json,application/json" hidden>
        </div>
      </section>
    </div>
  `);
}

function einstellungFeld(el) {
  const pfad = el.dataset.einstellung.split('.');
  let ziel = stand.einstellungen;
  for (const k of pfad.slice(0, -1)) ziel = ziel[k];
  const schluessel = pfad[pfad.length - 1];
  if (schluessel === 'zielTage' || schluessel === 'gueltigTage') {
    const n = zahlLesen(el.value);
    const ok = n !== null && Number.isInteger(n) && n >= 0 && n <= 365;
    feldFehler(el, ok ? '' : 'Bitte eine ganze Zahl zwischen 0 und 365 eingeben.');
    if (!ok) return;
    ziel[schluessel] = n;
  } else if (pfad[0] === 'praefix') {
    const wert = el.value.trim().toUpperCase();
    const ok = /^[A-Z0-9]{1,6}$/.test(wert);
    feldFehler(el, ok ? '' : 'Nur Buchstaben und Ziffern, höchstens 6 Zeichen.');
    if (!ok) return;
    ziel[schluessel] = wert;
    const nf = $(`[data-naechste="${schluessel}"]`);
    if (nf) nf.value = (Number(stand.zaehler[`${wert}-${aktJahr()}`]) || 0) + 1;
  } else {
    ziel[schluessel] = el.value;
    if (schluessel === 'iban' && el.getAttribute('aria-invalid') && (!el.value || ibanGueltig(el.value))) feldFehler(el, '');
  }
  speicher.merken();
}

function naechsteSetzen(el) {
  const kreis = el.dataset.naechste;
  const jahr = aktJahr();
  const p = stand.einstellungen.praefix[kreis];
  const n = zahlLesen(el.value);
  if (n === null || !Number.isInteger(n) || n < 1 || n > 99999) {
    feldFehler(el, 'Bitte eine ganze Zahl ab 1 eingeben.');
    return;
  }
  const text = nummerText(p, jahr, n);
  if (stand.belege.some((b) => b.nummer === text)) {
    feldFehler(el, `Die Nummer ${text} ist schon vergeben.`);
    return;
  }
  feldFehler(el, '');
  stand.zaehler[`${p}-${jahr}`] = n - 1;
  speicher.merken();
}

function sicherungEinspielen(datei) {
  if (!datei) return;
  datei.text().then((text) => {
    let d;
    try {
      d = JSON.parse(text);
    } catch (e) {
      d = null;
    }
    if (!d || !Array.isArray(d.belege) || !Array.isArray(d.kunden)) {
      toast('Diese Datei ist keine Sicherung aus dem Büro.');
      return;
    }
    dialog(`<h2>Sicherung einspielen</h2>
      <p>Die Sicherung enthält ${d.belege.length} Belege und ${d.kunden.length} Kunden. Alle aktuellen Daten werden durch die Sicherung ersetzt.</p>
      <div class="aktionen">
        <button type="button" class="knopf" data-aktion="sicherung-ja">Sicherung einspielen</button>
        <button type="button" class="knopf knopf-zweit" data-aktion="dialog-zu">Abbrechen</button>
      </div>`);
    sicherungEinspielen.wartend = d;
  });
}

// ---------- Dialog und Meldungen ----------
function dialog(html) {
  const d = $('#dialog');
  d.innerHTML = html;
  if (!d.open) d.showModal();
  const erstes = d.querySelector('input, select, textarea, button');
  if (erstes) erstes.focus();
}
function dialogZu() {
  const d = $('#dialog');
  if (d && d.open) d.close();
}

let toastTimer = 0;
function toast(text, knopf, aktion) {
  const t = $('#toast');
  t.innerHTML = `<span>${h(text)}</span>${knopf ? `<button type="button">${h(knopf)}</button>` : ''}`;
  t.hidden = false;
  if (knopf) {
    t.querySelector('button').addEventListener('click', () => {
      t.hidden = true;
      aktion();
    });
  }
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, knopf ? 8000 : 5000);
}

function zeigeSchutzFehlt() {
  $$('.leiste nav a').forEach((a) => a.removeAttribute('aria-current'));
  zeigeStatus('fehler', 'Nicht gespeichert');
  inhalt(`<h1>Passwortschutz fehlt</h1>
    <p>Der Ordner /buero/ ist noch nicht mit Benutzername und Passwort geschützt. Solange das so ist, zeigt und speichert das Büro keine Daten.</p>
    <p>Richte im KAS von ALL-INKL den Verzeichnisschutz für den Ordner <b>buero</b> ein und lade die Seite danach neu. Die Schritte stehen in LIESMICH.md.</p>`);
}

function zeigeKonflikt() {
  zeigeStatus('fehler', 'Nicht gespeichert: in einem anderen Fenster geändert');
  dialog(`<h2>In einem anderen Fenster geändert</h2>
    <p>Das Büro ist noch woanders offen, zum Beispiel am Handy, und dort wurde gespeichert. Damit nichts überschrieben wird, speichert dieses Fenster nicht mehr.</p>
    <p>Lade die Seite neu. Deine letzte Änderung in diesem Fenster geht dabei verloren.</p>
    <div class="aktionen"><button type="button" class="knopf" data-aktion="neu-laden">Seite neu laden</button></div>`);
}

// ---------- Klicks ----------
const AKTIONEN = {
  'neu': (el) => neuerBeleg(el.dataset.art),
  'filter': (el) => { belegFilter = el.dataset.wert; zeigeBelege(); },
  'csv': () => csvHerunterladen(steuerJahr),
  'dialog-zu': () => dialogZu(),
  'neu-laden': () => { speicher.offen = false; location.reload(); },

  'pos-neu': () => {
    const b = findeBeleg(aktuellerBeleg);
    const p = leerePosition();
    b.positionen.push(p);
    positionenNeu(b, p.id);
  },
  'pos-weg': (el) => {
    const b = findeBeleg(aktuellerBeleg);
    const i = b.positionen.findIndex((p) => p.id === el.closest('[data-pos]').dataset.pos);
    const [weg] = b.positionen.splice(i, 1);
    positionenNeu(b);
    toast(`Position ${i + 1} entfernt.`, 'Rückgängig', () => {
      b.positionen.splice(i, 0, weg);
      if (aktuellerBeleg === b.id) positionenNeu(b, weg.id);
      else speicher.merken();
    });
  },
  'pos-hoch': (el) => {
    const b = findeBeleg(aktuellerBeleg);
    const i = b.positionen.findIndex((p) => p.id === el.closest('[data-pos]').dataset.pos);
    if (i < 1) return;
    [b.positionen[i - 1], b.positionen[i]] = [b.positionen[i], b.positionen[i - 1]];
    positionenNeu(b, b.positionen[i - 1].id);
  },
  'kunde-neu-im-beleg': () => {
    const b = findeBeleg(aktuellerBeleg);
    kundeDialog(null, (k) => {
      b.kundeId = k.id;
      geaendert(b);
      zeigeBeleg(b.id);
    });
  },
  'festschreiben': () => festschreibenFragen(findeBeleg(aktuellerBeleg)),
  'festschreiben-ja': () => festschreiben(findeBeleg(aktuellerBeleg)),
  'pdf': () => drucken(findeBeleg(aktuellerBeleg)),
  'entwurf-loeschen': () => entwurfLoeschen(findeBeleg(aktuellerBeleg)),

  'zahlung-ok': () => {
    const b = findeBeleg(aktuellerBeleg);
    const feld = $('#f-bezahlt');
    if (!feld.value) {
      feldFehler(feld, 'Bitte das Datum wählen, an dem das Geld kam.');
      return;
    }
    b.bezahltAm = feld.value;
    speicher.merken();
    zeigeBeleg(b.id);
    toast(`${b.nummer} als ${b.art === 'storno' ? 'erstattet' : 'bezahlt'} markiert.`);
  },
  'zahlung-weg': () => {
    const b = findeBeleg(aktuellerBeleg);
    const vorher = b.bezahltAm;
    b.bezahltAm = '';
    speicher.merken();
    zeigeBeleg(b.id);
    toast('Zahlung zurückgenommen.', 'Rückgängig', () => {
      b.bezahltAm = vorher;
      speicher.merken();
      if (aktuellerBeleg === b.id) zeigeBeleg(b.id);
    });
  },
  'folge-auftrag': () => folgeBeleg(findeBeleg(aktuellerBeleg), 'auftrag'),
  'folge-rechnung': () => folgeBeleg(findeBeleg(aktuellerBeleg), 'rechnung'),
  'stornieren': () => stornieren(findeBeleg(aktuellerBeleg)),
  'kopieren': () => {
    const q = findeBeleg(aktuellerBeleg);
    neuerBeleg(q.art === 'storno' ? 'rechnung' : q.art, {
      kundeId: q.kundeId,
      betreff: q.betreff,
      leistung: q.leistung,
      positionen: q.art === 'storno' ? q.positionen.map((p) => ({ ...p, preisCent: -p.preisCent })) : q.positionen,
      rabatt: q.rabatt,
    });
  },

  'kunde-neu': () => kundeDialog(null),
  'kunde-bearbeiten': (el) => kundeDialog(findeKunde(el.dataset.id)),
  'kunde-loeschen': () => kundeLoeschen($('#kunde-form').dataset.kundeId),

  'sicherung-runter': () => herunterladen(JSON.stringify(stand, null, 2), `buero-sicherung-${heute()}.json`, 'application/json'),
  'sicherung-rein': () => $('#sicherung-datei').click(),
  'sicherung-ja': () => {
    stand = normalisieren(sicherungEinspielen.wartend);
    sicherungEinspielen.wartend = null;
    dialogZu();
    speicher.merken();
    zeigeEinstellungen();
    toast('Sicherung eingespielt.');
  },
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-aktion]');
  if (!el) return;
  const aktion = AKTIONEN[el.dataset.aktion];
  if (!aktion) return;
  e.preventDefault();
  aktion(el, e);
});

document.addEventListener('input', (e) => {
  const el = e.target;
  if (el.dataset.feld) belegFeld(el);
  else if (el.dataset.posFeld) posFeld(el);
  else if (el.dataset.rabatt) rabattFeld(el);
  else if (el.dataset.einstellung) einstellungFeld(el);
  else if (el.dataset.naechste) naechsteSetzen(el);
  else if (el.id === 'steuer-jahr') {
    steuerJahr = Number(el.value);
    zeigeBelege();
  }
});

document.addEventListener('change', (e) => {
  const el = e.target;
  if (el.id === 'sicherung-datei') {
    sicherungEinspielen(el.files[0]);
    el.value = '';
    return;
  }
  if (el.dataset.einstellung === 'iban') {
    feldFehler(el, !el.value || ibanGueltig(el.value) ? '' : 'Die IBAN stimmt nicht. Prüf die Ziffern.');
    return;
  }
  if (['menge', 'preis', 'rabatt'].includes(el.dataset.posFeld) && el.getAttribute('aria-invalid') !== 'true') {
    const b = findeBeleg(aktuellerBeleg);
    const p = b && b.positionen.find((x) => x.id === el.closest('[data-pos]').dataset.pos);
    if (!p) return;
    if (el.dataset.posFeld === 'menge') el.value = mengeDe(p.menge);
    else if (el.dataset.posFeld === 'preis') el.value = preisFeld(p.preisCent);
    else el.value = Number(p.rabatt) ? mengeDe(p.rabatt) : '';
    return;
  }
  if (el.dataset.rabatt && el.dataset.rabatt !== 'text') {
    const b = findeBeleg(aktuellerBeleg);
    const feld = $('#f-rabatt-wert');
    if (!b || !b.rabatt || !feld || feld.getAttribute('aria-invalid') === 'true') return;
    const r = b.rabatt;
    feld.value = Number(r.wert) ? (r.art === 'betrag' ? preisFeld(r.wert) : mengeDe(r.wert)) : '';
  }
});

// ---------- Start ----------
async function start() {
  try {
    stand = normalisieren(await speicher.laden());
  } catch (e) {
    if (e.message === 'schutz_fehlt') {
      speicher.gesperrt = true;
      zeigeSchutzFehlt();
      return;
    }
    inhalt(`<h1>Laden fehlgeschlagen</h1><p>Das Büro konnte die Daten nicht laden. Prüf die Verbindung und lade die Seite neu.</p><p class="frei">Fehler: ${h(e.message)}</p>`);
    zeigeStatus('fehler', 'Nicht geladen');
    return;
  }
  zeigeStatus('gespeichert');
  window.addEventListener('hashchange', () => zeigen(true));
  if (!location.hash) location.hash = '#/belege';
  else zeigen();
}

document.addEventListener('DOMContentLoaded', start);
