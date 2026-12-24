<?php
/*
 * Empfang der Kontaktformulare von peterschun.com.
 *
 * Ablauf bei einer Anfrage:
 *   1. Spamschutz (siehe unten)
 *   2. Kontakt in Brevo eintragen, dasselbe Formular wie bisher
 *   3. Mail an EMPFAENGER. Antworten geht direkt an den Absender der Anfrage.
 *
 * Eine Anfrage gilt als angekommen, wenn mindestens einer der beiden Wege
 * geklappt hat. In der Mail steht, ob der Eintrag in Brevo funktioniert hat.
 *
 * Spamschutz, ohne Captcha und ohne Cookies:
 *   - Spamfalle: Das unsichtbare Feld email_address_check muss leer sein.
 *   - Zeitmarke: /assets/formular.js holt beim ersten Tippen eine signierte
 *     Marke (GET ?marke=1). Ohne Marke, oder wenn das Absenden schneller als
 *     MIN_SEKUNDEN war, wird nichts verschickt.
 *   - Nur Anfragen von der eigenen Seite (Origin oder Referer).
 *   - Obergrenzen je Anschluss und insgesamt.
 *   - Auffaellige Texte (viele Links, HTML, fremde Schrift) kommen mit
 *     "[Spamverdacht]" im Betreff an und werden nicht in Brevo eingetragen.
 *
 * Schluessel und Zaehler liegen in kontakt/daten/, von aussen gesperrt.
 * Gespeichert wird nur ein Pruefwert der IP-Adresse, fuer hoechstens 24 Stunden.
 * Der Inhalt der Anfragen wird hier nicht gespeichert.
 */

declare(strict_types=1);

const EMPFAENGER = 'dennis@peterschun.com';
const ABSENDER = 'dennis@peterschun.com';
const ABSENDER_NAME = 'Website peterschun.com';

const BREVO_FORMULAR = 'https://5ef05d4b.sibforms.com/serve/MUIFAOG_kzF7gEfIKlfgpd4YHilKtta9MrncFHybxe9r6CNFog4uCSdHjVOCHAi2CbDOEfI6sT3NvslYu-EPuZFCr_Xpe6YeKYNn69Cg6x83BeqYD-tVsCveq2nKJkvJA7Xu9Pe-bIutdazfl6TURyAH5Kf-Uml3NOIwUeANCVkw9rrYBLKov-1M-BVN_nUVIpWchR8IECwDxZhqCQ==';
const BREVO_WARTEN = 8;             // Sekunden

const MIN_SEKUNDEN = 3;             // schneller fuellt kein Mensch das Formular aus
const MAX_SEKUNDEN = 86400;         // danach holt die Seite eine neue Marke
const MAX_JE_STUNDE = 5;            // je Anschluss
const MAX_JE_TAG = 60;              // alle zusammen
const MAX_LINKS = 4;                // ab dem fuenften Link: Spamverdacht

const SPERRZEILE = "<?php http_response_code(404); exit; ?>\n";

date_default_timezone_set('Europe/Berlin');

header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('X-Robots-Tag: noindex, nofollow');

/* ---------- Antworten ---------- */

function will_json(): bool
{
    return strpos((string)($_SERVER['HTTP_ACCEPT'] ?? ''), 'application/json') !== false;
}

