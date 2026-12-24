<?php
// Neboolyte admin: what the Growth Check learns from (outcomes, benchmark, AI cost), the playbook suggestions
// that wait for approval, and the 30- and 90-day re-check reminders.
// Files live in domains/<domain>/neboolyte-ai-usage (outside the web root). public/api/intake.php writes bench.jsonl,
// the monthly cost logs and reports/; this file writes playbook-pending.json, playbook-overrides.json,
// reminders-sent.json and reminders-stop.json. Nothing reaches the public site without an owner's approval.

declare(strict_types=1);

if (realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) { http_response_code(404); exit; }

const NB_OUTCOMES = ['open' => 'Open', 'client' => 'Became a client', 'nofit' => 'Not a fit', 'noreply' => 'No reply'];
const NB_AREAS = ['offer' => 'Offer', 'found' => 'Found online', 'trust' => 'Trust', 'convert' => 'Converts', 'back' => 'Comes back', 'run' => 'Runs smoothly'];
const NB_LEARN_MODEL = 'claude-sonnet-5-5';
const NB_LEARN_PRICE = [2.0, 10.0]; // US$ per million tokens in / out, same table as api/intake.php

function nb_usage_dir(): string { return nb_conf_dir() . '/neboolyte-ai-usage'; }

/** The public site's host, for links in emails. Config value first, then the web request, then the main domain. */
function nb_site_host(): string {
    $h = strtolower((string) nb_config('site_host', ''));
    if ($h === '' && PHP_SAPI !== 'cli') $h = strtolower((string) ($_SERVER['HTTP_HOST'] ?? ''));
    return preg_match('/^[a-z0-9.-]{3,190}(:\d{2,5})?$/', $h) ? $h : 'neboolyte.com';
}

function outcome_badge(?string $o): string {
    $o = (string) $o;
    if ($o === '' || $o === 'open' || !isset(NB_OUTCOMES[$o])) return '';
    return ' <span class="badge oc-' . e($o) . '">' . e(NB_OUTCOMES[$o]) . '</span>';
}

// ---------- Small file helpers ----------
function nb_json_read(string $file, $default = []) {
    if (!is_file($file)) return $default;
    $v = json_decode((string) @file_get_contents($file), true);
    return is_array($v) ? $v : $default;
}
/** Writes through a temporary file and a rename, so a reader never sees half a file. */
function nb_json_write(string $file, $data): bool {
    $dir = dirname($file);
    if (!is_dir($dir) && !@mkdir($dir, 0700, true)) return false;
    $tmp = $file . '.' . bin2hex(random_bytes(4)) . '.tmp';
    if (@file_put_contents($tmp, json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), LOCK_EX) === false) return false;
    @chmod($tmp, 0600);
    return @rename($tmp, $file);
}
/** Runs $fn on each decoded line of a .jsonl file. */
function nb_jsonl_each(string $file, callable $fn): void {
    if (!is_file($file) || !($fp = @fopen($file, 'r'))) return;
    while (($line = fgets($fp)) !== false) { $r = json_decode($line, true); if (is_array($r)) $fn($r); }
    fclose($fp);
}

// ---------- Benchmark and AI cost ----------
/** Growth Check scores from bench.jsonl. $sinceDays limits to recent rows (0 = all time). */
function bench_stats(int $sinceDays = 0): array {
    $since = $sinceDays ? gmdate('Y-m-d', time() - $sinceDays * 86400) : '';
    $out = ['all' => 0, 'week' => 0, 'n' => 0, 'sum' => 0, 'cats' => [], 'areas' => array_fill_keys(array_keys(NB_AREAS), [0, 0])];
    $weekFrom = gmdate('Y-m-d', time() - 7 * 86400);
    nb_jsonl_each(nb_usage_dir() . '/bench.jsonl', function (array $r) use (&$out, $since, $weekFrom) {
        $at = (string) ($r['at'] ?? '');
        $out['all']++;
        if ($at >= $weekFrom) $out['week']++;
        if ($since !== '' && $at < $since) return;
        $o = (int) ($r['overall'] ?? 0);
        $cat = mb_substr(trim((string) ($r['cat'] ?? '')), 0, 60) ?: '(not given)';
        $out['n']++; $out['sum'] += $o;
        $out['cats'][$cat] = [($out['cats'][$cat][0] ?? 0) + 1, ($out['cats'][$cat][1] ?? 0) + $o];
        foreach ((array) ($r['s'] ?? []) as $k => $v) if (isset($out['areas'][$k]) && is_numeric($v)) { $out['areas'][$k][0]++; $out['areas'][$k][1] += (float) $v; }
    });
    uasort($out['cats'], fn ($a, $b) => $b[0] <=> $a[0]);
    return $out;
}

