<?php
// Neboolyte admin: the screens behind sign-in.

declare(strict_types=1);

if (realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) { http_response_code(404); exit; }

require_once __DIR__ . '/learning.php';

function is_post(): bool { return ($_SERVER['REQUEST_METHOD'] ?? '') === 'POST'; }
function ago_utc(int $seconds): string { return gmdate('Y-m-d H:i:s', time() - $seconds); }
function user_names(): array { $o = []; foreach (q('SELECT id, name FROM users ORDER BY name')->fetchAll() as $u) $o[(int) $u['id']] = $u['name']; return $o; }
function pct_change(int $now, int $before): string {
    if ($before === 0) return $now > 0 ? '<span class="delta up">new</span>' : '<span class="delta">no change</span>';
    $p = (int) round(($now - $before) / $before * 100);
    return '<span class="delta ' . ($p > 0 ? 'up' : ($p < 0 ? 'down' : '')) . '">' . ($p > 0 ? '▲ ' : ($p < 0 ? '▼ ' : '')) . abs($p) . '% vs last 7 days</span>';
}
function bars(array $rows, string $empty = 'Nothing yet.'): string {
    if (!$rows) return '<p class="muted">' . e($empty) . '</p>';
    $max = max(1, max(array_values($rows)));
    $h = '<ul class="bars">';
    foreach ($rows as $label => $n) $h .= '<li><span class="bl">' . e($label) . '</span><progress class="bt" max="' . $max . '" value="' . (int) $n . '"></progress><b>' . (int) $n . '</b></li>';
    return $h . '</ul>';
}

// ---------------- Dashboard ----------------
function app_dashboard(): void {
    page_head('Dashboard', 'dashboard');
    $wk = (int) qv('SELECT COUNT(*) FROM leads WHERE created_at > ?', [ago_utc(7 * 86400)]);
    $prev = (int) qv('SELECT COUNT(*) FROM leads WHERE created_at > ? AND created_at <= ?', [ago_utc(14 * 86400), ago_utc(7 * 86400)]);
    $gaps = array_map(fn ($r) => (strtotime($r['first_reply_at'] . ' UTC') - strtotime($r['created_at'] . ' UTC')) / 3600, q('SELECT created_at, first_reply_at FROM leads WHERE first_reply_at IS NOT NULL AND created_at > ?', [ago_utc(30 * 86400)])->fetchAll());
    sort($gaps); $median = $gaps ? $gaps[intdiv(count($gaps), 2)] : null;
    $won = (int) qv("SELECT COUNT(*) FROM leads WHERE stage = 'won' AND stage_at > ?", [ago_utc(90 * 86400)]);
    $lost = (int) qv("SELECT COUNT(*) FROM leads WHERE stage = 'lost' AND stage_at > ?", [ago_utc(90 * 86400)]);
    $open = (int) qv("SELECT COALESCE(SUM(value), 0) FROM leads WHERE stage NOT IN ('won', 'lost')");
    $openN = (int) qv("SELECT COUNT(*) FROM leads WHERE stage NOT IN ('won', 'lost')");

    echo '<header class="ph"><h1>Dashboard</h1><p class="muted">' . e(local_time(now(), 'l j F')) . ' · Adelaide time</p></header>';
    echo '<section class="kpis">';
    echo '<article class="kpi"><h2>New enquiries</h2><p class="num">' . $wk . '</p><p>last 7 days ' . pct_change($wk, $prev) . '</p></article>';
    echo '<article class="kpi"><h2>First reply</h2><p class="num">' . ($median === null ? '–' : ($median < 1 ? round($median * 60) . '<small>min</small>' : round($median, 1) . '<small>h</small>')) . '</p><p class="muted">median, last 30 days</p></article>';
    echo '<article class="kpi"><h2>Enquiry to won</h2><p class="num">' . ($won + $lost ? round($won / ($won + $lost) * 100) . '<small>%</small>' : '–') . '</p><p class="muted">' . $won . ' won, ' . $lost . ' lost in 90 days</p></article>';
    echo '<article class="kpi"><h2>Open pipeline</h2><p class="num">' . ($open ? 'US$' . number_format($open) : $openN) . '</p><p class="muted">' . $openN . ' open enquir' . ($openN === 1 ? 'y' : 'ies') . ($open ? '' : ', no values set yet') . '</p></article>';
    echo '</section>';

    // Funnel and the "needs you" list side by side.
    $counts = []; foreach (q("SELECT stage, COUNT(*) n FROM leads WHERE stage NOT IN ('won','lost') OR stage_at > ? GROUP BY stage", [ago_utc(90 * 86400)])->fetchAll() as $r) $counts[$r['stage']] = (int) $r['n'];
    $funnel = []; foreach (NB_STAGES as $k => $l) $funnel[$l] = $counts[$k] ?? 0;
    $needs = q("SELECT id, name, business, kind, created_at, stage, follow_up FROM leads WHERE stage = 'new' OR (follow_up IS NOT NULL AND follow_up <= ? AND stage NOT IN ('won','lost')) ORDER BY (stage = 'new') DESC, created_at ASC LIMIT 8", [local_time(now(), 'Y-m-d')])->fetchAll();
    echo '<section class="grid2"><article class="card"><h2>Stages</h2>' . bars($funnel) . '<p class="muted small">Open enquiries, plus won and lost in the last 90 days.</p></article>';
    echo '<article class="card"><h2>Needs you <span class="muted">(' . count($needs) . ')</span></h2>';
    if (!$needs) echo '<p class="muted">All caught up. New enquiries and due follow-ups show here.</p>';
    else { echo '<ul class="list">'; foreach ($needs as $n) echo '<li><a href="' . url('lead', ['id' => $n['id']]) . '"><span class="live" aria-hidden="true"></span><b>' . e($n['name']) . '</b>' . ($n['business'] ? ' · ' . e($n['business']) : '') . '<small>' . ($n['stage'] === 'new' ? 'New ' . e($n['kind']) . ', ' . ago($n['created_at']) : 'Follow-up due ' . e($n['follow_up'])) . '</small></a></li>'; echo '</ul>'; }
    echo '</article></section>';

    // Eight-week trend and where enquiries come from.
    $weeks = [];
    for ($i = 7; $i >= 0; $i--) { $from = time() - ($i + 1) * 7 * 86400; $to = time() - $i * 7 * 86400; $weeks[local_time(gmdate('Y-m-d H:i:s', $to), 'j M')] = (int) qv('SELECT COUNT(*) FROM leads WHERE created_at > ? AND created_at <= ?', [gmdate('Y-m-d H:i:s', $from), gmdate('Y-m-d H:i:s', $to)]); }
    $pages = []; foreach (q("SELECT COALESCE(NULLIF(page, ''), '(unknown)') p, COUNT(*) n FROM leads WHERE created_at > ? GROUP BY p ORDER BY n DESC LIMIT 6", [ago_utc(90 * 86400)])->fetchAll() as $r) $pages[$r['p']] = (int) $r['n'];
    $chats = (int) qv('SELECT COUNT(*) FROM chats WHERE started_at > ?', [ago_utc(7 * 86400)]);
    $chatLeads = (int) qv('SELECT COUNT(*) FROM chats WHERE started_at > ? AND lead_id IS NOT NULL', [ago_utc(30 * 86400)]);
    echo '<section class="grid2"><article class="card"><h2>Enquiries per week</h2>' . bars($weeks) . '</article>';
    echo '<article class="card"><h2>Which page they came from</h2>' . bars($pages, 'No enquiries in the last 90 days yet.') . '<p class="muted small">AI advisor: ' . $chats . ' chat' . ($chats === 1 ? '' : 's') . ' this week; ' . $chatLeads . ' turned into an enquiry in 30 days.</p></article></section>';
    page_foot();
}

