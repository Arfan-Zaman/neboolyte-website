<?php
// Neboolyte admin: Sales agent section.
// The agent runs on Arfan's Mac (agents/sales-agent in the repo). After every run, and every ten minutes, it
// pushes its leads, drafts and runs here over a signed request, and pulls what was decided here (approvals,
// edits, stage changes, manual leads, one-off hunts, "run now"). The agent's own store stays the source of truth;
// these tables mirror it, and sa_actions is the queue back. Nothing here sends a message.

declare(strict_types=1);

if (realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) { http_response_code(404); exit; }

const SA_SCHEMA = 6;
const SA_ANGLES = ['no_website' => 'No website', 'site_problem' => 'Website problem', 'reviews' => 'Reviews', 'missed_calls' => 'Missed calls', 'online_booking' => 'Online booking', 'whatsapp_orders' => 'WhatsApp orders', 'content' => 'Content', 'ads' => 'Ads', 'ai_search' => 'AI search', 'tender' => 'Tender', 'hiring' => 'Hiring signal', 'their_question' => 'Their question', 'other' => 'Other'];
const SA_STAGES = ['new' => 'New', 'contacted' => 'Contacted', 'replied' => 'Replied', 'call_booked' => 'Call booked', 'won' => 'Won', 'lost' => 'Lost'];
const SA_TIERS = ['hot' => 'Hot', 'maybe' => 'Maybe', 'park' => 'Park', 'excluded' => 'Excluded'];
const SA_DIMS = ['fit' => 'Fit', 'urgency' => 'Urgency', 'ability_to_pay' => 'Can pay', 'untapped' => 'Untapped'];
const SA_CH = ['whatsapp' => 'WhatsApp', 'email' => 'Email', 'forum_reply' => 'Public reply', 'tender_form' => 'Tender reply', 'listing' => 'Through their listing', 'linkedin_manual' => 'LinkedIn, by hand', 'phone' => 'Phone call (your script)', 'bid' => 'Bid on the job site'];
const SA_KIND = ['first' => 'First message', 'day3' => 'Follow-up, day 3', 'day7' => 'Follow-up, day 7', 'reply' => 'Your answer'];

