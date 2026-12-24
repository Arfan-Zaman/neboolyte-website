<?php
// Neboolyte admin: page frame, escaping and small view helpers.

declare(strict_types=1);

if (realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) { http_response_code(404); exit; }

function e($s): string { return htmlspecialchars((string) $s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); }
function url(string $r = '', array $args = []): string { return base_path() . $r . ($args ? '?' . http_build_query($args) : ''); }
function base_path(): string { return '/admin/'; }
function redirect(string $r, array $args = []): never { header('Location: ' . url($r, $args), true, 303); exit; }
function flash(string $msg): void { $GLOBALS['FLASH_OUT'] = $msg; setcookie('nbflash', $msg, ['path' => '/admin/', 'secure' => !nb_dev(), 'httponly' => true, 'samesite' => 'Strict']); }
function take_flash(): string { $f = (string) ($_COOKIE['nbflash'] ?? ''); if ($f !== '') setcookie('nbflash', '', ['expires' => time() - 3600, 'path' => '/admin/', 'secure' => !nb_dev(), 'httponly' => true, 'samesite' => 'Strict']); return mb_substr($f, 0, 300); }

function ago(?string $t): string {
    if (!$t) return '';
    $s = time() - strtotime($t . ' UTC');
    if ($s < 60) return 'just now';
    if ($s < 3600) return intdiv($s, 60) . ' min ago';
    if ($s < 86400) return intdiv($s, 3600) . ' h ago';
    if ($s < 86400 * 7) return intdiv($s, 86400) . ' d ago';
    return local_time($t, 'j M Y');
}
/** Times are stored in UTC and shown in Adelaide time. */
function local_time(?string $t, string $fmt = 'j M Y, g:i a'): string {
    if (!$t) return '';
    $d = new DateTime($t, new DateTimeZone('UTC')); $d->setTimezone(new DateTimeZone('Australia/Adelaide'));
    return $d->format($fmt);
}
function stage_badge(string $s): string { return '<span class="badge st-' . e($s) . '">' . e(NB_STAGES[$s] ?? $s) . '</span>'; }
function money(?int $v): string { return $v === null ? '' : 'US$' . number_format($v); }
function wa_link(string $phone): string { $d = preg_replace('/\D/', '', $phone); if (str_starts_with($d, '0')) $d = '61' . substr($d, 1); return 'https://wa.me/' . $d; }

