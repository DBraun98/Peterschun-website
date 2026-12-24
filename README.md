# peterschun.com

Website von Peterschun Websites & IT-Beratung. Stand: 24.12.2026.

**Jeder Push auf `main` geht sofort live** (GitHub Action, FTPS nach ALL-INKL).

## Was wo liegt

| Datei | Inhalt |
|---|---|
| `index.html` | Startseite. Gestaltung in `assets/buehne.css`, Bühnenlicht in `assets/buehne.js` |
| `website-paket/`, `404.html` | älterer Stil, `assets/start.css` |
| `maler/`, `elektro/` und die anderen Branchenseiten, `verein/`, `danke/` | noch älterer Stil, `assets/site.css`, nicht bei Google |
| `kontakt/senden.php` | nimmt alle Kontaktformulare an, siehe unten |
| `assets/formular.js` | Versand der Formulare im Browser |
| `assets/kampagne.js` | Code aus den Briefen (`?bid=`) in die Formulare übernehmen |
| `buero/` | Rechnungs- und Angebotstool, eigene Anleitung in `buero/LIESMICH.md` |

## Kontaktformular

Browser, dann `kontakt/senden.php`, dann Brevo **und** Mail an dennis@peterschun.com.

- Empfänger und Absender der Mail stehen oben in `kontakt/senden.php`.
- In der Mail steht, ob der Eintrag in Brevo geklappt hat. Antworten geht direkt an den Kunden.
- Die Feldnamen in Großbuchstaben (`NACHNAME`, `EMAIL`, `ANLIEGEN` usw.) sind die Attribute in Brevo. `BETRIEBS_ID` ist dort Pflicht und darf nie leer sein, daher der Vorgabewert `ohne-code`.
- Spamschutz: unsichtbares Feld, signierte Zeitmarke, Obergrenze (5 pro Stunde je Anschluss, 60 am Tag), Prüfung auf auffällige Texte. Verdächtiges kommt mit `[Spamverdacht]` im Betreff und landet nicht in Brevo.
- `kontakt/daten/` füllt der Server selbst (Schlüssel, Zähler). Nichts davon ins Repo legen, es ist öffentlich.

## Preise ändern

Startseite: im Abschnitt `#preise`, im Kopfbereich („Ab 999 €“), in der Beschreibung und im Firmen-Steckbrief (`application/ld+json`) oben in `index.html`. Vorschaubild: `assets/og-buehne.jpg`.