/** This month's AI spend from the per-call log. */
function ai_cost_month(?string $ym = null): array {
    $out = ['usd' => 0.0, 'calls' => 0, 'plans' => 0, 'check_usd' => 0.0, 'modes' => []];
    nb_jsonl_each(nb_usage_dir() . '/' . ($ym ?? gmdate('Y-m')) . '.jsonl', function (array $r) use (&$out) {
        $usd = (float) ($r['usd'] ?? 0); $mode = mb_substr((string) ($r['mode'] ?? '?'), 0, 20);
        $out['usd'] += $usd; $out['calls']++;
        $out['modes'][$mode] = [($out['modes'][$mode][0] ?? 0) + 1, ($out['modes'][$mode][1] ?? 0) + $usd];
        if ($mode !== 'learn') $out['check_usd'] += $usd;
        if ($mode === 'plan') $out['plans']++;
    });
    return $out;
}
function usd(float $v): string { return 'US$' . number_format($v, $v < 10 ? 2 : 0); }

// ---------- Playbook ----------
function playbook_pending(): array { return array_values(array_filter(nb_json_read(nb_usage_dir() . '/playbook-pending.json'), 'is_array')); }
function playbook_overrides(): array { return array_values(array_filter(nb_json_read(nb_usage_dir() . '/playbook-overrides.json'), 'is_array')); }

/** Words a play must never contain: prices, money amounts and promises of results. */
function play_risky(string $text): bool {
    return (bool) preg_match('/(\$|US\$|AU\$|AED|AUD|USD|£|€|\bprice[sd]?\b|\bpricing\b|\bcosts? (just|only)\b|\bguarantee|\bpromise|\b100\s?%)/i', $text);
}

/** Keeps only the playbook schema's fields, trimmed to sensible sizes. Null when the play is unusable or risky. */
function play_clean($p, string $source): ?array {
    if (!is_array($p)) return null;
    $s = fn ($v, int $n) => mb_substr(trim(preg_replace('/\s+/u', ' ', strip_tags((string) (is_scalar($v) ? $v : '')))), 0, $n);
    $list = function ($v, int $max, int $len) use ($s): array { $o = []; foreach (is_array($v) ? $v : [] as $x) { $x = $s($x, $len); if ($x !== '') $o[] = $x; } return array_slice(array_values(array_unique($o)), 0, $max); };
    $title = $s($p['title'] ?? '', 120);
    $steps = $list($p['steps'] ?? [], 8, 300);
    if ($title === '' || !$steps) return null;
    $id = strtolower(preg_replace('/[^a-z0-9]+/i', '-', $s($p['id'] ?? '', 60)));
    $id = trim($id, '-') ?: trim(strtolower(preg_replace('/[^a-z0-9]+/i', '-', $title)), '-');
    $tags = is_array($p['tags'] ?? null) ? $p['tags'] : [];
    $play = [
        'id' => mb_substr($id, 0, 60),
        'title' => $title,
        'when' => $s($p['when'] ?? '', 300),
        'steps' => $steps,
        'measure' => $s($p['measure'] ?? '', 300),
        'tags' => ['industries' => $list($tags['industries'] ?? [], 10, 40), 'stages' => $list($tags['stages'] ?? [], 6, 40), 'leaks' => $list($tags['leaks'] ?? [], 8, 40)],
        'source' => $s($p['source'] ?? $source, 120) ?: $source,
    ];
    if (play_risky(json_encode($play, JSON_UNESCAPED_UNICODE))) return null;
    return $play;
}

