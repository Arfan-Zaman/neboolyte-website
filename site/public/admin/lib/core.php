<?php
// Neboolyte admin: shared core (config, database, schema, crypto, two-step codes, helpers).
// Used by the admin panel and by the public endpoints in /api, which save enquiries and chats here.
// Secrets never live in this folder or in git. They are read from files next to public_html:
//   domains/<domain>/neboolyte-db.php      database login and the app key (written once at set-up)
//   domains/<domain>/neboolyte-config.php  AI key and optional SMTP mailbox (added by the owner)

declare(strict_types=1);

if (realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) { http_response_code(404); exit; }

const NB_SCHEMA = 3;
const NB_STAGES = ['new' => 'New', 'contacted' => 'Contacted', 'call_booked' => 'Call booked', 'quote_sent' => 'Quote sent', 'won' => 'Won', 'lost' => 'Lost'];
const NB_ROLES = ['owner' => 'Owner', 'staff' => 'Staff', 'viewer' => 'Viewer'];

function nb_conf_dir(): string {
    $env = getenv('NB_CONF_DIR');
    return $env ? rtrim($env, '/') : dirname(__DIR__, 3); // lib -> admin -> public_html -> domains/<domain>
}

/** Database login and app key. Empty array when the backend is not set up yet. */
function nb_secrets(): array {
    static $s = null;
    if ($s === null) { $f = nb_conf_dir() . '/neboolyte-db.php'; $s = is_file($f) ? (include $f) : []; if (!is_array($s)) $s = []; }
    return $s;
}

/** The owner's own config file (AI key, SMTP). Only the keys asked for are returned. */
function nb_config(string $key, $default = null) {
    static $c = null;
    if ($c === null) {
        $f = nb_conf_dir() . '/neboolyte-config.php'; $c = is_file($f) ? (@include $f) : []; if (!is_array($c)) $c = [];
        // Mailbox login may also sit in its own file, so it can be edited without opening the AI key's file.
        $m = nb_conf_dir() . '/neboolyte-mail.php'; $mail = is_file($m) ? (@include $m) : [];
        if (is_array($mail)) $c = array_merge($c, array_filter($mail, fn ($v) => is_string($v) && $v !== '' && !str_starts_with($v, 'PASTE_')));
    }
    return $c[$key] ?? $default;
}

function nb_db(): ?PDO {
    static $pdo = false;
    if ($pdo !== false) return $pdo;
    $s = nb_secrets();
    if (empty($s['db_name'])) return $pdo = null;
    try {
        $dsn = $s['db_dsn'] ?? ('mysql:host=' . ($s['db_host'] ?? '127.0.0.1') . ';port=3306;dbname=' . $s['db_name'] . ';charset=utf8mb4');
        $pdo = new PDO($dsn, $s['db_user'] ?? null, $s['db_pass'] ?? null, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);
        $pdo->exec("SET time_zone = '+00:00'");
    } catch (Throwable $e) {
        error_log('nb-db connect: ' . $e->getMessage());
        $pdo = null;
    }
    return $pdo;
}

function q(string $sql, array $args = []): PDOStatement { $st = nb_db()->prepare($sql); $st->execute($args); return $st; }
function q1(string $sql, array $args = []): ?array { $r = q($sql, $args)->fetch(); return $r === false ? null : $r; }
function qv(string $sql, array $args = []) { $r = q($sql, $args)->fetchColumn(); return $r === false ? null : $r; }
function now(): string { return gmdate('Y-m-d H:i:s'); }

