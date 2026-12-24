<?php
// Neboolyte admin API: login, the hello@neboolyte.com inbox (IMAP read, SMTP reply), PageSpeed checks and
// website editing through GitHub (each save is a commit; the deploy workflow publishes it).
//
// Every secret lives in the config file OUTSIDE public_html (the same file chat.php uses):
//   /home/<account>/neboolyte-config.php
//   <?php return [
//     'admin_password_hash' => '...',          // php -r "echo password_hash('YOUR-PASSWORD', PASSWORD_DEFAULT);"
//     'mail_user' => 'hello@neboolyte.com', 'mail_pass' => '...',   // the mailbox password from hPanel > Emails
//     'imap_host' => 'imap.hostinger.com', 'smtp_host' => 'smtp.hostinger.com',
//     'github_token' => '...',                 // fine-grained token: this repo only, Contents read and write
//     'github_repo' => 'Arfan-Zaman/neboolyte-website', 'github_branch' => 'main',
//     'psi_key' => '...',                      // free Google PageSpeed Insights API key (the keyless quota is shared and often used up)
//     'site_url' => 'https://neboolyte.com',
//     'anthropic_key' => '...', 'model_suggest' => 'claude-haiku-5-5',   // AI next step (chat.php uses the same key)
//   ];
// No Composer on shared hosting, so IMAP and SMTP are spoken directly over TLS sockets.

declare(strict_types=1);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('X-Robots-Tag: noindex');

function out(int $code, array $body): never { http_response_code($code); echo json_encode($body, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE); exit; }

$https = ($_SERVER['HTTPS'] ?? '') === 'on' || ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https';
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$a = (string) ($_GET['a'] ?? '');
$in = $method === 'POST' ? (json_decode((string) file_get_contents('php://input'), true) ?: []) : [];

// Writes only from our own pages.
if ($method === 'POST') {
    $host = strtolower(preg_replace('/^www\./', '', $_SERVER['HTTP_HOST'] ?? ''));
    $origin = strtolower((string) parse_url($_SERVER['HTTP_ORIGIN'] ?? '', PHP_URL_HOST));
    if ($origin === '' || preg_replace('/^www\./', '', $origin) !== preg_replace('/:\d+$/', '', $host)) out(403, ['error' => 'Not allowed']);
}

$root = $_SERVER['DOCUMENT_ROOT'] ?? __DIR__ . '/../..';
$config = @include dirname($root) . '/neboolyte-config.php';
if (!is_array($config)) $config = [];
$C = fn(string $k, $d = '') => $config[$k] ?? $d;

session_name('nbadmin');
session_set_cookie_params(['lifetime' => 0, 'path' => '/api/', 'secure' => $https, 'httponly' => true, 'samesite' => 'Strict']);
session_start();
$authed = !empty($_SESSION['nb_admin']) && ($_SESSION['nb_exp'] ?? 0) > time();

$configured = [
    'login' => (bool) $C('admin_password_hash'),
    'mail' => $C('mail_user') !== '' && $C('mail_pass') !== '',
    'github' => $C('github_token') !== '',
    'psi' => true,
    'ai' => !empty($config['anthropic_key']),
];

if ($a === 'status') out(200, ['auth' => $authed, 'configured' => $configured, 'mailbox' => $authed ? $C('mail_user') : null, 'repo' => $authed ? $C('github_repo', 'Arfan-Zaman/neboolyte-website') : null, 'branch' => $authed ? $C('github_branch', 'main') : null]);

