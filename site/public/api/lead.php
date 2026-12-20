<?php
// Neboolyte website enquiries (book a call, request a quote).
// Each enquiry is (1) saved to a private file OUTSIDE public_html, so nothing is ever lost,
// and (2) emailed to the inbox. No third-party form service and no key is needed.
// Optional settings in the same config file the advisor uses (domains/<domain>/neboolyte-config.php):
//   'lead_email' => 'hello@neboolyte.com'   where enquiries are emailed (this is the default)

declare(strict_types=1);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

const PER_IP = 6;        // enquiries per IP per hour
const PER_DAY = 300;     // enquiries per day, whole site
const MAX_FIELDS = 30;
const MAX_VALUE = 3000;  // characters per field

function out(int $code, array $body): never { http_response_code($code); echo json_encode($body); exit; }

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') out(405, ['success' => false, 'error' => 'POST only']);

// Same-site requests only.
$host = strtolower(preg_replace('/^www\./', '', $_SERVER['HTTP_HOST'] ?? ''));
$origin = strtolower((string) parse_url($_SERVER['HTTP_ORIGIN'] ?? '', PHP_URL_HOST));
if ($origin === '' || preg_replace('/^www\./', '', $origin) !== $host) out(403, ['success' => false, 'error' => 'Not allowed']);

// Rate limits, kept in small files outside the web root.
$tmp = sys_get_temp_dir() . '/nb-lead';
if (!is_dir($tmp)) @mkdir($tmp, 0700, true);
function bump(string $file, int $window, int $limit): bool {
    $fp = @fopen($file, 'c+'); if (!$fp) return true;
    flock($fp, LOCK_EX);
    $d = json_decode((string) stream_get_contents($fp), true) ?: ['t' => time(), 'n' => 0];
    if (time() - $d['t'] > $window) $d = ['t' => time(), 'n' => 0];
    $d['n']++;
    ftruncate($fp, 0); rewind($fp); fwrite($fp, json_encode($d)); flock($fp, LOCK_UN); fclose($fp);
    return $d['n'] <= $limit;
}
$ip = $_SERVER['REMOTE_ADDR'] ?? 'unknown';
if (!bump($tmp . '/ip-' . hash('sha256', $ip), 3600, PER_IP)) out(429, ['success' => false, 'error' => 'Too many requests. Please try again later or message us on WhatsApp.']);
if (!bump($tmp . '/day-' . gmdate('Ymd'), 90000, PER_DAY)) out(429, ['success' => false, 'error' => 'Please try again tomorrow or message us on WhatsApp.']);

// Read and clean the fields: plain text only, no line breaks in short fields.
$raw = file_get_contents('php://input', false, null, 0, 200000);
$in = json_decode((string) $raw, true);
if (!is_array($in)) out(400, ['success' => false, 'error' => 'Bad request']);
unset($in['access_key']);
if (!empty($in['website'])) out(200, ['success' => true]); // honeypot: a bot filled the hidden field
$fields = [];
foreach (array_slice($in, 0, MAX_FIELDS, true) as $k => $v) {
    if (!is_scalar($v)) continue;
    $k = substr(preg_replace('/[^a-z0-9_]/', '', strtolower((string) $k)), 0, 40);
    $v = trim(mb_substr(str_replace("\0", '', (string) $v), 0, MAX_VALUE));
    if ($k === '' || $v === '') continue;
    $fields[$k] = $v;
}
$name = $fields['name'] ?? '';
$reach = $fields['contact'] ?? ($fields['email'] ?? '');
if ($name === '' || $reach === '') out(422, ['success' => false, 'error' => 'Please add your name and a phone number or email.']);

$subject = preg_replace('/[\r\n]+/', ' ', $fields['subject'] ?? 'Website enquiry');
unset($fields['subject'], $fields['from_name']);

// 1. Save it, outside the web root, one JSON line per enquiry.
$store = dirname($_SERVER['DOCUMENT_ROOT']) . '/neboolyte-leads';
if (!is_dir($store)) @mkdir($store, 0700, true);
$record = ['at' => gmdate('c'), 'subject' => $subject] + $fields;
$saved = @file_put_contents($store . '/' . gmdate('Y-m') . '.jsonl', json_encode($record, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . "\n", FILE_APPEND | LOCK_EX) !== false;

// 2. Email it.
$config = @include dirname($_SERVER['DOCUMENT_ROOT']) . '/neboolyte-config.php';
$to = (is_array($config) && !empty($config['lead_email'])) ? (string) $config['lead_email'] : 'hello@' . $host;
$lines = [];
foreach ($fields as $k => $v) $lines[] = ucfirst(str_replace('_', ' ', $k)) . ': ' . $v;
$body = "New enquiry from the website\n\n" . implode("\n", $lines) . "\n\nReceived " . gmdate('j M Y, H:i') . " UTC.\n";
$headers = [
    'From: Neboolyte website <noreply@' . $host . '>',
    'Content-Type: text/plain; charset=UTF-8',
    'X-Mailer: neboolyte-site',
];
$email = $fields['email'] ?? (filter_var($reach, FILTER_VALIDATE_EMAIL) ? $reach : '');
if ($email !== '' && filter_var($email, FILTER_VALIDATE_EMAIL) && !preg_match('/[\r\n]/', $email)) $headers[] = 'Reply-To: ' . $email;
$mailed = @mail($to, '=?UTF-8?B?' . base64_encode($subject) . '?=', $body, implode("\r\n", $headers), '-f noreply@' . $host);

if (!$saved && !$mailed) out(500, ['success' => false, 'error' => 'It did not send.']);
out(200, ['success' => true]);