// ---------------- Enquiries ----------------
function lead_filters(): array {
    $f = ['stage' => (string) ($_GET['stage'] ?? ''), 'kind' => (string) ($_GET['kind'] ?? ''), 'owner' => (string) ($_GET['owner'] ?? ''), 'q' => trim((string) ($_GET['q'] ?? ''))];
    $w = ['1 = 1']; $a = [];
    if (isset(NB_STAGES[$f['stage']])) { $w[] = 'stage = ?'; $a[] = $f['stage']; } elseif ($f['stage'] === 'open') { $w[] = "stage NOT IN ('won','lost')"; }
    if (in_array($f['kind'], ['call', 'quote'], true)) { $w[] = 'kind = ?'; $a[] = $f['kind']; }
    if ($f['owner'] === 'me') { $w[] = 'owner_id = ?'; $a[] = $GLOBALS['ME']['id']; } elseif ($f['owner'] === 'none') { $w[] = 'owner_id IS NULL'; }
    if ($f['q'] !== '') { $w[] = '(name LIKE ? OR business LIKE ? OR email LIKE ? OR phone LIKE ? OR contact LIKE ? OR message LIKE ?)'; $like = '%' . addcslashes($f['q'], '%_\\') . '%'; array_push($a, $like, $like, $like, $like, $like, $like); }
    return [$f, implode(' AND ', $w), $a];
}

function app_inbox(): void {
    [$f, $where, $args] = lead_filters();
    $page = max(1, (int) ($_GET['p'] ?? 1)); $per = 50;
    $total = (int) qv("SELECT COUNT(*) FROM leads WHERE $where", $args);
    $rows = q("SELECT * FROM leads WHERE $where ORDER BY (stage = 'new') DESC, created_at DESC LIMIT $per OFFSET " . (($page - 1) * $per), $args)->fetchAll();
    $names = user_names();
    page_head('Enquiries', 'inbox');
    echo '<header class="ph"><h1>Enquiries <span class="muted">' . $total . '</span></h1>' . (is_owner() ? '<a class="btn" href="' . url('export', $f) . '">Export CSV</a>' : '') . '</header>';
    echo '<form class="filters" method="get" action="' . url('inbox') . '"><input type="search" name="q" value="' . e($f['q']) . '" placeholder="Search name, business, email, phone" aria-label="Search">';
    echo '<select name="stage" aria-label="Stage"><option value="">All stages</option><option value="open"' . ($f['stage'] === 'open' ? ' selected' : '') . '>Open (not won or lost)</option>';
    foreach (NB_STAGES as $k => $l) echo '<option value="' . $k . '"' . ($f['stage'] === $k ? ' selected' : '') . '>' . e($l) . '</option>';
    echo '</select><select name="kind" aria-label="Type"><option value="">Calls and quotes</option><option value="call"' . ($f['kind'] === 'call' ? ' selected' : '') . '>Book a call</option><option value="quote"' . ($f['kind'] === 'quote' ? ' selected' : '') . '>Quote request</option></select>';
    echo '<select name="owner" aria-label="Owner"><option value="">Anyone</option><option value="me"' . ($f['owner'] === 'me' ? ' selected' : '') . '>Mine</option><option value="none"' . ($f['owner'] === 'none' ? ' selected' : '') . '>Unassigned</option></select><button class="btn">Filter</button></form>';
    if (!$rows) { echo '<section class="card empty"><h2>No enquiries here yet</h2><p class="muted">When someone books a call or asks for a quote on the website, it appears here and is emailed to you.</p></section>'; page_foot(); return; }
    echo '<div class="table-wrap"><table class="tbl"><thead><tr><th>Who</th><th>Type</th><th>Stage</th><th>Owner</th><th>Follow-up</th><th>Arrived</th></tr></thead><tbody>';
    foreach ($rows as $r) {
        echo '<tr class="' . ($r['stage'] === 'new' ? 'is-new' : '') . '"><td><a href="' . url('lead', ['id' => $r['id']]) . '"><b>' . e($r['name']) . '</b>' . ($r['business'] ? '<small>' . e($r['business']) . '</small>' : '') . '</a></td>';
        echo '<td>' . ($r['kind'] === 'quote' ? 'Quote' : 'Call') . '</td><td>' . stage_badge($r['stage']) . outcome_badge($r['outcome'] ?? null) . '</td><td>' . e($names[(int) $r['owner_id']] ?? '–') . '</td>';
        echo '<td>' . e($r['follow_up'] ?? '') . '</td><td title="' . e(local_time($r['created_at'])) . '">' . e(ago($r['created_at'])) . '</td></tr>';
    }
    echo '</tbody></table></div>';
    if ($total > $per) { echo '<nav class="pager">'; if ($page > 1) echo '<a href="' . url('inbox', $f + ['p' => $page - 1]) . '">← Newer</a>'; if ($page * $per < $total) echo '<a href="' . url('inbox', $f + ['p' => $page + 1]) . '">Older →</a>'; echo '</nav>'; }
    page_foot();
}