// ---------- login ----------
function bump(string $key, int $window, int $limit): bool {
    $dir = sys_get_temp_dir() . '/nb-admin'; if (!is_dir($dir)) @mkdir($dir, 0700, true);
    $fp = @fopen($dir . '/' . hash('sha256', $key), 'c+'); if (!$fp) return true;
    flock($fp, LOCK_EX);
    $d = json_decode((string) stream_get_contents($fp), true) ?: ['t' => time(), 'n' => 0];
    if (time() - $d['t'] > $window) $d = ['t' => time(), 'n' => 0];
    $d['n']++; ftruncate($fp, 0); rewind($fp); fwrite($fp, json_encode($d)); flock($fp, LOCK_UN); fclose($fp);
    return $d['n'] <= $limit;
}
if ($a === 'login') {
    if (!$configured['login']) out(503, ['error' => 'Set admin_password_hash in neboolyte-config.php first.']);
    if (!bump('login-' . ($_SERVER['REMOTE_ADDR'] ?? ''), 900, 6)) out(429, ['error' => 'Too many tries. Wait 15 minutes.']);
    usleep(400000);
    if (!password_verify((string) ($in['password'] ?? ''), (string) $C('admin_password_hash'))) out(401, ['error' => 'Wrong password']);
    session_regenerate_id(true);
    $_SESSION['nb_admin'] = true; $_SESSION['nb_exp'] = time() + 8 * 3600;
    out(200, ['ok' => true]);
}
if ($a === 'logout') { $_SESSION = []; session_destroy(); out(200, ['ok' => true]); }
if (!$authed) out(401, ['error' => 'Sign in first']);
session_write_close(); // the rest only reads the session

// ---------- IMAP (RFC 3501, the small part we need) ----------
final class Imap {
    private $s; private int $n = 0;
    public function __construct(string $host, string $user, string $pass) {
        $this->s = @stream_socket_client("ssl://$host:993", $no, $err, 15, STREAM_CLIENT_CONNECT, stream_context_create(['ssl' => ['verify_peer' => true, 'verify_peer_name' => true]]));
        if (!$this->s) throw new RuntimeException('Could not reach the mail server');
        stream_set_timeout($this->s, 20);
        fgets($this->s);
        [$ok] = $this->cmd('LOGIN ' . self::q($user) . ' ' . self::q($pass));
        if (!$ok) throw new RuntimeException('The mailbox rejected the login');
    }
    public static function q(string $s): string { return '"' . addcslashes($s, "\"\\") . '"'; }
    /** @return array{0:bool,1:string[]} untagged responses, each with its literals inlined */
    public function cmd(string $c): array {
        $tag = 'n' . (++$this->n);
        fwrite($this->s, "$tag $c\r\n");
        $items = []; $cur = null;
        while (($line = fgets($this->s)) !== false) {
            while (preg_match('/\{(\d+)\}\r\n$/', $line, $m)) {
                $lit = ''; $len = (int) $m[1];
                while (strlen($lit) < $len && !feof($this->s)) $lit .= fread($this->s, $len - strlen($lit));
                $line .= $lit . (string) fgets($this->s);
            }
            if (str_starts_with($line, "$tag ")) { if ($cur !== null) $items[] = $cur; return [(bool) preg_match("/^$tag OK/", $line), $items]; }
            if (str_starts_with($line, '* ')) { if ($cur !== null) $items[] = $cur; $cur = $line; } else { $cur = ($cur ?? '') . $line; }
        }
        throw new RuntimeException('The mail server stopped answering');
    }
    public function close(): void { @fwrite($this->s, "z LOGOUT\r\n"); @fclose($this->s); }
}
function hdr(string $raw, string $name): string {
    $raw = preg_replace("/\r?\n[ \t]+/", ' ', $raw);
    if (!preg_match('/^' . preg_quote($name, '/') . ':\s*(.*)$/mi', $raw, $m)) return '';
    $v = @iconv_mime_decode(trim($m[1]), ICONV_MIME_DECODE_CONTINUE_ON_ERROR, 'UTF-8');
    return $v === false ? trim($m[1]) : $v;
}
function addr(string $v): array {
    if (preg_match('/^\s*"?([^"<]*?)"?\s*<([^>]+)>/', $v, $m)) return ['name' => trim($m[1]) ?: $m[2], 'email' => strtolower(trim($m[2]))];
    $e = strtolower(trim($v)); return ['name' => $e, 'email' => $e];
}
function source(string $from, string $subject): string {
    if (preg_match('/linkedin\.com/i', $from)) return 'linkedin';
    if (preg_match('/web3forms|noreply@neboolyte|website form|new (form )?submission/i', $from . ' ' . $subject)) return 'form';
    return 'email';
}
/** Walk a MIME message and return [text, html]. */
function mime(string $raw): array {
    [$h, $b] = array_pad(preg_split("/\r?\n\r?\n/", $raw, 2), 2, '');
    $type = strtolower(hdr($h, 'Content-Type')) ?: 'text/plain';
    $enc = strtolower(hdr($h, 'Content-Transfer-Encoding'));
    if (str_starts_with($type, 'multipart/') && preg_match('/boundary="?([^";]+)"?/i', $type, $m)) {
        $text = ''; $html = '';
        foreach (explode('--' . $m[1], $b) as $part) {
            $part = ltrim($part, "\r\n"); if ($part === '' || str_starts_with($part, '--')) continue;
            [$t, $hh] = mime($part); if ($text === '' && $t !== '') $text = $t; if ($html === '' && $hh !== '') $html = $hh;
        }
        return [$text, $html];
    }
    if ($enc === 'base64') $b = (string) base64_decode(preg_replace('/\s+/', '', $b));
    elseif ($enc === 'quoted-printable') $b = quoted_printable_decode($b);
    $cs = preg_match('/charset="?([\w-]+)"?/i', $type, $m) ? $m[1] : 'UTF-8';
    if (strcasecmp($cs, 'UTF-8') !== 0) $b = (string) @mb_convert_encoding($b, 'UTF-8', $cs);
    if (str_starts_with($type, 'text/plain')) return [$b, ''];
    if (str_starts_with($type, 'text/html')) return ['', $b];
    return ['', ''];
}
function html2text(string $html): string {
    $html = preg_replace('#<(script|style|head)[^>]*>.*?</\1>#si', '', $html);
    $html = preg_replace('#<a [^>]*href="([^"]+)"[^>]*>(.*?)</a>#si', '$2 ($1)', $html);
    $html = preg_replace('#<(br|/p|/div|/tr|/h\d|li)[^>]*>#i', "\n", $html);
    $t = html_entity_decode(strip_tags($html), ENT_QUOTES | ENT_HTML5, 'UTF-8');
    return trim(preg_replace("/\n{3,}/", "\n\n", preg_replace("/[ \t]+/", ' ', $t)));
}
function imap(callable $fn) {
    global $C;
    if (!$GLOBALS['configured']['mail']) out(503, ['error' => 'Add mail_user and mail_pass to neboolyte-config.php.', 'setup' => 'mail']);
    try { $m = new Imap($C('imap_host', 'imap.hostinger.com'), $C('mail_user'), $C('mail_pass')); $r = $fn($m); $m->close(); return $r; }
    catch (Throwable $e) { out(502, ['error' => $e->getMessage()]); }
}
$folder = preg_match('/^[\w. -]{1,40}$/', (string) ($_GET['folder'] ?? $in['folder'] ?? 'INBOX')) ? (string) ($_GET['folder'] ?? $in['folder'] ?? 'INBOX') : 'INBOX';

