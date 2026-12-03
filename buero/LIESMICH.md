# Büro: Angebote, Auftragsbestätigungen, Rechnungen

Adresse: https://peterschun.com/buero/ (nur mit Passwort)

## Einmal einrichten

1. In GitHub Desktop committen und pushen. GitHub lädt den Ordner `buero` wie den Rest der Website automatisch zu ALL-INKL hoch.
2. Passwortschutz anlegen: Im KAS von ALL-INKL einen Verzeichnisschutz für den Ordner `peterschun.com/buero` einrichten, mit eigenem Benutzernamen und einem langen Passwort aus deinem Passwortmanager. Der Menüpunkt heißt meines Wissens „Verzeichnisschutz“ und liegt unter „Tools“. Findest du ihn dort nicht, such in der ALL-INKL-Hilfe danach.
3. https://peterschun.com/buero/ öffnen. Der Browser fragt nach Benutzername und Passwort. Steht stattdessen „Passwortschutz fehlt“ da, ist Schritt 2 noch nicht aktiv. Bis dahin zeigt und speichert das Büro keine Daten.
4. Unter **Einstellungen** Steuernummer, Bank, IBAN und BIC eintragen. Die Absenderdaten sind aus dem Impressum schon vorausgefüllt.

## So läuft es

- **Rechnung schreiben** oder **Angebot schreiben**: Es entsteht ein Entwurf. Jede Änderung wird automatisch gespeichert, oben rechts steht „Gespeichert“.
- **Festschreiben**: Der Beleg bekommt seine Nummer (zum Beispiel RE-2026-001) und lässt sich danach nicht mehr ändern.
- **PDF speichern**: Im Druckfenster „Als PDF sichern“ wählen, die Datei in den Kundenordner legen und per Mail verschicken. Diese PDF ist dein Beleg für die Steuer.
- **Geld ist da**: Datum eintragen und „Als bezahlt markieren“.
- **Fehler in einer festgeschriebenen Rechnung**: „Stornieren“, die Stornorechnung festschreiben und verschicken, dann eine neue Rechnung schreiben.
- **Angebot angenommen**: „Auftragsbestätigung erstellen“ oder direkt „Rechnung erstellen“. Kunde und Positionen werden übernommen.
- **Jahresende**: Unter Belege bei „Für die Steuer“ die Rechnungsliste als CSV herunterladen und mit den PDFs an Frau Fahrenholz schicken. Gezählt wird der Tag, an dem das Geld kam.

Entwürfe sind mit „Entwurf, nicht versenden“ markiert und haben noch keine Nummer.

## Wo die Daten liegen

- Auf deinem Server in `buero/daten/stand.php`. Der Ordner ist zusätzlich gesperrt, die Datei liefert beim direkten Aufruf nichts aus.
- Sicherungen in `buero/daten/sicherungen/`: höchstens eine pro Stunde, die letzten 72 bleiben.
- Nichts davon liegt im GitHub-Repo. Im Code steht nichts Geheimes.
- Zusätzlich unter Einstellungen „Sicherung herunterladen“, zum Beispiel einmal im Monat.

## Wenn etwas hakt

- **Oben auf dem PDF steht die Adresse der Seite**: Im Druckfenster „Kopf- und Fußzeilen“ ausschalten.
- **„Passwortschutz fehlt“, obwohl der Browser nach dem Passwort gefragt hat**: In `api.php` die Zeile `const SCHUTZ_PRUEFEN = true;` auf `false` setzen. Nur in diesem Fall, und vorher prüfen, dass `/buero/` wirklich nach dem Passwort fragt.
- **„Der Ordner daten ist auf dem Server nicht beschreibbar“**: Im FTP-Programm die Rechte von `buero/daten` prüfen (755).
- **„In einem anderen Fenster geändert“**: Das Büro war zweimal offen, zum Beispiel am Handy und am Mac. Seite neu laden.
- **„Testmodus“ oben rechts**: Du hast `index.html` direkt vom Rechner geöffnet. Dann wird nur im Browser gespeichert.
