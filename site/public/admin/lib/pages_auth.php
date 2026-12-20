<?php
// Neboolyte admin: sign-in, first-time set-up, invitations, two-step set-up, sign-out.

declare(strict_types=1);

if (realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) { http_response_code(404); exit; }

function auth_card(string $title, string $body): void {
    page_head($title);
    echo '<section class="card narrow auth"><p class="logo">neb<span>∞</span>lyte <small>admin</small></p>' . $body . '</section>';
    page_foot();
}

function page_login(): void {
    $err = ''; $email = '';
    if (($_SERVER['REQUEST_METHOD'] ?? '') === 'POST') {
        $email = (string) ($_POST['email'] ?? '');
        [$u, $err] = attempt_login($email, (string) ($_POST['password'] ?? ''));
        if ($u) {
            session_start_for((int) $u['id'], false);
            redirect($u['totp_on'] ? 'login2' : 'enroll');
        }
    }
    auth_card('Sign in', '<h1>Sign in</h1>' . ($err ? '<p class="err" role="alert">' . e($err) . '</p>' : '')
        . '<form method="post" action="' . url('login') . '">' . csrf_field()
        . field('Email', 'email', $email, 'email', 'autocomplete="username" required autofocus')
        . field('Password', 'password', '', 'password', 'autocomplete="current-password" required')
        . '<button class="btn primary">Continue</button></form><p class="muted small">Two-step code required. Forgot your password? Ask the owner to send a new invite.</p>');
}

function page_login2(): void {
    $s = $GLOBALS['SESS']; $err = '';
    if (($_SERVER['REQUEST_METHOD'] ?? '') === 'POST') {
        if (recent_fails('email', 'code:' . $s['email'], 10) >= 5) { audit('code_throttled', $s['email'], '', (int) $s['id']); end_session(); redirect('login'); }
        $u = q1('SELECT * FROM users WHERE id = ?', [$s['id']]);
        if ($u && check_second_step($u, (string) ($_POST['code'] ?? ''))) { finish_login($u); redirect(''); }
        q('INSERT INTO login_attempts (at, ip, email, ok) VALUES (?, ?, ?, 0)', [now(), client_ip(), 'code:' . $s['email']]);
        audit('code_failed', $s['email'], '', (int) $s['id']);
        usleep(random_int(300000, 700000));
        $err = 'That code did not work. Check the time on your phone and try the newest code.';
    }
    auth_card('Two-step code', '<h1>Two-step code</h1><p class="muted">Open your authenticator app and enter the 6-digit code for Neboolyte. Lost your phone? Enter one of your recovery codes instead.</p>'
        . ($err ? '<p class="err" role="alert">' . e($err) . '</p>' : '')
        . '<form method="post" action="' . url('login2') . '">' . csrf_field()
        . field('Code', 'code', '', 'text', 'inputmode="numeric" autocomplete="one-time-code" required autofocus maxlength="12"')
        . '<button class="btn primary">Sign in</button></form>'
        . '<form method="post" action="' . url('logout') . '">' . csrf_field() . '<button class="link">Cancel</button></form>');
}

/** First-time set-up: creates the owner account. Works only with the set-up link, and only while no account exists. */
function page_setup(): void {
    $token = (string) ($_GET['token'] ?? '');
    $hash = (string) (nb_secrets()['setup_hash'] ?? '');
    $valid = $hash !== '' && preg_match('/^[a-f0-9]{64}$/', $token) && hash_equals($hash, hash('sha256', $token)) && (int) qv('SELECT COUNT(*) FROM users') === 0;
    if (!$valid) { audit('setup_refused', '', 'bad or used link', 0); auth_card('Set up', '<h1>This link has been used</h1><p class="muted">Set-up is already done, or the link is not right. <a href="' . url('login') . '">Sign in</a>.</p>'); return; }
    $err = ''; $name = ''; $email = '';
    if (($_SERVER['REQUEST_METHOD'] ?? '') === 'POST') {
        $name = trim((string) ($_POST['name'] ?? '')); $email = strtolower(trim((string) ($_POST['email'] ?? ''))); $p = (string) ($_POST['password'] ?? '');
        if ($name === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) $err = 'Please add your name and a valid email.';
        elseif (($pp = password_problem($p, $email)) !== '') $err = $pp;
        elseif (!hash_equals($p, (string) ($_POST['password2'] ?? ''))) $err = 'The two passwords are not the same.';
        else {
            q('INSERT INTO users (email, name, role, pass_hash, created_at) VALUES (?, ?, ?, ?, ?)', [$email, mb_substr($name, 0, 120), 'owner', pass_hash($p), now()]);
            $uid = (int) nb_db()->lastInsertId();
            if ((string) setting('notify_email') === '') setting_set('notify_email', $email);
            audit('owner_created', $email, '', $uid);
            session_start_for($uid, false);
            redirect('enroll');
        }
    }
    auth_card('Set up', '<h1>Create the owner account</h1><p class="muted">This is the one account that can add staff, change settings and export data. Next you will set up a two-step code on your phone.</p>'
        . ($err ? '<p class="err" role="alert">' . e($err) . '</p>' : '')
        . '<form method="post" action="' . url('setup', ['token' => $token]) . '">' . csrf_field()
        . field('Your name', 'name', $name, 'text', 'required autocomplete="name"')
        . field('Email', 'email', $email, 'email', 'required autocomplete="username"')
        . field('Password (12+ characters; a short sentence works well)', 'password', '', 'password', 'required minlength="12" autocomplete="new-password"')
        . field('Same password again', 'password2', '', 'password', 'required minlength="12" autocomplete="new-password"')
        . '<button class="btn primary">Create account</button></form>');
}