/** Owner decision on one pending play. Returns a short message for the screen. */
function playbook_decide(string $id, bool $approve): string {
    $dir = nb_usage_dir();
    $pending = playbook_pending(); $found = null; $rest = [];
    foreach ($pending as $p) { if ($found === null && (string) ($p['id'] ?? '') === $id) $found = $p; else $rest[] = $p; }
    if ($found === null) return 'That suggestion is no longer waiting.';
    if ($approve) {
        $play = play_clean($found, (string) ($found['source'] ?? 'weekly learning'));
        if (!$play) return 'That suggestion mentions prices or promises, so it cannot be approved. Reject it instead.';
        $over = array_values(array_filter(playbook_overrides(), fn ($o) => (string) ($o['id'] ?? '') !== $play['id']));
        $over[] = $play;
        if (!nb_json_write($dir . '/playbook-overrides.json', $over)) return 'Could not save the playbook file. Check the folder permissions.';
    }
    if (!nb_json_write($dir . '/playbook-pending.json', $rest)) return 'Could not update the suggestions file. Check the folder permissions.';
    audit($approve ? 'playbook_approve' : 'playbook_reject', $id, (string) ($found['title'] ?? ''));
    return $approve ? 'Approved. The Growth Check uses this play from now on.' : 'Rejected and discarded.';
}

// ---------- Re-check reminders ----------
function reminders_stop_list(): array { return array_values(array_filter(array_map(fn ($v) => strtolower(trim((string) $v)), nb_json_read(nb_usage_dir() . '/reminders-stop.json')))); }
function reminders_stopped(string $email): bool { return $email !== '' && in_array(strtolower(trim($email)), reminders_stop_list(), true); }
function reminders_stop_add(string $email): bool {
    $email = strtolower(trim($email));
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) return false;
    $list = reminders_stop_list();
    if (in_array($email, $list, true)) return true;
    $list[] = $email;
    return nb_json_write(nb_usage_dir() . '/reminders-stop.json', array_values(array_unique($list)));
}

/** Nightly: emails people whose saved Growth Check is 30 or 90 days old. Each reminder is sent once. Returns how many went out. */
function recheck_reminders(): int {
    $dir = nb_usage_dir();
    $files = glob($dir . '/reports/*.json') ?: [];
    if (!$files) return 0;
    $sentFile = $dir . '/reminders-sent.json';
    $sent = nb_json_read($sentFile);
    $stop = reminders_stop_list();
    $host = nb_site_host();
    $today = new DateTimeImmutable('today', new DateTimeZone('UTC'));
    $n = 0; $changed = false;
    foreach ($files as $f) {
        if (filemtime($f) < time() - 400 * 86400) continue; // far older than any reminder window
        $r = nb_json_read($f, null);
        if (!is_array($r) || empty($r['consent'])) continue;
        $id = (string) ($r['id'] ?? '');
        if (!preg_match('/^[a-z0-9]{16}$/', $id) || basename($f) !== $id . '.json') continue;
        $email = strtolower(trim((string) ($r['a']['email'] ?? '')));
        if (!filter_var($email, FILTER_VALIDATE_EMAIL) || in_array($email, $stop, true)) continue;
        $ts = strtotime((string) ($r['created'] ?? ''));
        if (!$ts) continue;
        $days = (int) (new DateTimeImmutable(gmdate('Y-m-d', $ts), new DateTimeZone('UTC')))->diff($today)->format('%r%a');
        foreach ([30, 90] as $mark) {
            // Day 30 or 90; up to two days late if a nightly run was missed. Never twice.
            if ($days < $mark || $days > $mark + 2 || isset($sent[$id . ':' . $mark])) continue;
            $name = trim(explode(' ', trim((string) ($r['a']['name'] ?? '')))[0] ?? '');
            $biz = trim((string) ($r['a']['biz'] ?? ''));
            $score = (int) ($r['plan']['overall'] ?? 0);
            $link = 'https://' . $host . '/neboolyte-ai?report=' . rawurlencode($id) . '&recheck=1';
            $body = 'Hi' . ($name !== '' ? ' ' . $name : '') . ",\n\n"
                . "It's been $mark days since your Neboolyte Growth Check" . ($biz !== '' ? ' for ' . $biz : '') . ".\n\n"
                . "Your last growth score: $score out of 100.\n\n"
                . "Take two minutes to re-check and see how far you've moved since then:\n$link\n\n"
                . "Neboolyte\nhttps://$host\n\n"
                . "Don't want these reminders? Reply to this email with \"stop\" and we won't send any more.\n";
            if (nb_mail($email, "Time for your $mark-day Growth Check", $body, (string) nb_config('smtp_user', ''))) {
                $sent[$id . ':' . $mark] = gmdate('Y-m-d'); $changed = true; $n++;
            }
        }
    }
    if ($changed) {
        $cut = gmdate('Y-m-d', time() - 200 * 86400);
        $sent = array_filter($sent, fn ($d) => (string) $d >= $cut);
        nb_json_write($sentFile, $sent);
    }
    return $n;
}