function app_lead(): void {
    $id = (int) ($_GET['id'] ?? 0);
    $l = q1('SELECT * FROM leads WHERE id = ?', [$id]);
    if (!$l) { http_response_code(404); page_head('Not found', 'inbox'); echo '<section class="card"><h1>Enquiry not found</h1><p><a href="' . url('inbox') . '">Back to enquiries</a></p></section>'; page_foot(); return; }
    $me = $GLOBALS['ME'];
    if (is_post()) {
        if (!can_edit()) { http_response_code(403); exit; }
        $do = (string) ($_POST['do'] ?? '');
        $t = now();
        if ($do === 'update') {
            $changes = [];
            $stage = (string) ($_POST['stage'] ?? $l['stage']);
            if (isset(NB_STAGES[$stage]) && $stage !== $l['stage']) {
                q('UPDATE leads SET stage = ?, stage_at = ? WHERE id = ?', [$stage, $t, $id]);
                if ($l['first_reply_at'] === null && $l['stage'] === 'new') q('UPDATE leads SET first_reply_at = ? WHERE id = ?', [$t, $id]);
                $changes[] = ['stage', 'Stage: ' . NB_STAGES[$l['stage']] . ' → ' . NB_STAGES[$stage]];
            }
            $owner = (int) ($_POST['owner_id'] ?? 0) ?: null;
            if ($owner !== ($l['owner_id'] === null ? null : (int) $l['owner_id']) && ($owner === null || qv('SELECT id FROM users WHERE id = ? AND active = 1', [$owner]))) {
                q('UPDATE leads SET owner_id = ? WHERE id = ?', [$owner, $id]); $changes[] = ['owner', 'Owner: ' . ($owner ? user_names()[$owner] : 'nobody')];
            }
            $fu = (string) ($_POST['follow_up'] ?? '');
            $fu = preg_match('/^\d{4}-\d{2}-\d{2}$/', $fu) ? $fu : null;
            if ($fu !== $l['follow_up']) { q('UPDATE leads SET follow_up = ? WHERE id = ?', [$fu, $id]); $changes[] = ['followup', $fu ? 'Follow-up set for ' . $fu : 'Follow-up cleared']; }
            $val = trim((string) ($_POST['value'] ?? ''));
            $val = $val === '' ? null : max(0, min(10000000, (int) preg_replace('/\D/', '', $val)));
            if ($val !== ($l['value'] === null ? null : (int) $l['value'])) { q('UPDATE leads SET value = ? WHERE id = ?', [$val, $id]); $changes[] = ['value', 'Value: ' . ($val === null ? 'cleared' : money($val))]; }
            foreach ($changes as [$type, $body]) q('INSERT INTO lead_events (lead_id, at, user_id, type, body) VALUES (?, ?, ?, ?, ?)', [$id, $t, $me['id'], $type, $body]);
            if ($changes) { q('UPDATE leads SET updated_at = ? WHERE id = ?', [$t, $id]); audit('lead_update', '#' . $id, implode('; ', array_column($changes, 1))); flash('Saved.'); }
        } elseif ($do === 'note') {
            $note = trim(mb_substr((string) ($_POST['note'] ?? ''), 0, 5000));
            if ($note !== '') {
                q('INSERT INTO lead_events (lead_id, at, user_id, type, body) VALUES (?, ?, ?, ?, ?)', [$id, $t, $me['id'], 'note', $note]);
                if ($l['first_reply_at'] === null && !empty($_POST['replied'])) q('UPDATE leads SET first_reply_at = ? WHERE id = ?', [$t, $id]);
                q('UPDATE leads SET updated_at = ? WHERE id = ?', [$t, $id]);
                audit('lead_note', '#' . $id); flash('Note added.');
            }
        } elseif ($do === 'outcome') {
            $oc = (string) ($_POST['outcome'] ?? 'open'); if (!isset(NB_OUTCOMES[$oc])) $oc = 'open';
            $svc = trim(mb_substr((string) ($_POST['outcome_service'] ?? ''), 0, 190));
            $res = trim(mb_substr((string) ($_POST['outcome_result'] ?? ''), 0, 2000));
            $sc = trim((string) ($_POST['recheck_score'] ?? ''));
            $sc = $sc === '' || !is_numeric($sc) ? null : max(0, min(100, (int) $sc));
            $changes = [];
            if ($oc !== (string) $l['outcome']) $changes[] = 'Outcome: ' . (NB_OUTCOMES[$l['outcome']] ?? $l['outcome']) . ' → ' . NB_OUTCOMES[$oc];
            if ($svc !== (string) $l['outcome_service']) $changes[] = $svc === '' ? 'Service sold cleared' : 'Service sold: ' . $svc;
            if ($res !== (string) $l['outcome_result']) $changes[] = $res === '' ? 'Result after 90 days cleared' : 'Result after 90 days: ' . $res;
            if ($sc !== ($l['recheck_score'] === null ? null : (int) $l['recheck_score'])) $changes[] = $sc === null ? 'Re-check score cleared' : 'Score at re-check: ' . $sc;
            if ($changes) {
                q('UPDATE leads SET outcome = ?, outcome_service = ?, outcome_result = ?, recheck_score = ?, outcome_at = ?, updated_at = ? WHERE id = ?', [$oc, $svc, $res === '' ? null : $res, $sc, $t, $t, $id]);
                q('INSERT INTO lead_events (lead_id, at, user_id, type, body) VALUES (?, ?, ?, ?, ?)', [$id, $t, $me['id'], 'outcome', implode("\n", $changes)]);
                audit('lead_outcome', '#' . $id, implode('; ', $changes)); flash('Outcome saved.');
            }
        } elseif ($do === 'stop_reminders') {
            if (reminders_stop_add((string) $l['email'])) {
                q('INSERT INTO lead_events (lead_id, at, user_id, type, body) VALUES (?, ?, ?, ?, ?)', [$id, $t, $me['id'], 'reminders', 'Growth Check re-check reminders stopped']);
                audit('reminders_stop', '#' . $id); flash('Re-check reminders stopped for ' . $l['email'] . '.');
            } else flash('Could not stop reminders: no valid email, or the file could not be saved.');
        } elseif ($do === 'delete' && is_owner()) {
            q('DELETE FROM lead_events WHERE lead_id = ?', [$id]); q('UPDATE chats SET lead_id = NULL WHERE lead_id = ?', [$id]); q('DELETE FROM leads WHERE id = ?', [$id]);
            audit('lead_delete', '#' . $id, $l['name']); flash('Enquiry deleted.'); redirect('inbox');
        }
        redirect('lead', ['id' => $id]);
    }
    audit('lead_view', '#' . $id);
    $events = q('SELECT e.*, u.name uname FROM lead_events e LEFT JOIN users u ON u.id = e.user_id WHERE lead_id = ? ORDER BY e.at DESC, e.id DESC', [$id])->fetchAll();
    $chats = q('SELECT id, started_at, turns FROM chats WHERE lead_id = ? ORDER BY started_at', [$id])->fetchAll();
    $data = json_decode((string) $l['data'], true) ?: [];
    page_head($l['name'], 'inbox');
    echo '<p class="crumb"><a href="' . url('inbox') . '">← Enquiries</a></p>';
    echo '<header class="ph lead-h"><div><h1>' . e($l['name']) . '</h1><p class="muted">' . ($l['business'] ? e($l['business']) . ' · ' : '') . ($l['kind'] === 'quote' ? 'Quote request' : 'Book a call') . ' · ' . e(local_time($l['created_at'])) . '</p></div><div>' . stage_badge($l['stage']) . outcome_badge($l['outcome'] ?? null) . '</div></header>';
    $phone = $l['phone'] ?: (preg_match('/^[+\d][\d\s()-]{6,}$/', $l['contact']) ? $l['contact'] : '');
    echo '<div class="actions">';
    if ($phone) echo '<a class="btn" href="tel:' . e(preg_replace('/[^\d+]/', '', $phone)) . '">Call</a><a class="btn" href="' . e(wa_link($phone)) . '" target="_blank" rel="noopener">WhatsApp</a>';
    if ($l['email']) echo '<a class="btn" href="mailto:' . e($l['email']) . '?subject=' . rawurlencode('Your enquiry with Neboolyte') . '">Email</a>';
    echo '</div><section class="grid2 lead">';
    echo '<article class="card"><h2>What they sent</h2><dl class="kv">';
    foreach (['Email' => $l['email'], 'Phone' => $l['phone'], 'Contact' => $l['contact'] !== $l['email'] && $l['contact'] !== $l['phone'] ? $l['contact'] : '', 'Business' => $l['business'], 'Page' => $l['page'], 'Source' => $l['source']] as $k => $v) if ($v) echo '<dt>' . e($k) . '</dt><dd>' . e($v) . '</dd>';
    foreach ($data as $k => $v) echo '<dt>' . e(ucfirst(str_replace('_', ' ', (string) $k))) . '</dt><dd>' . nl2br(e(is_scalar($v) ? $v : json_encode($v))) . '</dd>';
    echo '</dl>' . ($l['message'] ? '<h3>Message</h3><p class="msg">' . nl2br(e($l['message'])) . '</p>' : '');
    echo '<p class="muted small">Email to you: ' . ($l['emailed'] ? 'sent' : 'not sent (check the mailbox settings)') . '.</p>';
    foreach ($chats as $c) echo '<p><a href="' . url('chat', ['id' => $c['id']]) . '">Read their AI advisor chat (' . (int) $c['turns'] . ' messages, ' . e(ago($c['started_at'])) . ')</a></p>';
    echo '</article><div class="stack">';
    if (can_edit()) {
        echo '<form class="card" method="post" action="' . url('lead', ['id' => $id]) . '">' . csrf_field() . '<input type="hidden" name="do" value="update"><h2>Work it</h2><div class="form-grid">';
        echo '<label class="field"><span>Stage</span><select name="stage">'; foreach (NB_STAGES as $k => $v) echo '<option value="' . $k . '"' . ($k === $l['stage'] ? ' selected' : '') . '>' . e($v) . '</option>'; echo '</select></label>';
        echo '<label class="field"><span>Owner</span><select name="owner_id"><option value="">Nobody</option>'; foreach (q('SELECT id, name FROM users WHERE active = 1 AND role != ? ORDER BY name', ['viewer'])->fetchAll() as $u) echo '<option value="' . $u['id'] . '"' . ((int) $u['id'] === (int) $l['owner_id'] ? ' selected' : '') . '>' . e($u['name']) . '</option>'; echo '</select></label>';
        echo field('Follow-up date', 'follow_up', (string) $l['follow_up'], 'date') . field('Value, US$ (optional)', 'value', $l['value'] === null ? '' : (string) $l['value'], 'text', 'inputmode="numeric"');
        echo '</div><button class="btn primary">Save</button></form>';
        echo '<form class="card" method="post" action="' . url('lead', ['id' => $id]) . '">' . csrf_field() . '<input type="hidden" name="do" value="note"><h2>Add a note</h2><label class="field"><span class="sr">Note</span><textarea name="note" rows="3" required placeholder="What happened, what is next"></textarea></label>';
        echo '<label class="check"><input type="checkbox" name="replied" value="1"' . ($l['first_reply_at'] ? ' disabled' : '') . '> This was our first reply to them</label><button class="btn">Add note</button></form>';
        echo '<form class="card" method="post" action="' . url('lead', ['id' => $id]) . '">' . csrf_field() . '<input type="hidden" name="do" value="outcome"><h2>What happened</h2><p class="muted small">Teaches the Growth Check which advice works. Only scores, services and results are used, never names or contact details.</p><div class="form-grid">';
        echo '<label class="field"><span>Outcome</span><select name="outcome">'; foreach (NB_OUTCOMES as $k => $v) echo '<option value="' . $k . '"' . ($k === (string) $l['outcome'] ? ' selected' : '') . '>' . e($v) . '</option>'; echo '</select></label>';
        echo field('Service sold', 'outcome_service', (string) $l['outcome_service'], 'text', 'maxlength="190" placeholder="e.g. New website and Google profile"');
        echo field('Score at re-check (optional)', 'recheck_score', $l['recheck_score'] === null ? '' : (string) $l['recheck_score'], 'number', 'min="0" max="100" inputmode="numeric"');
        echo '</div><label class="field"><span>Result after 90 days</span><textarea name="outcome_result" rows="2" maxlength="2000" placeholder="What changed for them, in their words or numbers">' . e((string) $l['outcome_result']) . '</textarea></label><button class="btn">Save outcome</button></form>';
        if ($l['email'] !== '') {
            if (reminders_stopped((string) $l['email'])) echo '<article class="card"><h2>Re-check reminders</h2><p class="muted">Stopped. ' . e($l['email']) . ' gets no more 30- or 90-day Growth Check emails.</p></article>';
            else echo '<form class="card" method="post" action="' . url('lead', ['id' => $id]) . '" data-confirm="Stop all Growth Check re-check emails to this address?">' . csrf_field() . '<input type="hidden" name="do" value="stop_reminders"><h2>Re-check reminders</h2><p class="muted small">If they replied &quot;stop&quot; or asked not to be emailed, stop the 30- and 90-day Growth Check reminders.</p><button class="btn">Stop reminders</button></form>';
        }
    }
    echo '<article class="card"><h2>Timeline</h2><ol class="timeline">';
    foreach ($events as $ev) echo '<li class="ev-' . e($ev['type']) . '"><p>' . nl2br(e($ev['body'])) . '</p><small>' . e($ev['uname'] ?? 'Website') . ' · ' . e(local_time($ev['at'])) . '</small></li>';
    echo '</ol></article>';
    if (is_owner()) echo '<form class="card danger" method="post" action="' . url('lead', ['id' => $id]) . '" data-confirm="Delete this enquiry and its notes for good?">' . csrf_field() . '<input type="hidden" name="do" value="delete"><button class="btn bad">Delete this enquiry</button></form>';
    echo '</div></section>';
    page_foot();
}