if ($a === 'inbox') {
    $limit = max(10, min(100, (int) ($_GET['limit'] ?? 50)));
    out(200, imap(function (Imap $m) use ($limit, $folder) {
        [$ok] = $m->cmd('SELECT ' . Imap::q($folder)); if (!$ok) throw new RuntimeException("No folder $folder");
        [, $r] = $m->cmd('UID SEARCH ALL');
        $uids = preg_match('/^\* SEARCH ([\d ]*)/m', implode('', $r), $mm) ? array_filter(array_map('intval', explode(' ', trim($mm[1])))) : [];
        $uids = array_slice($uids, -$limit);
        $list = [];
        if ($uids) {
            [, $rows] = $m->cmd('UID FETCH ' . implode(',', $uids) . ' (UID FLAGS RFC822.SIZE BODY.PEEK[HEADER.FIELDS (FROM REPLY-TO SUBJECT DATE MESSAGE-ID)])');
            foreach ($rows as $row) {
                if (!preg_match('/UID (\d+)/', $row, $u)) continue;
                preg_match('/FLAGS \(([^)]*)\)/', $row, $f);
                $h = substr($row, (int) strpos($row, "}\r\n") + 3);
                $from = hdr($h, 'From'); $subject = hdr($h, 'Subject');
                $ts = strtotime(hdr($h, 'Date')) ?: 0;
                $list[] = ['uid' => (int) $u[1], 'from' => addr($from), 'replyTo' => hdr($h, 'Reply-To') ? addr(hdr($h, 'Reply-To')) : null, 'subject' => $subject ?: '(no subject)', 'date' => $ts ? gmdate('c', $ts) : null,
                    'seen' => str_contains($f[1] ?? '', '\\Seen'), 'source' => source($from, $subject)];
            }
        }
        usort($list, fn($x, $y) => strcmp((string) $y['date'], (string) $x['date']));
        return ['folder' => $folder, 'messages' => $list, 'unread' => count(array_filter($list, fn($x) => !$x['seen']))];
    }));
}
if ($a === 'message') {
    $uid = (int) ($_GET['uid'] ?? 0); if ($uid < 1) out(400, ['error' => 'uid']);
    out(200, imap(function (Imap $m) use ($uid, $folder) {
        $m->cmd('SELECT ' . Imap::q($folder));
        [, $r] = $m->cmd("UID FETCH $uid (BODY.PEEK[])");
        $row = implode('', $r); $p = strpos($row, "}\r\n"); if ($p === false) throw new RuntimeException('Message not found');
        $raw = substr($row, $p + 3);
        [$h] = preg_split("/\r?\n\r?\n/", $raw, 2);
        [$text, $html] = mime($raw);
        $body = trim($text !== '' ? $text : html2text($html));
        preg_match_all('#https?://[^\s<>()"\']+#i', $text . ' ' . $html, $links);
        $links = array_values(array_unique(array_map(fn($l) => rtrim(html_entity_decode($l), '.,;)'), $links[0])));
        $m->cmd("UID STORE $uid +FLAGS (\\Seen)");
        $from = hdr($h, 'From'); $subject = hdr($h, 'Subject');
        return ['uid' => $uid, 'from' => addr($from), 'to' => hdr($h, 'To'), 'replyTo' => hdr($h, 'Reply-To') ? addr(hdr($h, 'Reply-To')) : null, 'subject' => $subject, 'date' => hdr($h, 'Date'),
            'messageId' => hdr($h, 'Message-ID'), 'source' => source($from, $subject), 'body' => mb_substr($body, 0, 60000),
            'linkedin' => array_values(array_filter($links, fn($l) => preg_match('#^https://(www\.)?linkedin\.com/#i', $l)))[0] ?? null];
    }));
}
if ($a === 'flag') {
    $uid = (int) ($in['uid'] ?? 0); $seen = !empty($in['seen']);
    imap(function (Imap $m) use ($uid, $seen, $folder) { $m->cmd('SELECT ' . Imap::q($folder)); $m->cmd("UID STORE $uid " . ($seen ? '+' : '-') . 'FLAGS (\\Seen)'); });
    out(200, ['ok' => true]);
}

