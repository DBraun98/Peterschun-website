<?php
/*
 * Speicher für das Büro (peterschun.com/buero/).
 *
 * Eine JSON-Datei für einen Nutzer: daten/stand.php.
 * Die Datei beginnt mit einer PHP-Sperrzeile. Wird sie direkt
 * aufgerufen, liefert der Server nichts aus. Zusätzlich sperrt
 * daten/.htaccess den Ordner.
 *
 * Wichtig: Der Ordner buero/ muss im KAS per Verzeichnisschutz
 * (Benutzername und Passwort) geschützt sein. Ohne angemeldeten
 * Nutzer liefert diese Datei nichts aus und speichert nichts.
 *
 * GET  api.php  -> {"rev": 12, "daten": {...}}
 * POST api.php  {"basis": 12, "daten": {...}} -> {"rev": 13}
 *               409, wenn inzwischen jemand anderes gespeichert hat.
 */

declare(strict_types=1);

// Nur auf false setzen, wenn der Browser beim Öffnen von /buero/
// nach dem Passwort fragt und trotzdem „Passwortschutz fehlt“ erscheint.
const SCHUTZ_PRUEFEN = true;

const MAX_BYTES = 5000000;          // 5 MB
const SICHERUNG_ABSTAND = 3600;     // höchstens eine Sicherung pro Stunde
const SICHERUNGEN_BEHALTEN = 72;
const SPERRZEILE = "<?php http_response_code(404); exit; ?>\n";

date_default_timezone_set('Europe/Berlin');

$ordner = __DIR__ . '/daten';
$datei = $ordner . '/stand.php';
$sicherungen = $ordner . '/sicherungen';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('X-Robots-Tag: noindex, nofollow');
header('Referrer-Policy: no-referrer');

function antwort(int $code, array $inhalt): void
{
    http_response_code($code);
    echo json_encode($inhalt, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

// 1. Nur mit Anmeldung über den Verzeichnisschutz
if (SCHUTZ_PRUEFEN) {
    $nutzer = $_SERVER['REMOTE_USER'] ?? $_SERVER['REDIRECT_REMOTE_USER'] ?? $_SERVER['PHP_AUTH_USER'] ?? '';
    if ($nutzer === '') {
        antwort(403, ['fehler' => 'schutz_fehlt']);
    }
}

// 2. Nur Anfragen aus dem Büro selbst. Fremde Seiten können diese
//    Kopfzeile nicht ohne Rückfrage des Browsers mitschicken.
if (($_SERVER['HTTP_X_BUERO'] ?? '') !== '1') {
    antwort(400, ['fehler' => 'kopfzeile_fehlt']);
}
$herkunft = $_SERVER['HTTP_ORIGIN'] ?? '';
if ($herkunft !== '') {
    $teile = parse_url($herkunft);
    $herkunftHost = ($teile['host'] ?? '') . (isset($teile['port']) ? ':' . $teile['port'] : '');
    if (strcasecmp($herkunftHost, (string)($_SERVER['HTTP_HOST'] ?? '')) !== 0) {
        antwort(403, ['fehler' => 'fremde_herkunft']);
    }
}

function lesen(string $datei): ?stdClass
{
    if (!is_file($datei)) {
        return null;
    }
    $roh = file_get_contents($datei);
    if ($roh === false) {
        return null;
    }
    $pos = strpos($roh, "\n");
    $json = $pos === false ? $roh : substr($roh, $pos + 1);
    $inhalt = json_decode($json);
    return $inhalt instanceof stdClass ? $inhalt : null;
}

$methode = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($methode === 'GET') {
    $inhalt = lesen($datei);
    antwort(200, ['rev' => (int)($inhalt->rev ?? 0), 'daten' => $inhalt->daten ?? null]);
}

if ($methode !== 'POST') {
    antwort(405, ['fehler' => 'methode']);
}

if (stripos((string)($_SERVER['CONTENT_TYPE'] ?? ''), 'application/json') !== 0) {
    antwort(415, ['fehler' => 'format']);
}
$roh = file_get_contents('php://input', false, null, 0, MAX_BYTES + 1);
if ($roh === false || strlen($roh) > MAX_BYTES) {
    antwort(413, ['fehler' => 'zu_gross']);
}
$anfrage = json_decode($roh);
if (!($anfrage instanceof stdClass) || !isset($anfrage->basis) || !(($anfrage->daten ?? null) instanceof stdClass)) {
    antwort(400, ['fehler' => 'ungueltig']);
}

if (!is_dir($ordner) && !@mkdir($ordner, 0700, true)) {
    antwort(500, ['fehler' => 'nicht_beschreibbar']);
}
$sperre = @fopen($ordner . '/.sperre', 'c');
if ($sperre === false) {
    antwort(500, ['fehler' => 'nicht_beschreibbar']);
}
flock($sperre, LOCK_EX);

$alt = lesen($datei);
$rev = (int)($alt->rev ?? 0);
if ((int)$anfrage->basis !== $rev) {
    antwort(409, ['fehler' => 'konflikt', 'rev' => $rev]);
}

// Alten Stand sichern, höchstens einmal pro SICHERUNG_ABSTAND
if ($alt !== null) {
    if (!is_dir($sicherungen)) {
        @mkdir($sicherungen, 0700, true);
    }
    $liste = glob($sicherungen . '/stand-*.php') ?: [];
    sort($liste);
    $letzte = end($liste);
    if ($letzte === false || filemtime($letzte) < time() - SICHERUNG_ABSTAND) {
        @copy($datei, $sicherungen . '/stand-' . date('Ymd-His') . '.php');
        $liste = glob($sicherungen . '/stand-*.php') ?: [];
        sort($liste);
        while (count($liste) > SICHERUNGEN_BEHALTEN) {
            @unlink(array_shift($liste));
        }
    }
}

$neu = ['rev' => $rev + 1, 'gespeichert' => date('c'), 'daten' => $anfrage->daten];
$json = json_encode($neu, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
$tmp = $datei . '.tmp';
if ($json === false || @file_put_contents($tmp, SPERRZEILE . $json) === false || !@rename($tmp, $datei)) {
    antwort(500, ['fehler' => 'nicht_beschreibbar']);
}

antwort(200, ['rev' => $rev + 1]);