function app_export(): void {
    require_role('owner');
    [$f, $where, $args] = lead_filters();
    audit('export_csv', 'leads', json_encode(array_filter($f)));
    header('Content-Type: text/csv; charset=utf-8');
    header('Content-Disposition: attachment; filename="neboolyte-enquiries-' . gmdate('Y-m-d') . '.csv"');
    $out = fopen('php://output', 'w');
    fwrite($out, "\xEF\xBB\xBF");
    $cols = ['id', 'created_at', 'kind', 'name', 'business', 'email', 'phone', 'contact', 'stage', 'follow_up', 'value', 'page', 'source', 'message'];
    fputcsv($out, $cols);
    // Cells that start with = + - @ are prefixed so spreadsheet apps never run them as formulas.
    foreach (q("SELECT " . implode(',', $cols) . " FROM leads WHERE $where ORDER BY created_at DESC", $args) as $r) fputcsv($out, array_map(fn ($v) => preg_match('/^[=+\-@\t\r]/', (string) $v) ? "'" . $v : $v, $r));
    fclose($out);
}

// ---------------- Pipeline ----------------
function app_pipeline(): void {
    if (is_post() && can_edit()) {
        $id = (int) ($_POST['id'] ?? 0); $stage = (string) ($_POST['stage'] ?? '');
        $l = q1('SELECT * FROM leads WHERE id = ?', [$id]);
        if ($l && isset(NB_STAGES[$stage]) && $stage !== $l['stage']) {
            $t = now();
            q('UPDATE leads SET stage = ?, stage_at = ?, updated_at = ? WHERE id = ?', [$stage, $t, $t, $id]);
            if ($l['first_reply_at'] === null && $l['stage'] === 'new') q('UPDATE leads SET first_reply_at = ? WHERE id = ?', [$t, $id]);
            q('INSERT INTO lead_events (lead_id, at, user_id, type, body) VALUES (?, ?, ?, ?, ?)', [$id, $t, $GLOBALS['ME']['id'], 'stage', 'Stage: ' . NB_STAGES[$l['stage']] . ' → ' . NB_STAGES[$stage]]);
            audit('lead_update', '#' . $id, 'stage ' . $stage);
        }
        redirect('pipeline');
    }
    $rows = q("SELECT id, name, business, kind, stage, stage_at, value, follow_up, outcome FROM leads WHERE stage NOT IN ('won','lost') OR stage_at > ? ORDER BY stage_at ASC", [ago_utc(30 * 86400)])->fetchAll();
    $cols = array_fill_keys(array_keys(NB_STAGES), []);
    foreach ($rows as $r) $cols[$r['stage']][] = $r;
    page_head('Pipeline', 'pipeline');
    echo '<header class="ph"><h1>Pipeline</h1><a class="btn" href="' . url('inbox', ['stage' => 'open']) . '">Table view</a></header><p class="muted small">Amber means it has sat in that stage too long (3 days for New and Contacted, 7 for the rest). Won and lost show for 30 days.</p>';
    echo '<div class="board">';
    foreach ($cols as $stage => $cards) {
        $sum = array_sum(array_map(fn ($c) => (int) $c['value'], $cards));
        echo '<section class="col"><h2>' . e(NB_STAGES[$stage]) . ' <span class="muted">' . count($cards) . ($sum ? ' · ' . money($sum) : '') . '</span></h2>';
        foreach ($cards as $c) {
            $days = (int) floor((time() - strtotime($c['stage_at'] . ' UTC')) / 86400);
            $stale = !in_array($stage, ['won', 'lost'], true) && $days > (in_array($stage, ['new', 'contacted'], true) ? 3 : 7);
            echo '<article class="pcard' . ($stale ? ' stale' : '') . '"><a href="' . url('lead', ['id' => $c['id']]) . '"><b>' . e($c['name']) . '</b>' . ($c['business'] ? '<small>' . e($c['business']) . '</small>' : '') . '</a>';
            echo '<p class="meta">' . ($c['kind'] === 'quote' ? 'Quote' : 'Call') . ' · ' . $days . ' day' . ($days === 1 ? '' : 's') . ($stale ? ' <span class="badge warn">stale</span>' : '') . ($c['value'] ? ' · ' . money((int) $c['value']) : '') . outcome_badge($c['outcome'] ?? null) . '</p>';
            if (can_edit()) {
                echo '<form method="post" action="' . url('pipeline') . '" class="move">' . csrf_field() . '<input type="hidden" name="id" value="' . (int) $c['id'] . '"><label class="sr" for="mv' . (int) $c['id'] . '">Move to</label><select id="mv' . (int) $c['id'] . '" name="stage" data-autosubmit>';
                foreach (NB_STAGES as $k => $v) echo '<option value="' . $k . '"' . ($k === $stage ? ' selected' : '') . '>' . e($v) . '</option>';
                echo '</select><button class="btn small">Move</button></form>';
            }
            echo '</article>';
        }
        echo '</section>';
    }
    echo '</div>';
    page_foot();
}