function json_antwort(int $code, array $inhalt): void
{
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($inhalt, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function angekommen(): void
{
    if (will_json()) {
        json_antwort(200, ['success' => true]);
    }
    header('Location: /danke/', true, 303);
    exit;
}

function abgelehnt(int $code, string $feld, string $grund): void
{
    if (will_json()) {
        json_antwort($code, ['success' => false, 'errors' => [$feld => $grund]]);
    }
    // Ohne JavaScript: einfache Seite statt JSON.
    http_response_code($code);
    header('Content-Type: text/html; charset=utf-8');
    echo '<!DOCTYPE html><html lang="de"><head><meta charset="utf-8">'
        . '<meta name="viewport" content="width=device-width, initial-scale=1">'
        . '<meta name="robots" content="noindex"><title>Nicht gesendet | Peterschun</title>'
        . '<link rel="stylesheet" href="/assets/start.css?v=6"></head><body><main class="huelle start"><div class="start-text">'
        . '<h1>Das Senden hat nicht funktioniert.</h1>'
        . '<p class="start-unter">Schreib mir an <a href="mailto:dennis@peterschun.com">dennis@peterschun.com</a> '
        . 'oder ruf an: <a href="tel:+491777511060">0177 7511060</a>.</p>'
        . '<p><a href="/">Zur Startseite</a></p></div></main></body></html>';
    exit;
}

/* ---------- Ablage fuer Schluessel und Zaehler ---------- */

function daten_ordner(): ?string
{
    $ordner = __DIR__ . '/daten';
    if (!is_dir($ordner)) {
        @mkdir($ordner, 0700);
    }
    return is_dir($ordner) && is_writable($ordner) ? $ordner : null;
}

/* Der Schluessel entsteht beim ersten Aufruf auf dem Server.
   Er steht bewusst nicht im Code, das Repository ist oeffentlich. */
function schluessel(): ?string
{
    $ordner = daten_ordner();
    if ($ordner === null) {
        return null;
    }
    $griff = @fopen($ordner . '/schluessel.php', 'c+');
    if ($griff === false) {
        return null;
    }
    flock($griff, LOCK_EX);
    $roh = (string)stream_get_contents($griff);
    $wert = trim((string)substr($roh, strlen(SPERRZEILE)));
    if (strlen($wert) !== 64) {
        $wert = bin2hex(random_bytes(32));
        ftruncate($griff, 0);
        rewind($griff);
        fwrite($griff, SPERRZEILE . $wert . "\n");
        fflush($griff);
    }
    flock($griff, LOCK_UN);
    fclose($griff);
    return $wert;
}

function marke_pruefen(string $marke, string $schluessel): string
{
    $teile = explode('.', $marke);
    if (count($teile) !== 3 || !ctype_digit($teile[0])) {
        return 'fehlt';
    }
    $soll = hash_hmac('sha256', 'marke|' . $teile[0] . '|' . $teile[1], $schluessel);
    if (!hash_equals($soll, $teile[2])) {
        return 'falsch';
    }
    $alter = time() - (int)$teile[0];
    if ($alter < MIN_SEKUNDEN) {
        return 'zu_schnell';
    }
    return $alter > MAX_SEKUNDEN ? 'abgelaufen' : '';
}

/* Zaehlt die Anfrage mit. Rueckgabe false: Obergrenze erreicht. */
function zaehlen(string $schluessel): bool
{
    $ordner = daten_ordner();
    $griff = $ordner === null ? false : @fopen($ordner . '/zaehler.php', 'c+');
    if ($griff === false) {
        return true;
    }
    $ip = (string)($_SERVER['REMOTE_ADDR'] ?? '');
    $roh = @inet_pton($ip);
    if ($roh !== false && strlen($roh) === 16) {
        $ip = bin2hex(substr($roh, 0, 8));  // IPv6: ein Anschluss hat viele Adressen
    }
    $wer = substr(hash_hmac('sha256', 'ip|' . $ip, $schluessel), 0, 24);

    flock($griff, LOCK_EX);
    $inhalt = (string)stream_get_contents($griff);
    $liste = json_decode((string)substr($inhalt, strlen(SPERRZEILE)), true);
    $jetzt = time();
    $behalten = [];
    $meine = 0;
    foreach (is_array($liste) ? $liste : [] as $eintrag) {
        if (!is_array($eintrag) || count($eintrag) !== 2 || $jetzt - (int)$eintrag[0] >= 86400) {
            continue;
        }
        $behalten[] = $eintrag;
        if ($eintrag[1] === $wer && $jetzt - (int)$eintrag[0] < 3600) {
            $meine++;
        }
    }
    $frei = $meine < MAX_JE_STUNDE && count($behalten) < MAX_JE_TAG;
    if ($frei) {
        $behalten[] = [$jetzt, $wer];
    }
    ftruncate($griff, 0);
    rewind($griff);
    fwrite($griff, SPERRZEILE . json_encode($behalten));
    fflush($griff);
    flock($griff, LOCK_UN);
    fclose($griff);
    return $frei;
}

/* ---------- Felder ---------- */

function kuerzen(string $text, int $zeichen): string
{
    return preg_match('/^.{0,' . $zeichen . '}/us', $text, $treffer) ? $treffer[0] : '';
}

function feld(string $name, int $zeichen, bool $mehrzeilig = false): string
{
    $wert = $_POST[$name] ?? '';
    if (!is_string($wert) || !preg_match('//u', $wert)) {
        return '';
    }
    $wert = str_replace(["\r\n", "\r"], "\n", $wert);
    if ($mehrzeilig) {
        $wert = (string)preg_replace('/[^\P{C}\n\t]/u', '', $wert);
    } else {
        $wert = (string)preg_replace('/[\p{C}\s]+/u', ' ', $wert);
    }
    return kuerzen(trim($wert), $zeichen);
}

function spamverdacht(string $name, string $text): string
{
    if (preg_match('~https?://|www\.~i', $name)) {
        return 'Link im Namen';
    }
    if (preg_match('~<\s*(a|script|iframe|img)\b|\[url|\[link~i', $text)) {
        return 'HTML oder Forencode im Text';
    }
    if (preg_match_all('~https?://|www\.~i', $text) > MAX_LINKS) {
        return 'viele Links';
    }
    $buchstaben = preg_match_all('/\p{L}/u', $text);
    $fremd = preg_match_all('/[\p{Cyrillic}\p{Han}\p{Arabic}\p{Thai}\p{Hangul}]/u', $text);
    if ($buchstaben > 0 && $fremd / $buchstaben > 0.3) {
        return 'fremde Schrift';
    }
    return '';
}

/* ---------- Brevo ---------- */

/* Rueckgabe: leer bei Erfolg, sonst der Grund in Klartext. */
function an_brevo(array $felder): string
{
    if (!function_exists('curl_init')) {
        return 'curl fehlt auf dem Server';
    }
    $anfrage = curl_init(BREVO_FORMULAR);
    curl_setopt_array($anfrage, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => http_build_query($felder),
        CURLOPT_HTTPHEADER => ['Accept: application/json', 'Origin: https://peterschun.com', 'Referer: https://peterschun.com/'],
        CURLOPT_USERAGENT => 'peterschun.com Kontaktformular',
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 4,
        CURLOPT_TIMEOUT => BREVO_WARTEN,
    ]);
    $text = curl_exec($anfrage);
    $status = (int)curl_getinfo($anfrage, CURLINFO_HTTP_CODE);
    $fehler = curl_error($anfrage);
    if ($text === false) {
        return 'keine Verbindung (' . $fehler . ')';
    }
    $daten = json_decode((string)$text, true);
    if (is_array($daten) && ($daten['success'] ?? false) === true) {
        return '';
    }
    $grund = is_array($daten) ? json_encode($daten['errors'] ?? $daten, JSON_UNESCAPED_UNICODE) : 'keine lesbare Antwort';
    return 'HTTP ' . $status . ', ' . kuerzen((string)$grund, 300);
}

/* ---------- Mail ---------- */

function kopf_text(string $text): string
{
    if (!preg_match('/[^\x20-\x7E]/', $text)) {
        return $text;
    }
    // In Stuecke zu hoechstens 12 Zeichen, damit keine Kopfzeile zu lang wird.
    preg_match_all('/.{1,12}/us', $text, $stuecke);
    return implode("\r\n ", array_map(static function (string $s): string {
        return '=?UTF-8?B?' . base64_encode($s) . '?=';
    }, $stuecke[0]));
}

function mail_senden(array $a, string $brevo, string $verdacht): bool
{
    $zeilen = ['Neue Anfrage über peterschun.com', ''];
    $angaben = [
        'Name' => $a['NACHNAME'],
        'E-Mail' => $a['EMAIL'],
        'Telefon' => $a['TELEFON'],
        'Betrieb' => $a['BETRIEB'] === 'ohne-angabe' ? '' : $a['BETRIEB'],
        'Formular' => $a['HERKUNFT'],
        'Brief-Code' => $a['BETRIEBS_ID'] === 'ohne-code' ? '' : $a['BETRIEBS_ID'],
    ];
    foreach ($angaben as $titel => $wert) {
        if ($wert !== '') {
            $zeilen[] = $titel . ': ' . $wert;
        }
    }
    array_push($zeilen, '', $a['ANLIEGEN'], '', '-----', 'Antworten geht direkt an ' . $a['EMAIL'] . '.');
    if ($verdacht !== '') {
        $zeilen[] = 'Spamverdacht: ' . $verdacht . '. Deshalb nicht in Brevo eingetragen.';
    } elseif ($brevo !== '') {
        $zeilen[] = 'ACHTUNG: Der Eintrag in Brevo hat nicht geklappt. Grund: ' . $brevo;
    } else {
        $zeilen[] = 'In Brevo eingetragen.';
    }
    $zeilen[] = 'Eingang: ' . date('d.m.Y, H:i') . ' Uhr';

    $betreff = ($verdacht !== '' ? '[Spamverdacht] ' : '') . 'Neue Anfrage: ' . kuerzen($a['NACHNAME'], 60);
    $koepfe = [
        'From' => kopf_text(ABSENDER_NAME) . ' <' . ABSENDER . '>',
        'Reply-To' => $a['EMAIL'],
        'MIME-Version' => '1.0',
        'Content-Type' => 'text/plain; charset=UTF-8',
        'Content-Transfer-Encoding' => 'base64',
    ];
    $text = chunk_split(base64_encode(implode("\r\n", str_replace("\n", "\r\n", $zeilen))));
    return @mail(EMPFAENGER, kopf_text($betreff), $text, $koepfe, '-f' . ABSENDER);
}

/* ---------- Ablauf ---------- */

$methode = (string)($_SERVER['REQUEST_METHOD'] ?? 'GET');
$schluessel = schluessel();

if ($methode === 'GET' && isset($_GET['marke'])) {
    // Laesst sich nichts ablegen, gibt es keine Marke. Dann entfaellt nur diese eine Pruefung.
    if ($schluessel === null) {
        json_antwort(200, ['marke' => '']);
    }
    $zeit = (string)time();
    $zufall = bin2hex(random_bytes(8));
    json_antwort(200, ['marke' => $zeit . '.' . $zufall . '.' . hash_hmac('sha256', 'marke|' . $zeit . '|' . $zufall, $schluessel)]);
}

if ($methode !== 'POST') {
    header('Location: /#kontakt', true, 303);
    exit;
}

// Nur Anfragen von der eigenen Seite
$quelle = (string)($_SERVER['HTTP_ORIGIN'] ?? $_SERVER['HTTP_REFERER'] ?? '');
$teile = parse_url($quelle);
$quelleHost = is_array($teile) ? ($teile['host'] ?? '') . (isset($teile['port']) ? ':' . $teile['port'] : '') : '';
if ($quelleHost === '' || strcasecmp($quelleHost, (string)($_SERVER['HTTP_HOST'] ?? '')) !== 0) {
    abgelehnt(403, 'herkunft', 'Die Anfrage kam nicht von dieser Seite.');
}

// Spamfalle: Der Absender bekommt eine normale Antwort, verschickt wird nichts.
if (trim((string)(is_string($_POST['email_address_check'] ?? '') ? $_POST['email_address_check'] ?? '' : 'x')) !== '') {
    angekommen();
}

if ($schluessel !== null) {
    $fehler = marke_pruefen(is_string($_POST['marke'] ?? null) ? $_POST['marke'] : '', $schluessel);
    if ($fehler !== '') {
        abgelehnt(400, 'marke', $fehler);
    }
}

$anfrage = [
    'NACHNAME' => feld('NACHNAME', 200),
    'EMAIL' => feld('EMAIL', 254),
    'TELEFON' => feld('TELEFON', 60),
    'ANLIEGEN' => feld('ANLIEGEN', 1000, true),
    'BETRIEB' => feld('BETRIEB', 200) ?: 'ohne-angabe',
    'BETRIEBS_ID' => feld('BETRIEBS_ID', 40) ?: 'ohne-code',   // Pflichtfeld in Brevo, nie leer
    'HERKUNFT' => feld('HERKUNFT', 100) ?: 'Website',
    'GEWERK' => feld('GEWERK', 40),
    'OPT_IN' => feld('OPT_IN', 1),
];

if ($anfrage['NACHNAME'] === '') {
    abgelehnt(422, 'NACHNAME', 'Der Name fehlt.');
}
if (!filter_var($anfrage['EMAIL'], FILTER_VALIDATE_EMAIL)) {
    abgelehnt(422, 'EMAIL', 'Die E-Mail-Adresse stimmt nicht.');
}
if ($anfrage['ANLIEGEN'] === '') {
    abgelehnt(422, 'ANLIEGEN', 'Die Nachricht fehlt.');
}
if ($anfrage['OPT_IN'] !== '1') {
    abgelehnt(422, 'OPT_IN', 'Die Einwilligung fehlt.');
}
if ($schluessel !== null && !zaehlen($schluessel)) {
    abgelehnt(429, 'anzahl', 'Zu viele Anfragen in kurzer Zeit.');
}

$verdacht = spamverdacht($anfrage['NACHNAME'], $anfrage['ANLIEGEN']);

$brevo = 'nicht versucht';
if ($verdacht === '') {
    // Dieselben Felder wie frueher direkt aus dem Browser. GEWERK haben nur die Branchenseiten.
    $felder = $anfrage + ['email_address_check' => '', 'locale' => 'de'];
    if ($felder['GEWERK'] === '') {
        unset($felder['GEWERK']);
    }
    $brevo = an_brevo($felder);
}
$verschickt = mail_senden($anfrage, $brevo, $verdacht);

if ($brevo !== '' && $verdacht === '') {
    error_log('[Kontaktformular] Brevo: ' . $brevo);
}
if (!$verschickt) {
    error_log('[Kontaktformular] Die Mail wurde vom Server nicht angenommen.');
}
if ($verschickt || $brevo === '') {
    angekommen();
}
abgelehnt(502, 'versand', 'Weder Mail noch Brevo haben die Anfrage angenommen.');