// ---------- Weekly learning ----------
/** Asks Claude for up to 5 new or better plays from the last 30 days of outcomes. Saves them for approval only. */
function learning_weekly(bool $force = false): string {
    if (!$force && gmdate('N') !== '1') return 'not Monday';
    if (!$force && setting('learning_last') === gmdate('Y-m-d')) return 'already ran today';
    $key = (string) nb_config('anthropic_key', '');
    if ($key === '' || !function_exists('curl_init')) return 'no key';
    $since = gmdate('Y-m-d H:i:s', time() - 30 * 86400);
    $rows = q("SELECT subject, data, outcome, outcome_service, outcome_result, recheck_score FROM leads WHERE outcome != 'open' AND outcome_at IS NOT NULL AND outcome_at > ? ORDER BY outcome_at DESC LIMIT 60", [$since])->fetchAll();
    if (count($rows) < 3) return 'fewer than 3 outcomes';

    // No names, emails or phone numbers leave the server: only scores, leaks, services and results.
    $outcomes = [];
    foreach ($rows as $r) {
        $d = json_decode((string) $r['data'], true) ?: [];
        $start = is_numeric($d['growth_score'] ?? null) ? (int) $d['growth_score'] : null;
        $outcomes[] = array_filter([
            'from_growth_check' => str_starts_with((string) $r['subject'], 'Growth Check') || str_starts_with((string) $r['subject'], 'Call booked from Growth Check'),
            'outcome' => NB_OUTCOMES[$r['outcome']] ?? $r['outcome'],
            'industry' => mb_substr((string) ($d['category'] ?? ($d['cat'] ?? ($d['industry'] ?? ''))), 0, 60),
            'score_at_start' => $start,
            'score_at_recheck' => $r['recheck_score'] === null ? null : (int) $r['recheck_score'],
            'score_change' => $start !== null && $r['recheck_score'] !== null ? (int) $r['recheck_score'] - $start : null,
            'biggest_leaks' => mb_substr(is_scalar($d['biggest_leaks'] ?? null) ? (string) $d['biggest_leaks'] : json_encode($d['biggest_leaks'] ?? ''), 0, 300),
            'suggested_fit' => mb_substr(is_scalar($d['suggested_fit'] ?? null) ? (string) $d['suggested_fit'] : '', 0, 200),
            'service_sold' => mb_substr((string) $r['outcome_service'], 0, 190),
            'result_after_90_days' => mb_substr((string) $r['outcome_result'], 0, 600),
        ], fn ($v) => $v !== null && $v !== '');
    }
    $b = bench_stats(30);
    $bench = ['checks_last_30_days' => $b['n'], 'average_score' => $b['n'] ? (int) round($b['sum'] / $b['n']) : null, 'by_industry' => [], 'area_averages' => []];
    foreach (array_slice($b['cats'], 0, 12, true) as $cat => [$cn, $cs]) $bench['by_industry'][$cat] = ['checks' => $cn, 'average' => (int) round($cs / $cn)];
    foreach ($b['areas'] as $k => [$an, $as]) if ($an) $bench['area_averages'][NB_AREAS[$k]] = (int) round($as / $an);
    $existing = array_map(fn ($p) => ['id' => $p['id'] ?? '', 'title' => $p['title'] ?? ''], playbook_overrides());

    $source = 'weekly learning ' . gmdate('Y-m-d');
    $system = 'You improve the playbook of Neboolyte\'s Growth Check, a free tool that scores a small business on six areas '
        . '(offer, found online, trust, converts, comes back, runs smoothly) and suggests plays to fix its biggest leaks. '
        . 'From the real outcomes and benchmark data given, suggest up to 5 new or improved plays that would have helped these businesses most. '
        . 'Write in plain, friendly English a busy business owner understands. Never mention prices, costs, fees, money amounts or packages, '
        . 'and never promise or guarantee results. To improve an existing play, reuse its id. '
        . 'Reply with only a JSON array, no other text. Each item: {"id": "short-kebab-id", "title": "...", "when": "when to use it", '
        . '"steps": ["3 to 6 short steps"], "measure": "how the owner sees it worked", "tags": {"industries": [], "stages": [], "leaks": ["offer|found|trust|convert|back|run"]}, "source": "' . $source . '"}.';
    $user = json_encode(['outcomes_last_30_days' => $outcomes, 'benchmark' => $bench, 'approved_plays' => $existing], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

    $ch = curl_init('https://api.anthropic.com/v1/messages');
    curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_POST => true, CURLOPT_TIMEOUT => 120, CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_HTTPHEADER => ['x-api-key: ' . $key, 'anthropic-version: 2026-10-21', 'content-type: application/json'],
        CURLOPT_POSTFIELDS => json_encode(['model' => NB_LEARN_MODEL, 'max_tokens' => 4000, 'system' => $system, 'messages' => [['role' => 'user', 'content' => $user]]], JSON_UNESCAPED_UNICODE)]);
    $resp = (string) curl_exec($ch); $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE); curl_close($ch);
    setting_set('learning_last', gmdate('Y-m-d'));
    $j = json_decode($resp, true);
    if ($status !== 200 || !is_array($j)) { error_log('nb-learning api ' . $status . ' ' . mb_substr($resp, 0, 300)); return 'api error ' . $status; }

    // Log the cost next to the Growth Check's own calls.
    $in = (int) ($j['usage']['input_tokens'] ?? 0); $outT = (int) ($j['usage']['output_tokens'] ?? 0);
    @file_put_contents(nb_usage_dir() . '/' . gmdate('Y-m') . '.jsonl', json_encode(['at' => gmdate('c'), 'mode' => 'learn', 'model' => NB_LEARN_MODEL, 'in' => $in, 'out' => $outT, 'searches' => 0,
        'usd' => round($in / 1e6 * NB_LEARN_PRICE[0] + $outT / 1e6 * NB_LEARN_PRICE[1], 5)]) . "\n", FILE_APPEND | LOCK_EX);

    $text = '';
    foreach ((array) ($j['content'] ?? []) as $c) if (($c['type'] ?? '') === 'text') $text .= (string) $c['text'];
    $added = learning_save_reply($text, $source);
    if ($added < 0) return 'no usable reply';
    audit('learning_weekly', 'playbook', $added . ' suggestions from ' . count($rows) . ' outcomes', 0);
    return $added . ' suggestions saved for approval';
}

/** Adds the plays in the model's reply to the pending list. Returns how many were added, or -1 if the reply had no JSON array. */
function learning_save_reply(string $text, string $source): int {
    $a = strpos($text, '['); $z = strrpos($text, ']');
    $plays = $a !== false && $z > $a ? json_decode(substr($text, $a, $z - $a + 1), true) : null;
    if (!is_array($plays)) return -1;
    $pending = playbook_pending(); $ids = array_column($pending, 'id'); $added = 0;
    foreach (array_slice($plays, 0, 5) as $p) {
        $p = play_clean($p, $source);
        if (!$p || in_array($p['id'], $ids, true)) continue;
        $pending[] = $p; $ids[] = $p['id']; $added++;
    }
    nb_json_write(nb_usage_dir() . '/playbook-pending.json', array_slice($pending, -20));
    return $added;
}