// ---------------- AI chats ----------------
function app_chats(): void {
    $qs = trim((string) ($_GET['q'] ?? ''));
    $args = []; $where = '1 = 1';
    if ($qs !== '') { $where = 'c.id IN (SELECT chat_id FROM chat_messages WHERE content LIKE ?)'; $args[] = '%' . addcslashes($qs, '%_\\') . '%'; }
    $rows = q("SELECT c.*, (SELECT content FROM chat_messages m WHERE m.chat_id = c.id AND m.role = 'user' ORDER BY m.id LIMIT 1) firstq FROM chats c WHERE $where ORDER BY c.last_at DESC LIMIT 100", $args)->fetchAll();
    page_head('AI chats', 'chats');
    echo '<header class="ph"><h1>AI advisor chats</h1></header>';
    echo '<p class="muted small">Chats are kept for ' . e(setting('keep_chats_months', '12')) . ' months, then deleted automatically. Saving is ' . (setting('store_chats', '1') === '1' ? 'on' : '<b>off</b>') . '; visitors see a notice in the chat.</p>';
    echo '<form class="filters" method="get" action="' . url('chats') . '"><input type="search" name="q" value="' . e($qs) . '" placeholder="Search what people asked" aria-label="Search chats"><button class="btn">Search</button></form>';
    if (!$rows) { echo '<section class="card empty"><h2>No chats yet</h2><p class="muted">Conversations with the AI advisor on the website will appear here.</p></section>'; page_foot(); return; }
    echo '<div class="table-wrap"><table class="tbl"><thead><tr><th>First question</th><th>Messages</th><th>Enquiry</th><th>Last message</th></tr></thead><tbody>';
    foreach ($rows as $r) echo '<tr><td><a href="' . url('chat', ['id' => $r['id']]) . '">' . e(mb_strimwidth((string) $r['firstq'], 0, 110, '…')) . '</a>' . ($r['voice'] ? ' <span class="badge">voice</span>' : '') . '</td><td>' . (int) $r['turns'] . '</td><td>' . ($r['lead_id'] ? '<a href="' . url('lead', ['id' => $r['lead_id']]) . '">Yes</a>' : '–') . '</td><td>' . e(ago($r['last_at'])) . '</td></tr>';
    echo '</tbody></table></div>';
    page_foot();
}

function app_chat(): void {
    $id = (int) ($_GET['id'] ?? 0);
    $c = q1('SELECT * FROM chats WHERE id = ?', [$id]);
    if (!$c) { http_response_code(404); page_head('Not found', 'chats'); echo '<section class="card"><h1>Chat not found</h1></section>'; page_foot(); return; }
    audit('chat_view', '#' . $id);
    $msgs = q('SELECT * FROM chat_messages WHERE chat_id = ? ORDER BY id', [$id])->fetchAll();
    page_head('Chat', 'chats');
    echo '<p class="crumb"><a href="' . url('chats') . '">← AI chats</a></p><header class="ph"><h1>Chat from ' . e(local_time($c['started_at'])) . '</h1>' . ($c['lead_id'] ? '<a class="btn" href="' . url('lead', ['id' => $c['lead_id']]) . '">Open their enquiry</a>' : '') . '</header>';
    echo '<section class="card transcript">';
    foreach ($msgs as $m) echo '<div class="bubble ' . ($m['role'] === 'user' ? 'them' : 'bot') . '"><small>' . ($m['role'] === 'user' ? 'Visitor' : 'Advisor') . ' · ' . e(local_time($m['at'], 'g:i a')) . ($m['images'] ? ' · sent ' . (int) $m['images'] . ' picture(s), not stored' : '') . '</small><p>' . nl2br(e($m['content'])) . '</p></div>';
    echo '</section>';
    page_foot();
}

// ---------------- Users (owner) ----------------
function app_users(): void {
    require_role('owner');
    $me = $GLOBALS['ME']; $shown = '';
    if (is_post()) {
        $do = (string) ($_POST['do'] ?? '');
        $uid = (int) ($_POST['id'] ?? 0);
        $u = $uid ? q1('SELECT * FROM users WHERE id = ?', [$uid]) : null;
        if ($do === 'invite') {
            $email = strtolower(trim((string) ($_POST['email'] ?? ''))); $name = trim((string) ($_POST['name'] ?? '')); $role = (string) ($_POST['role'] ?? 'staff');
            if (!filter_var($email, FILTER_VALIDATE_EMAIL) || $name === '' || !isset(NB_ROLES[$role]) || $role === 'owner') flash('Add a name, a valid email and a role.');
            elseif (qv('SELECT id FROM users WHERE email = ?', [$email])) flash('That email already has an account.');
            else {
                $token = bin2hex(random_bytes(32));
                q('INSERT INTO users (email, name, role, created_at, invite_hash, invite_expires) VALUES (?, ?, ?, ?, ?, ?)', [$email, mb_substr($name, 0, 120), $role, now(), hash('sha256', $token), ago_utc(-72 * 3600)]);
                audit('user_invited', $email, $role);
                $shown = invite_box($name, $token);
            }
        } elseif ($u && (int) $u['id'] !== (int) $me['id']) {
            if ($do === 'role' && isset(NB_ROLES[$_POST['role'] ?? '']) && $_POST['role'] !== 'owner') { q('UPDATE users SET role = ? WHERE id = ?', [$_POST['role'], $uid]); audit('user_role', $u['email'], (string) $_POST['role']); flash('Role changed.'); }
            elseif ($do === 'off') { q('UPDATE users SET active = 0 WHERE id = ?', [$uid]); q('DELETE FROM sessions WHERE user_id = ?', [$uid]); audit('user_off', $u['email']); flash($u['name'] . ' can no longer sign in.'); }
            elseif ($do === 'on') { q('UPDATE users SET active = 1 WHERE id = ?', [$uid]); audit('user_on', $u['email']); flash($u['name'] . ' can sign in again.'); }
            elseif ($do === 'reset') {
                $token = bin2hex(random_bytes(32));
                q('UPDATE users SET pass_hash = NULL, totp_on = 0, totp_secret = NULL, recovery = NULL, invite_hash = ?, invite_expires = ?, active = 1 WHERE id = ?', [hash('sha256', $token), ago_utc(-72 * 3600), $uid]);
                q('DELETE FROM sessions WHERE user_id = ?', [$uid]);
                audit('user_reset', $u['email']);
                $shown = invite_box($u['name'], $token);
            }
        }
        if ($shown === '') redirect('users');
    }
    page_head('Users', 'users');
    echo '<header class="ph"><h1>Users</h1></header>' . $shown;
    echo '<div class="table-wrap"><table class="tbl"><thead><tr><th>Name</th><th>Role</th><th>Email confirmed</th><th>Last sign-in</th><th></th></tr></thead><tbody>';
    foreach (q('SELECT * FROM users ORDER BY active DESC, name')->fetchAll() as $u) {
        $self = (int) $u['id'] === (int) $me['id'];
        echo '<tr' . ($u['active'] ? '' : ' class="off"') . '><td><b>' . e($u['name']) . '</b><small>' . e($u['email']) . '</small></td><td>';
        if ($self || $u['role'] === 'owner') echo e(NB_ROLES[$u['role']]);
        else { echo '<form method="post" action="' . url('users') . '" class="inline">' . csrf_field() . '<input type="hidden" name="do" value="role"><input type="hidden" name="id" value="' . $u['id'] . '"><select name="role" aria-label="Role" data-autosubmit>'; foreach (['staff', 'viewer'] as $rl) echo '<option value="' . $rl . '"' . ($rl === $u['role'] ? ' selected' : '') . '>' . NB_ROLES[$rl] . '</option>'; echo '</select><button class="btn small">Save</button></form>'; }
        echo '</td><td>' . (!empty(json_decode((string) $u['recovery'], true)) || $u['last_login_at'] ? 'Yes' : ($u['invite_hash'] ? 'Invite sent' : 'Not yet')) . '</td><td>' . e($u['last_login_at'] ? ago($u['last_login_at']) : 'never') . '</td><td class="row-actions">';
        if (!$self && $u['role'] !== 'owner') {
            foreach ([$u['active'] ? ['off', 'Turn off'] : ['on', 'Turn on'], ['reset', 'New invite link']] as [$do, $label]) echo '<form method="post" action="' . url('users') . '" class="inline"' . ($do === 'reset' ? ' data-confirm="This signs them out and clears their password and recovery codes. Continue?"' : '') . '>' . csrf_field() . '<input type="hidden" name="do" value="' . $do . '"><input type="hidden" name="id" value="' . $u['id'] . '"><button class="btn small">' . $label . '</button></form>';
        }
        echo '</td></tr>';
    }
    echo '</tbody></table></div>';
    echo '<form class="card" method="post" action="' . url('users') . '">' . csrf_field() . '<input type="hidden" name="do" value="invite"><h2>Invite someone</h2><p class="muted small">Staff can work enquiries and read chats. Viewers can only look. Only the owner manages users, settings, exports and privacy requests.</p><div class="form-grid">'
        . field('Name', 'name', '', 'text', 'required') . field('Email', 'email', '', 'email', 'required')
        . '<label class="field"><span>Role</span><select name="role"><option value="staff">Staff</option><option value="viewer">Viewer</option></select></label></div><button class="btn primary">Create invite link</button></form>';
    page_foot();
}

