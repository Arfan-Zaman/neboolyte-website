<?php
// Neboolyte website enquiries (book a call, request a quote).
// Each enquiry is (1) saved in the admin database (the enquiry inbox at /admin), (2) emailed to the inbox,
// and (3) written to a private file OUTSIDE public_html as a safety net. No third-party form service is needed.
// Optional settings in the config file the advisor uses (domains/<domain>/neboolyte-config.php),
// or for the mailbox in its own file, domains/<domain>/neboolyte-mail.php:
//   'lead_email' => 'hello@neboolyte.com'   where enquiries are emailed (this is the default)
//   'smtp_user'  => 'hello@neboolyte.com'   send through Hostinger's mail server as this mailbox (recommended:
//   'smtp_pass'  => '...'                   PHP mail() from shared hosting is often filtered). Without these, mail() is tried.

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
$host = strtolower(preg_replace(['/^www\./', '/:\d+$/'], '', $_SERVER['HTTP_HOST'] ?? ''));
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

// 1. Save it in the admin database (when the backend is set up), so it shows in the enquiry inbox.
$leadId = 0;
$core = __DIR__ . '/../admin/lib/core.php';
if (is_file($core)) { try { require_once $core; $leadId = store_lead($fields, $subject, false); } catch (Throwable $e) { error_log('nb-lead db ' . $e->getMessage()); } }

// 2. Email it: through Hostinger's SMTP as the mailbox when a password is set, else PHP mail().
$config = @include dirname($_SERVER['DOCUMENT_ROOT']) . '/neboolyte-config.php';
if (!is_array($config)) $config = [];
$mailConf = @include dirname($_SERVER['DOCUMENT_ROOT']) . '/neboolyte-mail.php';
if (is_array($mailConf)) $config = array_merge($config, array_filter($mailConf, fn ($v) => is_string($v) && $v !== '' && !str_starts_with($v, 'PASTE_')));
$to = !empty($config['lead_email']) ? (string) $config['lead_email'] : 'hello@' . $host;
if ($leadId && function_exists('setting') && filter_var(setting('notify_email'), FILTER_VALIDATE_EMAIL)) $to = setting('notify_email');
$lines = [];
foreach ($fields as $k => $v) $lines[] = ucfirst(str_replace('_', ' ', $k)) . ': ' . $v;
$body = "New enquiry from the website\n\n" . implode("\n", $lines) . "\n\nReceived " . gmdate('j M Y, H:i') . " UTC.\n"
      . ($leadId ? "\nOpen it in the admin: https://" . $host . "/admin/lead?id=" . $leadId . "\n" : '');
$email = $fields['email'] ?? (filter_var($reach, FILTER_VALIDATE_EMAIL) ? $reach : '');
$replyTo = ($email !== '' && filter_var($email, FILTER_VALIDATE_EMAIL) && !preg_match('/[\r\n]/', $email)) ? $email : '';
$encSubject = '=?UTF-8?B?' . base64_encode($subject) . '?=';

function smtp_send(string $user, string $pass, string $to, string $subject, string $body, string $replyTo): bool {
    $fp = @stream_socket_client('ssl://smtp.hostinger.com:465', $no, $err, 12);
    if (!$fp) return false;
    stream_set_timeout($fp, 12);
    $read = function () use ($fp): string { $r = ''; while (($l = fgets($fp, 515)) !== false) { $r .= $l; if (isset($l[3]) && $l[3] === ' ') break; } return $r; };
    $cmd = function (string $c, string $ok) use ($fp, $read): bool { fwrite($fp, $c . "\r\n"); return str_starts_with($read(), $ok); };
    $ok = str_starts_with($read(), '220')
        && $cmd('EHLO neboolyte.com', '250')
        && $cmd('AUTH LOGIN', '334') && $cmd(base64_encode($user), '334') && $cmd(base64_encode($pass), '235')
        && $cmd('MAIL FROM:<' . $user . '>', '250') && $cmd('RCPT TO:<' . $to . '>', '25') && $cmd('DATA', '354');
    if ($ok) {
        $h = 'From: Neboolyte website <' . $user . ">\r\nTo: <" . $to . ">\r\nSubject: " . $subject . "\r\nDate: " . date('r')
           . "\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n"
           . ($replyTo !== '' ? 'Reply-To: ' . $replyTo . "\r\n" : '');
        $ok = $cmd($h . "\r\n" . chunk_split(base64_encode($body)) . "\r\n.", '250');
    }
    @fwrite($fp, "QUIT\r\n"); fclose($fp);
    return $ok;
}

$via = 'none';
$mailed = false;
if (!empty($config['smtp_user']) && !empty($config['smtp_pass'])) {
    $mailed = smtp_send((string) $config['smtp_user'], (string) $config['smtp_pass'], $to, $encSubject, $body, $replyTo);
    $via = 'smtp';
}
if (!$mailed) {
    $headers = ['From: Neboolyte website <noreply@' . $host . '>', 'Content-Type: text/plain; charset=UTF-8', 'X-Mailer: neboolyte-site'];
    if ($replyTo !== '') $headers[] = 'Reply-To: ' . $replyTo;
    $mailed = @mail($to, $encSubject, $body, implode("\r\n", $headers), '-f noreply@' . $host);
    $via = $via === 'smtp' ? 'smtp-failed,mail()' : 'mail()';
}

if ($leadId) { try { q('UPDATE leads SET emailed = ? WHERE id = ?', [$mailed ? 1 : 0, $leadId]); } catch (Throwable) {} }

// 3. Also save it, outside the web root, one JSON line per enquiry: a safety net if the database is down.
$store = dirname($_SERVER['DOCUMENT_ROOT']) . '/neboolyte-leads';
if (!is_dir($store)) @mkdir($store, 0700, true);
$record = ['at' => gmdate('c'), 'subject' => $subject] + $fields + ['_emailed' => $mailed, '_via' => $via];
$saved = @file_put_contents($store . '/' . gmdate('Y-m') . '.jsonl', json_encode($record, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . "\n", FILE_APPEND | LOCK_EX) !== false;

if (!$saved && !$mailed && !$leadId) out(500, ['success' => false, 'error' => 'It did not send.']);
out(200, ['success' => true]);