// ---------- SMTP reply (RFC 5321, AUTH LOGIN over implicit TLS) ----------
if ($a === 'send') {
    if (!$configured['mail']) out(503, ['error' => 'Mail is not set up.', 'setup' => 'mail']);
    $to = trim((string) ($in['to'] ?? '')); $subject = str_replace(["\r", "\n"], ' ', trim((string) ($in['subject'] ?? '')));
    $body = (string) ($in['body'] ?? ''); $reply = str_replace(["\r", "\n"], '', (string) ($in['inReplyTo'] ?? ''));
    if (!filter_var($to, FILTER_VALIDATE_EMAIL)) out(400, ['error' => 'That address does not look right']);
    if ($subject === '' || trim($body) === '') out(400, ['error' => 'Subject and message are needed']);
    if (!bump('send-day-' . gmdate('Ymd'), 90000, 200)) out(429, ['error' => 'Daily sending limit reached']);
    $user = $C('mail_user');
    $s = @stream_socket_client('ssl://' . $C('smtp_host', 'smtp.hostinger.com') . ':465', $no, $err, 15);
    if (!$s) out(502, ['error' => 'Could not reach the mail server']);
    $say = function (?string $line, int $want) use ($s) {
        if ($line !== null) fwrite($s, $line . "\r\n");
        $resp = ''; while (($l = fgets($s)) !== false) { $resp .= $l; if (($l[3] ?? '') === ' ') break; }
        if ((int) substr($resp, 0, 3) !== $want) throw new RuntimeException('Mail server said: ' . trim($resp));
    };
    try {
        $say(null, 220); $say('EHLO neboolyte.com', 250); $say('AUTH LOGIN', 334); $say(base64_encode($user), 334); $say(base64_encode($C('mail_pass')), 235);
        $say("MAIL FROM:<$user>", 250); $say("RCPT TO:<$to>", 250); $say('DATA', 354);
        $id = '<' . bin2hex(random_bytes(12)) . '@neboolyte.com>';
        $msg = "From: Neboolyte <$user>\r\nTo: <$to>\r\nSubject: =?UTF-8?B?" . base64_encode($subject) . "?=\r\nDate: " . date('r') . "\r\nMessage-ID: $id\r\n"
            . ($reply ? "In-Reply-To: $reply\r\nReferences: $reply\r\n" : '')
            . "MIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode($body)) . "\r\n.";
        $say($msg, 250); $say('QUIT', 221);
    } catch (Throwable $e) { @fclose($s); out(502, ['error' => $e->getMessage()]); }
    fclose($s);
    out(200, ['ok' => true]);
}