function invite_box(string $name, string $token): string {
    $link = 'https://' . ($_SERVER['HTTP_HOST'] ?? 'neboolyte.com') . url('invite', ['token' => $token]);
    return '<section class="card note"><h2>Invite link for ' . e($name) . '</h2><p>Send this to them yourself (it is shown only once, works once, and lasts 72 hours). They choose their own password, then confirm their email with a 6-digit code.</p><p><input class="copy" readonly value="' . e($link) . '" aria-label="Invite link"></p></section>';
}

// ---------------- Settings (owner) ----------------
function app_settings(): void {
    require_role('owner');
    if (is_post()) {
        $email = trim((string) ($_POST['notify_email'] ?? ''));
        if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) { flash('That email address is not valid.'); redirect('settings'); }
        $old = ['notify_email' => setting('notify_email'), 'keep_leads_months' => setting('keep_leads_months', '24'), 'keep_chats_months' => setting('keep_chats_months', '12'), 'store_chats' => setting('store_chats', '1')];
        $new = ['notify_email' => $email, 'keep_leads_months' => (string) max(6, min(84, (int) ($_POST['keep_leads_months'] ?? 24))), 'keep_chats_months' => (string) max(1, min(36, (int) ($_POST['keep_chats_months'] ?? 12))), 'store_chats' => empty($_POST['store_chats']) ? '0' : '1'];
        foreach ($new as $k => $v) if ($v !== $old[$k]) { setting_set($k, $v); audit('setting', $k, $old[$k] . ' → ' . $v); }
        flash('Settings saved.'); redirect('settings');
    }
    $smtp = nb_config('smtp_user') && nb_config('smtp_pass');
    $backups = glob(nb_conf_dir() . '/neboolyte-backups/*.sql.gz') ?: [];
    rsort($backups);
    $last = $backups ? gmdate('Y-m-d H:i:s', (int) filemtime($backups[0])) : null;
    page_head('Settings', 'settings');
    echo '<header class="ph"><h1>Settings</h1></header><section class="grid2"><form class="card" method="post" action="' . url('settings') . '">' . csrf_field() . '<h2>Enquiries and chats</h2>'
        . field('Email new enquiries to', 'notify_email', setting('notify_email'), 'email', 'placeholder="hello@neboolyte.com"')
        . field('Delete enquiries after (months; won clients are kept)', 'keep_leads_months', setting('keep_leads_months', '24'), 'number', 'min="6" max="84"')
        . field('Delete AI chats after (months)', 'keep_chats_months', setting('keep_chats_months', '12'), 'number', 'min="1" max="36"')
        . '<label class="check"><input type="checkbox" name="store_chats" value="1"' . (setting('store_chats', '1') === '1' ? ' checked' : '') . '> Save AI advisor chats (visitors see a notice)</label><button class="btn primary">Save</button></form>';
    echo '<article class="card"><h2>Health</h2><dl class="kv">'
        . '<dt>Email sending</dt><dd>' . ($smtp ? 'Through the hello@ mailbox (good)' : '<span class="badge warn">Basic</span> Add the mailbox password to the config file so emails do not land in Spam.') . '</dd>'
        . '<dt>Last backup</dt><dd>' . ($last ? e(local_time($last)) . ' · ' . count($backups) . ' kept' : '<span class="badge warn">None yet</span> The nightly backup has not run yet.') . '</dd>'
        . '<dt>Sign-in codes</dt><dd>Emailed to each user' . ($smtp ? '' : ' (may land in Spam until the mailbox password is added)') . '</dd>'
        . '<dt>Password hashing</dt><dd>' . (defined('PASSWORD_ARGON2ID') ? 'Argon2id' : 'bcrypt (cost 12)') . '</dd>'
        . '<dt>Sessions</dt><dd>Signed out after 20 minutes idle or 8 hours</dd>'
        . '<dt>Enquiries stored</dt><dd>' . (int) qv('SELECT COUNT(*) FROM leads') . '</dd><dt>Chats stored</dt><dd>' . (int) qv('SELECT COUNT(*) FROM chats') . '</dd></dl></article></section>';
    page_foot();
}

