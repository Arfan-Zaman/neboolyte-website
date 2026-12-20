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
            $GLOBALS['SESS'] = current_session();
            $why = send_email_code($u);
            if ($why !== '') flash($why);
            redirect('login2');
        }
    }
    auth_card('Sign in', '<h1>Sign in</h1>' . ($err ? '<p class="err" role="alert">' . e($err) . '</p>' : '')
        . '<form method="post" action="' . url('login') . '">' . csrf_field()
        . field('Email', 'email', $email, 'email', 'autocomplete="username" required autofocus')
        . field('Password', 'password', '', 'password', 'autocomplete="current-password" required')
        . '<button class="btn primary">Continue</button></form><p class="muted small">Next we email you a 6-digit code. Forgot your password? Ask the owner to send a new invite.</p>');
}

function page_login2(): void {
    $s = $GLOBALS['SESS']; $err = '';
    $u = q1('SELECT * FROM users WHERE id = ?', [$s['id']]);
    if (($_SERVER['REQUEST_METHOD'] ?? '') === 'POST') {
        if (($_POST['do'] ?? '') === 'resend') { $why = send_email_code($u); flash($why !== '' ? $why : 'A new code is on its way.'); redirect('login2'); }
        if (recent_fails('email', 'code:' . $s['email'], 10) >= 5) { audit('code_throttled', $s['email'], '', (int) $s['id']); end_session(); flash('Too many wrong codes. Please sign in again.'); redirect('login'); }
        if (check_second_step($u, (string) ($_POST['code'] ?? ''))) {
            $first = empty(json_decode((string) $u['recovery'], true));
            finish_login($u);
            $GLOBALS['SESS'] = current_session();
            if ($first) {
                // First sign-in (owner set-up or a new invite): the email is now proven; hand out recovery codes once.
                audit('email_verified', $u['email'], '', (int) $u['id']);
                $codes = new_recovery_codes((int) $u['id']);
                auth_card('Recovery codes', '<h1>Email confirmed. Keep these recovery codes</h1><p class="muted">If you cannot get into your mailbox, each code signs you in once instead of the emailed code. Save them in a password manager or print them. They will not be shown again.</p><ol class="codes">'
                    . implode('', array_map(fn ($c) => '<li><code>' . e($c) . '</code></li>', $codes)) . '</ol><a class="btn primary" href="' . url() . '">I have saved them, continue</a>');
                return;
            }
            redirect('');
        }
        q('INSERT INTO login_attempts (at, ip, email, ok) VALUES (?, ?, ?, 0)', [now(), client_ip(), 'code:' . $s['email']]);
        audit('code_failed', $s['email'], '', (int) $s['id']);
        usleep(random_int(300000, 700000));
        $err = 'That code did not work, or it has expired. Use the newest email, or ask for a new code.';
    }
    auth_card('Check your email', '<h1>Check your email</h1><p class="muted">We sent a 6-digit code to <b>' . e(mask_email($u['email'])) . '</b>. It works for 10 minutes. If it is not in your inbox, look in Spam.</p>'
        . ($err ? '<p class="err" role="alert">' . e($err) . '</p>' : '')
        . '<form method="post" action="' . url('login2') . '">' . csrf_field()
        . field('Code from the email', 'code', '', 'text', 'inputmode="numeric" autocomplete="one-time-code" required autofocus maxlength="12"')
        . '<button class="btn primary">Continue</button></form>'
        . '<div class="actions"><form method="post" action="' . url('login2') . '">' . csrf_field() . '<input type="hidden" name="do" value="resend"><button class="link">Send a new code</button></form>'
        . '<form method="post" action="' . url('logout') . '">' . csrf_field() . '<button class="link">Cancel</button></form></div>'
        . '<p class="muted small">No access to your mailbox? Enter one of your recovery codes instead.</p>');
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
            $GLOBALS['SESS'] = current_session();
            $why = send_email_code(q1('SELECT * FROM users WHERE id = ?', [$uid]));
            if ($why !== '') flash($why);
            redirect('login2');
        }
    }
    auth_card('Set up', '<h1>Create the owner account</h1><p class="muted">This is the one account that can add staff, change settings and export data. Next we email you a 6-digit code to confirm the address.</p>'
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
            $GLOBALS['SESS'] = current_session();
            $why = send_email_code(q1('SELECT * FROM users WHERE id = ?', [$u['id']]));
            if ($why !== '') flash($why);
            redirect('login2');
        }
    }
    auth_card('Welcome', '<h1>Welcome, ' . e($u['name']) . '</h1><p class="muted">Choose a password for ' . e($u['email']) . '. Next we email you a 6-digit code to confirm the address.</p>'
        . ($err ? '<p class="err" role="alert">' . e($err) . '</p>' : '')
        . '<form method="post" action="' . url('invite', ['token' => $token]) . '">' . csrf_field()
        . '<input type="hidden" name="username" value="' . e($u['email']) . '" autocomplete="username">'
        . field('Password (12+ characters)', 'password', '', 'password', 'required minlength="12" autocomplete="new-password" autofocus')
        . field('Same password again', 'password2', '', 'password', 'required minlength="12" autocomplete="new-password"')
        . '<button class="btn primary">Save password</button></form>');
}

function page_logout(): void {
    if (($_SERVER['REQUEST_METHOD'] ?? '') === 'POST') { if ($GLOBALS['SESS']) audit('logout', $GLOBALS['SESS']['email'], '', (int) $GLOBALS['SESS']['id']); end_session(); }
    redirect('login');
}