// ---------- HTTP helper ----------
function http(string $method, string $url, array $headers = [], ?string $body = null): array {
    $ch = curl_init($url);
    curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 60, CURLOPT_CUSTOMREQUEST => $method, CURLOPT_HTTPHEADER => $headers, CURLOPT_USERAGENT => 'neboolyte-admin']);
    if ($body !== null) curl_setopt($ch, CURLOPT_POSTFIELDS, $body);
    $res = curl_exec($ch); $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    return [$code, json_decode((string) $res, true)];
}

// ---------- PageSpeed (Google Lighthouse, mobile) for pages on our own site ----------
if ($a === 'psi') {
    $site = rtrim($C('site_url', 'https://neboolyte.com'), '/');
    $path = '/' . ltrim((string) ($_GET['path'] ?? '/'), '/');
    if (!preg_match('#^/[\w\-./]*$#', $path)) out(400, ['error' => 'Bad path']);
    $q = http_build_query(['url' => $site . $path, 'strategy' => (($_GET['strategy'] ?? '') === 'desktop' ? 'desktop' : 'mobile')]) . '&category=performance&category=seo&category=accessibility&category=best-practices' . ($C('psi_key') ? '&key=' . urlencode($C('psi_key')) : '');
    [$code, $d] = http('GET', 'https://www.googleapis.com/pagespeedonline/v5/runPagespeed?' . $q);
    if ($code !== 200 || !isset($d['lighthouseResult'])) {
        $msg = (string) ($d['error']['message'] ?? 'PageSpeed did not answer');
        if (stripos($msg, 'quota') !== false) out(429, ['error' => $C('psi_key') ? 'The PageSpeed key has used its quota for today.' : "Google's free keyless quota is used up for today. Add a free psi_key (Google Cloud > APIs > PageSpeed Insights API > Credentials) to neboolyte-config.php.", 'setup' => 'psi']);
        out(502, ['error' => $msg]);
    }
    $lr = $d['lighthouseResult']; $cat = fn($k) => isset($lr['categories'][$k]['score']) ? (int) round($lr['categories'][$k]['score'] * 100) : null;
    $au = fn($k) => $lr['audits'][$k]['displayValue'] ?? null;
    $fails = [];
    foreach ($lr['audits'] as $k => $x) if (($x['score'] ?? 1) !== null && ($x['score'] ?? 1) < 0.9 && in_array($x['scoreDisplayMode'] ?? '', ['binary', 'numeric', 'metricSavings'], true)) $fails[] = $x['title'];
    out(200, ['url' => $site . $path, 'at' => gmdate('c'), 'scores' => ['performance' => $cat('performance'), 'seo' => $cat('seo'), 'accessibility' => $cat('accessibility'), 'bestPractices' => $cat('best-practices')],
        'metrics' => ['LCP' => $au('largest-contentful-paint'), 'CLS' => $au('cumulative-layout-shift'), 'TBT' => $au('total-blocking-time'), 'FCP' => $au('first-contentful-paint')], 'fix' => array_slice($fails, 0, 12)]);
}

