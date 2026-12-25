<?php
// Neboolyte admin: sessions, sign-in, two-step codes, CSRF and roles.
// Follows OWASP ASVS 5.0 Level 2 for session and authentication handling.

declare(strict_types=1);

if (realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) { http_response_code(404); exit; }

const IDLE_SECONDS = 20 * 60;       // signed out after 20 minutes without activity
const MAX_SECONDS = 8 * 3600;       // and after 8 hours in any case
const IP_FAILS = 10;                // failed sign-ins per IP per 15 minutes before a pause
const ACCOUNT_FAILS = 5;            // failed sign-ins per account before it locks

function nb_dev(): bool { return getenv('NB_DEV') === '1'; }
function cookie_name(): string { return nb_dev() ? 'nbadm' : '__Host-nbadm'; }

function set_session_cookie(string $value, int $expires): void {
    setcookie(cookie_name(), $value, ['expires' => $expires, 'path' => '/', 'secure' => !nb_dev(), 'httponly' => true, 'samesite' => 'Strict']);
}

/** Starts a new session for a user. $mfa says whether the two-step code has been passed. Returns the CSRF token. */
function session_start_for(int $uid, bool $mfa): void {
    end_session();
    $token = bin2hex(random_bytes(32));
    q('INSERT INTO sessions (id, user_id, csrf, mfa, created_at, seen_at, ip, ua) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [hash('sha256', $token), $uid, bin2hex(random_bytes(32)), $mfa ? 1 : 0, now(), now(), client_ip(), mb_substr((string) ($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 255)]);
    set_session_cookie($token, 0);
    $_COOKIE[cookie_name()] = $token;
}

function end_session(): void {
    $t = $_COOKIE[cookie_name()] ?? '';
    if ($t !== '') q('DELETE FROM sessions WHERE id = ?', [hash('sha256', (string) $t)]);
    set_session_cookie('', time() - 3600);
    unset($_COOKIE[cookie_name()]);
}

/** The current session row joined with its user, or null. Enforces idle and absolute time limits on the server. */
function current_session(): ?array {
    $t = (string) ($_COOKIE[cookie_name()] ?? '');
    if (!preg_match('/^[a-f0-9]{64}$/', $t)) return null;
    $s = q1('SELECT u.*, s.id sid, s.csrf, s.mfa, s.created_at s_created, s.seen_at s_seen FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?', [hash('sha256', $t)]);
    if (!$s) return null;
    $age = time() - strtotime($s['s_created'] . ' UTC'); $idle = time() - strtotime($s['s_seen'] . ' UTC');
    if ($age > MAX_SECONDS || $idle > IDLE_SECONDS || !$s['active']) { q('DELETE FROM sessions WHERE id = ?', [$s['sid']]); set_session_cookie('', time() - 3600); return null; }
    if ($idle > 30) q('UPDATE sessions SET seen_at = ? WHERE id = ?', [now(), $s['sid']]);
    return $s;
}

/** The session's CSRF token; before sign-in, a random token held in its own strict cookie (double submit). */
function csrf(): string {
    if (!empty($GLOBALS['SESS']['csrf'])) return (string) $GLOBALS['SESS']['csrf'];
    $name = nb_dev() ? 'nbpre' : '__Host-nbpre';
    $t = (string) ($_COOKIE[$name] ?? '');
    if (!preg_match('/^[a-f0-9]{64}$/', $t)) {
        $t = bin2hex(random_bytes(32));
        if (!headers_sent()) setcookie($name, $t, ['expires' => 0, 'path' => '/', 'secure' => !nb_dev(), 'httponly' => true, 'samesite' => 'Strict']);
        $_COOKIE[$name] = $t;
    }
    return $t;
}
function csrf_field(): string { return '<input type="hidden" name="_csrf" value="' . e(csrf()) . '">'; }

/** Every state-changing request: POST only, same origin, valid token. */
function check_post(): void {
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') return;
    $site = $_SERVER['HTTP_SEC_FETCH_SITE'] ?? 'same-origin';
    $origin = (string) ($_SERVER['HTTP_ORIGIN'] ?? '');
    $host = (string) ($_SERVER['HTTP_HOST'] ?? '');
    $okOrigin = $origin === '' || parse_url($origin, PHP_URL_HOST) === parse_url('//' . $host, PHP_URL_HOST);
    $token = (string) ($_POST['_csrf'] ?? '');
    $sessionToken = csrf();
    if (!in_array($site, ['same-origin', 'none'], true) || !$okOrigin || $sessionToken === '' || !hash_equals($sessionToken, $token)) {
        audit('csrf_blocked', (string) ($_GET['r'] ?? ''));
        http_response_code(403); exit('This form expired. Go back, reload the page and try again.');
    }
}

/** Login attempts in the window, for rate limiting. */
function recent_fails(string $col, string $val, int $minutes): int {
    return (int) qv("SELECT COUNT(*) FROM login_attempts WHERE $col = ? AND ok = 0 AND at > ?", [$val, gmdate('Y-m-d H:i:s', time() - $minutes * 60)]);
}

/** Checks email and password. Returns [user|null, message]. The message never says which part was wrong. */
function attempt_login(string $email, string $pass): array {
    $email = strtolower(trim($email)); $ip = client_ip();
    $generic = 'That email and password did not match. Please try again.';
    if (recent_fails('ip', $ip, 15) >= IP_FAILS) { audit('login_throttled', $email); return [null, 'Too many tries from this connection. Please wait 15 minutes.']; }
    $u = q1('SELECT * FROM users WHERE email = ?', [$email]);
    // Always run the hash check so the reply takes the same time whether or not the account exists.
    $ok = password_verify($pass, $u['pass_hash'] ?? '$argon2id$v=19$m=19456,t=2,p=1$c29tZXNhbHRzb21lc2FsdA$ZmFrZWhhc2hmYWtlaGFzaGZha2VoYXNoZmFrZWg');
    $locked = $u && $u['locked_until'] && strtotime($u['locked_until'] . ' UTC') > time();
    if (!$u || !$u['active'] || !$u['pass_hash'] || !$ok || $locked) {
        q('INSERT INTO login_attempts (at, ip, email, ok) VALUES (?, ?, ?, 0)', [now(), $ip, $email]);
        if ($u && !$locked) {
            $f = (int) $u['failed'] + 1;
            $lock = $f >= ACCOUNT_FAILS ? gmdate('Y-m-d H:i:s', time() + 60 * 15 * (2 ** min(4, $f - ACCOUNT_FAILS))) : null;
            q('UPDATE users SET failed = ?, locked_until = ? WHERE id = ?', [$f, $lock, $u['id']]);
            if ($lock) audit('account_locked', $email, 'until ' . $lock, (int) $u['id']);
        }
        audit('login_failed', $email, $locked ? 'account locked' : '', $u ? (int) $u['id'] : null);
        usleep(random_int(400000, 900000));
        return [null, $generic . ' After several failed tries an account pauses for 15 minutes or more.'];
    }
    if (password_needs_rehash($u['pass_hash'], defined('PASSWORD_ARGON2ID') ? PASSWORD_ARGON2ID : PASSWORD_BCRYPT)) q('UPDATE users SET pass_hash = ? WHERE id = ?', [pass_hash($pass), $u['id']]);
    q('INSERT INTO login_attempts (at, ip, email, ok) VALUES (?, ?, ?, 1)', [now(), $ip, $email]);
    return [$u, ''];
}

function finish_login(array $u): void {
    q('UPDATE users SET failed = 0, locked_until = NULL, last_login_at = ? WHERE id = ?', [now(), $u['id']]);
    // A new session ID after the second step, so nothing set before sign-in carries over.
    session_start_for((int) $u['id'], true);
    audit('login', $u['email'], mb_substr((string) ($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 160), (int) $u['id']);
}

const CODE_MINUTES = 10;            // an emailed code works for 10 minutes
const CODE_TRIES = 5;               // and for at most 5 guesses

/** Hides most of an email address for display: a••••@neboolyte.com */
function mask_email(string $email): string { [$l, $d] = array_pad(explode('@', $email, 2), 2, ''); return mb_substr($l, 0, 1) . '••••@' . $d; }

/** Emails a fresh 6-digit sign-in code. Returns '' when sent, or a reason it was not. */
function send_email_code(array $u): string {
    $recent = (int) qv('SELECT COUNT(*) FROM email_codes WHERE user_id = ? AND created_at > ?', [$u['id'], gmdate('Y-m-d H:i:s', time() - 3600)]);
    $last = qv('SELECT MAX(created_at) FROM email_codes WHERE user_id = ?', [$u['id']]);
    if ($last && time() - strtotime($last . ' UTC') < 45) return 'A code was sent a moment ago. Please check your inbox and Spam folder, or wait a minute before asking again.';
    if ($recent >= 6) return 'Too many codes asked for this hour. Please wait and try again later.';
    $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
    q('DELETE FROM email_codes WHERE user_id = ? AND expires_at < ?', [$u['id'], now()]);
    q('INSERT INTO email_codes (user_id, code_hash, created_at, expires_at) VALUES (?, ?, ?, ?)', [$u['id'], hash_hmac('sha256', $code, app_key()), now(), gmdate('Y-m-d H:i:s', time() + CODE_MINUTES * 60)]);
    $when = (new DateTime('now', new DateTimeZone('Australia/Adelaide')))->format('j M Y, g:i a');
    $sent = nb_mail($u['email'], 'Your Neboolyte admin code: ' . $code,
        "Hi " . $u['name'] . ",\n\nYour sign-in code for the Neboolyte admin is:\n\n    " . $code . "\n\nIt works once, for " . CODE_MINUTES . " minutes.\n\nRequested " . $when . " (Adelaide time) from IP " . client_ip() . ".\n"
        . "If this was not you, someone knows your password: sign in and change it now, or ask the owner to reset your account.\n");
    audit($sent ? 'code_emailed' : 'code_email_failed', $u['email'], '', (int) $u['id']);
    return $sent ? '' : 'The email could not be sent. Please try again in a minute.';
}

/** Checks an emailed code, or a single-use recovery code. */
function check_second_step(array $u, string $code): bool {
    $code = trim($code);
    if (preg_match('/^\d{3}\s?\d{3}$/', $code)) {
        $row = q1('SELECT * FROM email_codes WHERE user_id = ? AND expires_at > ? ORDER BY id DESC LIMIT 1', [$u['id'], now()]);
        if (!$row || (int) $row['tries'] >= CODE_TRIES) return false;
        if (hash_equals($row['code_hash'], hash_hmac('sha256', preg_replace('/\D/', '', $code), app_key()))) {
            q('DELETE FROM email_codes WHERE user_id = ?', [$u['id']]);
            return true;
        }
        q('UPDATE email_codes SET tries = tries + 1 WHERE id = ?', [$row['id']]);
        return false;
    }
    // Recovery codes: single use, stored only as keyed hashes. For when the mailbox cannot be reached.
    $norm = strtoupper(preg_replace('/[^A-Za-z0-9]/', '', $code));
    if (strlen($norm) !== 10) return false;
    $list = json_decode((string) $u['recovery'], true) ?: [];
    $h = hash_hmac('sha256', $norm, app_key());
    foreach ($list as $i => $stored) {
        if (hash_equals($stored, $h)) {
            unset($list[$i]);
            q('UPDATE users SET recovery = ? WHERE id = ?', [json_encode(array_values($list)), $u['id']]);
            audit('recovery_code_used', $u['email'], count($list) . ' left', (int) $u['id']);
            return true;
        }
    }
    return false;
}

function new_recovery_codes(int $uid): array {
    $plain = []; $hashed = [];
    for ($i = 0; $i < 10; $i++) {
        $c = strtoupper(substr(b32_encode(random_bytes(8)), 0, 10));
        $plain[] = substr($c, 0, 5) . '-' . substr($c, 5);
        $hashed[] = hash_hmac('sha256', $c, app_key());
    }
    q('UPDATE users SET recovery = ? WHERE id = ?', [json_encode($hashed), $uid]);
    return $plain;
}

/** Password rules: 12+ characters (15+ suggested), not a common or obvious one. */
function password_problem(string $p, string $email = ''): string {
    if (mb_strlen($p) < 12) return 'Use at least 12 characters. A short sentence of four or more words works well.';
    if (mb_strlen($p) > 200) return 'That password is too long.';
    $low = strtolower($p);
    $bad = ['password', 'neboolyte', 'qwerty', '123456', 'letmein', 'welcome', 'admin', 'iloveyou', 'abc123', '111111', 'monkey', 'dragon', 'football', 'baseball', 'sunshine', 'princess', 'master'];
    foreach ($bad as $w) if (str_contains($low, $w) && mb_strlen($p) < 20) return 'That password contains a very common word. Please choose something harder to guess.';
    if (count(array_unique(str_split($p))) < 5) return 'That password repeats the same few characters.';
    $local = strtolower((string) strstr($email, '@', true));
    if ($local !== '' && strlen($local) > 3 && str_contains($low, $local)) return 'Please do not use your email name in your password.';
    return '';
}

function require_role(string ...$roles): void {
    if (!in_array($GLOBALS['ME']['role'] ?? '', $roles, true)) { http_response_code(403); page_head('Not allowed'); echo '<section class="card"><h1>Not allowed</h1><p>Your role cannot open this screen.</p></section>'; page_foot(); exit; }
}
function can_edit(): bool { return in_array($GLOBALS['ME']['role'] ?? '', ['owner', 'staff'], true); }
function is_owner(): bool { return ($GLOBALS['ME']['role'] ?? '') === 'owner'; }