// ---------------- Privacy requests (owner) ----------------
function app_privacy(): void {
    require_role('owner');
    $who = trim((string) ($_REQUEST['who'] ?? ''));
    $find = function (string $who): array {
        if (mb_strlen($who) < 5) return [[], []];
        $digits = preg_replace('/\D/', '', $who);
        $leads = q('SELECT * FROM leads WHERE email = ? OR contact = ? OR (? != \'\' AND REPLACE(REPLACE(REPLACE(phone, \' \', \'\'), \'-\', \'\'), \'+\', \'\') LIKE ?)', [$who, $who, $digits, '%' . ($digits ?: 'x') . '%'])->fetchAll();
        $ids = array_column($leads, 'id');
        $chats = $ids ? q('SELECT * FROM chats WHERE lead_id IN (' . implode(',', array_map('intval', $ids)) . ')')->fetchAll() : [];
        return [$leads, $chats];
    };
    if (is_post() && $who !== '') {
        [$leads, $chats] = $find($who);
        $do = (string) ($_POST['do'] ?? '');
        if ($do === 'export') {
            foreach ($chats as &$c) $c['messages'] = q('SELECT at, role, content FROM chat_messages WHERE chat_id = ? ORDER BY id', [$c['id']])->fetchAll();
            foreach ($leads as &$l) { $l['notes'] = q("SELECT at, type, body FROM lead_events WHERE lead_id = ? ORDER BY id", [$l['id']])->fetchAll(); unset($l['ip_hash']); }
            unset($c, $l);
            foreach ($chats as &$c) unset($c['ip_hash']); unset($c);
            audit('privacy_export', $who, count($leads) . ' enquiries, ' . count($chats) . ' chats');
            header('Content-Type: application/json; charset=utf-8');
            header('Content-Disposition: attachment; filename="privacy-request-' . gmdate('Y-m-d') . '.json"');
            echo json_encode(['generated' => gmdate('c'), 'by' => 'Neboolyte', 'enquiries' => $leads, 'chats' => $chats], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            exit;
        }
        if ($do === 'delete' && ($_POST['confirm'] ?? '') === 'DELETE') {
            foreach ($chats as $c) { q('DELETE FROM chat_messages WHERE chat_id = ?', [$c['id']]); q('DELETE FROM chats WHERE id = ?', [$c['id']]); }
            foreach ($leads as $l) { q('DELETE FROM lead_events WHERE lead_id = ?', [$l['id']]); q('DELETE FROM leads WHERE id = ?', [$l['id']]); }
            audit('privacy_delete', $who, count($leads) . ' enquiries, ' . count($chats) . ' chats');
            flash('Deleted ' . count($leads) . ' enquiries and ' . count($chats) . ' chats. Copies in the mailbox and in backups (kept 14 days) are not changed here.');
            redirect('privacy');
        }
        flash('Type DELETE to confirm.'); redirect('privacy', ['who' => $who]);
    }
    page_head('Privacy requests', 'privacy');
    echo '<header class="ph"><h1>Privacy requests</h1></header><p class="muted">When someone asks what we hold about them, or asks us to delete it, find them here. Reply within 30 days (Australian Privacy Principle 12).</p>';
    echo '<form class="filters" method="get" action="' . url('privacy') . '"><input name="who" value="' . e($who) . '" placeholder="Their exact email or phone number" aria-label="Email or phone"><button class="btn">Find</button></form>';
    if ($who !== '') {
        [$leads, $chats] = $find($who);
        audit('privacy_search', $who, count($leads) . ' found');
        echo '<section class="card"><h2>' . count($leads) . ' enquir' . (count($leads) === 1 ? 'y' : 'ies') . ' and ' . count($chats) . ' linked chat' . (count($chats) === 1 ? '' : 's') . '</h2>';
        foreach ($leads as $l) echo '<p><a href="' . url('lead', ['id' => $l['id']]) . '">' . e($l['name']) . ' · ' . e(local_time($l['created_at'], 'j M Y')) . '</a></p>';
        if ($leads) {
            echo '<div class="actions"><form method="post" action="' . url('privacy') . '">' . csrf_field() . '<input type="hidden" name="who" value="' . e($who) . '"><input type="hidden" name="do" value="export"><button class="btn">Download a copy (JSON)</button></form>';
            echo '<form method="post" action="' . url('privacy') . '" class="inline">' . csrf_field() . '<input type="hidden" name="who" value="' . e($who) . '"><input type="hidden" name="do" value="delete"><input name="confirm" placeholder="Type DELETE" aria-label="Type DELETE to confirm" required pattern="DELETE"><button class="btn bad">Delete all of it</button></form></div>';
        }
        echo '</section>';
    }
    echo '<section class="card"><h2>If data may have leaked</h2><ol class="steps"><li>Contain it: turn off the affected user, change passwords, and sign everyone out (Users screen).</li><li>Look at the Audit log to see what was opened or exported, and when.</li><li>Within 30 days, decide whether serious harm is likely. If it is, tell the people affected and the OAIC (oaic.gov.au, Notifiable Data Breaches).</li><li>Write down what happened and what changed, even if no one needed to be told.</li></ol></section>';
    page_foot();
}

// ---------------- Audit log (owner) ----------------
function app_audit(): void {
    require_role('owner');
    $page = max(1, (int) ($_GET['p'] ?? 1)); $per = 100;
    $rows = q('SELECT a.*, u.name FROM audit a LEFT JOIN users u ON u.id = a.user_id ORDER BY a.id DESC LIMIT ' . $per . ' OFFSET ' . (($page - 1) * $per))->fetchAll();
    page_head('Audit log', 'audit');
    echo '<header class="ph"><h1>Audit log</h1></header><p class="muted small">Every sign-in, view of personal data, change, export and deletion. Entries cannot be edited from here.</p>';
    echo '<div class="table-wrap"><table class="tbl dense"><thead><tr><th>When</th><th>Who</th><th>What</th><th>On</th><th>Detail</th><th>IP</th></tr></thead><tbody>';
    foreach ($rows as $r) echo '<tr><td>' . e(local_time($r['at'], 'j M, g:i:s a')) . '</td><td>' . e($r['name'] ?? '–') . '</td><td><code>' . e($r['action']) . '</code></td><td>' . e($r['target']) . '</td><td>' . e(mb_strimwidth((string) $r['detail'], 0, 90, '…')) . '</td><td>' . e($r['ip']) . '</td></tr>';
    echo '</tbody></table></div><nav class="pager">' . ($page > 1 ? '<a href="' . url('audit', ['p' => $page - 1]) . '">← Newer</a>' : '') . (count($rows) === $per ? '<a href="' . url('audit', ['p' => $page + 1]) . '">Older →</a>' : '') . '</nav>';
    page_foot();
}

// ---------------- My account ----------------
function app_account(): void {
    $me = $GLOBALS['ME']; $codes = null; $err = '';
    if (is_post()) {
        $u = q1('SELECT * FROM users WHERE id = ?', [$me['id']]);
        $do = (string) ($_POST['do'] ?? '');
        // Every change here asks for the current password again.
        if (!password_verify((string) ($_POST['current'] ?? ''), (string) $u['pass_hash'])) { $err = 'Your current password is not right.'; audit('reauth_failed', $u['email']); }
        elseif ($do === 'password') {
            $new = (string) ($_POST['new'] ?? '');
            if (($pp = password_problem($new, $u['email'])) !== '') $err = $pp;
            else {
                q('UPDATE users SET pass_hash = ? WHERE id = ?', [pass_hash($new), $u['id']]);
                q('DELETE FROM sessions WHERE user_id = ? AND id != ?', [$u['id'], $me['sid']]);
                audit('password_changed', $u['email']); flash('Password changed. Other devices were signed out.'); redirect('account');
            }
        } elseif ($do === 'codes') { $codes = new_recovery_codes((int) $u['id']); audit('recovery_codes_new', $u['email']); }
        elseif ($do === 'others') { q('DELETE FROM sessions WHERE user_id = ? AND id != ?', [$u['id'], $me['sid']]); audit('signed_out_others', $u['email']); flash('Signed out everywhere else.'); redirect('account'); }
    }
    $sessions = q('SELECT * FROM sessions WHERE user_id = ? ORDER BY seen_at DESC', [$me['id']])->fetchAll();
    $left = count(json_decode((string) q1('SELECT recovery FROM users WHERE id = ?', [$me['id']])['recovery'], true) ?: []);
    page_head('My account', 'account');
    echo '<header class="ph"><h1>My account</h1></header>' . ($err ? '<p class="err" role="alert">' . e($err) . '</p>' : '');
    if ($codes) echo '<section class="card note"><h2>Your new recovery codes</h2><p>The old ones no longer work. Save these now; they will not be shown again.</p><ol class="codes">' . implode('', array_map(fn ($c) => '<li><code>' . e($c) . '</code></li>', $codes)) . '</ol></section>';
    $code = field('Current password', 'current', '', 'password', 'required autocomplete="current-password"');
    echo '<section class="grid2"><form class="card" method="post" action="' . url('account') . '">' . csrf_field() . '<input type="hidden" name="do" value="password"><h2>Change password</h2>'
        . '<input type="hidden" name="username" value="' . e($me['email']) . '" autocomplete="username">'
        . $code . field('New password (12+ characters)', 'new', '', 'password', 'required minlength="12" autocomplete="new-password"') . '<button class="btn primary">Change password</button></form>';
    echo '<div class="stack"><form class="card" method="post" action="' . url('account') . '">' . csrf_field() . '<input type="hidden" name="do" value="codes"><h2>Recovery codes</h2><p class="muted">' . $left . ' of 10 left.</p>' . $code . '<button class="btn">Make new codes</button></form>';
    echo '<form class="card" method="post" action="' . url('account') . '">' . csrf_field() . '<input type="hidden" name="do" value="others"><h2>Where you are signed in</h2><ul class="list plain">';
    foreach ($sessions as $s) echo '<li>' . e(mb_strimwidth($s['ua'], 0, 70, '…')) . '<small>' . e($s['ip']) . ' · ' . e(ago($s['seen_at'])) . ($s['id'] === $me['sid'] ? ' · this device' : '') . '</small></li>';
    echo '</ul>' . $code . '<button class="btn">Sign out everywhere else</button></form></div></section>';
    page_foot();
}

// ---------------- Learning ----------------
function app_learning(): void {
    if (is_post()) {
        require_role('owner');
        $id = (string) ($_POST['id'] ?? ''); $do = (string) ($_POST['do'] ?? '');
        if (preg_match('/^[a-z0-9-]{1,60}$/', $id) && in_array($do, ['approve', 'reject'], true)) flash(playbook_decide($id, $do === 'approve'));
        redirect('learning');
    }
    $b = bench_stats();
    $cost = ai_cost_month();
    $gc = (int) qv("SELECT COUNT(*) FROM leads WHERE subject LIKE 'Growth Check:%'");
    $calls = (int) qv("SELECT COUNT(*) FROM leads WHERE subject LIKE 'Call booked from Growth Check%'");
    $clients = (int) qv("SELECT COUNT(*) FROM leads WHERE outcome = 'client' AND (subject LIKE 'Growth Check:%' OR subject LIKE 'Call booked from Growth Check%')");
    $outcomes = []; foreach (q("SELECT outcome, COUNT(*) n FROM leads WHERE outcome != 'open' GROUP BY outcome")->fetchAll() as $r) $outcomes[NB_OUTCOMES[$r['outcome']] ?? $r['outcome']] = (int) $r['n'];
    $pending = playbook_pending();
    $approved = playbook_overrides();
    $last = setting('learning_last');

    page_head('Learning', 'learning');
    echo '<header class="ph"><h1>Learning</h1><p class="muted">How the Growth Check is doing, what it costs, and what it has learned from real outcomes.</p></header>';
    echo '<section class="kpis">';
    echo '<article class="kpi"><h2>Growth Checks</h2><p class="num">' . $b['week'] . '</p><p class="muted">this week · ' . $b['all'] . ' all time</p></article>';
    echo '<article class="kpi"><h2>Average score</h2><p class="num">' . ($b['n'] ? (int) round($b['sum'] / $b['n']) . '<small>/100</small>' : '–') . '</p><p class="muted">across all checks</p></article>';
    echo '<article class="kpi"><h2>AI cost this month</h2><p class="num">' . e(usd($cost['usd'])) . '</p><p class="muted">' . $cost['calls'] . ' AI call' . ($cost['calls'] === 1 ? '' : 's') . '</p></article>';
    echo '<article class="kpi"><h2>Cost per check</h2><p class="num">' . ($cost['plans'] ? e(usd($cost['check_usd'] / $cost['plans'])) : '–') . '</p><p class="muted">' . $cost['plans'] . ' finished plan' . ($cost['plans'] === 1 ? '' : 's') . ' this month</p></article>';
    echo '</section>';

    echo '<section class="grid2"><article class="card"><h2>Growth Check to client</h2>' . bars(['Growth Check enquiries' => $gc, 'Calls booked' => $calls, 'Became a client' => $clients], 'No Growth Check enquiries yet.')
        . '<p class="muted small">' . ($gc ? round($calls / $gc * 100) . '% booked a call' . ($calls ? ', ' . round($clients / $calls * 100) . '% of those became a client' : '') . '. ' : '') . 'Clients come from the Outcome you set on each enquiry.</p>';
    echo '<h3>All outcomes recorded</h3>' . bars($outcomes, 'No outcomes recorded yet. Set one on an enquiry under "What happened".') . '</article>';
    echo '<article class="card"><h2>Average score by industry</h2>';
    if (!$b['cats']) echo '<p class="muted">No Growth Checks yet.</p>';
    else {
        echo '<div class="table-wrap"><table class="tbl dense"><thead><tr><th>Industry</th><th>Checks</th><th>Average</th></tr></thead><tbody>';
        foreach (array_slice($b['cats'], 0, 15, true) as $cat => [$n, $sum]) echo '<tr><td>' . e($cat) . '</td><td>' . (int) $n . '</td><td>' . (int) round($sum / $n) . '</td></tr>';
        echo '</tbody></table></div>';
    }
    $areas = []; foreach ($b['areas'] as $k => [$n, $sum]) if ($n) $areas[NB_AREAS[$k]] = (int) round($sum / $n);
    echo '<h3>Average by area</h3>' . bars($areas, 'No area scores yet.') . '</article></section>';

    echo '<section class="card"><h2>Playbook suggestions <span class="muted">(' . count($pending) . ' waiting)</span></h2>';
    echo '<p class="muted small">Every Monday the nightly job reads the last 30 days of outcomes and asks the AI for better plays. Nothing is used by the Growth Check until the owner approves it.' . ($last !== '' ? ' Last run: ' . e($last) . '.' : '') . '</p>';
    if (!$pending) echo '<p class="muted">Nothing waiting. Suggestions appear after a Monday run with at least 3 recorded outcomes.</p>';
    foreach ($pending as $p) {
        $pid = (string) ($p['id'] ?? '');
        $risky = play_risky(json_encode($p, JSON_UNESCAPED_UNICODE));
        $tags = []; foreach ((array) ($p['tags'] ?? []) as $list) foreach ((array) $list as $t) if (is_scalar($t)) $tags[] = (string) $t;
        echo '<article class="play"><h3>' . e($p['title'] ?? '(untitled)') . (in_array($pid, array_column($approved, 'id'), true) ? ' <span class="badge">improves an approved play</span>' : '') . ($risky ? ' <span class="badge warn">mentions prices or promises</span>' : '') . '</h3>';
        if (!empty($p['when'])) echo '<p><b>When:</b> ' . e(is_scalar($p['when']) ? $p['when'] : '') . '</p>';
        echo '<ol class="steps">'; foreach ((array) ($p['steps'] ?? []) as $st) if (is_scalar($st)) echo '<li>' . e($st) . '</li>'; echo '</ol>';
        if (!empty($p['measure'])) echo '<p><b>How we know it worked:</b> ' . e(is_scalar($p['measure']) ? $p['measure'] : '') . '</p>';
        echo '<p class="muted small">' . ($tags ? e(implode(' · ', array_slice($tags, 0, 12))) . ' · ' : '') . e(is_scalar($p['source'] ?? null) ? $p['source'] : '') . '</p>';
        if (is_owner() && preg_match('/^[a-z0-9-]{1,60}$/', $pid)) {
            echo '<div class="actions">';
            if (!$risky) echo '<form method="post" action="' . url('learning') . '">' . csrf_field() . '<input type="hidden" name="id" value="' . e($pid) . '"><input type="hidden" name="do" value="approve"><button class="btn primary">Approve</button></form>';
            echo '<form method="post" action="' . url('learning') . '">' . csrf_field() . '<input type="hidden" name="id" value="' . e($pid) . '"><input type="hidden" name="do" value="reject"><button class="btn">Reject</button></form></div>';
        }
        echo '</article>';
    }
    if (!is_owner() && $pending) echo '<p class="muted small">Only the owner can approve or reject suggestions.</p>';
    echo '</section>';
    if ($approved) {
        echo '<section class="card"><h2>Approved plays <span class="muted">(' . count($approved) . ')</span></h2><ul class="list plain">';
        foreach ($approved as $p) echo '<li>' . e(is_scalar($p['title'] ?? null) ? $p['title'] : '') . '<small>' . e(is_scalar($p['source'] ?? null) ? $p['source'] : '') . '</small></li>';
        echo '</ul></section>';
    }
    page_foot();
}

function app_more(): void {
    page_head('More', 'more');
    echo '<header class="ph"><h1>More</h1></header><ul class="list big">';
    foreach (nav_items() + ['account' => ['My account', '']] as $k => [$l]) if (!in_array($k, ['dashboard', 'inbox', 'pipeline'], true)) echo '<li><a href="' . url($k) . '">' . e($l) . '</a></li>';
    echo '<li><form method="post" action="' . url('logout') . '">' . csrf_field() . '<button class="link">Sign out</button></form></li></ul>';
    page_foot();
}