// ---------- Website editing through GitHub ----------
$repo = $C('github_repo', 'Arfan-Zaman/neboolyte-website'); $branch = $C('github_branch', 'main');
$gh = function (string $method, string $path, ?array $body = null) use ($C) {
    $h = ['Accept: application/vnd.github+json', 'X-GitHub-Api-Version: 2022-11-28']; if ($C('github_token')) $h[] = 'Authorization: Bearer ' . $C('github_token');
    if ($body !== null) $h[] = 'Content-Type: application/json';
    return http($method, 'https://api.github.com' . $path, $h, $body === null ? null : json_encode($body));
};
// Only content and page files may be edited from the admin; config, scripts and the API stay out of reach.
$editable = fn(string $p) => (bool) preg_match('#^site/(src/(data/[\w-]+\.ts|content/blog/[\w-]+\.md|pages/[\w\-/\[\]]+\.astro)|public/robots\.txt)$#', $p) && !str_contains($p, '/admin/') && !str_contains($p, '/lab/') && !str_contains($p, '..');

if ($a === 'gh_files') {
    [$code, $d] = $gh('GET', "/repos/$repo/git/trees/" . rawurlencode($branch) . '?recursive=1');
    if ($code !== 200) out(502, ['error' => $d['message'] ?? 'GitHub did not answer']);
    out(200, ['files' => array_values(array_map(fn($x) => ['path' => $x['path'], 'size' => $x['size'] ?? 0], array_filter($d['tree'], fn($x) => $x['type'] === 'blob' && $editable($x['path']))))]);
}
if ($a === 'gh_file') {
    $p = (string) ($_GET['path'] ?? ''); if (!$editable($p)) out(403, ['error' => 'This file cannot be edited here']);
    [$code, $d] = $gh('GET', "/repos/$repo/contents/" . str_replace('%2F', '/', rawurlencode($p)) . '?ref=' . rawurlencode($branch));
    if ($code === 404) out(200, ['path' => $p, 'sha' => null, 'content' => '']);
    if ($code !== 200) out(502, ['error' => $d['message'] ?? 'GitHub did not answer']);
    out(200, ['path' => $p, 'sha' => $d['sha'], 'content' => base64_decode((string) $d['content'])]);
}
if ($a === 'gh_save') {
    if (!$configured['github']) out(503, ['error' => 'Add github_token to neboolyte-config.php.', 'setup' => 'github']);
    $p = (string) ($in['path'] ?? ''); if (!$editable($p)) out(403, ['error' => 'This file cannot be edited here']);
    $content = (string) ($in['content'] ?? ''); if (strlen($content) > 400000) out(413, ['error' => 'File too large']);
    $msg = trim(str_replace(["\r", "\n"], ' ', (string) ($in['message'] ?? ''))) ?: "Admin: update $p";
    $body = ['message' => $msg, 'content' => base64_encode($content), 'branch' => $branch];
    if (!empty($in['sha'])) $body['sha'] = (string) $in['sha'];
    elseif (!preg_match('#^site/src/content/blog/[\w-]+\.md$#', $p)) out(400, ['error' => 'Only new blog posts can be created here']);
    [$code, $d] = $gh('PUT', "/repos/$repo/contents/" . str_replace('%2F', '/', rawurlencode($p)), $body);
    if ($code === 409 || $code === 422) out(409, ['error' => 'Someone changed this file since you opened it. Reopen it and redo your edit.']);
    if ($code !== 200 && $code !== 201) out(502, ['error' => $d['message'] ?? 'GitHub did not save it']);
    out(200, ['ok' => true, 'sha' => $d['content']['sha'] ?? null, 'commit' => $d['commit']['html_url'] ?? null]);
}
if ($a === 'gh_commits') {
    [$code, $d] = $gh('GET', "/repos/$repo/commits?per_page=12&sha=" . rawurlencode($branch));
    if ($code !== 200) out(502, ['error' => $d['message'] ?? 'GitHub did not answer']);
    out(200, ['commits' => array_map(fn($c) => ['sha' => substr($c['sha'], 0, 7), 'message' => strtok($c['commit']['message'], "\n"), 'date' => $c['commit']['author']['date'], 'author' => $c['commit']['author']['name'], 'url' => $c['html_url']], $d)]);
}