function nb_schema_sql(): array {
    return [
        "CREATE TABLE IF NOT EXISTS settings (k VARCHAR(60) PRIMARY KEY, v TEXT NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
        "CREATE TABLE IF NOT EXISTS users (
            id INT AUTO_INCREMENT PRIMARY KEY,
            email VARCHAR(190) NOT NULL UNIQUE,
            name VARCHAR(120) NOT NULL,
            role VARCHAR(10) NOT NULL DEFAULT 'staff',
            pass_hash VARCHAR(255) NULL,
            totp_secret VARCHAR(255) NULL,
            totp_on TINYINT NOT NULL DEFAULT 0,
            totp_last BIGINT NOT NULL DEFAULT 0,
            recovery TEXT NULL,
            active TINYINT NOT NULL DEFAULT 1,
            invite_hash CHAR(64) NULL,
            invite_expires DATETIME NULL,
            failed INT NOT NULL DEFAULT 0,
            locked_until DATETIME NULL,
            created_at DATETIME NOT NULL,
            last_login_at DATETIME NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
        "CREATE TABLE IF NOT EXISTS sessions (
            id CHAR(64) PRIMARY KEY,
            user_id INT NOT NULL,
            csrf CHAR(64) NOT NULL,
            mfa TINYINT NOT NULL DEFAULT 0,
            created_at DATETIME NOT NULL,
            seen_at DATETIME NOT NULL,
            ip VARCHAR(45) NOT NULL,
            ua VARCHAR(255) NOT NULL,
            INDEX (user_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
        "CREATE TABLE IF NOT EXISTS login_attempts (
            id BIGINT AUTO_INCREMENT PRIMARY KEY,
            at DATETIME NOT NULL,
            ip VARCHAR(45) NOT NULL,
            email VARCHAR(190) NOT NULL,
            ok TINYINT NOT NULL,
            INDEX (ip, at), INDEX (email, at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
        "CREATE TABLE IF NOT EXISTS leads (
            id INT AUTO_INCREMENT PRIMARY KEY,
            created_at DATETIME NOT NULL,
            updated_at DATETIME NOT NULL,
            kind VARCHAR(20) NOT NULL,
            subject VARCHAR(200) NOT NULL DEFAULT '',
            name VARCHAR(190) NOT NULL,
            business VARCHAR(190) NOT NULL DEFAULT '',
            email VARCHAR(190) NOT NULL DEFAULT '',
            phone VARCHAR(60) NOT NULL DEFAULT '',
            contact VARCHAR(190) NOT NULL DEFAULT '',
            message TEXT NULL,
            data TEXT NULL,
            page VARCHAR(255) NOT NULL DEFAULT '',
            source VARCHAR(120) NOT NULL DEFAULT '',
            ip_hash CHAR(64) NOT NULL DEFAULT '',
            stage VARCHAR(20) NOT NULL DEFAULT 'new',
            stage_at DATETIME NOT NULL,
            owner_id INT NULL,
            follow_up DATE NULL,
            value INT NULL,
            first_reply_at DATETIME NULL,
            emailed TINYINT NOT NULL DEFAULT 0,
            INDEX (stage), INDEX (created_at), INDEX (email)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
        "CREATE TABLE IF NOT EXISTS lead_events (
            id INT AUTO_INCREMENT PRIMARY KEY,
            lead_id INT NOT NULL,
            at DATETIME NOT NULL,
            user_id INT NULL,
            type VARCHAR(20) NOT NULL,
            body TEXT NULL,
            INDEX (lead_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
        "CREATE TABLE IF NOT EXISTS chats (
            id INT AUTO_INCREMENT PRIMARY KEY,
            cid CHAR(32) NOT NULL UNIQUE,
            started_at DATETIME NOT NULL,
            last_at DATETIME NOT NULL,
            page VARCHAR(255) NOT NULL DEFAULT '',
            turns INT NOT NULL DEFAULT 0,
            voice TINYINT NOT NULL DEFAULT 0,
            ip_hash CHAR(64) NOT NULL DEFAULT '',
            lead_id INT NULL,
            INDEX (last_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
        "CREATE TABLE IF NOT EXISTS chat_messages (
            id INT AUTO_INCREMENT PRIMARY KEY,
            chat_id INT NOT NULL,
            at DATETIME NOT NULL,
            role VARCHAR(10) NOT NULL,
            content MEDIUMTEXT NOT NULL,
            images TINYINT NOT NULL DEFAULT 0,
            INDEX (chat_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
        "CREATE TABLE IF NOT EXISTS email_codes (
            id INT AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            code_hash CHAR(64) NOT NULL,
            created_at DATETIME NOT NULL,
            expires_at DATETIME NOT NULL,
            tries INT NOT NULL DEFAULT 0,
            INDEX (user_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
        "CREATE TABLE IF NOT EXISTS audit (
            id BIGINT AUTO_INCREMENT PRIMARY KEY,
            at DATETIME NOT NULL,
            user_id INT NULL,
            ip VARCHAR(45) NOT NULL,
            action VARCHAR(60) NOT NULL,
            target VARCHAR(120) NOT NULL DEFAULT '',
            detail TEXT NULL,
            INDEX (at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
    ];
}

/** Columns added after the first release (schema 3: what happened with each enquiry). Added only when missing. */
function nb_schema_columns(): array {
    return [
        'leads' => [
            'outcome' => "VARCHAR(20) NOT NULL DEFAULT 'open'",
            'outcome_service' => "VARCHAR(190) NOT NULL DEFAULT ''",
            'outcome_result' => 'TEXT NULL',
            'recheck_score' => 'INT NULL',
            'outcome_at' => 'DATETIME NULL',
        ],
    ];
}

function nb_migrate(): void {
    foreach (nb_schema_sql() as $sql) nb_db()->exec($sql);
    foreach (nb_schema_columns() as $table => $cols) {
        $have = q('SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?', [$table])->fetchAll(PDO::FETCH_COLUMN);
        foreach ($cols as $col => $def) {
            if (in_array($col, $have, true)) continue;
            // Two requests may migrate at once; a column the other one just added is fine.
            try { nb_db()->exec("ALTER TABLE `$table` ADD COLUMN `$col` $def"); }
            catch (PDOException $e) { if (($e->errorInfo[1] ?? 0) !== 1060) throw $e; }
        }
    }
    $defaults = ['schema' => (string) NB_SCHEMA, 'notify_email' => '', 'keep_leads_months' => '24', 'keep_chats_months' => '12', 'store_chats' => '1'];
    foreach ($defaults as $k => $v) q('INSERT IGNORE INTO settings (k, v) VALUES (?, ?)', [$k, $v]);
    setting_set('schema', (string) NB_SCHEMA);
}

function setting(string $k, string $default = ''): string {
    static $cache = [];
    if (!array_key_exists($k, $cache)) { try { $cache[$k] = (string) (qv('SELECT v FROM settings WHERE k = ?', [$k]) ?? $default); } catch (Throwable) { $cache[$k] = $default; } }
    return $cache[$k];
}
function setting_set(string $k, string $v): void { q('INSERT INTO settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)', [$k, $v]); }

function client_ip(): string { return substr((string) ($_SERVER['REMOTE_ADDR'] ?? 'cli'), 0, 45); }
/** A keyed hash, so stored IPs can be compared but not read back. */
function ip_hash(string $ip): string { return hash_hmac('sha256', $ip, app_key()); }

function app_key(): string {
    $k = (string) (nb_secrets()['app_key'] ?? '');
    if (strlen($k) < 64) throw new RuntimeException('App key missing');
    return hex2bin($k);
}

// Secrets kept in the database (two-step keys) are encrypted with the app key, which lives outside the database.
function seal(string $plain): string {
    $iv = random_bytes(12); $tag = '';
    $ct = openssl_encrypt($plain, 'aes-256-gcm', app_key(), OPENSSL_RAW_DATA, $iv, $tag);
    return 'v1:' . base64_encode($iv . $tag . $ct);
}
function unseal(?string $box): ?string {
    if (!$box || !str_starts_with($box, 'v1:')) return null;
    $raw = base64_decode(substr($box, 3), true);
    if ($raw === false || strlen($raw) < 29) return null;
    $p = openssl_decrypt(substr($raw, 28), 'aes-256-gcm', app_key(), OPENSSL_RAW_DATA, substr($raw, 0, 12), substr($raw, 12, 16));
    return $p === false ? null : $p;
}

// ---------- Two-step codes (RFC 6238, 30 s, 6 digits) ----------
function b32_encode(string $bin): string {
    $a = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; $bits = ''; $out = '';
    foreach (str_split($bin) as $c) $bits .= str_pad(decbin(ord($c)), 8, '0', STR_PAD_LEFT);
    foreach (str_split($bits, 5) as $chunk) $out .= $a[bindec(str_pad($chunk, 5, '0'))];
    return $out;
}
function b32_decode(string $s): string {
    $a = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; $bits = ''; $out = '';
    foreach (str_split(strtoupper(preg_replace('/[^A-Za-z2-7]/', '', $s))) as $c) $bits .= str_pad(decbin(strpos($a, $c)), 5, '0', STR_PAD_LEFT);
    foreach (str_split($bits, 8) as $byte) if (strlen($byte) === 8) $out .= chr(bindec($byte));
    return $out;
}
function totp_at(string $secretB32, int $counter): string {
    $h = hash_hmac('sha1', pack('J', $counter), b32_decode($secretB32), true);
    $o = ord($h[19]) & 0xf;
    $n = ((ord($h[$o]) & 0x7f) << 24) | (ord($h[$o + 1]) << 16) | (ord($h[$o + 2]) << 8) | ord($h[$o + 3]);
    return str_pad((string) ($n % 1000000), 6, '0', STR_PAD_LEFT);
}
/** Returns the matching time step (to block replays), or 0 when the code is wrong. */
function totp_check(string $secretB32, string $code, int $after = 0): int {
    $code = preg_replace('/\D/', '', $code);
    if (strlen($code) !== 6) return 0;
    $now = intdiv(time(), 30);
    foreach ([0, -1, 1] as $d) {
        $c = $now + $d;
        if ($c > $after && hash_equals(totp_at($secretB32, $c), $code)) return $c;
    }
    return 0;
}

function pass_hash(string $p): string {
    return defined('PASSWORD_ARGON2ID')
        ? password_hash($p, PASSWORD_ARGON2ID, ['memory_cost' => 19456, 'time_cost' => 2, 'threads' => 1])
        : password_hash($p, PASSWORD_BCRYPT, ['cost' => 12]);
}

function audit(string $action, string $target = '', string $detail = '', ?int $uid = null): void {
    try { q('INSERT INTO audit (at, user_id, ip, action, target, detail) VALUES (?, ?, ?, ?, ?, ?)', [now(), $uid ?? ($GLOBALS['ME']['id'] ?? null), client_ip(), $action, mb_substr($target, 0, 120), $detail === '' ? null : mb_substr($detail, 0, 2000)]); }
    catch (Throwable $e) { error_log('nb-audit ' . $e->getMessage()); }
}

// ---------- Used by the public endpoints ----------
/** Saves a website enquiry. Returns the new id, or 0 if the database is not available. */
function nb_ready(): bool {
    if (!nb_db()) return false;
    if ((int) setting('schema', '0') < NB_SCHEMA) nb_migrate();
    return true;
}

function store_lead(array $fields, string $subject, bool $emailed): int {
    try {
        if (!nb_ready()) return 0;
        $kind = stripos($subject, 'quote') !== false || isset($fields['package']) || isset($fields['budget']) ? 'quote' : 'call';
        $email = (string) ($fields['email'] ?? '');
        $contact = (string) ($fields['contact'] ?? '');
        if ($email === '' && filter_var($contact, FILTER_VALIDATE_EMAIL)) $email = $contact;
        $phone = (string) ($fields['phone'] ?? (preg_match('/^[+\d][\d\s()-]{6,}$/', $contact) ? $contact : ''));
        $msg = (string) ($fields['message'] ?? ($fields['details'] ?? ($fields['notes'] ?? '')));
        $page = (string) ($fields['page'] ?? parse_url((string) ($_SERVER['HTTP_REFERER'] ?? ''), PHP_URL_PATH) ?? '');
        $source = (string) ($fields['utm_source'] ?? ($fields['source'] ?? ''));
        $known = ['name', 'business', 'email', 'phone', 'contact', 'message', 'page', 'source', 'utm_source'];
        $extra = array_diff_key($fields, array_flip($known));
        $t = now();
        q('INSERT INTO leads (created_at, updated_at, kind, subject, name, business, email, phone, contact, message, data, page, source, ip_hash, stage, stage_at, emailed)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [
            $t, $t, $kind, mb_substr($subject, 0, 200), mb_substr((string) ($fields['name'] ?? ''), 0, 190), mb_substr((string) ($fields['business'] ?? ($fields['company'] ?? '')), 0, 190),
            mb_substr($email, 0, 190), mb_substr($phone, 0, 60), mb_substr($contact, 0, 190), $msg === '' ? null : $msg,
            $extra ? json_encode($extra, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) : null,
            mb_substr($page, 0, 255), mb_substr($source, 0, 120), ip_hash(client_ip()), 'new', $t, $emailed ? 1 : 0,
        ]);
        $id = (int) nb_db()->lastInsertId();
        q('INSERT INTO lead_events (lead_id, at, type, body) VALUES (?, ?, ?, ?)', [$id, $t, 'created', 'Arrived from the website' . ($page !== '' ? ' (' . $page . ')' : '')]);
        // Link a chat from the same visitor in the last 2 hours, so the inbox shows what they asked the advisor first.
        q('UPDATE chats SET lead_id = ? WHERE ip_hash = ? AND lead_id IS NULL AND last_at > ? ', [$id, ip_hash(client_ip()), gmdate('Y-m-d H:i:s', time() - 7200)]);
        return $id;
    } catch (Throwable $e) { error_log('nb-store-lead ' . $e->getMessage()); return 0; }
}

/** Saves one advisor exchange (the visitor's last message and the reply). Only when chat storage is on. */
function store_chat(string $cid, string $userText, int $images, string $reply, bool $voice, string $page): void {
    if (!preg_match('/^[a-f0-9]{32}$/', $cid)) return;
    try {
        if (!nb_ready()) return;
        if (setting('store_chats', '1') !== '1') return;
        $t = now();
        q('INSERT INTO chats (cid, started_at, last_at, page, voice, ip_hash) VALUES (?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE last_at = VALUES(last_at)', [$cid, $t, $t, mb_substr($page, 0, 255), $voice ? 1 : 0, ip_hash(client_ip())]);
        $chat = (int) qv('SELECT id FROM chats WHERE cid = ?', [$cid]);
        q('INSERT INTO chat_messages (chat_id, at, role, content, images) VALUES (?, ?, ?, ?, ?), (?, ?, ?, ?, 0)', [$chat, $t, 'user', mb_substr($userText, 0, 8000), $images, $chat, $t, 'assistant', mb_substr($reply, 0, 12000)]);
        q('UPDATE chats SET turns = turns + 1 WHERE id = ?', [$chat]);
    } catch (Throwable $e) { error_log('nb-store-chat ' . $e->getMessage()); }
}

/** Sends a plain-text email through the hello@ mailbox when its password is in the config file, else PHP mail(). */
function nb_mail(string $to, string $subject, string $body, string $replyTo = ''): bool {
    // On a developer machine (NB_DEV=1) mail is written to a local file instead of being sent.
    if (getenv('NB_DEV') === '1') return file_put_contents(nb_conf_dir() . '/dev-mail.log', "TO: $to\nSUBJECT: $subject\n$body\n----\n", FILE_APPEND) !== false;
    $host = 'neboolyte.com';
    $enc = '=?UTF-8?B?' . base64_encode(preg_replace('/[\r\n]+/', ' ', $subject)) . '?=';
    $user = (string) nb_config('smtp_user', ''); $pass = (string) nb_config('smtp_pass', '');
    if ($user !== '' && $pass !== '') {
        $fp = @stream_socket_client('ssl://smtp.hostinger.com:465', $no, $err, 12);
        if ($fp) {
            stream_set_timeout($fp, 12);
            $read = function () use ($fp): string { $r = ''; while (($l = fgets($fp, 515)) !== false) { $r .= $l; if (isset($l[3]) && $l[3] === ' ') break; } return $r; };
            $cmd = function (string $c, string $ok) use ($fp, $read): bool { fwrite($fp, $c . "\r\n"); return str_starts_with($read(), $ok); };
            $ok = str_starts_with($read(), '220') && $cmd('EHLO ' . $host, '250') && $cmd('AUTH LOGIN', '334') && $cmd(base64_encode($user), '334') && $cmd(base64_encode($pass), '235')
                && $cmd('MAIL FROM:<' . $user . '>', '250') && $cmd('RCPT TO:<' . $to . '>', '25') && $cmd('DATA', '354');
            if ($ok) {
                $h = 'From: Neboolyte <' . $user . ">\r\nTo: <" . $to . ">\r\nSubject: " . $enc . "\r\nDate: " . date('r') . "\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n"
                    . ($replyTo !== '' && filter_var($replyTo, FILTER_VALIDATE_EMAIL) ? 'Reply-To: ' . $replyTo . "\r\n" : '');
                $ok = $cmd($h . "\r\n" . chunk_split(base64_encode($body)) . "\r\n.", '250');
            }
            @fwrite($fp, "QUIT\r\n"); fclose($fp);
            if ($ok) return true;
        }
    }
    $headers = ['From: Neboolyte <noreply@' . $host . '>', 'Content-Type: text/plain; charset=UTF-8'];
    return @mail($to, $enc, $body, implode("\r\n", $headers), '-f noreply@' . $host);
}