function sa_migrate(): void {
    if ((int) setting('sales_schema', '0') >= SA_SCHEMA) return;
    $sql = [
        "CREATE TABLE IF NOT EXISTS sa_leads (
            id INT PRIMARY KEY, business VARCHAR(190) NOT NULL, person VARCHAR(190) NULL, sector VARCHAR(120) NULL,
            city VARCHAR(120) NULL, country VARCHAR(80) NULL, market VARCHAR(40) NULL, source VARCHAR(120) NOT NULL,
            source_kind VARCHAR(20) NULL, source_url TEXT NOT NULL, found_text TEXT NULL, website VARCHAR(255) NULL,
            phone VARCHAR(60) NULL, email VARCHAR(190) NULL, contact_url TEXT NULL, facts MEDIUMTEXT NULL, signals MEDIUMTEXT NULL,
            fit TINYINT NULL, urgency TINYINT NULL, ability_to_pay TINYINT NULL, untapped TINYINT NULL, score INT NULL,
            tier VARCHAR(12) NULL, tier_reason VARCHAR(255) NULL, stage VARCHAR(16) NOT NULL DEFAULT 'new',
            next_follow_up DATE NULL, notes TEXT NULL, first_seen DATETIME NOT NULL, last_seen DATETIME NOT NULL,
            updated DATETIME NOT NULL, INDEX (tier), INDEX (stage)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
        "CREATE TABLE IF NOT EXISTS sa_drafts (
            id INT PRIMARY KEY, lead_id INT NOT NULL, kind VARCHAR(8) NOT NULL, channel VARCHAR(20) NOT NULL,
            subject VARCHAR(255) NULL, body TEXT NOT NULL, why TEXT NULL, guard_notes TEXT NULL,
            status VARCHAR(12) NOT NULL, due DATE NULL, created DATETIME NOT NULL, decided DATETIME NULL,
            INDEX (lead_id), INDEX (status)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
        "CREATE TABLE IF NOT EXISTS sa_events (
            id INT PRIMARY KEY, lead_id INT NULL, ts DATETIME NOT NULL, what TEXT NOT NULL, INDEX (lead_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
        "CREATE TABLE IF NOT EXISTS sa_runs (
            id INT PRIMARY KEY, started DATETIME NOT NULL, ended DATETIME NULL, status VARCHAR(16) NULL,
            cost_usd DECIMAL(10,4) NOT NULL DEFAULT 0, summary TEXT NULL, steps TEXT NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
        "CREATE TABLE IF NOT EXISTS sa_spend_days (
            day DATE PRIMARY KEY, usd DECIMAL(10,4) NOT NULL, searches INT NOT NULL DEFAULT 0
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
        "CREATE TABLE IF NOT EXISTS sa_actions (
            id INT AUTO_INCREMENT PRIMARY KEY, at DATETIME NOT NULL, user_id INT NULL, kind VARCHAR(16) NOT NULL,
            target_id INT NULL, action VARCHAR(20) NULL, payload MEDIUMTEXT NULL, acked_at DATETIME NULL, result VARCHAR(255) NULL,
            INDEX (acked_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
    ];
    $sql[] = "CREATE TABLE IF NOT EXISTS sa_sent (
            id INT AUTO_INCREMENT PRIMARY KEY, draft_id INT NOT NULL UNIQUE, to_addr VARCHAR(190) NOT NULL, subject VARCHAR(255) NULL,
            at DATETIME NOT NULL, auto TINYINT NOT NULL DEFAULT 0, ok TINYINT NOT NULL DEFAULT 0, INDEX (at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4";
    // Which website enquiry became which Sales lead. seen_at: up to when the agent has heard of changes made on the enquiry itself.
    $sql[] = "CREATE TABLE IF NOT EXISTS sa_enquiries (
            enquiry_id INT PRIMARY KEY, lead_id INT NOT NULL, handed_at DATETIME NOT NULL, seen_at DATETIME NOT NULL, INDEX (lead_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4";
    foreach ($sql as $s) nb_db()->exec($s);
    foreach (['ALTER TABLE sa_leads ADD COLUMN brief MEDIUMTEXT NULL', 'ALTER TABLE sa_leads ADD COLUMN deal_value DECIMAL(10,2) NULL', 'ALTER TABLE sa_leads ADD COLUMN close_reason VARCHAR(300) NULL', 'ALTER TABLE sa_drafts ADD COLUMN angle VARCHAR(24) NULL', 'ALTER TABLE sa_drafts ADD COLUMN alt_body TEXT NULL'] as $alter) {
        try { nb_db()->exec($alter); } catch (PDOException $e) { if (($e->errorInfo[1] ?? 0) !== 1060) throw $e; }
    }
    setting_set('sales_schema', (string) SA_SCHEMA);
}

/** Job sites the agent finds paid job posts on. A bid is placed there by hand, from the owner's own account. */
const SA_BID_SITES = ['freelancer' => ['Freelancer', 'freelancer.com'], 'upwork' => ['Upwork', 'upwork.com'], 'peopleperhour' => ['PeoplePerHour', 'peopleperhour.com'], 'airtasker' => ['Airtasker', 'airtasker.com']];

/** [key, name] of the job site a post is on; country sites (br.freelancer.com) count as the same site. */
function sa_bid_site(?string $url): array {
    $h = preg_replace('/^www\./', '', strtolower((string) parse_url((string) $url, PHP_URL_HOST)));
    foreach (SA_BID_SITES as $k => [$name, $dom]) if ($h === $dom || str_ends_with($h, '.' . $dom)) return [$k, $name];
    return [$h, $h !== '' ? $h : 'Unknown site'];
}
function sa_bid_blocked(?string $url): bool { return (sa_config()['bid_accounts'][sa_bid_site($url)[0]] ?? '') === 'no'; }
/** Whole days since a time the agent recorded, or null when there is none. */
function sa_days_since(?string $at): ?int { $t = $at ? strtotime($at . ' UTC') : false; return $t ? max(0, (int) floor((time() - $t) / 86400)) : null; }
function sa_days_word(?int $n): string { return $n === null ? '' : ($n === 0 ? 'today' : ($n === 1 ? 'yesterday' : $n . ' days ago')); }
/** How long an unplaced job post has left on the list before the agent closes it as expired. */
function sa_bid_left(?string $firstSeen): string {
    $d = sa_days_since($firstSeen); if ($d === null) return '';
    $left = max(2, (int) (sa_config()['bid_stale_days'] ?? 7)) - $d;
    return $left <= 0 ? 'closes at the next check' : ($left === 1 ? '1 day left' : $left . ' days left');
}

const SA_SECTORS = ['Used cars', 'Pharmacy', 'Real estate', 'Salon / barber', 'Cafe', 'Dental clinic', 'Clinic', 'Gym', 'Spa / wellness', 'Optician', 'Restaurant'];

/** What the owner set on the Settings tab. The agent picks it up at its next sync. */
function sa_config(): array {
    $c = json_decode(setting('sales_config', '{}'), true);
    return (is_array($c) ? $c : []) + ['drafts_per_run' => 15, 'enrich_per_run' => 12, 'per_run_usd' => 2.0, 'per_month_usd' => 30.0, 'autopilot_tiers' => 'all',
        'strict_email' => false, 'max_per_day' => 30, 'sectors_off' => [], 'areas_off' => [], 'extra_areas' => [],
        'footer_identity' => 'Arfan, Neboolyte · neboolyte.com · hello@neboolyte.com', 'summary_email' => '', 'cold_email' => false, 'run_target' => 10, 'enquiries' => true, 'licences_on' => true, 'foursquare_on' => true, 'bid_accounts' => [], 'bid_stale_days' => 7];
}

/** Pending count for the sidebar badge; zero when the section is not set up yet. */
function sa_pending_count(): int {
    try { return (int) qv("SELECT COUNT(*) FROM sa_drafts WHERE status = 'pending'"); } catch (Throwable) { return 0; }
}

// ---------------- sync endpoint (called by the agent, not a browser) ----------------

function sa_json(array $o, int $code = 200): never {
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($o, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

function sales_sync(): never {
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') sa_json(['error' => 'POST only'], 405);
    // The shared key lives in its own file next to public_html (never in git): neboolyte-sales.php
    $kf = nb_conf_dir() . '/neboolyte-sales.php'; $kc = is_file($kf) ? (@include $kf) : [];
    $key = (string) (is_array($kc) ? ($kc['sync_key'] ?? '') : '');
    if (strlen($key) < 32) sa_json(['error' => 'sync key not set on the server'], 503);
    $body = (string) file_get_contents('php://input', false, null, 0, 8 * 1024 * 1024);
    $ts = (string) ($_SERVER['HTTP_X_NB_TIME'] ?? '');
    $sig = (string) ($_SERVER['HTTP_X_NB_SIGN'] ?? '');
    if (!preg_match('/^\d{10,16}$/', $ts) || abs(time() - (int) substr($ts, 0, 10)) > 300) sa_json(['error' => 'stale request'], 401);
    if (!hash_equals(hash_hmac('sha256', $ts . "\n" . $body, $key), $sig)) { audit('sales_sync_bad_sign'); sa_json(['error' => 'bad signature'], 401); }
    // Replay guard: each request's timestamp (microseconds) must be newer than the last one accepted.
    if ((int) $ts <= (int) setting('sales_sync_last', '0')) sa_json(['error' => 'replayed request'], 401);
    setting_set('sales_sync_last', $ts);
    sa_migrate();
    $in = json_decode($body, true);
    if (!is_array($in)) sa_json(['error' => 'bad json'], 400);

    if (($in['op'] ?? '') === 'pull') {
        $acts = q('SELECT id, at, kind, target_id, action, payload FROM sa_actions WHERE acked_at IS NULL ORDER BY id LIMIT 500')->fetchAll();
        foreach ($acts as &$a) { $a['payload'] = $a['payload'] ? json_decode($a['payload'], true) : null; } unset($a);
        sa_json(['actions' => $acts, 'config' => sa_config()] + sa_enquiries_out());
    }
    if (($in['op'] ?? '') === 'send') {
        if (setting('sales_autopilot', 'on') !== 'on') sa_json(['ok' => false, 'error' => 'autopilot is switched off in the admin']);
        [$ok, $msg] = sa_send_draft((int) ($in['draft_id'] ?? 0), (string) ($in['to'] ?? ''), (string) ($in['subject'] ?? ''), (string) ($in['body'] ?? ''), true);
        sa_json(['ok' => $ok, 'message' => $msg, 'sent_today' => sa_sent_today(), 'cap' => (int) setting('sales_send_cap', '30')]);
    }
    if (($in['op'] ?? '') === 'notify') {
        $to = (string) (sa_config()['summary_email'] ?? '');
        if ($to === '' || !filter_var($to, FILTER_VALIDATE_EMAIL)) sa_json(['ok' => false, 'message' => 'no summary address set']);
        sa_json(['ok' => sa_send_mail($to, mb_substr((string) ($in['subject'] ?? 'Sales agent summary'), 0, 200), mb_substr((string) ($in['body'] ?? ''), 0, 6000))]);
    }
    if (($in['op'] ?? '') === 'inbox') sa_json(sa_inbox((array) ($in['addresses'] ?? []), (string) ($in['since'] ?? '')) + ['autopilot' => setting('sales_autopilot', 'on')]);
    if (($in['op'] ?? '') === 'backup') {
        // The newest checked snapshot the agent made beside this site, for a computer that is not this server.
        $dir = nb_conf_dir() . '/sales-agent/data/backups';
        $name = (string) ($in['name'] ?? '');
        if ($name === '') { $files = glob($dir . '/leads-*.sqlite.gz') ?: []; sort($files); $name = $files ? basename((string) end($files)) : ''; }
        if (!preg_match('/^leads-\d{4}-\d{2}-\d{2}\.sqlite\.gz$/', $name) || !is_file($dir . '/' . $name)) sa_json(['ok' => false, 'message' => 'the server has no snapshot yet']);
        $f = $dir . '/' . $name; $size = (int) filesize($f); $off = max(0, (int) ($in['offset'] ?? 0));
        $chunk = $off < $size ? (string) file_get_contents($f, false, null, $off, 768 * 1024) : '';
        $out = ['ok' => true, 'name' => $name, 'bytes' => $size, 'offset' => $off, 'data' => base64_encode($chunk), 'done' => $off + strlen($chunk) >= $size];
        if ($off === 0) { $out['sha256'] = hash_file('sha256', $f); audit('sales_backup', $name, 'download started'); }
        if ($out['done']) {   // what only the admin holds: the send log, settings and decisions the agent has not applied yet
            $out['extra'] = ['made' => now(), 'settings' => sa_config(), 'autopilot' => setting('sales_autopilot', 'on'),
                'sent' => q('SELECT * FROM sa_sent ORDER BY id')->fetchAll(), 'decisions_waiting' => q('SELECT * FROM sa_actions WHERE acked_at IS NULL ORDER BY id')->fetchAll()];
        }
        sa_json($out);
    }
    if (($in['op'] ?? '') === 'backup_done') {
        setting_set('sales_backup_pulled', now());
        setting_set('sales_backup_info', (string) json_encode(['name' => mb_substr((string) ($in['name'] ?? ''), 0, 40), 'leads' => (int) ($in['leads'] ?? 0), 'drafts' => (int) ($in['drafts'] ?? 0),
            'bytes' => (int) ($in['bytes'] ?? 0), 'kept' => (int) ($in['kept'] ?? 0), 'where' => mb_substr((string) ($in['where'] ?? 'computer'), 0, 20)]));
        sa_json(['ok' => true]);
    }
    if (($in['op'] ?? '') !== 'push') sa_json(['error' => 'unknown op'], 400);

    $db = nb_db(); $db->beginTransaction();
    try {
        foreach ((array) ($in['ack'] ?? []) as $ack) {
            q('UPDATE sa_actions SET acked_at = ?, result = ? WHERE id = ?', [now(), mb_substr((string) ($ack['result'] ?? 'ok'), 0, 255), (int) ($ack['id'] ?? 0)]);
        }
        sa_enquiries_in($in);
        $leadCols = ['id', 'business', 'person', 'sector', 'city', 'country', 'market', 'source', 'source_kind', 'source_url', 'found_text', 'website', 'phone', 'email', 'contact_url', 'facts', 'signals', 'fit', 'urgency', 'ability_to_pay', 'untapped', 'score', 'tier', 'tier_reason', 'stage', 'next_follow_up', 'notes', 'first_seen', 'last_seen', 'updated', 'brief', 'deal_value', 'close_reason'];
        sa_upsert('sa_leads', $leadCols, (array) ($in['leads'] ?? []));
        sa_upsert('sa_drafts', ['id', 'lead_id', 'kind', 'channel', 'subject', 'body', 'why', 'guard_notes', 'status', 'due', 'created', 'decided', 'angle', 'alt_body'], (array) ($in['drafts'] ?? []));
        // Drafts the agent no longer has (withdrawn or replaced) leave the mirror too, so no page shows a message that does not exist.
        $ids = array_values(array_unique(array_filter(array_map('intval', (array) ($in['draft_ids'] ?? [])))));
        if ($ids) q('DELETE FROM sa_drafts WHERE id NOT IN (' . implode(',', $ids) . ')');
        sa_upsert('sa_events', ['id', 'lead_id', 'ts', 'what'], (array) ($in['events'] ?? []));
        sa_upsert('sa_runs', ['id', 'started', 'ended', 'status', 'cost_usd', 'summary', 'steps'], (array) ($in['runs'] ?? []));
        if (array_key_exists('spend_days', $in)) { q('DELETE FROM sa_spend_days'); sa_upsert('sa_spend_days', ['day', 'usd', 'searches'], (array) $in['spend_days'], 'day'); }
        // Decisions made here since the agent's last pull stay visible until the agent confirms them.
        foreach (q('SELECT * FROM sa_actions WHERE acked_at IS NULL ORDER BY id')->fetchAll() as $a) sa_apply_local($a);
        sa_enquiries_back();
        setting_set('sales_agent_seen', now());
        setting_set('sales_agent_info', mb_substr(json_encode($in['agent'] ?? [], JSON_UNESCAPED_UNICODE) ?: '{}', 0, 4000));
        $db->commit();
    } catch (Throwable $e) { $db->rollBack(); throw $e; }
    sa_json(['ok' => true, 'leads' => count((array) ($in['leads'] ?? []))]);
}

// ---------------- website enquiries: one pipeline for people the agent found and people who wrote to us ----------------
/** A form sent from an admin user's own address is the team trying the site, not an enquiry: it stays out of Sales. */
const SA_NOT_OURS = "(l.email = '' OR LOWER(l.email) NOT IN (SELECT LOWER(u.email) FROM users u))";

/** What the agent is told at each pull: enquiries it has not taken yet, stages changed on the Enquiries page, and deleted ones to erase. */
function sa_enquiries_out(): array {
    $out = ['enquiries' => [], 'enquiry_stages' => [], 'enquiry_seen' => now(),
        // An enquiry deleted here (by hand or for a privacy request) is erased from Sales as well, whatever the switch says.
        'enquiries_gone' => q('SELECT x.enquiry_id id, x.lead_id FROM sa_enquiries x LEFT JOIN leads l ON l.id = x.enquiry_id WHERE l.id IS NULL ORDER BY x.enquiry_id LIMIT 100')->fetchAll()];
    if (empty(sa_config()['enquiries'])) return $out;
    foreach (q('SELECT l.* FROM leads l LEFT JOIN sa_enquiries x ON x.enquiry_id = l.id WHERE x.enquiry_id IS NULL AND ' . SA_NOT_OURS . ' ORDER BY l.id LIMIT 20')->fetchAll() as $l) {
        $data = $l['data'] && strlen((string) $l['data']) < 20000 ? json_decode((string) $l['data'], true) : null;
        $chat = array_column(q("SELECT m.content FROM chat_messages m JOIN chats c ON c.id = m.chat_id WHERE c.lead_id = ? AND m.role = 'user' ORDER BY m.id LIMIT 5", [$l['id']])->fetchAll(), 'content');
        $out['enquiries'][] = ['id' => (int) $l['id'], 'created_at' => $l['created_at'], 'kind' => $l['kind'], 'subject' => $l['subject'], 'name' => $l['name'], 'business' => $l['business'],
            'email' => $l['email'], 'phone' => $l['phone'], 'contact' => $l['contact'], 'message' => mb_substr((string) $l['message'], 0, 4000), 'page' => $l['page'], 'source' => $l['source'],
            'stage' => $l['stage'], 'first_reply_at' => $l['first_reply_at'], 'value' => $l['value'], 'data' => is_array($data) ? $data : null,
            'chat' => array_map(fn ($m) => mb_substr((string) $m, 0, 300), $chat)];
    }
    $out['enquiry_stages'] = q('SELECT l.id, l.stage FROM leads l JOIN sa_enquiries x ON x.enquiry_id = l.id WHERE l.updated_at >= x.seen_at ORDER BY l.id LIMIT 200')->fetchAll();
    return $out;
}

/** What the agent reports with its push: which lead each enquiry became, and which deleted ones it has erased. Runs before the mirror is refreshed. */
function sa_enquiries_in(array $in): void {
    $t = now();
    foreach ((array) ($in['enquiries_erased'] ?? []) as $x) {
        $eid = (int) ($x['enquiry_id'] ?? 0);
        $row = q1('SELECT lead_id FROM sa_enquiries WHERE enquiry_id = ?', [$eid]);
        if (!$row || q1('SELECT id FROM leads WHERE id = ?', [$eid])) continue;      // only an enquiry that really is deleted here
        $lid = (int) $row['lead_id'];
        q('DELETE FROM sa_events WHERE lead_id = ?', [$lid]);                        // whatever is still true comes back with this same push
        if (!empty($x['removed'])) {
            q("DELETE FROM sa_actions WHERE (target_id = ? AND kind != 'draft') OR (kind = 'draft' AND target_id IN (SELECT id FROM sa_drafts WHERE lead_id = ?))", [$lid, $lid]);
            q('DELETE FROM sa_drafts WHERE lead_id = ?', [$lid]);
            q('DELETE FROM sa_leads WHERE id = ?', [$lid]);
        }
        q('DELETE FROM sa_enquiries WHERE enquiry_id = ?', [$eid]);
        audit('sales_enquiry_erased', '#' . $eid, 'sales lead ' . $lid . (!empty($x['removed']) ? ' removed' : ' kept, without what the enquiry added'));
    }
    foreach ((array) ($in['enquiries'] ?? []) as $x) {
        $eid = (int) ($x['enquiry_id'] ?? 0); $lid = (int) ($x['lead_id'] ?? 0);
        if ($eid < 1 || $lid < 1 || !q1('SELECT id FROM leads WHERE id = ?', [$eid]) || q1('SELECT enquiry_id FROM sa_enquiries WHERE enquiry_id = ?', [$eid])) continue;
        q('INSERT INTO sa_enquiries (enquiry_id, lead_id, handed_at, seen_at) VALUES (?, ?, ?, ?)', [$eid, $lid, $t, $t]);
        q('INSERT INTO lead_events (lead_id, at, type, body) VALUES (?, ?, ?, ?)', [$eid, $t, 'note', 'Taken into the Sales pipeline as lead ' . $lid . '. The answer is drafted there: Sales, Today.']);
    }
    $seen = (string) ($in['enquiry_seen'] ?? '');
    if (preg_match('/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/', $seen)) q('UPDATE sa_enquiries SET seen_at = ? WHERE seen_at < ?', [$seen, $seen]);
}

/** After the mirror is refreshed: what happened to an enquiry in Sales shows on the enquiry too, so the two pages never disagree. */
function sa_enquiries_back(): void {
    $rank = ['new' => 0, 'contacted' => 1, 'call_booked' => 2, 'quote_sent' => 3, 'won' => 4, 'lost' => 4];
    $rows = q("SELECT x.enquiry_id, l.stage, l.first_reply_at, s.stage sales_stage,
        (SELECT MIN(d.decided) FROM sa_drafts d WHERE d.lead_id = x.lead_id AND d.kind = 'reply' AND d.status = 'sent' AND d.decided >= l.created_at) answered,
        (SELECT d.channel FROM sa_drafts d WHERE d.lead_id = x.lead_id AND d.kind = 'reply' AND d.status = 'sent' AND d.decided >= l.created_at ORDER BY d.decided LIMIT 1) via
        FROM sa_enquiries x JOIN leads l ON l.id = x.enquiry_id JOIN sa_leads s ON s.id = x.lead_id")->fetchAll();
    foreach ($rows as $r) {
        $t = now(); $eid = (int) $r['enquiry_id']; $stage = (string) $r['stage'];
        $ev = fn (string $type, string $body) => q('INSERT INTO lead_events (lead_id, at, type, body) VALUES (?, ?, ?, ?)', [$eid, $t, $type, $body]);
        if ($r['first_reply_at'] === null && $r['answered']) {
            q('UPDATE leads SET first_reply_at = ?, updated_at = ? WHERE id = ?', [$r['answered'], $t, $eid]);
            $ev('note', 'Answered from Sales (' . strtolower(SA_CH[$r['via']] ?? 'message') . ').');
            if ($stage === 'new') { q('UPDATE leads SET stage = ?, stage_at = ? WHERE id = ?', ['contacted', $t, $eid]); $ev('stage', 'Stage: New → Contacted (answered from Sales)'); $stage = 'contacted'; }
        }
        $to = ['call_booked' => 'call_booked', 'won' => 'won', 'lost' => 'lost'][$r['sales_stage']] ?? null;
        if ($to !== null && $to !== $stage && $rank[$to] >= ($rank[$stage] ?? 0)) {
            q('UPDATE leads SET stage = ?, stage_at = ?, updated_at = ? WHERE id = ?', [$to, $t, $t, $eid]);
            $ev('stage', 'Stage: ' . (NB_STAGES[$stage] ?? $stage) . ' → ' . NB_STAGES[$to] . ' (set in Sales)');
        }
    }
}

/** For a privacy request: what the Sales pipeline holds for these enquiries (the lead, messages drafted or sent, history). */
function sa_privacy_export(array $enquiryIds): array {
    $ids = array_values(array_filter(array_map('intval', $enquiryIds)));
    if (!$ids) return [];
    try {
        $out = [];
        foreach (q('SELECT DISTINCT lead_id FROM sa_enquiries WHERE enquiry_id IN (' . implode(',', $ids) . ')')->fetchAll() as $x) {
            $l = q1('SELECT business, person, email, phone, website, source, found_text, facts, stage, tier_reason, notes, first_seen FROM sa_leads WHERE id = ?', [$x['lead_id']]);
            if (!$l) continue;
            $l['messages'] = q('SELECT kind, channel, subject, body, status, created, decided FROM sa_drafts WHERE lead_id = ? ORDER BY id', [$x['lead_id']])->fetchAll();
            $l['history'] = q('SELECT ts, what FROM sa_events WHERE lead_id = ? ORDER BY ts, id', [$x['lead_id']])->fetchAll();
            $out[] = $l;
        }
        return $out;
    } catch (Throwable) { return []; }      // the Sales section has never been used on this site
}

/** Their latest words, shown above the answer being approved. */
function sa_theirs(int $leadId): string {
    $w = (string) qv("SELECT what FROM sa_events WHERE lead_id = ? AND (what LIKE 'they replied: %' OR what LIKE 'they wrote to us: %') ORDER BY ts DESC, id DESC LIMIT 1", [$leadId]);
    if ($w === '') return '';
    $form = str_starts_with($w, 'they wrote to us: ');
    return '<div class="sa-theirs"><span class="cap">' . ($form ? 'They wrote, through neboolyte.com' : 'They wrote') . '</span><p>' . nl2br(e(substr($w, $form ? 18 : 14))) . '</p></div>';
}

function sa_upsert(string $table, array $cols, array $rows, string $pk = 'id'): void {
    if (!$rows) return;
    $place = '(' . implode(',', array_fill(0, count($cols), '?')) . ')';
    $upd = implode(',', array_map(fn ($c) => "`$c` = VALUES(`$c`)", array_filter($cols, fn ($c) => $c !== $pk)));
    foreach (array_chunk($rows, 200) as $chunk) {
        $args = [];
        foreach ($chunk as $r) foreach ($cols as $c) { $v = $r[$c] ?? null; $args[] = is_array($v) ? json_encode($v, JSON_UNESCAPED_UNICODE) : $v; }
        q("INSERT INTO `$table` (`" . implode('`,`', $cols) . '`) VALUES ' . implode(',', array_fill(0, count($chunk), $place)) . " ON DUPLICATE KEY UPDATE $upd", $args);
    }
}

/** Mirror one queued decision onto the local tables so the page shows it at once. The agent applies it for real. */
function sa_apply_local(array $a): void {
    $p = $a['payload'] ? (json_decode((string) $a['payload'], true) ?: []) : [];
    $t = now(); $today = local_time($t, 'Y-m-d');
    if ($a['kind'] === 'draft') {
        $d = q1('SELECT * FROM sa_drafts WHERE id = ?', [(int) $a['target_id']]); if (!$d) return;
        $body = isset($p['body']) ? (string) $p['body'] : $d['body']; $subject = array_key_exists('subject', $p) ? $p['subject'] : $d['subject'];
        switch ($a['action']) {
            case 'save': q('UPDATE sa_drafts SET body = ?, subject = ? WHERE id = ?', [$body, $subject, $d['id']]); if (array_key_exists('alt_body', $p)) q('UPDATE sa_drafts SET alt_body = ? WHERE id = ?', [$p['alt_body'], $d['id']]); break;
            case 'approve': q("UPDATE sa_drafts SET body = ?, subject = ?, status = 'approved', decided = ? WHERE id = ?", [$body, $subject, $t, $d['id']]); break;
            case 'unapprove': q("UPDATE sa_drafts SET status = 'pending', decided = NULL WHERE id = ?", [$d['id']]); break;
            case 'skip': q("UPDATE sa_drafts SET status = 'skipped', decided = ? WHERE id = ?", [$t, $d['id']]); break;
            case 'redraft': q("UPDATE sa_drafts SET status = 'redrafting' WHERE id = ?", [$d['id']]); break;
            case 'lost':
                q("UPDATE sa_drafts SET status = 'skipped', decided = ? WHERE lead_id = ? AND status IN ('pending','waiting','approved')", [$t, $d['lead_id']]);
                q("UPDATE sa_leads SET stage = 'lost', next_follow_up = NULL WHERE id = ?", [$d['lead_id']]); break;
            case 'sent':
                q("UPDATE sa_drafts SET status = 'sent', decided = ? WHERE id = ?", [$t, $d['id']]);
                if ($d['kind'] === 'first') {
                    q("UPDATE sa_leads SET stage = 'contacted', next_follow_up = ? WHERE id = ?", [date('Y-m-d', strtotime($today . ' +3 days')), $d['lead_id']]);
                    q("UPDATE sa_drafts SET due = ? WHERE lead_id = ? AND kind = 'day3' AND status = 'waiting'", [date('Y-m-d', strtotime($today . ' +3 days')), $d['lead_id']]);
                    q("UPDATE sa_drafts SET due = ? WHERE lead_id = ? AND kind = 'day7' AND status = 'waiting'", [date('Y-m-d', strtotime($today . ' +7 days')), $d['lead_id']]);
                }
                if ($d['channel'] === 'bid') {      // nothing to chase: the answer, if one comes, arrives on the job site
                    $f = json_decode((string) qv('SELECT facts FROM sa_leads WHERE id = ?', [$d['lead_id']]), true) ?: [];
                    $f += ['bid_placed' => $today]; if (!empty($p['quote'])) $f['bid_quoted'] = (string) $p['quote'];
                    q('UPDATE sa_leads SET facts = ?, next_follow_up = NULL WHERE id = ?', [json_encode($f, JSON_UNESCAPED_UNICODE), $d['lead_id']]);
                }
                break;
        }
    } elseif ($a['kind'] === 'edit_lead') {
        foreach (['phone', 'email', 'website', 'person'] as $f) if (($p[$f] ?? '') !== '') q("UPDATE sa_leads SET `$f` = ? WHERE id = ?", [$p[$f], (int) $a['target_id']]);
        if (($p['next_follow_up'] ?? '') !== '') q('UPDATE sa_leads SET next_follow_up = ? WHERE id = ?', [$p['next_follow_up'], (int) $a['target_id']]);
    } elseif ($a['kind'] === 'suppress') {
        q("UPDATE sa_leads SET stage = 'lost', next_follow_up = NULL, notes = 'Do not contact' WHERE id = ?", [(int) $a['target_id']]);
        q("UPDATE sa_drafts SET status = 'skipped' WHERE lead_id = ? AND status IN ('pending','waiting','approved')", [(int) $a['target_id']]);
    } elseif ($a['kind'] === 'reply') {
        q("UPDATE sa_leads SET stage = 'replied', next_follow_up = NULL WHERE id = ? AND stage IN ('new','contacted')", [(int) $a['target_id']]);
        q("UPDATE sa_drafts SET status = 'skipped' WHERE lead_id = ? AND kind IN ('day3','day7') AND status IN ('waiting','pending')", [(int) $a['target_id']]);
    } elseif ($a['kind'] === 'stage' && isset(SA_STAGES[$p['stage'] ?? ''])) {
        q('UPDATE sa_leads SET stage = ? WHERE id = ?', [$p['stage'], (int) $a['target_id']]);
        if (in_array($p['stage'], ['won', 'lost'], true)) {
            if (is_numeric($p['value'] ?? null)) q('UPDATE sa_leads SET deal_value = ? WHERE id = ?', [(float) $p['value'], (int) $a['target_id']]);
            if (!empty($p['note'])) q('UPDATE sa_leads SET close_reason = ? WHERE id = ?', [mb_substr((string) $p['note'], 0, 300), (int) $a['target_id']]);
        }
        if ($p['stage'] !== 'contacted') q("UPDATE sa_drafts SET status = 'skipped' WHERE lead_id = ? AND kind != 'first' AND status IN ('waiting','pending')", [(int) $a['target_id']]);
    }
}

function sa_queue(string $kind, ?int $target, ?string $action, array $payload = []): void {
    sa_migrate();
    q('INSERT INTO sa_actions (at, user_id, kind, target_id, action, payload) VALUES (?, ?, ?, ?, ?, ?)',
      [now(), $GLOBALS['ME']['id'] ?? null, $kind, $target, $action, $payload ? json_encode($payload, JSON_UNESCAPED_UNICODE) : null]);
    $a = q1('SELECT * FROM sa_actions WHERE id = LAST_INSERT_ID()');
    if ($a) sa_apply_local($a);
    audit('sales_' . $kind, $target ? '#' . $target : '', (string) $action);
}

// ---------------- shared bits ----------------

function sa_head(string $title, string $tab): void {
    sa_migrate();
    page_head($title, 'sales');
    echo '<link rel="stylesheet" href="' . url('assets/sales.css') . '?v=6">';
    $pending = sa_pending_count();
    $seen = setting('sales_agent_seen', '');
    $tabs = ['sales' => 'Today', 'sales-run' => 'Send run', 'sales-bids' => 'Bids', 'sales-leads' => 'Leads', 'sales-pipeline' => 'Pipeline', 'sales-agent' => 'Agent', 'sales-runs' => 'Spend & runs', 'sales-settings' => 'Settings'];
    echo '<div class="sa-top"><nav class="sa-tabs" aria-label="Sales agent">';
    foreach ($tabs as $r => $l) echo '<a href="' . url($r) . '"' . ($r === $tab ? ' aria-current="page"' : '') . '>' . e($l) . ($r === 'sales' && $pending ? ' <b>' . $pending . '</b>' : '') . '</a>';
    echo '</nav><p class="sa-meta">' . ($seen ? 'agent synced ' . e(ago($seen)) : 'agent not connected yet') . '</p></div>';
    echo sa_health();
}
/** One line that says plainly whether the agent is healthy, and what to do if not. */
function sa_health(): string {
    $seen = setting('sales_agent_seen', ''); $notes = [];
    if ($seen === '') $notes[] = ['warn', 'The agent has not connected yet.'];
    elseif (time() - strtotime($seen . ' UTC') > 1800) $notes[] = ['warn', 'The agent has been offline since ' . local_time($seen, 'g:i a, j M') . '. It runs on this server and checks in every 10 minutes, so something has stopped it. What you decide here is kept and applied when it is back.'];
    $c = sa_config(); $month = local_time(now(), 'Y-m');
    try { $spent = (float) qv("SELECT COALESCE(SUM(usd),0) FROM sa_spend_days WHERE DATE_FORMAT(day, '%Y-%m') = ?", [$month]); } catch (Throwable) { $spent = 0; }
    if ($c['per_month_usd'] > 0 && $spent >= 0.85 * $c['per_month_usd']) $notes[] = ['warn', 'This month has used US$' . number_format($spent, 2) . ' of the US$' . number_format((float) $c['per_month_usd'], 0) . ' cap. The agent stops at the cap; raise it in Settings if you want it to keep going.'];
    try { $failed = (int) qv('SELECT COUNT(*) FROM sa_sent WHERE ok = 0 AND at >= ?', [gmdate('Y-m-d H:i:s', time() - 86400)]); } catch (Throwable) { $failed = 0; }
    if ($failed) $notes[] = ['warn', $failed . ' email' . ($failed === 1 ? '' : 's') . ' could not be sent in the last day. Check the hello@ mailbox password in the server file.'];
    $bp = setting('sales_backup_pulled', '');
    $bdays = $bp === '' ? null : (int) floor((time() - strtotime($bp . ' UTC')) / 86400);
    if ($seen !== '' && $bdays !== null && $bdays >= 3) $notes[] = ['warn', 'The newest copy of the lead store kept off this server is ' . $bdays . ' days old. Your Mac collects one each morning when it is switched on; see Backups on the Agent tab.'];
    if (setting('sales_autopilot', 'on') !== 'on' && !empty($c['cold_email'])) $notes[] = ['info', 'Email autopilot is off: emails wait for your approval.'];
    $o = ''; foreach ($notes as [$k, $t]) $o .= '<p class="sa-note ' . $k . '">' . e($t) . '</p>';
    return $o;
}

/** What is set up and what is still the owner's to do, each read from stored settings and records. [done, title when done, title when not, note, route] */
/** What the agent last reported about the Foursquare source: state, note, release, checked. */
function sa_foursquare(): array {
    $info = json_decode(setting('sales_agent_info', '{}'), true) ?: [];
    $f = is_array($info['foursquare'] ?? null) ? $info['foursquare'] : [];
    return ['state' => (string) ($f['state'] ?? 'unknown'), 'note' => (string) ($f['note'] ?? ''), 'release' => (string) ($f['release'] ?? ''), 'checked' => (string) ($f['checked'] ?? '')];
}

function sa_sources_card(array $info): string {
    $c = sa_config(); $fs = sa_foursquare();
    $n = fn (string $src) => (int) qv("SELECT COUNT(*) FROM sa_leads WHERE source = ?", [$src]);
    $leads = fn (int $k) => $k ? $k . ' lead' . ($k === 1 ? '' : 's') . ' so far' : 'no leads yet';
    $areas = count((array) ($info['areas'] ?? []));
    $h = '<section class="card"><div class="card-head"><h2>Business databases</h2><span class="muted small">free and open; records may be stored</span></div><table class="tbl dense"><tbody>';
    $h .= '<tr><td>Overture Maps</td><td>In use <small>' . ($areas ? $areas . ' areas worldwide · ' : '') . $leads($n('overture')) . '</small></td></tr>';
    $on = !empty($c['foursquare_on']); $checked = $fs['checked'] !== '' ? ' · checked ' . e(ago(str_replace('T', ' ', substr($fs['checked'], 0, 19)))) : '';
    $state = !$on ? '<span class="muted">Switched off in <a href="' . url('sales-settings') . '">Settings</a></span>' : match ($fs['state']) {
        'ready' => 'Working <small>' . ($fs['release'] !== '' ? 'release ' . e($fs['release']) . ' · ' : '') . $leads($n('foursquare')) . $checked . '</small>',
        'no_token' => 'Waiting for your free token <small>idle until then; nothing is downloaded</small>',
        'untested' => 'Token found <small>the agent reads it for the first time at its next run</small>',
        'refused', 'too_broad', 'error' => '<span class="sa-warn">Not working</span> <small>' . e($fs['note']) . $checked . '</small>',
        default => '<span class="muted">Not reported yet</span> <small>the agent says at its next check, within about 10 minutes</small>',
    };
    $h .= '<tr><td>Foursquare Open Source Places</td><td>' . $state . '</td></tr></tbody></table>';
    if ($on && in_array($fs['state'], ['no_token', 'refused', 'unknown'], true))
        $h .= '<p class="muted small">To connect Foursquare, about five minutes, free, and yours to do because it is your account:</p><ol class="sa-ol muted small"><li>Make a free account at huggingface.co.</li><li>Open huggingface.co/datasets/foursquare/fsq-os-places and press “Agree and access repository”. This shares your username and email with Foursquare.</li><li>In Settings, Access Tokens, create a token of type “Read”.</li><li>In hPanel’s File Manager open <span class="mono">domains/neboolyte.com/sales-agent/.env</span> and add a line: <span class="mono">HF_TOKEN=</span> followed by the token. Keep it out of chat and email.</li><li>The agent reads it at its next morning run, or press “Run now”, and this card then shows the result.</li></ol>';
    return $h . '<p class="muted small">Contains data from Overture Maps Foundation and, once connected, Foursquare Open Source Places (© Foursquare Labs, Inc., Apache 2.0).</p></section>';
}

function sa_setup(): array {
    $c = sa_config(); $seen = setting('sales_agent_seen', ''); $bp = setting('sales_backup_pulled', '');
    $n = fn (string $sql) => (int) qv($sql);
    $items = [
        [$seen !== '' && time() - strtotime($seen . ' UTC') <= 1800, 'The agent is running', 'Get the agent running', 'It checks in every 10 minutes and looks for leads every morning.', 'sales-agent'],
        [$bp !== '' && time() - strtotime($bp . ' UTC') <= 3 * 86400, 'A copy of your leads is kept off the server', 'Keep a copy of your leads off the server', 'Your Mac collects one each morning when it is switched on.', 'sales-agent'],
        [trim((string) $c['footer_identity']) !== 'Arfan, Neboolyte · neboolyte.com · hello@neboolyte.com', 'Your business details are on your emails', 'Put your business details on your emails', 'Add your legal business name or ABN to the line under your emails.', 'sales-settings'],
        [(string) $c['summary_email'] !== '', 'The morning summary comes to your inbox', 'Get the morning summary in your inbox', 'Give the address the agent should send its daily summary to.', 'sales-settings'],
        [(bool) $c['bid_accounts'], 'You have said which job sites you can bid on', 'Say which job sites you can bid on', 'Tick the sites you have an account on, so bids are written only where you can place them.', 'sales-bids'],
        [$n("SELECT COUNT(*) FROM sa_drafts WHERE status = 'sent' AND channel NOT IN ('email','bid')") > 0, 'First message sent by hand', 'Send your first message', 'Open the Send run and send the first WhatsApp or make the first call.', 'sales-run'],
        [$n("SELECT COUNT(*) FROM sa_drafts WHERE status = 'sent' AND channel = 'bid'") > 0, 'First bid placed', 'Place your first bid', 'Place the first bid the agent wrote for a job post.', 'sales-bids'],
        [$n("SELECT COUNT(*) FROM sa_leads WHERE stage IN ('replied','call_booked','won')") > 0, 'First answer from a lead', 'Log your first answer', 'When someone answers, paste it on the lead’s page and the agent drafts your reply.', 'sales-leads'],
    ];
    $fs = sa_foursquare();
    if (!empty($c['foursquare_on']) && $fs['state'] !== 'too_broad')
        $items[] = [$fs['state'] === 'ready', 'The Foursquare business database is connected', 'Connect the free Foursquare business database', 'Optional and free: a second worldwide database with phone numbers. It needs a token from your own account; the steps are on the Agent page.', 'sales-agent'];
    usort($items, fn ($a, $b) => $a[0] <=> $b[0]);      // what is still to do comes first
    return $items;
}

function sa_setup_card(bool $always = false): string {
    $items = sa_setup(); $done = count(array_filter($items, fn ($i) => $i[0])); $all = count($items);
    $hk = 'sales_setup_hidden_' . (int) ($GLOBALS['ME']['id'] ?? 0);
    if (!$always && ($done === $all || setting($hk, '') !== '')) return '';
    $o = '<section class="card sa-setup"><div class="card-head"><h2>Set-up <span class="muted small">' . $done . ' of ' . $all . ' done</span></h2>';
    if (!$always) $o .= '<form method="post" action="' . url('sales') . '">' . csrf_field() . '<input type="hidden" name="setup_hide" value="1"><button class="btn small">Hide</button></form>';
    $o .= '</div><progress class="sa-sr-bar" max="' . $all . '" value="' . $done . '" aria-label="Set-up steps done"></progress><ul>';
    foreach ($items as [$ok, $was, $todo, $note, $route]) $o .= '<li class="' . ($ok ? 'ok' : 'todo') . '"><i aria-hidden="true"></i><div><b>' . e($ok ? $was : $todo) . '</b>' . ($ok ? '' : '<small>' . e($note) . '</small>') . '</div>' . ($ok ? '<span class="muted small">done</span>' : '<a class="btn small" href="' . url($route) . '">Open</a>') . '</li>';
    return $o . '</ul>' . (!$always ? '' : '') . '</section>';
}

function sa_foot(): void { echo '<script src="' . url('assets/sales.js') . '?v=2" defer></script>'; page_foot(); }

function sa_sig(array $l): string {
    $o = '<span class="sa-sig" title="' . e(implode(' · ', array_map(fn ($k, $n) => $n . ': ' . ($l[$k] === null ? 'unknown' : $l[$k] . '/3'), array_keys(SA_DIMS), SA_DIMS))) . '">';
    foreach (array_keys(SA_DIMS) as $k) $o .= $l[$k] === null ? '<i class="u"></i>' : '<i class="s' . (int) $l[$k] . '"></i>';
    return $o . '</span>';
}
function sa_tier(?string $t): string { return '<span class="sa-dot t-' . e($t ?: 'none') . '">' . e(SA_TIERS[$t] ?? 'Unqualified') . '</span>'; }
function sa_src(string $s): string { return str_starts_with($s, 'import:') ? 'research file' : $s; }
function sa_where(array $l): string { return implode(' · ', array_filter([$l['sector'] ?? '', $l['city'] ?? '', $l['country'] ?? ''])); }
function sa_evidence(string $ev): string { return trim($ev, "\"'“” "); }
function sa_wa(?string $p): ?string {
    if (!$p) return null; $d = preg_replace('/\D/', '', $p);
    if (str_starts_with($d, '00')) $d = substr($d, 2);
    if (str_starts_with($d, '0') && in_array(strlen($d), [9, 10], true)) $d = '971' . substr($d, 1);
    return strlen($d) >= 10 ? $d : null;
}
function sa_send_link(array $d): ?array {
    if ($d['channel'] === 'whatsapp' && ($n = sa_wa($d['phone']))) return ['https://wa.me/' . $n . '?text=' . rawurlencode($d['body']), 'Open in WhatsApp'];
    if ($d['channel'] === 'email' && $d['email']) return ['mailto:' . $d['email'] . '?subject=' . rawurlencode((string) $d['subject']) . '&body=' . rawurlencode($d['body']), 'Open in Mail'];
    if (in_array($d['channel'], ['forum_reply', 'tender_form', 'listing', 'bid'], true) && str_starts_with((string) $d['contact_url'], 'http')) return [$d['contact_url'], $d['channel'] === 'bid' ? 'Open the job post' : 'Open the page'];
    if ($d['channel'] === 'phone' && $d['phone']) return ['tel:' . $d['phone'], 'Call ' . $d['phone']];
    return null;
}
/** The lead's timezone: the one stored with the lead when the agent knows the area, else a guess from the country. */
function sa_tz(array $l): ?string {
    $f = json_decode((string) ($l['facts'] ?? ''), true);
    $tz = is_array($f) ? (string) ($f['tz'] ?? '') : '';
    if ($tz === '') $tz = ['UAE' => 'Asia/Dubai', 'United Arab Emirates' => 'Asia/Dubai', 'Australia' => 'Australia/Sydney', 'UK' => 'Europe/London', 'United Kingdom' => 'Europe/London', 'England' => 'Europe/London', 'India' => 'Asia/Kolkata', 'Bangladesh' => 'Asia/Dhaka', 'Saudi Arabia' => 'Asia/Riyadh', 'Qatar' => 'Asia/Qatar'][trim((string) ($l['country'] ?? ''))] ?? '';
    if ($tz === '') return null;
    try { new DateTimeZone($tz); return $tz; } catch (Throwable) { return null; }
}
/** true: a fair hour to reach them now. false: not now. null: we cannot place them. */
function sa_fair(array $l): ?bool {
    $tz = sa_tz($l); if (!$tz) return null;
    $now = new DateTime('now', new DateTimeZone($tz)); $h = (int) $now->format('G');
    return $h >= 9 && $h < 18 && (int) $now->format('N') !== 7;
}
/** Their local time and whether now is a fair hour to message or call. Only for countries we can place. */
function sa_when(array $l): string {
    $tz = sa_tz($l);
    if (!$tz) return '';
    $now = new DateTime('now', new DateTimeZone($tz)); $h = (int) $now->format('G'); $dow = (int) $now->format('N');
    $ok = $h >= 9 && $h < 18 && $dow !== 7;
    return '<p class="sa-when' . ($ok ? '' : ' off') . '">Their time now: <b>' . $now->format('D g:i a') . '</b> · ' . ($ok ? 'a fair time to reach them' : 'outside 9 am to 6 pm or a Sunday: better reached in their working hours') . '</p>';
}
function sa_next(array $l, ?array $d): string {
    if ($d && $d['status'] === 'pending') return $d['kind'] === 'first' ? 'Draft to approve' : 'Follow-up due';
    if ($d && $d['status'] === 'approved') return 'Approved, send it';
    if ($l['stage'] === 'contacted' && $l['next_follow_up']) return 'Follow-up ' . date('j M', strtotime($l['next_follow_up']));
    if ($l['stage'] === 'contacted' && $l['notes']) return 'Contacted elsewhere';
    if ($l['tier'] === 'excluded') return '—';
    if ($l['stage'] === 'new' && !$l['phone'] && !$l['email'] && !str_starts_with((string) $l['contact_url'], 'http')) return 'Needs a contact';
    if ($l['stage'] === 'new') return 'Draft in a later run';
    return SA_STAGES[$l['stage']] ?? $l['stage'];
}

// ---------------- Today ----------------

function app_sales(): void {
    sa_migrate();
    if (is_post() && can_edit()) {
        if (!empty($_POST['setup_hide'])) { setting_set('sales_setup_hidden_' . (int) $GLOBALS['ME']['id'], now()); redirect('sales'); }
        if (!empty($_POST['guide_done'])) { setting_set('sales_guide_seen_' . (int) $GLOBALS['ME']['id'], now()); redirect('sales'); }
        $id = (int) ($_POST['draft_id'] ?? 0); $act = (string) ($_POST['action'] ?? '');
        if ($id && $act === 'use_alt') {
            $d = q1('SELECT body, alt_body FROM sa_drafts WHERE id = ?', [$id]);
            if ($d && $d['alt_body']) { sa_queue('draft', $id, 'save', ['body' => $d['alt_body'], 'alt_body' => $d['body']]); flash('Switched. The other version is kept below in case you want it back.'); }
            redirect('sales', ['d' => $id]);
        }
        if ($id && $act === 'approve') {   // Arfan's rule (25 Dec 2026): approving an email sends it
            $chk = q1('SELECT d.channel, l.email FROM sa_drafts d JOIN sa_leads l ON l.id = d.lead_id WHERE d.id = ?', [$id]);
            if ($chk && $chk['channel'] === 'email' && $chk['email']) $act = 'send_now';
        }
        if ($id && $act === 'send_all') {
            $n = 0; $fail = 0;
            foreach (q("SELECT d.id, d.subject, d.body, l.email FROM sa_drafts d JOIN sa_leads l ON l.id = d.lead_id WHERE d.status = 'approved' AND d.channel = 'email' AND l.email IS NOT NULL")->fetchAll() as $x) {
                [$ok] = sa_send_draft((int) $x['id'], $x['email'], (string) $x['subject'], $x['body'], false);
                if ($ok) { sa_queue('draft', (int) $x['id'], 'sent'); $n++; } else $fail++;
            }
            flash($n . ' email' . ($n === 1 ? '' : 's') . ' sent.' . ($fail ? ' ' . $fail . ' not sent (daily limit or mailbox error).' : ''));
            redirect('sales');
        }
        if ($id && $act === 'send_now') {
            $d = q1('SELECT d.*, l.email FROM sa_drafts d JOIN sa_leads l ON l.id = d.lead_id WHERE d.id = ?', [$id]);
            $body = isset($_POST['body']) ? str_replace("\r\n", "\n", trim((string) $_POST['body'])) : (string) ($d['body'] ?? ''); $subject = trim((string) ($_POST['subject'] ?? ($d['subject'] ?? '')));
            if ($d && $d['channel'] === 'email' && $d['email']) {
                [$ok, $msg] = sa_send_draft($id, $d['email'], $subject, $body, false);
                if ($ok) { sa_queue('draft', $id, 'approve', ['body' => $body, 'subject' => $subject]); sa_queue('draft', $id, 'sent'); flash('Sent to ' . $d['email'] . '. Follow-ups are scheduled.'); }
                else flash('Not sent: ' . $msg . '.');
            }
            redirect('sales', ($nx = (int) ($_POST['next'] ?? 0)) ? ['d' => $nx] : []);
        }
        if ($id && in_array($act, ['approve', 'save', 'skip', 'lost', 'sent', 'unapprove', 'redraft'], true)) {
            $p = [];
            if (isset($_POST['body'])) $p['body'] = str_replace("\r\n", "\n", trim((string) $_POST['body']));
            if (isset($_POST['subject'])) $p['subject'] = trim((string) $_POST['subject']);
            if ($act === 'redraft') $p['instruction'] = mb_substr(trim((string) ($_POST['instruction'] ?? '')), 0, 500);
            sa_queue('draft', $id, $act, $p);
            flash(['approve' => 'Approved. Send it from “Ready to send”.', 'save' => 'Edit saved.', 'skip' => 'Skipped.', 'lost' => 'Lead closed as not a fit.', 'sent' => 'Marked sent. Follow-ups are scheduled.', 'unapprove' => 'Back in the drafts.', 'redraft' => 'Sent back to the agent to rewrite. It comes back within about 10 minutes.'][$act]);
        }
        $next = (int) ($_POST['next'] ?? 0);
        redirect('sales', $next ? ['d' => $next] : []);
    }
    $draftCols = 'd.*, l.business, l.sector, l.city, l.country, l.source, l.source_url, l.phone, l.email, l.contact_url, l.tier, l.score, l.signals, l.fit, l.urgency, l.ability_to_pay, l.untapped, l.facts, l.source_kind';
    $queue = q("SELECT $draftCols FROM sa_drafts d JOIN sa_leads l ON l.id = d.lead_id WHERE d.status IN ('pending','redrafting') ORDER BY d.kind = 'reply' DESC, d.kind != 'first', l.tier = 'hot' DESC, l.score DESC, d.id")->fetchAll();
    $ready = q("SELECT $draftCols FROM sa_drafts d JOIN sa_leads l ON l.id = d.lead_id WHERE d.status = 'approved' ORDER BY d.decided")->fetchAll();
    $talking = q("SELECT id, business, stage, next_follow_up FROM sa_leads WHERE stage IN ('replied','call_booked') ORDER BY updated DESC")->fetchAll();
    $hotNew = q("SELECT l.id, l.business, l.sector, l.city, l.phone, l.email, l.contact_url FROM sa_leads l WHERE l.tier = 'hot' AND l.stage = 'new' AND NOT EXISTS (SELECT 1 FROM sa_drafts d WHERE d.lead_id = l.id) ORDER BY l.score DESC LIMIT 8")->fetchAll();
    $stage = []; foreach (q('SELECT stage, COUNT(*) n FROM sa_leads GROUP BY stage')->fetchAll() as $r) $stage[$r['stage']] = (int) $r['n'];
    $firsts = count(array_filter($queue, fn ($d) => $d['kind'] === 'first')); $answers = count(array_filter($queue, fn ($d) => $d['kind'] === 'reply')); $fups = count($queue) - $firsts - $answers;
    $n = count($queue) + count($ready);

    sa_head('Sales agent', 'sales');
    echo sa_setup_card();
    $gk = 'sales_guide_seen_' . (int) ($GLOBALS['ME']['id'] ?? 0);
    if (isset($_GET['guide']) || setting($gk, '') === '') {
        echo '<section class="card sa-guide"><div class="card-head"><h2>How to use the sales agent</h2><form method="post" action="' . url('sales') . '">' . csrf_field() . '<input type="hidden" name="guide_done" value="1"><button class="btn small">Got it, hide this</button></form></div><ol>';
        echo '<li><b>Every morning the agent finds businesses</b> that fit Neboolyte, studies each one, and writes a message about the one gap it found. You do not start anything.</li>';
        echo '<li><b>First contact is by WhatsApp, call, job-post bid or forum answer.</b> Email is kept for people who have replied or enquired, because the host\'s rules forbid cold email.</li>';
        echo '<li><b>This page is what needs you:</b> WhatsApp messages, call scripts and forms. Read the message, change any words you like, then press Approve. Use the button that appears to open WhatsApp and send it, then press “I sent it”.</li>';
        echo '<li><b>Send run is the fast way,</b> best on your phone: one message at a time, one tap to open WhatsApp or call, then “I sent it”.</li>';
        echo '<li><b>When someone answers,</b> open that lead, paste what they wrote into “They replied?”, and the agent drafts your answer. Email replies are picked up automatically.</li>';
        echo '<li><b>Move the lead along</b> on its page or on Pipeline: Replied, Call booked (the agent writes your call notes), Won or Lost.</li>';
        echo '</ol><p class="muted small">The agent never invents facts: every score and message shows the evidence and the page it came from. Open this guide again any time from the Agent tab.</p></section>';
    }
    echo '<header class="sa-h"><div><p class="crumb">SALES AGENT / TODAY / ' . e(local_time(now(), 'D j M')) . '</p><h1>' . ($n ? 'Today. ' . $n . ' thing' . ($n === 1 ? ' needs' : 's need') . ' you.' : 'Today. Nothing waiting.') . '</h1></div>';
    echo '<div class="stats"><div class="stat"><span>Replies to answer</span><strong>' . $answers . '</strong></div><div class="stat"><span>To approve</span><strong>' . $firsts . '</strong></div><div class="stat"><span>Follow-ups due</span><strong>' . $fups . '</strong></div><div class="stat"><span>Ready to send</span><strong>' . count($ready) . '</strong></div><div class="stat"><span>Replies</span><strong>' . ($stage['replied'] ?? 0) . '</strong></div><div class="stat"><span>Calls booked</span><strong>' . ($stage['call_booked'] ?? 0) . '</strong></div></div></header>';

    $byHand = count(array_filter(array_merge($queue, $ready), fn ($x) => !in_array($x['channel'], ['email', 'tender_form'], true) && $x['status'] !== 'redrafting'));
    if ($byHand) echo '<p class="sa-sr-cta"><a class="btn primary" href="' . url('sales-run') . '">Start the send run</a><span class="muted small">' . $byHand . ' to send by hand, one at a time. Made for your phone.</span></p>';
    if ($ready) {
        $mailReady = count(array_filter($ready, fn ($d) => $d['channel'] === 'email' && $d['email']));
        echo '<section class="sa-send"><h2>Approved. Emails send when you approve; these need your own hand (WhatsApp, calls, forms).</h2>';
        if ($mailReady && can_edit()) echo '<form method="post" action="' . url('sales') . '" class="sa-sendrow">' . csrf_field() . '<input type="hidden" name="draft_id" value="' . (int) $ready[0]['id'] . '"><span class="t"><b>' . $mailReady . ' approved email' . ($mailReady === 1 ? '' : 's') . '</b> <small>not sent yet</small></span><button class="btn lemon" name="action" value="send_all">Send all approved emails</button></form>';
        foreach ($ready as $d) {
            $s = sa_send_link($d);
            echo '<form method="post" action="' . url('sales') . '" class="sa-sendrow">' . csrf_field() . '<input type="hidden" name="draft_id" value="' . (int) $d['id'] . '">';
            echo '<span class="t"><b>' . e($d['business']) . '</b> <small>' . e(SA_KIND[$d['kind']] ?? $d['kind']) . ' · ' . e(SA_CH[$d['channel']] ?? $d['channel']) . '</small></span>';
            if ($s) echo '<a class="btn primary" href="' . e($s[0]) . '" target="_blank" rel="noopener">' . e($s[1]) . '</a>';
            echo '<button type="button" class="btn" data-copy="' . e($d['body']) . '">Copy text</button><button class="btn" name="action" value="sent">I sent it</button><button class="btn link" name="action" value="unapprove">Back to drafts</button></form>';
        }
        echo '</section>';
    }

    if ($queue) {
        $cur = null; $want = (int) ($_GET['d'] ?? 0);
        foreach ($queue as $i => $d) if ((int) $d['id'] === $want) $cur = $i;
        if ($cur === null) $cur = 0;
        $d = $queue[$cur]; $next = $queue[$cur + 1]['id'] ?? ($queue[$cur - 1]['id'] ?? 0);
        echo '<section class="sa-grid"><nav class="sa-queue card" aria-label="Drafts">';
        foreach (['reply' => 'Replies to answer', 'first' => 'First messages', 'f' => 'Follow-ups due'] as $grp => $label) {
            $items = array_filter($queue, fn ($x) => $grp === 'f' ? !in_array($x['kind'], ['first', 'reply'], true) : $x['kind'] === $grp);
            if (!$items) continue;
            echo '<p class="sa-ql">' . e($label) . ' <span>' . count($items) . '</span></p>';
            foreach ($items as $i => $x) echo '<a href="' . url('sales', ['d' => $x['id']]) . '" class="sa-qi' . ($x['status'] === 'redrafting' ? ' busy' : '') . '"' . ($i === $cur ? ' aria-current="true"' : '') . ' data-i="' . $i . '"><b>' . sa_tier($x['tier']) . ' ' . e($x['business']) . '</b><small>' . e(SA_CH[$x['channel']] ?? $x['channel']) . (!in_array($x['kind'], ['first', 'reply'], true) ? ' · ' . e(SA_KIND[$x['kind']]) : '') . ($x['status'] === 'redrafting' ? ' · rewriting' : '') . '</small></a>';
        }
        echo '</nav>';

        $sig = json_decode((string) $d['signals'], true) ?: []; $dims = $sig['dims'] ?? [];
        $src = str_starts_with((string) $d['source_url'], 'http') ? '<a href="' . e($d['source_url']) . '" target="_blank" rel="noopener">source</a>' : 're-check the listing before sending';
        echo '<form method="post" action="' . url('sales') . '" class="card sa-focus" id="sa-focus">' . csrf_field() . '<input type="hidden" name="draft_id" value="' . (int) $d['id'] . '"><input type="hidden" name="next" value="' . (int) $next . '">';
        echo '<p class="crumb">' . e(strtoupper(SA_KIND[$d['kind']] ?? $d['kind'])) . ' · ' . ($cur + 1) . ' OF ' . count($queue) . '</p>';
        echo '<div class="sa-fh"><div><h2>' . e($d['business']) . '</h2><p class="muted small">' . implode(' · ', array_filter([e(sa_where($d)), ($d['source_kind'] ?? '') === 'inbound' ? 'wrote to us through the website' : 'found via ' . e(sa_src($d['source'])), $src])) . '</p></div><a class="btn" href="' . url('sales-lead', ['id' => $d['lead_id']]) . '">Lead details</a></div>';
        echo sa_when($d);
        if ($d['kind'] === 'first') {
            echo '<div class="sa-ev">';
            foreach (SA_DIMS as $k => $name) { $v = $dims[$k] ?? []; echo ($v['score'] ?? null) === null ? '<span class="u"><b>' . e($name) . '</b> unknown</span>' : '<span><b>' . e($name) . ' ' . (int) $v['score'] . '/3</b> “' . e(sa_evidence((string) ($v['evidence'] ?? ''))) . '”</span>'; }
            echo '</div>';
        }
        if ($d['kind'] === 'reply') echo sa_theirs((int) $d['lead_id']);
        $busy = $d['status'] === 'redrafting';
        if ($d['channel'] === 'whatsapp') echo '<div class="sa-stage wa"><span class="cap">WhatsApp · to ' . e($d['phone']) . '</span><div class="sa-bubble"><textarea name="body" data-grow aria-label="Message"' . ($busy ? ' readonly' : '') . '>' . e($d['body']) . '</textarea><span class="tick">preview</span></div></div>';
        elseif ($d['channel'] === 'email') echo '<div class="sa-stage mail"><span class="cap">Email · from hello@neboolyte.com</span><div class="sa-mail"><p><span>To</span>' . e($d['email']) . '</p><p><span>Subject</span><input name="subject" value="' . e($d['subject']) . '"></p><textarea name="body" data-grow aria-label="Message"' . ($busy ? ' readonly' : '') . '>' . e($d['body']) . '</textarea></div></div>';
        else echo '<div class="sa-stage plain"><span class="cap">' . e(SA_CH[$d['channel']] ?? $d['channel']) . '</span><textarea name="body" data-grow aria-label="Message"' . ($busy ? ' readonly' : '') . '>' . e($d['body']) . '</textarea></div>';
        if (!empty($d['alt_body']) && !$busy) echo '<details class="sa-redraft sa-alt"><summary>Other language version (Arabic or English)</summary><p dir="auto" class="sa-altbody">' . nl2br(e($d['alt_body'])) . '</p><div class="sa-row"><button class="btn" name="action" value="use_alt">Use this version</button><span class="muted small">Written by the agent. Have an Arabic speaker read it before you send it the first few times.</span></div></details>';
        echo '<p class="muted small">' . (!empty($d['angle']) && $d['kind'] === 'first' ? '<span class="badge">' . e(SA_ANGLES[$d['angle']] ?? $d['angle']) . '</span> ' : '') . ($d['kind'] === 'reply' ? '' : 'Built from: ') . e($d['why']) . '</p>';
        if ($d['guard_notes']) echo '<p class="sa-guard">Fact guard removed: ' . e($d['guard_notes']) . '</p>';
        if ($busy) echo '<p class="sa-guard ok">The agent is rewriting this one. It comes back here within about 10 minutes.</p>';
        elseif (can_edit()) {
            echo '<div class="sa-acts">' . ($d['channel'] === 'email' && $d['email'] ? '<button class="btn lemon" name="action" value="send_now" data-key="a">Approve and send <kbd>A</kbd></button>' : '<button class="btn lemon" name="action" value="approve" data-key="a">Approve <kbd>A</kbd></button>') . '<button class="btn" name="action" value="save">Save edit</button><button class="btn" name="action" value="skip" data-key="s">Skip <kbd>S</kbd></button><button class="btn link" name="action" value="lost" data-confirm="Close this lead as not a fit? Its drafts are skipped.">Not a fit</button><span class="muted small sa-keys">J / K to move</span></div>';
            echo '<details class="sa-redraft"><summary>Ask the agent to rewrite it</summary><div class="sa-row"><input name="instruction" maxlength="500" placeholder="For example: shorter, and mention they close midday"><button class="btn" name="action" value="redraft">Rewrite</button></div><p class="muted small">Costs about US$0.02. The fact guard checks the new version too.</p></details>';
        }
        echo '</form></section>';
    } else {
        echo '<section class="card sa-clear"><h2>All drafts handled.</h2><p class="muted">New ones arrive with the next daily run, or press Run now on the Agent tab.</p></section>';
    }

    echo '<section class="grid2"><article class="card"><div class="card-head"><h2>Hot leads waiting for a draft</h2><span class="muted small">' . count($hotNew) . '</span></div>';
    if (!$hotNew) echo '<p class="muted small">None. Every hot lead has a draft or is contacted.</p>';
    foreach ($hotNew as $l) echo '<a class="sa-li" href="' . url('sales-lead', ['id' => $l['id']]) . '"><b>' . e($l['business']) . '</b><small>' . e(implode(' · ', array_filter([$l['sector'], $l['city']]))) . '</small><span>' . ((!$l['phone'] && !$l['email'] && !str_starts_with((string) $l['contact_url'], 'http')) ? 'Needs a contact' : 'Draft in a later run') . '</span></a>';
    echo '</article><article class="card"><div class="card-head"><h2>Conversations</h2><span class="muted small">' . count($talking) . '</span></div>';
    if (!$talking) echo '<p class="muted small">No replies yet. When someone answers, open the lead and set it to Replied.</p>';
    foreach ($talking as $l) echo '<a class="sa-li" href="' . url('sales-lead', ['id' => $l['id']]) . '"><b>' . e($l['business']) . '</b><span>' . e(SA_STAGES[$l['stage']]) . '</span></a>';
    echo '</article></section>';
    sa_foot();
}

// ---------------- Send run: one hand-sent message at a time, built for a phone ----------------

const SA_RUN_GROUPS = ['whatsapp' => 'WhatsApp', 'phone' => 'Calls', 'bid' => 'Job posts', 'other' => 'Other'];

function sa_run_group(string $ch): string { return $ch !== 'other' && isset(SA_RUN_GROUPS[$ch]) ? $ch : 'other'; }
/** Drafts set aside until a later day: [draft id => the first local day they come back]. */
function sa_run_later(): array {
    $m = json_decode(setting('sales_run_later', '{}'), true); $today = local_time(now(), 'Y-m-d');
    return array_filter(is_array($m) ? $m : [], fn ($d) => is_string($d) && $d > $today);
}
function sa_sent_by_hand_today(): int {
    $from = (new DateTime('today', new DateTimeZone('Australia/Adelaide')))->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
    return (int) qv("SELECT COUNT(*) FROM sa_drafts WHERE status = 'sent' AND channel != 'email' AND decided >= ?", [$from]);
}

function app_sales_run(): void {
    sa_migrate();
    $ch = (string) ($_GET['ch'] ?? ''); if (!isset(SA_RUN_GROUPS[$ch])) $ch = '';
    $back = $ch ? ['ch' => $ch] : [];
    if (is_post() && can_edit()) {
        $id = (int) ($_POST['draft_id'] ?? 0); $act = (string) ($_POST['action'] ?? '');
        $d = $id ? q1('SELECT d.*, l.business FROM sa_drafts d JOIN sa_leads l ON l.id = d.lead_id WHERE d.id = ?', [$id]) : null;
        if ($d && in_array($d['status'], ['pending', 'approved'], true) && $d['channel'] !== 'email') {
            $body = isset($_POST['body']) ? str_replace("\r\n", "\n", trim((string) $_POST['body'])) : '';
            if ($body === '') $body = (string) $d['body'];
            $edited = $body !== (string) $d['body'];
            if ($act === 'use_alt' && $d['alt_body']) { sa_queue('draft', $id, 'save', ['body' => $d['alt_body'], 'alt_body' => $d['body']]); redirect('sales-run', $back + ['d' => $id]); }
            if ($act === 'sent') {
                if ($d['status'] === 'pending') sa_queue('draft', $id, 'approve', ['body' => $body]);
                elseif ($edited) sa_queue('draft', $id, 'save', ['body' => $body]);
                $quote = $d['channel'] === 'bid' ? mb_substr(trim((string) preg_replace('/\s+/', ' ', (string) ($_POST['quote'] ?? ''))), 0, 80) : '';
                sa_queue('draft', $id, 'sent', $quote !== '' ? ['quote' => $quote] : []);
                $heard = mb_substr(trim((string) ($_POST['heard'] ?? '')), 0, 2000);
                if ($heard !== '') { sa_queue('reply', (int) $d['lead_id'], 'received', ['text' => 'On a call they said: ' . $heard]); flash('Logged. The agent writes your next step from what they said; it appears on Today within about 10 minutes.'); }
                elseif ($d['channel'] === 'bid') flash($d['kind'] === 'reply' ? 'Answer marked sent.' : 'Bid recorded. It now waits for an answer under Bids.');
                else flash($d['channel'] === 'phone' ? 'Call logged for ' . $d['business'] . '. Follow-ups are scheduled.' : 'Marked sent to ' . $d['business'] . '. Follow-ups are scheduled.');
            } elseif ($act === 'later' || $act === 'no_answer') {
                if ($edited) sa_queue('draft', $id, 'save', ['body' => $body]);
                $m = sa_run_later(); $m[$id] = date('Y-m-d', strtotime(local_time(now(), 'Y-m-d') . ' +1 day'));
                setting_set('sales_run_later', (string) json_encode($m));
                if ($act === 'no_answer') sa_queue('attempt', (int) $d['lead_id'], 'no_answer', ['what' => 'call, no answer']);
                flash($act === 'no_answer' ? 'No answer noted on the lead. It comes back tomorrow.' : 'Set aside. It comes back tomorrow.');
            } elseif ($act === 'lost') { sa_queue('draft', $id, 'lost'); flash('Lead closed as not a fit.'); }
            elseif ($act === 'closed' && $d['channel'] === 'bid') {
                sa_queue('draft', $id, 'lost'); sa_queue('stage', (int) $d['lead_id'], 'set', ['stage' => 'lost', 'note' => 'job post closed before a bid was placed']);
                flash('Noted: the job post was already closed.');
            }
        }
        redirect('sales-run', $back);
    }

    $cols = 'd.*, l.business, l.sector, l.city, l.country, l.source_url, l.phone, l.email, l.contact_url, l.tier, l.score, l.facts, l.first_seen';
    $all = q("SELECT $cols FROM sa_drafts d JOIN sa_leads l ON l.id = d.lead_id WHERE d.status IN ('pending','approved') AND d.channel NOT IN ('email','tender_form') ORDER BY d.status = 'approved' DESC, l.tier = 'hot' DESC, l.score DESC, d.id")->fetchAll();
    $later = sa_run_later(); $rows = []; $counts = array_fill_keys(array_keys(SA_RUN_GROUPS), 0); $aside = 0;
    foreach ($all as $i => $r) {
        if ($r['channel'] === 'bid' && sa_bid_blocked($r['source_url'])) continue;      // no account there yet: listed under Bids
        if (isset($later[(int) $r['id']])) { $aside++; continue; }
        $g = sa_run_group((string) $r['channel']); $counts[$g]++;
        if ($ch && $g !== $ch) continue;
        $fair = sa_fair($r);
        // answers first, then follow-ups that are due, then first messages; inside each, people it is a fair hour to reach now
        $r['_rank'] = [$r['kind'] === 'reply' ? 0 : (in_array($r['kind'], ['day3', 'day7'], true) ? 1 : 2), $fair === true ? 0 : ($fair === null ? 1 : 2), $i];
        $r['_fair'] = $fair; $r['_g'] = $g; $rows[] = $r;
    }
    usort($rows, fn ($a, $b) => $a['_rank'] <=> $b['_rank']);
    $total = array_sum($counts); $left = count($rows);
    $target = max(1, (int) (sa_config()['run_target'] ?? 10)); $done = sa_sent_by_hand_today();

    sa_head('Send run · Sales agent', 'sales-run');
    echo '<div class="sa-sr"><header class="sa-sr-h"><p class="crumb">SALES AGENT / SEND RUN / ' . e(strtoupper(local_time(now(), 'D j M'))) . '</p><h1>' . ($left ? 'Send run. ' . $left . ' to go.' : 'Send run. Nothing left.') . '</h1>';
    echo '<progress class="sa-sr-bar" max="' . $target . '" value="' . min($done, $target) . '" aria-label="Sent by hand today"></progress>';
    echo '<p class="sa-meta">' . $done . ' of ' . $target . ' sent by hand today' . ($done >= $target ? ' · target reached' : '') . ($aside ? ' · ' . $aside . ' set aside until tomorrow' : '') . '</p></header>';
    if ($total) {
        echo '<nav class="sa-sr-chips" aria-label="Which kind"><a href="' . url('sales-run') . '"' . ($ch === '' ? ' aria-current="true"' : '') . '>All <b>' . $total . '</b></a>';
        foreach (SA_RUN_GROUPS as $k => $label) if ($counts[$k]) echo '<a href="' . url('sales-run', ['ch' => $k]) . '"' . ($ch === $k ? ' aria-current="true"' : '') . '>' . e($label) . ' <b>' . $counts[$k] . '</b></a>';
        echo '</nav>';
    }
    if (!$rows) {
        echo '<section class="card sa-clear"><h2>' . ($aside ? 'Done for today.' : 'Nothing to send by hand.') . '</h2><p class="muted">' . ($aside ? $aside . ' set aside come back tomorrow. ' : '') . 'The agent writes new messages every morning; approve or edit them on <a href="' . url('sales') . '">Today</a>.</p></section></div>';
        sa_foot(); return;
    }
    $cur = 0; $want = (int) ($_GET['d'] ?? 0); foreach ($rows as $i => $r) if ((int) $r['id'] === $want) $cur = $i;
    $d = $rows[$cur]; $g = $d['_g']; $wa = $g === 'whatsapp' ? sa_wa($d['phone']) : null;
    $link = str_starts_with((string) $d['contact_url'], 'http') ? (string) $d['contact_url'] : (str_starts_with((string) $d['source_url'], 'http') ? (string) $d['source_url'] : '');
    $tel = preg_replace('/[^\d+]/', '', (string) $d['phone']);

    echo '<form method="post" action="' . url('sales-run', $back) . '" class="card sa-sr-card" id="sa-sr">' . csrf_field() . '<input type="hidden" name="draft_id" value="' . (int) $d['id'] . '">';
    echo '<p class="crumb">' . e(strtoupper((SA_KIND[$d['kind']] ?? $d['kind']) . ' · ' . SA_RUN_GROUPS[$g])) . ' · ' . ($cur + 1) . ' OF ' . $left . '</p>';
    echo '<div class="sa-fh"><div><h2>' . e($d['business']) . '</h2><p class="muted small">' . e(sa_where($d)) . '</p></div><a class="btn small" href="' . url('sales-lead', ['id' => $d['lead_id']]) . '">Details</a></div>';
    echo sa_when($d);
    if ($g === 'bid' && $d['kind'] === 'first') echo '<p class="sa-note">Found ' . e(sa_days_word(sa_days_since($d['first_seen']))) . ' on ' . e(sa_bid_site($d['source_url'])[1]) . ' · ' . e(sa_bid_left($d['first_seen'])) . '. Job posts close fast, so place it today or mark it closed.</p>';
    if ($d['kind'] === 'reply') echo sa_theirs((int) $d['lead_id']);
    if ($g === 'phone' && $d['phone']) echo '<p class="sa-sr-num mono">' . e($d['phone']) . '</p>';
    $cap = ['whatsapp' => 'WhatsApp · to ' . $d['phone'], 'phone' => 'Your call script', 'bid' => $d['kind'] === 'reply' ? 'Your answer, for the job site chat' : 'Your bid', 'other' => SA_CH[$d['channel']] ?? 'Message'][$g];
    if ($g === 'whatsapp') echo '<div class="sa-stage wa"><span class="cap">' . e($cap) . '</span><div class="sa-bubble"><textarea name="body" data-grow aria-label="Message">' . e($d['body']) . '</textarea><span class="tick">preview</span></div></div>';
    else echo '<div class="sa-stage plain"><span class="cap">' . e($cap) . '</span><textarea name="body" data-grow aria-label="Message">' . e($d['body']) . '</textarea></div>';
    if (!empty($d['alt_body']) && can_edit()) echo '<details class="sa-redraft sa-alt"><summary>Other language version (Arabic or English)</summary><p dir="auto" class="sa-altbody">' . nl2br(e($d['alt_body'])) . '</p><div class="sa-row"><button class="btn" name="action" value="use_alt">Use this version</button><span class="muted small">Written by the agent. Have an Arabic speaker read it the first few times.</span></div></details>';
    if ($d['why']) echo '<p class="muted small">Built from: ' . e($d['why']) . '</p>';
    if (can_edit()) {
        echo '<div class="sa-sr-acts">';
        if ($g === 'whatsapp' && $wa) echo '<a class="btn lemon sa-sr-go" data-go="wa" data-base="https://wa.me/' . e($wa) . '" href="https://wa.me/' . e($wa) . '?text=' . rawurlencode((string) $d['body']) . '" target="_blank" rel="noopener">Open WhatsApp</a>';
        elseif ($g === 'phone' && $tel !== '') echo '<a class="btn lemon sa-sr-go" data-go="tel" href="tel:' . e($tel) . '">Call ' . e($d['phone']) . '</a>';
        elseif ($link !== '') echo '<a class="btn lemon sa-sr-go" data-go="copy" href="' . e($link) . '" target="_blank" rel="noopener">' . ($g === 'bid' ? ($d['kind'] === 'reply' ? 'Copy your answer and open the job post' : 'Copy the bid and open the job post') : 'Copy the message and open the page') . '</a>';
        else echo '<button type="button" class="btn lemon sa-sr-go" data-go="copy">Copy the message</button><p class="sa-note warn">No number or link is on record for this lead. Add one under Details.</p>';
        if ($g === 'phone') echo '<label class="field sa-sr-heard"><span>What did they say? Optional: the agent writes your next step from it.</span><textarea name="heard" rows="2" maxlength="2000"></textarea></label>';
        $firstBid = $g === 'bid' && $d['kind'] === 'first';
        if ($firstBid) echo '<label class="field sa-sr-heard"><span>What did you quote? Optional, for your own record.</span><input name="quote" maxlength="80" autocomplete="off"></label>';
        echo '<div class="sa-sr-out"><button class="btn primary sa-sr-done" name="action" value="sent">' . ($g === 'phone' ? 'Spoke to them' : ($firstBid ? 'I placed the bid' : 'I sent it')) . '</button>';
        if ($g === 'phone') echo '<button class="btn" name="action" value="no_answer">No answer</button>';
        if ($firstBid) echo '<button class="btn" name="action" value="closed">Post is closed</button>';
        echo '<button class="btn" name="action" value="later">Later</button><button class="btn link" name="action" value="lost" data-confirm="Close this lead as not a fit? Its drafts are skipped.">Not a fit</button></div></div>';
    }
    echo '</form>';
    if ($left > 1) {
        echo '<section class="card"><div class="card-head"><h2>Up next</h2><span class="muted small">' . ($left - 1) . '</span></div>';
        foreach (array_slice(array_merge(array_slice($rows, $cur + 1), array_slice($rows, 0, $cur)), 0, 6) as $x) echo '<a class="sa-li" href="' . url('sales-run', $back + ['d' => $x['id']]) . '"><b>' . e($x['business']) . '</b><small>' . e(SA_RUN_GROUPS[$x['_g']]) . ($x['city'] ? ' · ' . e($x['city']) : '') . '</small><span>' . ($x['_fair'] === true ? 'fair time now' : ($x['_fair'] === false ? 'outside their hours' : '')) . '</span></a>';
        echo '</section>';
    }
    echo '</div>';
    sa_foot();
}

// ---------------- Bids ----------------

/** Job-post bids from finding the post to the outcome. Every number is counted from stored leads and drafts. */
function app_sales_bids(): void {
    sa_migrate();
    if (is_post() && can_edit()) {
        $what = (string) ($_POST['what'] ?? '');
        if ($what === 'accounts') {
            $c = sa_config(); $acct = [];
            foreach (array_keys(SA_BID_SITES) as $k) { $v = (string) ($_POST['acct'][$k] ?? ''); if ($v === 'yes' || $v === 'no') $acct[$k] = $v; }
            $c['bid_accounts'] = $acct;
            $days = (int) ($_POST['stale_days'] ?? 0); if ($days >= 2 && $days <= 30) $c['bid_stale_days'] = $days;
            setting_set('sales_config', json_encode($c, JSON_UNESCAPED_UNICODE));
            audit('sales_bid_accounts', '', (string) json_encode($acct));
            flash('Saved. The agent goes by it from its next check, within about 10 minutes.');
        } else {
            $id = (int) ($_POST['lead_id'] ?? 0);
            $l = $id ? q1("SELECT id, stage FROM sa_leads WHERE id = ? AND source_kind = 'request'", [$id]) : null;
            if ($l && $what === 'answered') {
                $text = mb_substr(trim((string) ($_POST['text'] ?? '')), 0, 2000);
                if ($text !== '') { sa_queue('reply', $id, 'received', ['text' => 'On the job site: ' . $text]); flash('Logged. The agent drafts your answer; it appears on Today within about 10 minutes.'); }
                else { sa_queue('stage', $id, 'set', ['stage' => 'replied']); flash('Marked as answered. Paste what they wrote next time and the agent drafts your reply.'); }
            } elseif ($l && $what === 'won') {
                sa_queue('stage', $id, 'set', ['stage' => 'won', 'note' => 'won from a job-post bid', 'value' => is_numeric($_POST['value'] ?? null) ? (float) $_POST['value'] : null]);
                flash('Marked as won.');
            } elseif ($l && $what === 'lost') {
                sa_queue('stage', $id, 'set', ['stage' => 'lost', 'note' => 'bid not chosen']); flash('Closed: bid not chosen.');
            }
        }
        redirect('sales-bids');
    }

    $rows = q("SELECT l.id, l.business, l.source_url, l.contact_url, l.facts, l.stage, l.tier, l.first_seen, l.close_reason, l.deal_value,
                 (SELECT MAX(d.decided) FROM sa_drafts d WHERE d.lead_id = l.id AND d.channel = 'bid' AND d.kind = 'first' AND d.status = 'sent') placed_at,
                 (SELECT MIN(d.id) FROM sa_drafts d WHERE d.lead_id = l.id AND d.channel = 'bid' AND d.kind = 'first' AND d.status IN ('pending','approved')) draft_id
               FROM sa_leads l WHERE l.source_kind = 'request' ORDER BY l.first_seen DESC, l.id DESC")->fetchAll();
    $cfg = sa_config(); $acct = (array) $cfg['bid_accounts'];
    $place = $noacct = $undrafted = $waiting = $answered = [];
    $per = []; foreach (SA_BID_SITES as $k => [$name]) $per[$k] = ['name' => $name, 'found' => 0, 'placed' => 0, 'answered' => 0, 'won' => 0, 'missed' => 0];
    foreach ($rows as $r) {
        [$k, $name] = sa_bid_site($r['source_url']); $r['_site'] = $name; $r['_f'] = json_decode((string) $r['facts'], true) ?: [];
        $per[$k] ??= ['name' => $name, 'found' => 0, 'placed' => 0, 'answered' => 0, 'won' => 0, 'missed' => 0];
        $per[$k]['found']++;
        if ($r['placed_at']) {
            $per[$k]['placed']++;
            if (in_array($r['stage'], ['replied', 'call_booked', 'won'], true)) $per[$k]['answered']++;
            if ($r['stage'] === 'won') $per[$k]['won']++;
        } elseif ($r['stage'] === 'lost' && str_starts_with((string) $r['close_reason'], 'job post')) $per[$k]['missed']++;
        if ($r['stage'] === 'new') { if (($acct[$k] ?? '') === 'no') $noacct[] = $r; elseif ($r['draft_id']) $place[] = $r; elseif (in_array($r['tier'], ['hot', 'maybe'], true)) $undrafted[] = $r; }
        elseif ($r['stage'] === 'contacted' && $r['placed_at']) $waiting[] = $r;
        elseif (in_array($r['stage'], ['replied', 'call_booked'], true)) $answered[] = $r;
    }
    usort($place, fn ($a, $b) => strcmp((string) $a['first_seen'], (string) $b['first_seen']));      // the post closest to expiring first
    $won = array_sum(array_column($per, 'won')); $n = count($place);
    $need = fn (array $r) => mb_strimwidth((string) ($r['_f']['need'] ?? ''), 0, 120, '…');

    sa_head('Bids · Sales agent', 'sales-bids');
    echo '<div class="sa-bids"><header class="sa-h"><div><p class="crumb">SALES AGENT / BIDS</p><h1>' . ($n ? 'Bids. ' . $n . ' to place.' : 'Bids. Nothing to place.') . '</h1></div><div class="stats">';
    foreach (['To place' => $n, 'Waiting' => count($waiting), 'Answered' => count($answered), 'Won' => $won] as $label => $v) echo '<div class="stat"><span>' . $label . '</span><strong>' . $v . '</strong></div>';
    echo '</div></header>';
    if (!$rows) {
        echo '<section class="card sa-clear"><h2>No job posts found yet.</h2><p class="muted">The agent looks on Freelancer, Upwork, PeoplePerHour and Airtasker every morning for owners who posted a paid job for their own business. Each one it finds gets a bid written for you, and shows up here.</p></section>';
    }
    if ($rows && !$acct) echo '<p class="sa-note">Tell the agent which job sites you have an account on, under “Your accounts” below. It then writes bids only where you can place them.</p>';

    if ($rows) {
        echo '<section class="card"><div class="card-head"><h2>To place</h2>' . ($n && can_edit() ? '<a class="btn lemon small" href="' . url('sales-run', ['ch' => 'bid']) . '">Place the next bid</a>' : '<span class="muted small">' . $n . '</span>') . '</div>';
        if (!$n) echo '<p class="muted">' . ($undrafted ? count($undrafted) . ' job post' . (count($undrafted) === 1 ? ' waits' : 's wait') . ' for a bid to be written at the agent’s next run.' : 'No bid is waiting. New job posts are looked for every morning.') . '</p>';
        foreach ($place as $r) echo '<a class="sa-li" href="' . url('sales-run', ['ch' => 'bid', 'd' => $r['draft_id']]) . '"><b>' . e($r['business']) . '</b><small>' . e($r['_site']) . ($need($r) !== '' ? ' · ' . e($need($r)) : '') . '</small><span>found ' . e(sa_days_word(sa_days_since($r['first_seen']))) . ' · ' . e(sa_bid_left($r['first_seen'])) . '</span></a>';
        if ($n && $undrafted) echo '<p class="muted small">' . count($undrafted) . ' more wait for a bid to be written at the agent’s next run.</p>';
        if ($noacct) {
            $sites = implode(', ', array_unique(array_column($noacct, '_site')));
            echo '<p class="sa-note warn">' . count($noacct) . ' job post' . (count($noacct) === 1 ? '' : 's') . ' on ' . e($sites) . ' cannot be bid on: you said you have no account there. ' . (count($noacct) === 1 ? 'It closes' : 'They close') . ' as expired after ' . (int) $cfg['bid_stale_days'] . ' days.</p>';
        }
        echo '</section>';

        echo '<section class="card"><div class="card-head"><h2>Waiting for an answer</h2><span class="muted small">' . count($waiting) . '</span></div>';
        if (!$waiting) echo '<p class="muted">No bid is waiting for an answer.</p>';
        foreach ($waiting as $r) {
            $link = str_starts_with((string) $r['contact_url'], 'http') ? $r['contact_url'] : $r['source_url'];
            echo '<details class="sa-bid"><summary><b>' . e($r['business']) . '</b><small>' . e($r['_site']) . (!empty($r['_f']['bid_quoted']) ? ' · quoted ' . e($r['_f']['bid_quoted']) : '') . '</small><span>placed ' . e(sa_days_word(sa_days_since($r['placed_at']))) . '</span></summary><div class="in">';
            echo '<p class="sa-row"><a class="btn small" href="' . e($link) . '" target="_blank" rel="noopener">Open the job post</a><a class="btn small" href="' . url('sales-lead', ['id' => $r['id']]) . '">Details</a></p>';
            if (can_edit()) {
                echo '<form method="post" action="' . url('sales-bids') . '">' . csrf_field() . '<input type="hidden" name="lead_id" value="' . (int) $r['id'] . '"><label class="field"><span>They answered? Paste what they wrote and the agent drafts your reply.</span><textarea name="text" rows="2" maxlength="2000"></textarea></label><button class="btn primary small" name="what" value="answered">They answered</button></form>';
                echo '<form method="post" action="' . url('sales-bids') . '" class="sa-row">' . csrf_field() . '<input type="hidden" name="lead_id" value="' . (int) $r['id'] . '"><label class="field"><span>Won it? Value, optional</span><input name="value" inputmode="decimal" maxlength="12"></label><button class="btn small" name="what" value="won">Won</button><button class="btn small" name="what" value="lost" data-confirm="Close this bid as not chosen?">Not chosen</button></form>';
            }
            echo '</div></details>';
        }
        if ($waiting) echo '<p class="muted small">A bid that gets no answer for a month is closed by the agent.</p>';
        echo '</section>';

        if ($answered) {
            echo '<section class="card"><div class="card-head"><h2>In conversation</h2><span class="muted small">' . count($answered) . '</span></div>';
            foreach ($answered as $r) echo '<a class="sa-li" href="' . url('sales-lead', ['id' => $r['id']]) . '"><b>' . e($r['business']) . '</b><small>' . e($r['_site']) . '</small><span>' . e(SA_STAGES[$r['stage']] ?? $r['stage']) . '</span></a>';
            echo '</section>';
        }
    }

    echo '<section class="card"><div class="card-head"><h2>Your accounts</h2><span class="muted small">where you can place a bid</span></div>';
    echo '<form method="post" action="' . url('sales-bids') . '">' . csrf_field() . '<input type="hidden" name="what" value="accounts">';
    foreach (SA_BID_SITES as $k => [$name, $dom]) {
        $v = (string) ($acct[$k] ?? ''); $open = 0; foreach ($rows as $r) if ($r['stage'] === 'new' && sa_bid_site($r['source_url'])[0] === $k) $open++;
        echo '<div class="sa-acct"><div><a href="https://www.' . e($dom) . '/" target="_blank" rel="noopener">' . e($name) . '</a> <small class="muted">' . ($open ? $open . ' open job post' . ($open === 1 ? '' : 's') . ' found' : 'no open job posts found') . '</small></div><div class="pick">';
        foreach (['yes' => 'I have an account', 'no' => 'Not yet'] as $val => $label) echo '<label><input type="radio" name="acct[' . e($k) . ']" value="' . $val . '"' . ($v === $val ? ' checked' : '') . (can_edit() ? '' : ' disabled') . '> ' . $label . '</label>';
        echo '</div></div>';
    }
    echo '<div class="sa-acct"><label for="sa-stale">Close a job post nobody bid on after</label><div class="pick"><input id="sa-stale" type="number" name="stale_days" min="2" max="30" value="' . (int) $cfg['bid_stale_days'] . '"' . (can_edit() ? '' : ' disabled') . '> days</div></div>';
    echo '<p class="muted small">Opening an account and placing a bid are yours to do on the site. The agent only finds the post and writes the bid; where you have no account it writes nothing, so no credit is spent on bids you cannot place.</p>';
    if (can_edit()) echo '<button class="btn primary small">Save</button>';
    echo '</form></section>';

    if ($rows) {
        echo '<section class="card"><div class="card-head"><h2>Results by site</h2><span class="muted small">counted from your leads</span></div><div class="tbl-x"><table class="tbl dense"><thead><tr><th>Site</th><th class="num">Found</th><th class="num">Bids placed</th><th class="num">Answered</th><th class="num">Won</th><th class="num">Closed before a bid</th></tr></thead><tbody>';
        $tot = ['found' => 0, 'placed' => 0, 'answered' => 0, 'won' => 0, 'missed' => 0];
        foreach ($per as $x) {
            echo '<tr><td>' . e($x['name']) . '</td>';
            foreach (array_keys($tot) as $c) { $tot[$c] += $x[$c]; echo '<td class="num">' . ($x['found'] ? $x[$c] : '—') . '</td>'; }
            echo '</tr>';
        }
        echo '<tr><td><b>All sites</b></td>'; foreach ($tot as $v) echo '<td class="num"><b>' . $v . '</b></td>'; echo '</tr></tbody></table></div></section>';
    }
    echo '</div>';
    sa_foot();
}

// ---------------- Leads ----------------

function app_sales_leads(): void {
    sa_migrate();
    if (is_post() && can_edit()) {
        $ids = array_slice(array_values(array_unique(array_filter(array_map('intval', (array) ($_POST['ids'] ?? []))))), 0, 200);
        $do = (string) ($_POST['bulk'] ?? '');
        if ($ids && in_array($do, ['next', 'lost', 'suppress'], true)) {
            foreach ($ids as $lid) {
                if ($do === 'next') sa_queue('prioritise', $lid, 'next');
                elseif ($do === 'lost') sa_queue('stage', $lid, 'set', ['stage' => 'lost', 'note' => 'closed in bulk']);
                else sa_queue('suppress', $lid, 'add', ['reason' => 'marked in bulk']);
            }
            flash(count($ids) . ' lead' . (count($ids) === 1 ? '' : 's') . ' ' . ['next' => 'moved to the front: the agent writes to them in its next run', 'lost' => 'closed as not a fit', 'suppress' => 'added to the do-not-contact list'][$do] . '.');
        } elseif ($do !== '') flash('Tick at least one lead first.');
        redirect('sales-leads', array_filter(['tier' => $_GET['tier'] ?? null, 'q' => $_GET['q'] ?? null]));
    }
    $tier = (string) ($_GET['tier'] ?? 'all'); $qs = trim((string) ($_GET['q'] ?? '')); $srcF = (string) ($_GET['src'] ?? 'all'); $stageF = (string) ($_GET['stage'] ?? 'all');
    $all = q('SELECT * FROM sa_leads ORDER BY COALESCE(score, -1) DESC, id DESC')->fetchAll();
    $drafts = []; foreach (q("SELECT lead_id, status, kind FROM sa_drafts WHERE status IN ('pending','approved') ORDER BY id")->fetchAll() as $d) $drafts[(int) $d['lead_id']] ??= $d;
    $counts = ['all' => count($all)]; foreach ($all as $l) { $k = $l['tier'] ?: 'none'; $counts[$k] = ($counts[$k] ?? 0) + 1; }
    $sources = array_values(array_unique(array_map(fn ($l) => sa_src($l['source']), $all))); sort($sources);
    $rows = array_filter($all, fn ($l) => ($tier === 'all' || $l['tier'] === $tier) && ($srcF === 'all' || sa_src($l['source']) === $srcF) && ($stageF === 'all' || $l['stage'] === $stageF)
        && ($qs === '' || stripos(implode(' ', [$l['business'], $l['sector'], $l['city'], $l['country'], $l['phone'], $l['email']]), $qs) !== false));
    $today = local_time(now(), 'Y-m-d');
    $found = count(array_filter($all, fn ($l) => substr($l['first_seen'], 0, 10) === $today));

    sa_head('Leads · Sales agent', 'sales-leads');
    echo '<header class="sa-h"><div><p class="crumb">SALES AGENT / LEADS</p><h1>Leads <span class="chip">' . count($all) . ' in store</span></h1></div><div class="stats">';
    foreach (SA_TIERS as $k => $v) echo '<div class="stat"><span>' . e($v) . '</span><strong>' . ($counts[$k] ?? 0) . '</strong></div>';
    echo '<div class="stat"><span>Found today</span><strong>' . $found . '</strong></div></div></header>';
    if ($all) {
        echo '<div class="sa-store" aria-label="Every lead in the store, best score first">';
        foreach ($all as $l) echo '<a href="' . url('sales-lead', ['id' => $l['id']]) . '" class="c ' . e($l['stage'] === 'contacted' ? 'contacted' : ($l['tier'] ?: '')) . '" title="' . e($l['business'] . ' · ' . (SA_TIERS[$l['tier']] ?? 'unqualified') . ' ' . $l['score']) . '"></a>';
        echo '</div><p class="sa-legend"><span><i class="hot"></i>Hot</span><span><i class="maybe"></i>Maybe</span><span><i class="contacted"></i>Contacted</span><span><i class="park"></i>Park</span><span><i class="excluded"></i>Excluded</span><span class="mono">each cell is one lead, best score first</span></p>';
    }
    echo '<form method="get" action="' . url('sales-leads') . '" class="sa-filters"><div class="sa-seg" role="group" aria-label="Tier">';
    foreach (['all' => 'All'] + SA_TIERS as $k => $v) echo '<a href="' . url('sales-leads', array_filter(['tier' => $k === 'all' ? null : $k, 'q' => $qs ?: null, 'src' => $srcF === 'all' ? null : $srcF, 'stage' => $stageF === 'all' ? null : $stageF])) . '"' . ($tier === $k ? ' aria-pressed="true"' : '') . '>' . e($v) . ' <span>' . ($counts[$k] ?? 0) . '</span></a>';
    echo '</div><input type="hidden" name="tier" value="' . e($tier) . '"><input name="q" value="' . e($qs) . '" placeholder="Search business, sector, city, phone" class="sa-search"><select name="src" data-autosubmit aria-label="Source"><option value="all">All sources</option>';
    foreach ($sources as $s) echo '<option' . ($srcF === $s ? ' selected' : '') . '>' . e($s) . '</option>';
    echo '</select><select name="stage" data-autosubmit aria-label="Stage"><option value="all">All stages</option>';
    foreach (SA_STAGES as $k => $v) echo '<option value="' . $k . '"' . ($stageF === $k ? ' selected' : '') . '>' . e($v) . '</option>';
    echo '</select><button class="btn small">Search</button>' . (is_owner() ? '<a class="btn small" href="' . url('sales-export') . '">Export CSV</a>' : '') . '</form>';
    if (!$all) { echo '<section class="card sa-clear"><h2>No leads yet</h2><p class="muted">They arrive after the agent\'s first sync. Check the Agent tab.</p></section>'; sa_foot(); return; }
    if (!$rows) { echo '<section class="card sa-clear"><h2>Nothing matches</h2><p class="muted">Clear the search or pick another tier.</p></section>'; sa_foot(); return; }
    $bulk = can_edit();
    if ($bulk) echo '<form method="post" action="' . url('sales-leads', array_filter(['tier' => $tier === 'all' ? null : $tier, 'q' => $qs ?: null])) . '" id="sa-bulk">' . csrf_field() . '<div class="sa-bulkbar"><label class="sa-check"><input type="checkbox" id="sa-all" aria-label="Tick all shown"> All shown</label><select name="bulk" aria-label="What to do with the ticked leads"><option value="">With ticked leads…</option><option value="next">Write to these next</option><option value="lost">Close as not a fit</option><option value="suppress">Do not contact</option></select><button class="btn small" data-confirm="Apply this to every ticked lead?">Apply</button></div>';
    echo '<div class="card table-wrap sa-tbl"><table class="tbl sa-leads"><thead><tr>' . ($bulk ? '<th></th>' : '') . '<th>Business</th><th>Tier</th><th class="num">Score</th><th>Stage</th><th>Found via</th><th>Next</th></tr></thead><tbody>';
    foreach ($rows as $l) {
        echo '<tr>' . ($bulk ? '<td class="sa-tick"><input type="checkbox" name="ids[]" value="' . (int) $l['id'] . '" aria-label="Tick ' . e($l['business']) . '"></td>' : '') . '<td class="c-biz"><a href="' . url('sales-lead', ['id' => $l['id']]) . '"><b>' . e($l['business']) . '</b><small>' . e(sa_where($l)) . '</small></a></td><td class="c-tier">' . sa_tier($l['tier']) . '</td><td class="num c-score"><span class="mono">' . ($l['score'] ?? '—') . '</span>' . sa_sig($l) . '</td><td class="c-stage">' . e(SA_STAGES[$l['stage']] ?? $l['stage']) . '</td><td class="mono small c-src">' . e(sa_src($l['source'])) . '</td><td class="small c-next">' . e(sa_next($l, $drafts[(int) $l['id']] ?? null)) . '</td></tr>';
    }
    echo '</tbody></table></div>' . ($bulk ? '</form>' : '');
    sa_foot();
}

function app_sales_export(): void {
    require_role('owner');   // like the admin's other exports: only the owner takes data out
    sa_migrate();
    audit('sales_export');
    header('Content-Type: text/csv; charset=utf-8');
    header('Content-Disposition: attachment; filename="neboolyte-sales-leads-' . local_time(now(), 'Y-m-d') . '.csv"');
    $out = fopen('php://output', 'w');
    $cols = ['id', 'business', 'sector', 'city', 'country', 'tier', 'score', 'fit', 'urgency', 'ability_to_pay', 'untapped', 'stage', 'next_follow_up', 'phone', 'email', 'website', 'source', 'source_url', 'first_seen'];
    fputcsv($out, $cols);
    foreach (q('SELECT ' . implode(',', $cols) . ' FROM sa_leads ORDER BY COALESCE(score,-1) DESC')->fetchAll() as $r) {
        // Cells that start like a formula are prefixed so a spreadsheet shows them as text.
        fputcsv($out, array_map(fn ($v) => is_string($v) && preg_match('/^[=+\-@]/', $v) ? "'" . $v : $v, array_values($r)));
    }
    exit;
}

// ---------------- Lead detail ----------------

function app_sales_lead(): void {
    sa_migrate();
    $id = (int) ($_GET['id'] ?? 0);
    if (is_post() && can_edit()) {
        if (($_POST['what'] ?? '') === 'edit') {
            $p = []; foreach (['phone', 'email', 'website', 'person'] as $f) $p[$f] = mb_substr(trim((string) ($_POST[$f] ?? '')), 0, 190);
            $p['next_follow_up'] = preg_match('/^\d{4}-\d{2}-\d{2}$/', (string) ($_POST['next_follow_up'] ?? '')) ? $_POST['next_follow_up'] : '';
            $p['note'] = mb_substr(trim((string) ($_POST['note'] ?? '')), 0, 500);
            if ($p['email'] !== '' && !filter_var($p['email'], FILTER_VALIDATE_EMAIL)) { flash('That email address does not look right.'); redirect('sales-lead', ['id' => $id]); }
            sa_queue('edit_lead', $id, 'edit', $p); flash('Saved. The agent uses the new details from its next sync.'); redirect('sales-lead', ['id' => $id]);
        }
        $theirs = trim((string) ($_POST['their_reply'] ?? ''));
        if ($theirs !== '') { sa_queue('reply', $id, 'received', ['text' => mb_substr($theirs, 0, 4000)]); flash('Saved. The agent drafts your answer; it appears in Today within about 10 minutes.'); redirect('sales-lead', ['id' => $id]); }
        if (($_POST['what'] ?? '') === 'suppress') { sa_queue('suppress', $id, 'add', ['reason' => mb_substr(trim((string) ($_POST['reason'] ?? '')), 0, 200) ?: 'asked not to be contacted']); flash('Added to the do-not-contact list. The agent will never draft for this business again.'); redirect('sales-lead', ['id' => $id]); }
        if (($_POST['what'] ?? '') === 'brief') { sa_queue('brief', $id, 'write'); flash('The agent is writing the call brief. It appears here within about 10 minutes.'); redirect('sales-lead', ['id' => $id]); }
        $stage = (string) ($_POST['stage'] ?? '');
        if (isset(SA_STAGES[$stage])) { sa_queue('stage', $id, 'set', ['stage' => $stage, 'note' => mb_substr(trim((string) ($_POST['note'] ?? '')), 0, 300), 'value' => is_numeric($_POST['value'] ?? null) ? (float) $_POST['value'] : null]); flash('Stage saved.'); }
        redirect('sales-lead', ['id' => $id]);
    }
    $l = q1('SELECT * FROM sa_leads WHERE id = ?', [$id]);
    if (!$l) { http_response_code(404); sa_head('Not found', 'sales-leads'); echo '<section class="card sa-clear"><h2>Lead not found</h2><p><a href="' . url('sales-leads') . '">Back to leads</a></p></section>'; sa_foot(); return; }
    $sig = json_decode((string) $l['signals'], true) ?: []; $dims = $sig['dims'] ?? []; $facts = array_filter(json_decode((string) $l['facts'], true) ?: [], fn ($v) => $v !== null && $v !== '');
    $drafts = q('SELECT * FROM sa_drafts WHERE lead_id = ? ORDER BY id', [$id])->fetchAll();
    $events = q('SELECT ts, what FROM sa_events WHERE lead_id = ? ORDER BY ts, id', [$id])->fetchAll();
    $acts = q('SELECT at, kind, action, payload, acked_at FROM sa_actions WHERE (kind IN (\'stage\',\'reply\',\'brief\',\'suppress\',\'edit_lead\') AND target_id = ?) OR (kind = \'draft\' AND target_id IN (SELECT id FROM sa_drafts WHERE lead_id = ?)) ORDER BY id', [$id, $id])->fetchAll();
    $isUrl = str_starts_with((string) $l['source_url'], 'http');

    sa_head($l['business'] . ' · Sales agent', 'sales-leads');
    echo '<p class="crumb"><a href="' . url('sales-leads') . '">← Leads</a> · LEAD / ' . (int) $l['id'] . '</p>';
    echo '<header class="sa-h"><div><h1>' . e($l['business']) . '</h1><p class="muted">' . e(sa_where($l)) . '</p><p class="sa-chips">' . sa_tier($l['tier']) . ' <span class="mono">' . ($l['score'] ?? '—') . '</span>' . sa_sig($l) . ' <span class="badge">' . e(SA_STAGES[$l['stage']] ?? $l['stage']) . '</span></p></div>';
    if (can_edit()) {
        echo '<form method="post" action="' . url('sales-lead', ['id' => $id]) . '" class="sa-stageform">' . csrf_field() . '<label class="sr" for="st">Stage</label><select id="st" name="stage">';
        foreach (SA_STAGES as $k => $v) echo '<option value="' . $k . '"' . ($k === $l['stage'] ? ' selected' : '') . '>' . e($v) . '</option>';
        echo '</select><input name="note" placeholder="Note, or why it was won or lost" maxlength="300"><input name="value" type="number" min="0" step="1" class="sa-val" placeholder="US$ a month if won" value="' . e($l['deal_value'] !== null ? (string) (float) $l['deal_value'] : '') . '"><button class="btn primary">Save stage</button></form>';
    }
    echo '</header>';
    echo '<div class="sa-links">';
    if ($l['phone']) { echo '<a class="btn" href="tel:' . e($l['phone']) . '">' . e($l['phone']) . '</a>'; if ($n = sa_wa($l['phone'])) echo '<a class="btn" href="https://wa.me/' . e($n) . '" target="_blank" rel="noopener">WhatsApp</a>'; }
    if ($l['email']) echo '<a class="btn" href="mailto:' . e($l['email']) . '">' . e($l['email']) . '</a>';
    if ($l['website']) echo '<a class="btn" href="' . e(str_starts_with($l['website'], 'http') ? $l['website'] : 'https://' . $l['website']) . '" target="_blank" rel="noopener">Website</a>';
    if ($isUrl) echo '<a class="btn" href="' . e($l['source_url']) . '" target="_blank" rel="noopener">Source: ' . e(parse_url($l['source_url'], PHP_URL_HOST) ?: 'link') . '</a>';
    echo '</div>';
    if (can_edit()) {
        echo '<details class="card sa-edit"><summary>Edit contact details, follow-up date or add a note</summary><form method="post" action="' . url('sales-lead', ['id' => $id]) . '" class="sa-form">' . csrf_field() . '<input type="hidden" name="what" value="edit"><div class="sa-row">' . field('Contact person', 'person', (string) $l['person']) . field('Phone', 'phone', (string) $l['phone']) . field('Email', 'email', (string) $l['email'], 'email') . '</div><div class="sa-row">' . field('Website', 'website', (string) $l['website']) . field('Next follow-up', 'next_follow_up', (string) $l['next_follow_up'], 'date') . '</div><label class="field"><span>Note (kept in the history)</span><input name="note" maxlength="500" placeholder="For example: owner is Ahmed, prefers calls after 4 pm"></label><button class="btn primary">Save</button></form></details>';
    }
    $inbound = $l['source_kind'] === 'inbound'; $enq = array_map('intval', (array) ($facts['enquiry_ids'] ?? [])); unset($facts['enquiry_ids']);
    $enqLinks = implode(', ', array_map(fn ($n) => '<a href="' . url('lead', ['id' => $n]) . '">enquiry ' . $n . '</a>', $enq));
    echo '<section class="grid2"><article class="card"><h2>' . ($inbound ? 'What they wrote' : 'What the source says') . '</h2><blockquote class="sa-quote">' . nl2br(e($l['found_text'])) . '</blockquote>' . ($isUrl ? '' : '<p class="muted small">From Arfan\'s research file. Re-check the listing before sending.</p>');
    if ($enq) echo '<p class="muted small">' . ($inbound ? 'Sent through the form on neboolyte.com' : 'This business also wrote to us through neboolyte.com') . ': ' . $enqLinks . ' on the Enquiries page.</p>';
    echo '<h2 class="sa-h2">' . ($inbound ? 'Why it is here' : 'Why this score') . '</h2>';
    if ($inbound) echo '<p class="muted small">Not scored: the agent did not find this business, they wrote to us first. Only what they sent through the site is on record.</p>';
    else foreach (SA_DIMS as $k => $name) { $v = $dims[$k] ?? []; echo '<div class="sa-evrow"><span>' . e($name) . '</span><b class="mono">' . (($v['score'] ?? null) === null ? '?' : (int) $v['score'] . '/3') . '</b>' . (!empty($v['evidence']) ? '<q>“' . e(sa_evidence($v['evidence'])) . '”</q>' : '<q class="u">no evidence in the source, counted as unknown</q>') . '</div>'; }
    echo '<p class="muted small">' . e($l['tier_reason']) . (!empty($sig['angle']) ? ' · ' . e($sig['angle']) : '') . '</p>';
    $audit = is_array($facts['audit'] ?? null) ? $facts['audit'] : null; unset($facts['audit']);
    if ($audit && !empty($audit['found'])) {
        echo '<h2 class="sa-h2">Gap analysis <span class="muted small">' . e($audit['checked'] ?? '') . '</span></h2>';
        if (!empty($audit['best_gap'])) echo '<p class="sa-best">' . e($audit['best_gap']) . '</p>';
        if (!empty($audit['strength'])) echo '<p class="muted small">Doing well: ' . e($audit['strength']) . '</p>';
        foreach ((array) ($audit['gaps'] ?? []) as $g) echo '<div class="sa-gaprow"><b>' . e($g['gap'] ?? '') . '</b><q>' . e(sa_evidence((string) ($g['evidence'] ?? ''))) . '</q>' . (str_starts_with((string) ($g['source_url'] ?? ''), 'http') ? '<a href="' . e($g['source_url']) . '" target="_blank" rel="noopener">' . e(parse_url($g['source_url'], PHP_URL_HOST) ?: 'source') . '</a>' : '') . '</div>';
        if (!empty($audit['offer'])) echo '<p class="muted small">What we would do: ' . e($audit['offer']) . '</p>';
    } elseif ($audit) echo '<h2 class="sa-h2">Gap analysis</h2><p class="muted small">The agent searched and found nothing reliable about this business online.</p>';
    $site = is_array($facts['site_check'] ?? null) ? $facts['site_check'] : null; unset($facts['site_check']);
    if ($site) {
        echo '<h2 class="sa-h2">Their website, measured ' . e($site['checked'] ?? '') . '</h2><dl class="kv">';
        foreach ($site as $k => $v) { if (in_array($k, ['checked', 'status'], true)) continue; $bad = is_string($v) && (str_starts_with($v, 'no') || $v === 'none'); echo '<dt>' . e(str_replace('_', ' ', (string) $k)) . '</dt><dd' . ($bad ? ' class="sa-gap"' : '') . '>' . e((string) $v) . '</dd>'; }
        echo '</dl><p class="muted small">One visit to their home page, like any visitor. “None found” means not on the home page.</p>';
    }
    if ($l['close_reason'] || $l['deal_value'] !== null) echo '<p class="muted small">' . ($l['deal_value'] !== null ? 'Worth US$' . number_format((float) $l['deal_value']) . ' a month. ' : '') . e((string) $l['close_reason']) . '</p>';
    $fv = function ($v): string {      // a list or a set of form fields reads as lines, not as raw data
        if (is_scalar($v)) return e((string) $v);
        $o = []; foreach ((array) $v as $k => $x) $o[] = (is_int($k) ? '' : '<b>' . e(str_replace('_', ' ', (string) $k)) . '</b> ') . e(is_scalar($x) ? (string) $x : (string) json_encode($x));
        return implode('<br>', $o);
    };
    if ($facts) { echo '<h2 class="sa-h2">' . ($inbound ? 'What they sent' : 'Checked facts') . '</h2><dl class="kv">'; foreach ($facts as $k => $v) echo '<dt>' . e(str_replace('_', ' ', (string) $k)) . '</dt><dd>' . $fv($v) . '</dd>'; echo '</dl>'; }
    if ($l['notes']) echo '<p class="muted small">Note: ' . e($l['notes']) . '</p>';
    echo '</article><article class="card">';
    $brief = json_decode((string) ($l['brief'] ?? ''), true);
    if (is_array($brief)) {
        echo '<h2>Call brief</h2><p>' . e($brief['summary'] ?? '') . '</p>';
        foreach (['what_we_know' => 'What we know', 'to_check_on_the_call' => 'To check on the call (not confirmed)', 'questions_to_ask' => 'Questions to ask', 'watch_outs' => 'Watch out for'] as $k => $t) { if (!empty($brief[$k])) { echo '<h3 class="sa-h3">' . e($t) . '</h3><ul class="sa-ul">'; foreach ((array) $brief[$k] as $x) echo '<li>' . e($x) . '</li>'; echo '</ul>'; } }
        echo '<h3 class="sa-h3">What to offer</h3><p>' . e($brief['what_to_offer'] ?? '') . '</p><h3 class="sa-h3">How to open</h3><blockquote class="sa-quote">' . e($brief['opening_line'] ?? '') . '</blockquote><hr class="sa-hr">';
    }
    if (can_edit()) {
        echo '<h2>They replied?</h2><form method="post" action="' . url('sales-lead', ['id' => $id]) . '" class="sa-form">' . csrf_field() . '<textarea name="their_reply" rows="3" maxlength="4000" placeholder="Paste what they wrote (WhatsApp, email, a call note). The agent reads it and drafts your answer." required></textarea><div class="sa-row"><button class="btn primary">Draft my answer</button></div></form>';
        echo '<form method="post" action="' . url('sales-lead', ['id' => $id]) . '" class="sa-inline">' . csrf_field() . '<input type="hidden" name="what" value="brief"><button class="btn">' . (is_array($brief) ? 'Rewrite the call brief' : 'Write a call brief') . '</button><span class="muted small">Written automatically when you set the stage to Call booked.</span></form><hr class="sa-hr">';
    }
    echo '<h2>Messages</h2>';
    if (!$drafts) echo '<p class="muted small">No drafts yet.' . ($l['stage'] === 'new' ? ' The agent writes them for the best leads each run.' : '') . '</p>';
    foreach ($drafts as $d) echo '<div class="sa-msg"><p class="h">' . e(SA_KIND[$d['kind']] ?? $d['kind']) . ' · ' . e(SA_CH[$d['channel']] ?? $d['channel']) . ' · <b>' . e($d['status']) . '</b>' . ($d['due'] ? ' · due ' . e(date('j M', strtotime($d['due']))) : '') . ($d['status'] === 'pending' ? ' · <a href="' . url('sales', ['d' => $d['id']]) . '">open in Today</a>' : '') . '</p>' . ($d['subject'] ? '<p><b>' . e($d['subject']) . '</b></p>' : '') . '<p class="b">' . nl2br(e($d['body'])) . '</p></div>';
    if (can_edit() && !str_starts_with((string) $l['notes'], 'Do not contact')) echo '<form method="post" action="' . url('sales-lead', ['id' => $id]) . '" class="sa-inline">' . csrf_field() . '<input type="hidden" name="what" value="suppress"><input name="reason" placeholder="Reason (optional)" maxlength="200"><button class="btn bad" data-confirm="Never contact this business again? This closes the lead and blocks future drafts.">Do not contact</button></form>';
    echo '<h2 class="sa-h2">History</h2><ol class="timeline sa-tl">';
    foreach ($events as $ev) echo '<li><time>' . e(date('j M, H:i', strtotime($ev['ts']))) . '</time> ' . e($ev['what']) . '</li>';
    foreach ($acts as $a) if (!$a['acked_at']) echo '<li><time>' . e(local_time($a['at'], 'j M, g:i a')) . '</time> ' . e((['stage' => 'stage set here', 'reply' => 'their reply saved here', 'brief' => 'call brief requested'][$a['kind']] ?? 'draft ' . $a['action'] . ' here') . ', waiting for the agent to sync') . '</li>';
    echo '</ol></article></section>';
    sa_foot();
}

// ---------------- Pipeline ----------------

function sa_loop(array $counts): string {
    $P = 'M180,150 C180,40 360,40 440,150 C520,40 700,40 700,150 C700,260 520,260 440,150 C360,260 180,260 180,150 Z';
    $pos = ['new' => [180, 150, 0], 'contacted' => [280, 68, 12.5], 'replied' => [440, 150, 25], 'call_booked' => [600, 68, 37.5], 'won' => [700, 150, 50]];
    $lit = 0; foreach ($pos as $k => $p) if (($counts[$k] ?? 0) > 0) $lit = max($lit, $p[2]);
    $o = '<svg class="sa-loop" viewBox="120 10 640 270" role="img" aria-label="Pipeline by stage, lit up to the furthest stage a lead has reached"><path class="track" d="' . $P . '" pathLength="100"/>';
    if ($lit) $o .= '<path class="lit" d="' . $P . '" pathLength="100" stroke-dasharray="' . $lit . ' 100"/>';
    foreach ($pos as $k => [$x, $y]) { $c = $counts[$k] ?? 0; $o .= '<a href="#col-' . $k . '"><g class="node' . ($c ? '' : ' zero') . '"><circle cx="' . $x . '" cy="' . $y . '" r="24"/><text x="' . $x . '" y="' . $y . '" class="n">' . $c . '</text><text class="lab" x="' . $x . '" y="' . (in_array($k, ['replied', 'new', 'won'], true) ? $y + 46 : $y - 36) . '">' . e(SA_STAGES[$k]) . '</text></g></a>'; }
    return $o . '</svg>';
}

function app_sales_pipeline(): void {
    sa_migrate();
    if (is_post() && can_edit()) {
        $id = (int) ($_POST['id'] ?? 0); $stage = (string) ($_POST['stage'] ?? '');
        if ($id && isset(SA_STAGES[$stage])) sa_queue('stage', $id, 'set', ['stage' => $stage]);
        redirect('sales-pipeline');
    }
    $live = q("SELECT id, business, sector, city, stage, next_follow_up, tier FROM sa_leads WHERE COALESCE(tier,'') != 'excluded' ORDER BY COALESCE(score,-1) DESC")->fetchAll();
    $counts = []; foreach ($live as $l) $counts[$l['stage']] = ($counts[$l['stage']] ?? 0) + 1;
    sa_head('Pipeline · Sales agent', 'sales-pipeline');
    $past = ($counts['contacted'] ?? 0) + ($counts['replied'] ?? 0) + ($counts['call_booked'] ?? 0) + ($counts['won'] ?? 0);
    echo '<header class="sa-h"><div><p class="crumb">SALES AGENT / PIPELINE</p><h1>Pipeline <span class="chip">' . count($live) . ' live leads</span></h1></div><div class="stats"><div class="stat"><span>Contacted</span><strong>' . $past . '</strong></div><div class="stat"><span>Replied</span><strong>' . (($counts['replied'] ?? 0) + ($counts['call_booked'] ?? 0) + ($counts['won'] ?? 0)) . '</strong></div><div class="stat"><span>Won</span><strong>' . ($counts['won'] ?? 0) . '</strong></div><div class="stat"><span>Won, a month</span><strong>' . (($wv = qv("SELECT SUM(deal_value) FROM sa_leads WHERE stage = 'won'")) !== null ? 'US$' . number_format((float) $wv) : '—') . '</strong></div><div class="stat"><span>Lost</span><strong>' . ($counts['lost'] ?? 0) . '</strong></div></div></header>';
    echo '<div class="card sa-loopcard">' . sa_loop($counts) . '</div>';
    $by = q("SELECT d.channel, COUNT(*) sent, SUM(l.stage IN ('replied','call_booked','won')) replied, SUM(l.stage IN ('call_booked','won')) calls, SUM(l.stage = 'won') won FROM sa_drafts d JOIN sa_leads l ON l.id = d.lead_id WHERE d.kind = 'first' AND d.status = 'sent' GROUP BY d.channel ORDER BY sent DESC")->fetchAll();
    echo '<section class="card sa-rates"><div class="card-head"><h2>What is working</h2><span class="muted small">first messages you marked sent, by channel</span></div>';
    if (!$by) echo '<p class="muted small">Nothing sent through the agent yet. Reply rates appear here after you mark messages sent.</p>';
    else { echo '<table class="tbl dense"><thead><tr><th>Channel</th><th class="num">Sent</th><th class="num">Replied</th><th class="num">Reply rate</th><th class="num">Calls</th><th class="num">Won</th></tr></thead><tbody>'; foreach ($by as $b) echo '<tr><td>' . e(SA_CH[$b['channel']] ?? $b['channel']) . '</td><td class="num mono">' . (int) $b['sent'] . '</td><td class="num mono">' . (int) $b['replied'] . '</td><td class="num mono">' . ((int) $b['sent'] < 30 ? '<span class="muted" title="Fewer than 30 sent: too few to trust a percentage">' . (int) $b['replied'] . ' of ' . (int) $b['sent'] . '</span>' : round((int) $b['replied'] / (int) $b['sent'] * 100) . '%') . '</td><td class="num mono">' . (int) $b['calls'] . '</td><td class="num mono">' . (int) $b['won'] . '</td></tr>'; echo '</tbody></table>'; }
    $rate = function (string $title, string $hint, string $col, callable $label) {
        $rows = q("SELECT $col k, COUNT(*) sent, SUM(l.stage IN ('replied','call_booked','won')) replied, SUM(l.stage = 'won') won FROM sa_drafts d JOIN sa_leads l ON l.id = d.lead_id WHERE d.kind = 'first' AND d.status = 'sent' GROUP BY k ORDER BY sent DESC")->fetchAll();
        if (!$rows) return;
        echo '<h3 class="sa-h3">' . e($title) . ' <span class="muted">' . e($hint) . '</span></h3><table class="tbl dense"><thead><tr><th></th><th class="num">Sent</th><th class="num">Replied</th><th class="num">Reply rate</th><th class="num">Won</th></tr></thead><tbody>';
        foreach ($rows as $b) echo '<tr><td>' . e($label((string) $b['k'])) . '</td><td class="num mono">' . (int) $b['sent'] . '</td><td class="num mono">' . (int) $b['replied'] . '</td><td class="num mono">' . ((int) $b['sent'] < 30 ? '<span class="muted" title="Fewer than 30 sent: too few to trust a percentage">' . (int) $b['replied'] . ' of ' . (int) $b['sent'] . '</span>' : round((int) $b['replied'] / (int) $b['sent'] * 100) . '%') . '</td><td class="num mono">' . (int) $b['won'] . '</td></tr>';
        echo '</tbody></table>';
    };
    $rate('By opening angle', 'the hook the first message led with', "COALESCE(d.angle, 'other')", fn ($k) => SA_ANGLES[$k] ?? $k);
    $rate('By where the lead was found', '', 'l.source', fn ($k) => sa_src($k));
    $lost = q("SELECT close_reason, COUNT(*) n FROM sa_leads WHERE stage = 'lost' AND close_reason IS NOT NULL AND close_reason != '' GROUP BY close_reason ORDER BY n DESC LIMIT 6")->fetchAll();
    if ($lost) { echo '<h3 class="sa-h3">Why leads were lost</h3><ul class="sa-ul">'; foreach ($lost as $x) echo '<li>' . e($x['close_reason']) . ' <span class="mono muted">' . (int) $x['n'] . '</span></li>'; echo '</ul>'; }
    echo '</section><div class="sa-cols">';
    foreach (['new', 'contacted', 'replied', 'call_booked', 'won'] as $s) {
        $cards = array_values(array_filter($live, fn ($l) => $l['stage'] === $s));
        echo '<section class="sa-col card" id="col-' . $s . '"><h2>' . e(SA_STAGES[$s]) . ' <span>' . count($cards) . '</span></h2>';
        foreach (array_slice($cards, 0, $s === 'new' ? 15 : 80) as $c) {
            echo '<article class="sa-pc"><a href="' . url('sales-lead', ['id' => $c['id']]) . '"><b>' . e($c['business']) . '</b><small>' . e(implode(' · ', array_filter([$c['sector'], $c['city']]))) . ($c['next_follow_up'] ? ' · follow-up ' . e(date('j M', strtotime($c['next_follow_up']))) : '') . '</small></a>';
            if (can_edit()) { echo '<form method="post" action="' . url('sales-pipeline') . '">' . csrf_field() . '<input type="hidden" name="id" value="' . (int) $c['id'] . '"><select name="stage" data-autosubmit aria-label="Move ' . e($c['business']) . '">'; foreach (SA_STAGES as $k => $v) echo '<option value="' . $k . '"' . ($k === $s ? ' selected' : '') . '>' . e($v) . '</option>'; echo '</select><noscript><button class="btn small">Move</button></noscript></form>'; }
            echo '</article>';
        }
        if ($s === 'new' && count($cards) > 15) echo '<a class="muted small" href="' . url('sales-leads', ['stage' => 'new']) . '">+' . (count($cards) - 15) . ' more in Leads</a>';
        echo '</section>';
    }
    echo '</div>';
    sa_foot();
}

// ---------------- Agent controls ----------------

function app_sales_agent(): void {
    sa_migrate();
    if (is_post() && can_edit()) {
        $what = (string) ($_POST['what'] ?? '');
        if ($what === 'autopilot' && is_owner()) { setting_set('sales_autopilot', ($_POST['state'] ?? '') === 'on' ? 'on' : 'off'); $cap = (int) ($_POST['cap'] ?? 0); if ($cap >= 1 && $cap <= 100) setting_set('sales_send_cap', (string) $cap); audit('sales_autopilot', '', (string) ($_POST['state'] ?? '')); flash('Autopilot is ' . (($_POST['state'] ?? '') === 'on' ? 'on' : 'off') . '.'); }
        if ($what === 'run_now') { sa_queue('run_now', null, 'run'); flash('Queued. The agent starts a run at its next check, within about 10 minutes.'); }
        if ($what === 'hunt') {
            $brief = mb_substr(trim((string) ($_POST['brief'] ?? '')), 0, 600);
            $kind = in_array($_POST['kind'] ?? '', ['directory', 'forum', 'opening', 'tender', 'job'], true) ? $_POST['kind'] : 'directory';
            if (mb_strlen($brief) >= 10) { sa_queue('hunt', null, $kind, ['brief' => $brief, 'market' => mb_substr(trim((string) ($_POST['market'] ?? '')), 0, 40) ?: 'Global']); flash('Hunt queued. It runs with the next run; press Run now to do it straight away.'); }
            else flash('Write a brief of at least a few words.');
        }
        if ($what === 'add_lead') {
            $p = ['business' => mb_substr(trim((string) ($_POST['business'] ?? '')), 0, 190)];
            foreach (['sector', 'city', 'country', 'phone', 'email', 'website', 'source_url', 'note'] as $f) $p[$f] = mb_substr(trim((string) ($_POST[$f] ?? '')), 0, $f === 'note' ? 600 : 255);
            if ($p['business'] !== '') { sa_queue('add_lead', null, 'add', $p); flash('Lead queued. The agent adds it, qualifies it and drafts for it in the next run.'); }
        }
        redirect('sales-agent');
    }
    $seen = setting('sales_agent_seen', '');
    $info = json_decode(setting('sales_agent_info', '{}'), true) ?: [];
    $queued = q('SELECT * FROM sa_actions WHERE kind IN (\'run_now\',\'hunt\',\'add_lead\') ORDER BY id DESC LIMIT 15')->fetchAll();
    sa_head('Agent · Sales agent', 'sales-agent');
    echo sa_setup_card(true);
    echo '<header class="sa-h"><div><p class="crumb">SALES AGENT / AGENT</p><h1>The agent ' . ($seen && time() - strtotime($seen . ' UTC') < 1800 ? '<span class="chip"><i></i>connected</span>' : '<span class="chip"><i class="hot"></i>' . ($seen ? 'last seen ' . e(ago($seen)) : 'not connected yet') . '</span>') . '</h1></div>';
    echo '<div class="stats"><div class="stat"><span>Daily run</span><strong>' . e($info['schedule'] ?? '—') . '</strong></div><div class="stat"><span>Per-run cap</span><strong>' . (isset($info['cap_run']) ? 'US$' . number_format((float) $info['cap_run'], 2) : '—') . '</strong></div><div class="stat"><span>Monthly cap</span><strong>' . (isset($info['cap_month']) ? 'US$' . number_format((float) $info['cap_month'], 0) : '—') . '</strong></div><div class="stat"><span>Drafts per run</span><strong>' . e($info['drafts_per_run'] ?? '—') . '</strong></div></div></header>';
    if (can_edit()) {
        echo '<section class="grid2"><article class="card"><h2>Run now</h2><p class="muted small">Finds, qualifies and drafts straight away instead of waiting for the morning. Uses the same spend caps.</p><form method="post" action="' . url('sales-agent') . '">' . csrf_field() . '<input type="hidden" name="what" value="run_now"><button class="btn lemon">Run the agent now</button></form>';
        echo '<p class="muted small"><a href="' . url('sales', ['guide' => 1]) . '">Show the how-to guide again</a></p><h2 class="sa-h2">Find leads for…</h2><form method="post" action="' . url('sales-agent') . '" class="sa-form">' . csrf_field() . '<input type="hidden" name="what" value="hunt"><label class="field"><span>Brief</span><textarea name="brief" rows="3" maxlength="600" placeholder="For example: independent dental clinics in Al Barsha, Dubai, with no website or few reviews"></textarea></label><div class="sa-row"><label class="field"><span>Where to look</span><select name="kind"><option value="directory">Directories and listings</option><option value="forum">Forums and Q&amp;A</option><option value="opening">New openings</option><option value="tender">Tenders and RFPs</option><option value="job">Job posts</option></select></label><label class="field"><span>Market</span><input name="market" placeholder="UAE"></label></div><button class="btn primary">Queue this hunt</button></form></article>';
        echo '<article class="card"><h2>Add a lead by hand</h2><p class="muted small">Someone you met, or found on LinkedIn. The agent qualifies it with the same evidence rules and drafts for it.</p><form method="post" action="' . url('sales-agent') . '" class="sa-form">' . csrf_field() . '<input type="hidden" name="what" value="add_lead">';
        echo field('Business', 'business', '', 'text', 'required maxlength="190"') . '<div class="sa-row">' . field('Sector', 'sector') . field('City', 'city') . field('Country', 'country') . '</div><div class="sa-row">' . field('Phone', 'phone') . field('Email', 'email', '', 'email') . '</div><div class="sa-row">' . field('Website', 'website') . field('Where you found them (link)', 'source_url', '', 'url') . '</div>';
        echo '<label class="field"><span>What you know about them</span><textarea name="note" rows="3" maxlength="600" placeholder="Only facts you have seen. The agent quotes this as the evidence."></textarea></label><button class="btn primary">Add lead</button></form></article></section>';
    }
    $apOn = setting('sales_autopilot', 'on') === 'on'; $apCap = (int) setting('sales_send_cap', '30');
    $sentRows = []; try { $sentRows = q('SELECT s.*, l.business FROM sa_sent s LEFT JOIN sa_drafts d ON d.id = s.draft_id LEFT JOIN sa_leads l ON l.id = d.lead_id ORDER BY s.id DESC LIMIT 15')->fetchAll(); } catch (Throwable) {}
    echo '<section class="card"><div class="card-head"><h2>Email autopilot <span class="chip"><i' . ($apOn ? '' : ' class="hot"') . '></i>' . ($apOn ? 'on' : 'off') . '</span></h2><span class="muted small">' . sa_sent_today() . ' sent in the last 24 hours · limit ' . $apCap . '</span></div>';
    echo '<p class="muted small">Cold email is ' . (empty(sa_config()['cold_email']) ? '<b>off</b> in Settings, so nothing here sends: the agent only reads replies' : 'on') . '. When both are on, the agent emails every qualified lead that has an email address by itself: it analyses the business, writes to the gap it found, and sends the first message and the day-3 and day-7 follow-ups in their working hours, starting at 5 a day and growing slowly. It never auto-sends WhatsApp or answers to replies; those wait for you. It stops for anyone who replies, bounces or says no.</p>';
    if (is_owner()) echo '<form method="post" action="' . url('sales-agent') . '" class="sa-inline">' . csrf_field() . '<input type="hidden" name="what" value="autopilot"><label class="small muted">Daily limit <input name="cap" type="number" min="1" max="100" value="' . $apCap . '" class="sa-cap"></label><button class="btn' . ($apOn ? ' bad' : ' primary') . '" name="state" value="' . ($apOn ? 'off' : 'on') . '">' . ($apOn ? 'Switch autopilot off' : 'Switch autopilot on') . '</button><button class="btn" name="state" value="' . ($apOn ? 'on' : 'off') . '">Save limit</button></form>';
    if ($sentRows) { echo '<table class="tbl dense"><thead><tr><th>When</th><th>To</th><th>Subject</th><th>How</th></tr></thead><tbody>'; foreach ($sentRows as $x) echo '<tr><td class="mono small">' . e(local_time($x['at'], 'j M, g:i a')) . '</td><td>' . e($x['business'] ?: $x['to_addr']) . '<small>' . e($x['to_addr']) . '</small></td><td>' . e($x['subject']) . '</td><td>' . ($x['ok'] ? ($x['auto'] ? '<span class="badge">autopilot</span>' : '<span class="badge">you</span>') : '<span class="badge warn">failed</span>') . '</td></tr>'; echo '</tbody></table>'; }
    else echo '<p class="muted small">No emails sent through the agent yet.</p>';
    echo '</section>';
    $enqOn = !empty(sa_config()['enquiries']); $enqIn = (int) qv('SELECT COUNT(*) FROM sa_enquiries'); $enqWait = (int) qv('SELECT COUNT(*) FROM leads l LEFT JOIN sa_enquiries x ON x.enquiry_id = l.id WHERE x.enquiry_id IS NULL AND ' . SA_NOT_OURS);
    $enqOurs = (int) qv('SELECT COUNT(*) FROM leads l LEFT JOIN sa_enquiries x ON x.enquiry_id = l.id WHERE x.enquiry_id IS NULL AND NOT ' . SA_NOT_OURS);
    echo '<section class="card"><div class="card-head"><h2>Website enquiries</h2><span class="muted small">people who wrote to us through neboolyte.com</span></div><table class="tbl dense"><tbody>';
    echo '<tr><td>In the Sales pipeline</td><td>' . ($enqIn ?: '<span class="muted">none yet</span>') . '</td></tr>';
    echo '<tr><td>Waiting to be taken in</td><td>' . $enqWait . ($enqOn ? ($enqWait ? ' <small>at the agent\'s next check, within about 10 minutes</small>' : '') : ' <small>switched off in <a href="' . url('sales-settings') . '">Settings</a></small>') . '</td></tr>';
    if ($enqOurs) echo '<tr><td>Left out</td><td>' . $enqOurs . ' <small>sent from an admin user\'s own email address, so counted as the team testing the site</small></td></tr>';
    echo '</tbody></table><p class="muted small">Each new enquiry gets an answer drafted for you in Today. Deleting an enquiry, or erasing a person for a privacy request, erases it from Sales as well.</p></section>';
    echo sa_sources_card($info);
    $bk = is_array($info['backup'] ?? null) ? $info['backup'] : null; $bi = json_decode(setting('sales_backup_info', '{}'), true) ?: []; $bp = setting('sales_backup_pulled', '');
    echo '<section class="card"><div class="card-head"><h2>Backups</h2><span class="muted small">leads, drafts, do-not-contact list</span></div><table class="tbl dense"><tbody>';
    echo '<tr><td>On this server</td><td>' . ($bk ? 'snapshot made ' . e(ago(str_replace('T', ' ', (string) ($bk['at'] ?? '')))) . ' <small>' . (int) ($bk['leads'] ?? 0) . ' leads · ' . (int) ($bk['drafts'] ?? 0) . ' drafts · checked that it opens · 14 days kept</small>' : '<span class="muted">none yet; the agent makes the first one at its next check</span>') . '</td></tr>';
    echo '<tr><td>Off this server</td><td>' . ($bp !== '' ? 'copied to your ' . e($bi['where'] ?? 'computer') . ' ' . e(ago($bp)) . ' <small>' . (int) ($bi['leads'] ?? 0) . ' leads · checked that it opens · ' . (int) ($bi['kept'] ?? 0) . ' day' . (((int) ($bi['kept'] ?? 0)) === 1 ? '' : 's') . ' kept there</small>' : '<span class="muted">not yet. Until a copy leaves this server, everything is in one place.</span>') . '</td></tr>';
    echo '</tbody></table><p class="muted small">Your Mac collects the newest snapshot every morning (and whenever it starts), over the same signed link the agent uses, and checks that it opens. To bring a copy back: <span class="mono">./agent restore &lt;file&gt;</span> in the agent folder; the store it replaces is kept beside it.</p></section>';
    echo '<section class="card"><div class="card-head"><h2>Requests</h2><span class="muted small">newest first</span></div>';
    if (!$queued) echo '<p class="muted small">Nothing requested yet.</p>';
    else { echo '<table class="tbl dense"><thead><tr><th>When</th><th>Request</th><th>Status</th></tr></thead><tbody>'; foreach ($queued as $a) { $p = json_decode((string) $a['payload'], true) ?: []; $label = ['run_now' => 'Run now', 'hunt' => 'Hunt: ' . ($p['brief'] ?? ''), 'add_lead' => 'Add lead: ' . ($p['business'] ?? '')][$a['kind']] ?? $a['kind']; echo '<tr><td class="mono small">' . e(local_time($a['at'], 'j M, g:i a')) . '</td><td>' . e(mb_strimwidth($label, 0, 120, '…')) . '</td><td>' . ($a['acked_at'] ? '<span class="badge">done' . ($a['result'] && $a['result'] !== 'ok' ? ': ' . e($a['result']) : '') . '</span>' : '<span class="badge warn">waiting for the agent</span>') . '</td></tr>'; } echo '</tbody></table>'; }
    echo '</section>';
    echo '<section class="card"><h2>Reaching people fairly</h2><ul class="sa-ul"><li>One message to one business, sent by you. Never bulk, never automated.</li><li>Stop at the first no. Press “Do not contact” on the lead, or paste their reply: a clear no adds them to the list automatically.</li><li>WhatsApp\'s business rules expect people to have opted in. A single, relevant, polite first message is the most a cold contact should get; if they do not answer the two follow-ups, the agent stops.</li><li>UAE: call or message between 9 am and 6 pm their time, from a business number. The Today page shows their local time.</li><li>Emails always say who you are and how to say no.</li></ul></section>';
    echo '<section class="card"><h2>How it works</h2><p class="muted small">The agent runs on this server, so it works whether or not anyone\'s computer is on. Every morning it searches public pages (never LinkedIn or anything behind a login), a free worldwide business database and your own lists, checks every claim against its source, and writes drafts. It syncs here after each run and every ten minutes, picking up what you decide on these pages. Nothing is ever sent for you: approved messages open in WhatsApp or Mail for you to send.</p></section>';
    sa_foot();
}

// ---------------- Spend & runs ----------------

function app_sales_runs(): void {
    sa_migrate();
    $info = json_decode(setting('sales_agent_info', '{}'), true) ?: [];
    $cap = (float) ($info['cap_month'] ?? 0);
    $month = local_time(now(), 'Y-m');
    $spent = (float) qv('SELECT COALESCE(SUM(usd),0) FROM sa_spend_days WHERE DATE_FORMAT(day, \'%Y-%m\') = ?', [$month]);
    $days = array_reverse(q('SELECT day, usd, searches FROM sa_spend_days ORDER BY day DESC LIMIT 31')->fetchAll());
    $max = max(0.01, ...array_map(fn ($d) => (float) $d['usd'], $days ?: [['usd' => 0]]));
    $runs = q('SELECT * FROM sa_runs ORDER BY id DESC LIMIT 30')->fetchAll();
    sa_head('Spend & runs · Sales agent', 'sales-runs');
    echo '<header class="sa-h"><div><p class="crumb">SALES AGENT / SPEND &amp; RUNS</p><h1>Spend &amp; runs</h1></div><div class="stats"><div class="stat"><span>This month</span><strong>US$' . number_format($spent, 2) . '</strong></div><div class="stat"><span>Monthly cap</span><strong>' . ($cap ? 'US$' . number_format($cap, 2) : '—') . '</strong></div><div class="stat"><span>Runs</span><strong>' . count($runs) . '</strong></div></div></header>';
    echo '<section class="grid2"><article class="card"><h2>Month against the cap</h2><svg class="sa-meter" viewBox="0 0 100 4" preserveAspectRatio="none" aria-hidden="true"><rect class="bg" width="100" height="4" rx="2"/><rect class="fg" width="' . ($cap ? min(100, round($spent / $cap * 100, 1)) : 0) . '" height="4" rx="2"/></svg><p class="muted small">' . ($cap ? round($spent / $cap * 100, 1) . '% used. ' : '') . 'The agent stops calling Claude before a cap would be crossed, and keeps what it found.</p></article>';
    echo '<article class="card"><h2>Cost per day</h2>' . ($days ? '<svg class="sa-days" viewBox="0 0 ' . (count($days) * 26) . ' 100" preserveAspectRatio="xMinYMax meet" role="img" aria-label="Cost per day">' . implode('', array_map(function ($d, $i) use ($max) { $h = max(2, round((float) $d['usd'] / $max * 96)); return '<rect x="' . ($i * 26) . '" y="' . (100 - $h) . '" width="20" height="' . $h . '" rx="3"><title>' . e(date('j M', strtotime($d['day']))) . ' · US$' . number_format((float) $d['usd'], 2) . ' · ' . (int) $d['searches'] . ' searches</title></rect>'; }, $days, array_keys($days))) . '</svg>' : '<p class="muted small">No spend yet.</p>') . '</article></section>';
    echo '<section class="card"><div class="card-head"><h2>Runs</h2><span class="muted small">newest first</span></div>';
    if (!$runs) echo '<p class="muted small">No runs synced yet.</p>';
    foreach ($runs as $r) {
        $s = json_decode((string) $r['summary'], true) ?: []; $steps = json_decode((string) $r['steps'], true) ?: [];
        echo '<details class="sa-run"><summary><span class="mono">' . e(date('j M, H:i', strtotime($r['started']))) . '</span><span>' . e($r['status']) . '</span><span class="mono">US$' . number_format((float) $r['cost_usd'], 2) . '</span><span class="muted small">' . (int) ($s['new_leads'] ?? 0) . ' new · ' . (int) ($s['qualified'] ?? 0) . ' qualified · ' . (int) ($s['drafted'] ?? 0) . ' drafted' . (!empty($s['stopped']) ? ' · stopped: ' . e($s['stopped']) : '') . (!empty($s['errors']) ? ' · ' . count($s['errors']) . ' errors' : '') . '</span></summary>';
        if ($steps) { echo '<table class="tbl dense"><thead><tr><th>Step</th><th>Model</th><th class="num">Calls</th><th class="num">Searches</th><th class="num">Cost</th></tr></thead><tbody>'; foreach ($steps as $x) echo '<tr><td>' . e($x['step']) . '</td><td class="mono">' . e($x['model']) . '</td><td class="num mono">' . (int) $x['calls'] . '</td><td class="num mono">' . (int) ($x['searches'] ?? 0) . '</td><td class="num mono">US$' . number_format((float) $x['usd'], 3) . '</td></tr>'; echo '</tbody></table>'; }
        else echo '<p class="muted small">No Claude calls in this run.</p>';
        if (!empty($s['errors'])) echo '<p class="sa-guard">' . nl2br(e(implode("\n", (array) $s['errors']))) . '</p>';
        echo '</details>';
    }
    echo '</section>';
    sa_foot();
}

// ---------------- email autopilot: sending and reading replies (the mailbox lives on this server) ----------------

/** One outreach email through the hello@ mailbox, SMTP only (never the server's anonymous mail()). */
function sa_send_mail(string $to, string $subject, string $body): bool {
    if (!filter_var($to, FILTER_VALIDATE_EMAIL)) return false;
    if (getenv('NB_DEV') === '1') return file_put_contents(nb_conf_dir() . '/dev-mail.log', "TO: $to\nSUBJECT: $subject\n$body\n----\n", FILE_APPEND) !== false;
    $user = (string) nb_config('smtp_user', ''); $pass = (string) nb_config('smtp_pass', '');
    if ($user === '' || $pass === '') return false;
    $fp = @stream_socket_client('ssl://smtp.hostinger.com:465', $no, $err, 12);
    if (!$fp) return false;
    stream_set_timeout($fp, 12);
    $read = function () use ($fp): string { $r = ''; while (($l = fgets($fp, 515)) !== false) { $r .= $l; if (isset($l[3]) && $l[3] === ' ') break; } return $r; };
    $cmd = function (string $c, string $ok) use ($fp, $read): bool { fwrite($fp, $c . "\r\n"); return str_starts_with($read(), $ok); };
    $enc = '=?UTF-8?B?' . base64_encode(preg_replace('/[\r\n]+/', ' ', $subject)) . '?=';
    $ok = str_starts_with($read(), '220') && $cmd('EHLO neboolyte.com', '250') && $cmd('AUTH LOGIN', '334') && $cmd(base64_encode($user), '334') && $cmd(base64_encode($pass), '235')
        && $cmd('MAIL FROM:<' . $user . '>', '250') && $cmd('RCPT TO:<' . $to . '>', '25') && $cmd('DATA', '354');
    if ($ok) {
        $h = 'From: Arfan at Neboolyte <' . $user . ">\r\nTo: <" . $to . ">\r\nSubject: " . $enc . "\r\nDate: " . date('r') . "\r\nMessage-ID: <" . bin2hex(random_bytes(12)) . "@neboolyte.com>\r\nList-Unsubscribe: <mailto:" . $user . "?subject=unsubscribe>\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n";
        $ok = $cmd($h . "\r\n" . chunk_split(base64_encode($body)) . "\r\n.", '250');
    }
    @fwrite($fp, "QUIT\r\n"); fclose($fp);
    return $ok;
}

/** Every outreach email says who sent it and how to stop it (Spam Act: identify the sender, working unsubscribe). */
function sa_footer(string $body): string {
    $id = trim((string) sa_config()['footer_identity']) ?: 'Arfan, Neboolyte · neboolyte.com · hello@neboolyte.com';
    $opt = "If this isn't useful, just reply 'no' and I won't write again.";
    $b = rtrim($body);
    if (str_contains($b, $id)) return $b;
    $b = rtrim(str_replace($opt, '', $b));
    $b = rtrim(preg_replace('/\n\s*Arfan,? Neboolyte\s*$/u', '', $b));   // one signature, the full one
    return $b . "\n\n" . $id . "\n" . $opt;
}

function sa_sent_today(): int { return (int) qv('SELECT COUNT(*) FROM sa_sent WHERE ok = 1 AND at >= ?', [gmdate('Y-m-d H:i:s', time() - 86400)]); }

/** Send one email for a draft, once. Returns [ok, message]. */
function sa_send_draft(int $draftId, string $to, string $subject, string $body, bool $auto): array {
    if (q1('SELECT id FROM sa_sent WHERE draft_id = ? AND ok = 1', [$draftId])) return [true, 'already sent'];
    if (empty(sa_config()['cold_email'])) {
        $k = q1('SELECT d.kind, l.stage, l.source_kind FROM sa_drafts d JOIN sa_leads l ON l.id = d.lead_id WHERE d.id = ?', [$draftId]);
        $consented = $k && ($k['kind'] === 'reply' || $k['source_kind'] === 'inbound' || in_array($k['stage'], ['replied', 'call_booked', 'won'], true));
        if (!$consented) return [false, 'cold email is switched off (Settings): this person has not written to us'];
    }
    $cap = max(1, (int) setting('sales_send_cap', '30'));
    if (sa_sent_today() >= $cap) return [false, 'daily limit of ' . $cap . ' reached'];
    $ok = sa_send_mail($to, $subject !== '' ? $subject : 'A quick note from Neboolyte', sa_footer($body));
    q('INSERT INTO sa_sent (draft_id, to_addr, subject, at, auto, ok) VALUES (?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE at = VALUES(at), ok = VALUES(ok)', [$draftId, $to, mb_substr($subject, 0, 250), now(), $auto ? 1 : 0, $ok ? 1 : 0]);
    audit($auto ? 'sales_autosend' : 'sales_send', '#' . $draftId, $ok ? 'sent' : 'failed');
    return [$ok, $ok ? 'sent' : 'the mailbox refused it'];
}

/** Look in the hello@ inbox for mail from these addresses since a date. Reads only; changes nothing in the mailbox. */
function sa_inbox(array $addrs, string $since): array {
    $user = (string) nb_config('smtp_user', ''); $pass = (string) nb_config('smtp_pass', '');
    if ($user === '' || $pass === '') return ['error' => 'mailbox not configured'];
    $fp = @stream_socket_client('ssl://imap.hostinger.com:993', $no, $err, 12);
    if (!$fp) return ['error' => 'could not reach the mailbox'];
    stream_set_timeout($fp, 15); fgets($fp, 4096);
    $n = 0;
    $cmd = function (string $c) use (&$n, $fp): string { $tag = 'A' . (++$n); fwrite($fp, "$tag $c\r\n"); $out = ''; $guard = 0; while (($l = fgets($fp, 16384)) !== false && $guard++ < 4000) { if (preg_match('/^' . $tag . ' (OK|NO|BAD)/', $l)) { $out .= $l; break; } $out .= $l; } return $out; };
    $qz = fn (string $s) => '"' . addcslashes($s, "\"\\") . '"';
    if (!str_contains($cmd('LOGIN ' . $qz($user) . ' ' . $qz($pass)), ' OK')) { fclose($fp); return ['error' => 'mailbox login failed']; }
    $cmd('EXAMINE INBOX');
    $date = date('j-M-Y', strtotime($since) ?: time() - 30 * 86400);
    $out = [];
    foreach (array_slice($addrs, 0, 40) as $a) {
        if (!filter_var($a, FILTER_VALIDATE_EMAIL)) continue;
        if (preg_match('/\* SEARCH([ \d]*)/', $cmd('SEARCH SINCE ' . $date . ' FROM ' . $qz($a)), $m) && trim($m[1]) !== '') {
            $ids = preg_split('/\s+/', trim($m[1])); $id = (int) end($ids);
            $raw = $cmd('FETCH ' . $id . ' (BODY.PEEK[HEADER.FIELDS (SUBJECT DATE)] BODY.PEEK[TEXT]<0.6000>)');
            $subj = preg_match('/^Subject:\s*(.+)$/mi', $raw, $s) ? trim(iconv_mime_decode($s[1], ICONV_MIME_DECODE_CONTINUE_ON_ERROR, 'UTF-8') ?: $s[1]) : '';
            $when = preg_match('/^Date:\s*(.+)$/mi', $raw, $d) ? trim($d[1]) : '';
            $out[] = ['from' => $a, 'count' => count($ids), 'subject' => mb_substr($subj, 0, 200), 'date' => $when, 'text' => sa_mail_text($raw)];
        } elseif (preg_match('/\* SEARCH([ \d]*)/', $cmd('SEARCH SINCE ' . $date . ' FROM "mailer-daemon" BODY ' . $qz($a)), $m) && trim($m[1]) !== '') {
            $out[] = ['from' => $a, 'bounced' => true];
        }
    }
    $cmd('LOGOUT'); fclose($fp);
    return ['replies' => $out];
}

/** Best-effort plain text of a fetched message body: enough to read what they said. */
function sa_mail_text(string $raw): string {
    $p = strpos($raw, 'BODY[TEXT]'); $t = $p === false ? $raw : substr($raw, (int) strpos($raw, "\n", $p) + 1);
    if (preg_match('/Content-Type:\s*text\/plain.*?\r?\n\r?\n(.*?)(?:\r?\n--[^\r\n]+|$)/is', $t, $m)) { $part = $m[1]; $head = substr($t, 0, (int) strpos($t, $m[1])); }
    else { $part = $t; $head = ''; }
    if (stripos($head, 'base64') !== false) { $dec = base64_decode(preg_replace('/\s+/', '', $part), false); if ($dec !== false && $dec !== '') $part = $dec; }
    elseif (stripos($head, 'quoted-printable') !== false || preg_match('/=[0-9A-F]{2}|=\r?\n/', $part)) $part = quoted_printable_decode($part);
    $part = strip_tags(preg_replace('/<(br|\/p|\/div)[^>]*>/i', "\n", $part));
    $part = preg_split('/\r?\n(?:On .{5,80} wrote:|-{2,} ?Original Message|From: .+\r?\nSent: )/i', $part)[0];
    $lines = array_filter(preg_split('/\r?\n/', $part), fn ($l) => !str_starts_with(ltrim($l), '>') && !preg_match('/^\)?\s*$|^A\d+ OK|^\* \d+ FETCH/', $l));
    $txt = trim(implode("\n", $lines));
    return mb_substr(mb_check_encoding($txt, 'UTF-8') ? $txt : mb_convert_encoding($txt, 'UTF-8', 'ISO-8859-1'), 0, 1500);
}


// ---------------- Settings (owner): everything the agent can be told without touching a file ----------------

function app_sales_settings(): void {
    require_role('owner');
    sa_migrate();
    $c = sa_config();
    $info = json_decode(setting('sales_agent_info', '{}'), true) ?: [];
    $areas = array_merge((array) ($info['areas'] ?? []), array_map(fn ($a) => $a['name'], (array) $c['extra_areas']));
    if (is_post()) {
        $num = fn (string $k, float $lo, float $hi, float $def) => max($lo, min($hi, is_numeric($_POST[$k] ?? null) ? (float) $_POST[$k] : $def));
        $n = $c;
        $n['drafts_per_run'] = (int) $num('drafts_per_run', 1, 60, 15);
        $n['enrich_per_run'] = (int) $num('enrich_per_run', 0, 60, 12);
        $n['per_run_usd'] = round($num('per_run_usd', 0.2, 20, 2), 2);
        $n['per_month_usd'] = round($num('per_month_usd', 1, 500, 30), 2);
        $n['max_per_day'] = (int) $num('max_per_day', 1, 100, 30);
        $n['run_target'] = (int) $num('run_target', 1, 100, 10);
        $n['autopilot_tiers'] = ($_POST['autopilot_tiers'] ?? '') === 'hot' ? 'hot' : 'all';
        $n['strict_email'] = !empty($_POST['strict_email']);
        $n['cold_email'] = !empty($_POST['cold_email']);
        $n['enquiries'] = !empty($_POST['enquiries']);
        $n['licences_on'] = !empty($_POST['licences_on']);
        $n['foursquare_on'] = !empty($_POST['foursquare_on']);
        $n['sectors_off'] = array_values(array_diff(SA_SECTORS, (array) ($_POST['sectors'] ?? [])));
        $n['areas_off'] = array_values(array_diff($areas, (array) ($_POST['areas'] ?? [])));
        $n['footer_identity'] = mb_substr(trim((string) ($_POST['footer_identity'] ?? '')), 0, 200);
        $se = trim((string) ($_POST['summary_email'] ?? '')); $n['summary_email'] = $se !== '' && filter_var($se, FILTER_VALIDATE_EMAIL) ? $se : '';
        $an = mb_substr(trim((string) ($_POST['area_name'] ?? '')), 0, 60); $ab = preg_replace('/\s+/', '', (string) ($_POST['area_bbox'] ?? ''));
        if ($an !== '' && preg_match('/^-?\d+(\.\d+)?,-?\d+(\.\d+)?,-?\d+(\.\d+)?,-?\d+(\.\d+)?$/', $ab)) {
            [$w, $so, $ea, $no] = array_map('floatval', explode(',', $ab));
            if ($w < $ea && $so < $no && $ea - $w <= 0.6 && $no - $so <= 0.6) $n['extra_areas'][] = ['name' => $an, 'bbox' => $ab, 'market' => mb_substr(trim((string) ($_POST['area_market'] ?? '')), 0, 30) ?: 'Global'];
            else { flash('That area box is not valid or is too large. Use west,south,east,north and keep each side under about 60 km.'); redirect('sales-settings'); }
        } elseif ($an !== '' || $ab !== '') { flash('To add an area, give both a name and the four corner numbers.'); redirect('sales-settings'); }
        if (isset($_POST['remove_area'])) $n['extra_areas'] = array_values(array_filter($n['extra_areas'], fn ($a) => $a['name'] !== $_POST['remove_area']));
        setting_set('sales_config', json_encode($n, JSON_UNESCAPED_UNICODE));
        setting_set('sales_send_cap', (string) $n['max_per_day']);
        audit('sales_settings');
        flash('Saved. The agent picks this up at its next sync, within 10 minutes.');
        redirect('sales-settings');
    }
    sa_head('Settings · Sales agent', 'sales-settings');
    $chk = fn (bool $on) => $on ? ' checked' : '';
    echo '<header class="sa-h"><div><p class="crumb">SALES AGENT / SETTINGS</p><h1>Settings</h1></div></header>';
    echo '<form method="post" action="' . url('sales-settings') . '" class="sa-set">' . csrf_field();
    echo '<section class="card"><h2>How much it does each day</h2><div class="sa-row"><label class="field"><span>Messages to send by hand each day (send run target)</span><input name="run_target" type="number" min="1" max="100" value="' . (int) $c['run_target'] . '"></label><label class="field"><span>New leads to write to each day</span><input name="drafts_per_run" type="number" min="1" max="60" value="' . (int) $c['drafts_per_run'] . '"><small>Each costs about US$0.04 (analysis plus the message).</small></label><label class="field"><span>Contact lookups each day</span><input name="enrich_per_run" type="number" min="0" max="60" value="' . (int) $c['enrich_per_run'] . '"><small>Finds a phone or email for leads that have none. About US$0.02 each.</small></label></div></section>';
    echo '<section class="card"><h2>Spending limits</h2><div class="sa-row"><label class="field"><span>Most it may spend in one run (US$)</span><input name="per_run_usd" type="number" step="0.1" min="0.2" max="20" value="' . e((string) $c['per_run_usd']) . '"></label><label class="field"><span>Most it may spend in a month (US$)</span><input name="per_month_usd" type="number" step="1" min="1" max="500" value="' . e((string) $c['per_month_usd']) . '"></label></div><p class="muted small">These are hard stops on the Claude bill. The agent checks them before every call and keeps what it has found when it stops.</p></section>';
    echo '<section class="card"><h2>Cold email</h2><label class="sa-check"><input type="checkbox" name="cold_email" value="1"' . $chk(!empty($c['cold_email'])) . '> Allow first emails to businesses that have not written to us</label>';
    echo '<p class="sa-note warn">Leave this off while email goes through Hostinger. Their terms (section 12, No Spam Policy) forbid unsolicited commercial email without the recipient\'s prior consent, and they can suspend the mailbox or the whole hosting account, which also holds this website and admin. With it off, the agent makes first contact by WhatsApp, call script, job-post bid or forum answer, and uses email only to answer people who have replied or enquired.</p></section>';
    echo '<section class="card"><h2>Website enquiries</h2><label class="sa-check"><input type="checkbox" name="enquiries" value="1"' . $chk(!empty($c['enquiries'])) . '> Bring enquiries from neboolyte.com into the Sales pipeline and draft an answer to each new one</label>';
    echo '<p class="muted small">The answer waits for your approval in Today; nothing is sent by itself. Their message is read by the same AI service that drafts the other messages. An enquiry you delete is erased from Sales as well.</p></section>';
    echo '<section class="card"><h2>Email autopilot</h2>' . (empty($c['cold_email']) ? '<p class="muted small">These apply only when cold email is allowed above.</p>' : '') . '<div class="sa-row"><label class="field"><span>Who gets emails without your approval</span><select name="autopilot_tiers"><option value="all"' . ($c['autopilot_tiers'] === 'all' ? ' selected' : '') . '>Every qualified lead with an email (hot and maybe)</option><option value="hot"' . ($c['autopilot_tiers'] === 'hot' ? ' selected' : '') . '>Hot leads only; the rest wait for me</option></select></label><label class="field"><span>Most emails in one day</span><input name="max_per_day" type="number" min="1" max="100" value="' . (int) $c['max_per_day'] . '"><small>It still starts at 5 a day and grows by 2, so a new sender is not marked as spam.</small></label></div>';
    echo '<label class="sa-check"><input type="checkbox" name="strict_email" value="1"' . $chk((bool) $c['strict_email']) . '> Only auto-email an address that also appears on the business\'s own website or a public page <span class="muted small">(the careful reading of Australian spam law; others wait for your approval)</span></label>';
    echo '<p class="muted small">Switch autopilot on or off on the Agent tab. WhatsApp, calls and answers to replies are never sent automatically.</p></section>';
    echo '<section class="card"><h2>Who to look for</h2><p class="muted small">Sectors the free business database is searched for.</p><div class="sa-checks">';
    foreach (SA_SECTORS as $sname) echo '<label class="sa-check"><input type="checkbox" name="sectors[]" value="' . e($sname) . '"' . $chk(!in_array($sname, (array) $c['sectors_off'], true)) . '> ' . e($sname) . '</label>';
    echo '</div><label class="sa-check"><input type="checkbox" name="licences_on" value="1"' . $chk(!empty($c['licences_on'])) . '> Newly licensed businesses <span class="muted small">(New York City\'s public register: a licence issued in the last 45 days, with the phone number the business gave the city. Up to 4 a day, as call scripts.)</span></label>';
    echo '<label class="sa-check"><input type="checkbox" name="foursquare_on" value="1"' . $chk(!empty($c['foursquare_on'])) . '> Foursquare business database <span class="muted small">(free and open, about 100 million places. It stays idle until your free token is added: the steps are on the <a href="' . url('sales-agent') . '">Agent</a> page.)</span></label>';
    echo '<h2 class="sa-h2">Where</h2>';
    if (!$areas) echo '<p class="muted small">The list of areas appears after the agent\'s next sync.</p>';
    echo '<div class="sa-checks">';
    foreach ($areas as $an) echo '<label class="sa-check"><input type="checkbox" name="areas[]" value="' . e($an) . '"' . $chk(!in_array($an, (array) $c['areas_off'], true)) . '> ' . e($an) . '</label>';
    echo '</div>';
    foreach ((array) $c['extra_areas'] as $ea) echo '<p class="muted small">Added by you: ' . e($ea['name']) . ' <span class="mono">' . e($ea['bbox']) . '</span> <button class="btn small link" name="remove_area" value="' . e($ea['name']) . '">Remove</button></p>';
    echo '<details class="sa-redraft"><summary>Add a city or area anywhere in the world</summary><div class="sa-row"><label class="field"><span>Name</span><input name="area_name" maxlength="60" placeholder="Doha West Bay"></label><label class="field"><span>Box: west,south,east,north</span><input name="area_bbox" placeholder="51.50,25.30,51.56,25.36"></label><label class="field"><span>Market label</span><input name="area_market" maxlength="30" placeholder="Qatar"></label></div><p class="muted small">Get the four numbers at boundingbox.klokantech.com (choose CSV at the bottom left). Keep the box to one district: big boxes take long to download.</p></details></section>';
    echo '<section class="card"><h2>Your emails</h2><label class="field"><span>Identity line under every email</span><input name="footer_identity" maxlength="200" value="' . e((string) $c['footer_identity']) . '"><small>Australian spam law asks for your business name and a way to reach you. Add your ABN here, for example: Arfan, Neboolyte (ABN 00 000 000 000) · neboolyte.com · hello@neboolyte.com</small></label>';
    echo '<label class="field"><span>Send me a summary after each daily run</span><input name="summary_email" type="email" value="' . e((string) $c['summary_email']) . '" placeholder="you@example.com"><small>New leads, emails sent, replies and what needs you. Leave empty for none.</small></label></section>';
    echo '<p><button class="btn lemon">Save settings</button></p></form>';
    sa_foot();
}