// ---------- AI next step for a lead or an email (Neboolyte AI; drafts only, the owner sends) ----------
// Same request shape as chat.php. Real-data rule (Arfan, 21 Dec 2026) enforced in code: any sentence that carries a
// number not present in the record is dropped, and the answer must name which part of the record it used.
if ($a === 'suggest') {
    if (empty($config['anthropic_key'])) out(503, ['error' => 'Add anthropic_key to neboolyte-config.php to use suggestions.', 'setup' => 'ai']);
    if (!bump('suggest-day-' . gmdate('Ymd'), 90000, 300)) out(429, ['error' => 'Daily suggestion limit reached']);
    $kind = ($in['kind'] ?? '') === 'mail' ? 'mail' : 'lead';
    $rec = is_array($in['record'] ?? null) ? $in['record'] : [];
    $facts = '';
    foreach ($rec as $k => $v) { if (is_scalar($v) && trim((string) $v) !== '') $facts .= preg_replace('/[^\w ]/', '', (string) $k) . ': ' . mb_substr(trim((string) $v), 0, 6000) . "\n"; }
    if ($facts === '') out(400, ['error' => 'Nothing to work from']);
    $today = date('j M Y');
    $system = "You help the owner of Neboolyte, a technology company that grows small businesses with humans plus AI (websites, SEO and AI search, ads, content, AI agents and automation, custom systems). "
        . "Today is $today. You suggest the single best next step for one " . ($kind === 'mail' ? 'email in the hello@neboolyte.com inbox' : 'sales lead') . ". "
        . "Use ONLY facts in the record. Never invent names, prices, dates, numbers, results or promises. Neboolyte's prices are discussed on a free 30-minute call (neboolyte.com/book), so never quote a price. "
        . "Honest, warm, no pressure, no false urgency. Australian English. "
        . "Answer with JSON only: {\"step\": one short imperative sentence, \"why\": one sentence, \"source\": which record fields you used, "
        . ($kind === 'mail' ? "\"draft\": a short plain-text reply signed 'Neboolyte' (empty if no reply is needed, e.g. a notification)" : "\"draft\": a short follow-up message if the step is to write to them, else empty") . "}";
    $body = ['model' => $C('model_suggest', 'claude-haiku-5-5'), 'max_tokens' => 700, 'system' => $system,
        'messages' => [['role' => 'user', 'content' => "Record:\n" . $facts]], 'fallbacks' => 'default'];
    $ch = curl_init('https://api.anthropic.com/v1/messages');
    curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 60, CURLOPT_POSTFIELDS => json_encode($body),
        CURLOPT_HTTPHEADER => ['content-type: application/json', 'x-api-key: ' . $config['anthropic_key'], 'anthropic-version: 2026-10-21', 'anthropic-beta: server-side-fallback-2026-07-01']]);
    $res = curl_exec($ch); $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $data = json_decode((string) $res, true);
    if ($status !== 200 || !is_array($data)) { error_log('nb-admin suggest ' . $status . ' ' . substr((string) $res, 0, 300)); out(502, ['error' => 'Neboolyte AI could not answer right now']); }
    $text = ''; foreach ($data['content'] ?? [] as $b) if (($b['type'] ?? '') === 'text') $text .= $b['text'];
    $j = json_decode(trim(preg_replace('/^```(?:json)?|```$/m', '', trim($text))), true);
    if (!is_array($j) || empty($j['step'])) out(502, ['error' => 'Neboolyte AI gave an answer that could not be read']);
    // Fact guard: drop any sentence whose numbers are not in the record.
    preg_match_all('/\d+(?:[.,]\d+)*/', $facts, $m); $known = array_flip(array_map(fn($n) => str_replace(',', '', $n), $m[0]));
    $guard = function (string $s) use ($known): string {
        $parts = preg_split('/(?<=[.!?])\s+|\n/', $s); $keep = [];
        foreach ($parts as $p) { preg_match_all('/\d+(?:[.,]\d+)*/', $p, $mm); $ok = true; foreach ($mm[0] as $n) if (!isset($known[str_replace(',', '', $n)])) { $ok = false; break; } if ($ok) $keep[] = $p; }
        return trim(implode(' ', $keep));
    };
    $draft = (string) ($j['draft'] ?? '');
    $draftLines = array_map(fn($l) => trim($l) === '' ? '' : $guard($l), explode("\n", $draft));
    out(200, ['step' => $guard((string) $j['step']), 'why' => $guard((string) ($j['why'] ?? '')), 'source' => mb_substr((string) ($j['source'] ?? ''), 0, 200),
        'draft' => trim(implode("\n", $draftLines)), 'model' => $body['model']]);
}

out(404, ['error' => 'Unknown action']);