/** A staff member sets their own password from the invite link the owner gave them. */
function page_invite(): void {
    $token = (string) ($_GET['token'] ?? '');
    $u = preg_match('/^[a-f0-9]{64}$/', $token) ? q1('SELECT * FROM users WHERE invite_hash = ? AND invite_expires > ? AND active = 1', [hash('sha256', $token), now()]) : null;
    if (!$u) { auth_card('Invite', '<h1>This invite has expired</h1><p class="muted">Invites work once and last 72 hours. Ask the owner for a new one.</p>'); return; }
    $err = '';
    if (($_SERVER['REQUEST_METHOD'] ?? '') === 'POST') {
        $p = (string) ($_POST['password'] ?? '');
        if (($pp = password_problem($p, $u['email'])) !== '') $err = $pp;
        elseif (!hash_equals($p, (string) ($_POST['password2'] ?? ''))) $err = 'The two passwords are not the same.';
        else {
            q('UPDATE users SET pass_hash = ?, invite_hash = NULL, invite_expires = NULL, totp_on = 0, totp_secret = NULL, recovery = NULL, failed = 0, locked_until = NULL WHERE id = ?', [pass_hash($p), $u['id']]);
            q('DELETE FROM sessions WHERE user_id = ?', [$u['id']]);
            audit('invite_accepted', $u['email'], '', (int) $u['id']);
            session_start_for((int) $u['id'], false);
            redirect('enroll');
        }
    }
    auth_card('Welcome', '<h1>Welcome, ' . e($u['name']) . '</h1><p class="muted">Choose a password for ' . e($u['email']) . '. Next you will set up a two-step code on your phone.</p>'
        . ($err ? '<p class="err" role="alert">' . e($err) . '</p>' : '')
        . '<form method="post" action="' . url('invite', ['token' => $token]) . '">' . csrf_field()
        . '<input type="hidden" name="username" value="' . e($u['email']) . '" autocomplete="username">'
        . field('Password (12+ characters)', 'password', '', 'password', 'required minlength="12" autocomplete="new-password" autofocus')
        . field('Same password again', 'password2', '', 'password', 'required minlength="12" autocomplete="new-password"')
        . '<button class="btn primary">Save password</button></form>');
}

/** Two-step set-up: scan the code, confirm one code, then keep the recovery codes. */
function page_enroll(): void {
    $s = $GLOBALS['SESS'];
    $u = q1('SELECT * FROM users WHERE id = ?', [$s['id']]);
    $secret = unseal($u['totp_secret']);
    if (!$secret) { $secret = b32_encode(random_bytes(20)); q('UPDATE users SET totp_secret = ? WHERE id = ?', [seal($secret), $u['id']]); }
    $err = '';
    if (($_SERVER['REQUEST_METHOD'] ?? '') === 'POST') {
        $step = totp_check($secret, (string) ($_POST['code'] ?? ''));
        if ($step) {
            q('UPDATE users SET totp_on = 1, totp_last = ? WHERE id = ?', [$step, $u['id']]);
            $codes = new_recovery_codes((int) $u['id']);
            audit('two_step_on', $u['email'], '', (int) $u['id']);
            finish_login($u);
            $GLOBALS['SESS'] = current_session();
            auth_card('Recovery codes', '<h1>Keep these recovery codes</h1><p class="muted">If you lose your phone, each code signs you in once. Save them in a password manager or print them. They will not be shown again.</p><ol class="codes">'
                . implode('', array_map(fn ($c) => '<li><code>' . e($c) . '</code></li>', $codes)) . '</ol><a class="btn primary" href="' . url() . '">I have saved them, continue</a>');
            return;
        }
        $err = 'That code did not work. Make sure the time on your phone is set automatically, then try the newest code.';
    }
    $uri = 'otpauth://totp/' . rawurlencode('Neboolyte:' . $u['email']) . '?secret=' . $secret . '&issuer=Neboolyte&algorithm=SHA1&digits=6&period=30';
    auth_card('Two-step set-up', '<h1>Set up your two-step code</h1><ol class="steps"><li>Open an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password or similar).</li><li>Scan this code, or type the key below.</li><li>Enter the 6-digit code it shows.</li></ol>'
        . '<div class="qr" id="qr" data-uri="' . e($uri) . '" role="img" aria-label="QR code for your authenticator app"></div>'
        . '<p class="key">Key: <code>' . e(trim(chunk_split($secret, 4, ' '))) . '</code></p>'
        . ($err ? '<p class="err" role="alert">' . e($err) . '</p>' : '')
        . '<form method="post" action="' . url('enroll') . '">' . csrf_field()
        . field('6-digit code', 'code', '', 'text', 'inputmode="numeric" autocomplete="one-time-code" required maxlength="7" autofocus')
        . '<button class="btn primary">Turn on and continue</button></form>');
}

function page_logout(): void {
    if (($_SERVER['REQUEST_METHOD'] ?? '') === 'POST') { if ($GLOBALS['SESS']) audit('logout', $GLOBALS['SESS']['email'], '', (int) $GLOBALS['SESS']['id']); end_session(); }
    redirect('login');
}
