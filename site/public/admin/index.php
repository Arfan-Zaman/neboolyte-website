<?php
// Neboolyte admin panel: front controller. Every admin address is routed here by .htaccess.

declare(strict_types=1);

require __DIR__ . '/lib/core.php';
require __DIR__ . '/lib/auth.php';
require __DIR__ . '/lib/ui.php';

// Strict browser rules for every admin page.
header("Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; font-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'; object-src 'none'");
header('X-Frame-Options: DENY');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: same-origin');
header('X-Robots-Tag: noindex, nofollow, noarchive');
header('Cache-Control: no-store, max-age=0');
header('Cross-Origin-Opener-Policy: same-origin');
header('Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()');
if (!nb_dev()) header('Strict-Transport-Security: max-age=31536000; includeSubDomains');

ini_set('display_errors', '0');
set_exception_handler(function (Throwable $e) {
    error_log('nb-admin ' . $e->getMessage() . ' @ ' . $e->getFile() . ':' . $e->getLine());
    if (!headers_sent()) http_response_code(500);
    echo '<!doctype html><meta charset="utf-8"><title>Error</title><body style="font:16px system-ui;background:#0A0F16;color:#EEF2F6;padding:40px"><h1>Something went wrong</h1><p>The error was logged. Please go back and try again.</p>' . (nb_dev() ? '<pre>' . htmlspecialchars($e->getMessage() . "\n" . $e->getTraceAsString()) . '</pre>' : '');
});

$r = trim((string) ($_GET['r'] ?? ''), '/');
if (!preg_match('/^[a-z0-9-]{0,30}$/', $r)) $r = '404';

if (!nb_db()) { http_response_code(503); page_head('Not set up'); echo '<section class="card narrow"><h1>Admin not set up yet</h1><p>The database is not connected.</p></section>'; page_foot(); exit; }
if ((int) setting('schema', '0') < NB_SCHEMA) nb_migrate();

$GLOBALS['SESS'] = current_session();
$GLOBALS['ME'] = null;
$sess = $GLOBALS['SESS'];

// Pending second step: a short-lived session that can only finish signing in.
if ($sess && !$sess['mfa'] && time() - strtotime($sess['s_created'] . ' UTC') > 600) { end_session(); $sess = $GLOBALS['SESS'] = null; }

// The sales agent's signed sync (machine to machine, no browser session, its own HMAC check).
if ($r === 'sales-sync') { require __DIR__ . '/lib/sales.php'; sales_sync(); }

$public = ['login', 'setup', 'invite'];
$pending = ['login2', 'logout'];

check_post();

require __DIR__ . '/lib/pages_auth.php';

if (in_array($r, $public, true)) { ('page_' . $r)(); exit; }
if (!$sess) {
    if ((int) qv('SELECT COUNT(*) FROM users') === 0) { page_head('Set up'); echo '<section class="card narrow"><h1>Not set up yet</h1><p>Open the set-up link you were given to create the owner account.</p></section>'; page_foot(); exit; }
    redirect('login');
}
if (!$sess['mfa']) {
    if (!in_array($r, $pending, true)) redirect('login2');
    ('page_' . $r)(); exit;
}
if ($r === 'login2') redirect('');
if (in_array($r, $pending, true)) { ('page_' . $r)(); exit; }

$GLOBALS['ME'] = $sess;
require __DIR__ . '/lib/pages_app.php';
require __DIR__ . '/lib/sales.php';
$routes = ['' => 'dashboard', 'inbox' => 'inbox', 'lead' => 'lead', 'pipeline' => 'pipeline', 'chats' => 'chats', 'chat' => 'chat', 'users' => 'users', 'settings' => 'settings',
           'privacy' => 'privacy', 'audit' => 'audit', 'account' => 'account', 'export' => 'export', 'more' => 'more', 'learning' => 'learning', 'seo' => 'seo',
           'sales' => 'sales', 'sales-leads' => 'sales_leads', 'sales-lead' => 'sales_lead', 'sales-pipeline' => 'sales_pipeline',
           'sales-agent' => 'sales_agent', 'sales-runs' => 'sales_runs', 'sales-export' => 'sales_export', 'sales-settings' => 'sales_settings', 'sales-run' => 'sales_run', 'sales-bids' => 'sales_bids'];
if (!isset($routes[$r])) { http_response_code(404); page_head('Not found'); echo '<section class="card narrow"><h1>Not found</h1><p><a href="' . url() . '">Back to the dashboard</a></p></section>'; page_foot(); exit; }
('app_' . $routes[$r])();