function nav_items(): array {
    $items = [
        'dashboard' => ['Today', 'M3 12l9-8 9 8M5 10v10h14V10'],
        'inbox' => ['Enquiries', 'M3 7l9 6 9-6M3 7v10h18V7'],
        'pipeline' => ['Pipeline', 'M4 5h4v14H4zM10 5h4v9h-4zM16 5h4v5h-4z'],
        'chats' => ['AI chats', 'M4 5h16v11H8l-4 4z'],
        'learning' => ['Learning', 'M4 19V9M10 19V5M16 19v-7M22 19H2'],
        'seo' => ['SEO', 'M3 20h18M5 16l4-5 3 3 6-7M15 7h3v3'],
        'sales' => ['Sales agent', 'M4 12a8 8 0 0116 0M12 12l4-3M3 16h18M7 20h10'],
    ];
    if (is_owner()) {
        $items['users'] = ['Users', 'M16 19v-1a4 4 0 00-8 0v1M12 11a3 3 0 100-6 3 3 0 000 6'];
        $items['settings'] = ['Settings', 'M12 15a3 3 0 100-6 3 3 0 000 6zM4 12h2M18 12h2M12 4v2M12 18v2'];
        $items['privacy'] = ['Privacy', 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z'];
        $items['audit'] = ['Audit log', 'M6 4h12v16H6zM9 8h6M9 12h6M9 16h4'];
    }
    return $items;
}

function icon(string $d): string { return '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' . e($d) . '"/></svg>'; }
/** Sidebar groups (v3 shell). Owner-only items are dropped by nav_items() for other roles. */
function nav_groups(): array { return ['Main' => ['dashboard', 'inbox', 'pipeline', 'chats'], 'Growth' => ['sales', 'seo', 'learning'], 'System' => ['users', 'settings', 'privacy', 'audit']]; }

function page_head(string $title, string $active = ''): void {
    $me = $GLOBALS['ME'] ?? null;
    $flash = take_flash();
    echo '<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow">';
    echo '<title>' . e($title) . ' · Neboolyte admin</title><link rel="icon" href="/favicon.svg"><link rel="stylesheet" href="' . url('assets/admin.css') . '?v=5"><script src="' . url('assets/rail.js') . '?v=3"></script></head>';
    echo '<body class="' . ($me ? 'app' : 'bare') . '">';
    if ($me) {
        $newCount = (int) qv("SELECT COUNT(*) FROM leads WHERE stage = 'new'");
        $items = nav_items();
        echo '<aside class="side" id="side"><div class="side-head"><a class="brand" href="' . url() . '" aria-label="Neboolyte admin home"><span class="logo-dot"><svg viewBox="0 0 24 12" aria-hidden="true"><path d="M12 6c-2.2-2.6-3.8-3.8-5.6-3.8a3.8 3.8 0 000 7.6C8.2 9.8 9.8 8.6 12 6s3.8-3.8 5.6-3.8a3.8 3.8 0 010 7.6C15.8 9.8 14.2 8.6 12 6z"/></svg></span><span class="logo-txt"><b>Neboolyte</b><small>Admin workspace</small></span></a>';
        echo '<button type="button" class="rail-btn" id="rail-btn" aria-label="Collapse sidebar" aria-pressed="false">' . icon('M15 5l-7 7 7 7') . '</button></div>';
        echo '<button type="button" class="side-search" id="palette-open" data-label="Search" aria-label="Search and jump (Ctrl K)">' . icon('M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-4-4') . '<span>Search</span><kbd>⌘K</kbd></button>';
        echo '<nav aria-label="Admin">';
        foreach (nav_groups() as $group => $keys) {
            $keys = array_values(array_filter($keys, fn($k) => isset($items[$k])));
            if (!$keys) continue;
            echo '<p class="side-label">' . e($group) . '</p>';
            foreach ($keys as $k) {
                [$label, $d] = $items[$k];
                $badge = $k === 'inbox' && $newCount ? '<b class="dot" title="New enquiries">' . $newCount . '</b>' : '';
                if ($k === 'sales' && function_exists('sa_pending_count') && ($sp = sa_pending_count())) $badge = '<b class="dot" title="Drafts to approve">' . $sp . '</b>';
                echo '<a href="' . url($k === 'dashboard' ? '' : $k) . '" data-label="' . e($label) . '"' . ($active === $k ? ' aria-current="page"' : '') . '>' . icon($d) . '<span>' . e($label) . '</span>' . $badge . '</a>';
            }
        }
        echo '</nav><div class="me"><a href="' . url('account') . '" data-label="' . e($me['name']) . '"' . ($active === 'account' ? ' aria-current="page"' : '') . '><span class="av-i">' . icon('M16 19v-1a4 4 0 00-8 0v1M12 11a3 3 0 100-6 3 3 0 000 6') . '</span><span>' . e($me['name']) . '<small>' . e(NB_ROLES[$me['role']] ?? '') . '</small></span></a>';
        echo '<div class="side-foot"><a class="site" href="/" target="_blank" rel="noopener">View site ↗</a><form method="post" action="' . url('logout') . '">' . csrf_field() . '<button class="link">Sign out</button></form></div></div></aside>';
        echo '<div class="topbar"><a class="brand" href="' . url() . '" aria-label="Neboolyte admin home"><span class="logo-dot"><svg viewBox="0 0 24 12" aria-hidden="true"><path d="M12 6c-2.2-2.6-3.8-3.8-5.6-3.8a3.8 3.8 0 000 7.6C8.2 9.8 9.8 8.6 12 6s3.8-3.8 5.6-3.8a3.8 3.8 0 010 7.6C15.8 9.8 14.2 8.6 12 6z"/></svg></span></a><button type="button" class="kbtn" id="palette-open-m" aria-label="Search and jump">' . icon('M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-4-4') . '<span>Search enquiries</span><kbd>⌘K</kbd></button></div>';
    }
    echo '<main id="main">';
    if ($flash !== '') echo '<p class="flash" role="status">' . e($flash) . '</p>';
}

function page_foot(): void {
    echo '</main>';
    if (!empty($GLOBALS['ME'])) {
        // Phone: bottom tabs for the four everyday screens.
        echo '<nav class="tabs" aria-label="Main">';
        foreach (['dashboard' => 'Home', 'inbox' => 'Enquiries', 'sales' => 'Sales', 'pipeline' => 'Pipeline', 'more' => 'More'] as $k => $l) {
            $d = nav_items()[$k][1] ?? 'M5 12h.01M12 12h.01M19 12h.01';
            echo '<a href="' . url($k === 'dashboard' ? '' : $k) . '">' . icon($d) . '<span>' . e($l) . '</span></a>';
        }
        echo '</nav>';
        echo '<dialog id="palette" aria-label="Search and jump"><form method="get" action="' . url('inbox') . '"><input name="q" id="palette-q" placeholder="Search name, business, email or phone" autocomplete="off"></form><ul id="palette-list">';
        foreach (nav_items() + ['account' => ['My account', '']] as $k => [$l]) echo '<li><a href="' . url($k === 'dashboard' ? '' : $k) . '">' . e($l) . '</a></li>';
        echo '</ul><p class="hint">Enter searches enquiries. Esc closes. <kbd>?</kbd> shows shortcuts.</p></dialog>';
        echo '<dialog id="keys" aria-label="Keyboard shortcuts"><h2>Keyboard shortcuts</h2><dl><dt>⌘K or /</dt><dd>Search and jump</dd><dt>g then d</dt><dd>Dashboard</dd><dt>g then e</dt><dd>Enquiries</dd><dt>g then p</dt><dd>Pipeline</dd><dt>g then c</dt><dd>AI chats</dd><dt>?</dt><dd>This list</dd></dl><form method="dialog"><button>Close</button></form></dialog>';
    }
    echo '<script src="' . url('assets/admin.js') . '?v=3" defer></script></body></html>';
}

function field(string $label, string $name, string $value = '', string $type = 'text', string $extra = ''): string {
    $id = 'f-' . $name;
    return '<label class="field" for="' . $id . '"><span>' . e($label) . '</span><input id="' . $id . '" name="' . e($name) . '" type="' . e($type) . '" value="' . e($value) . '" ' . $extra . '></label>';
}
