<?php
// Neboolyte admin: nightly job, run by hPanel cron (command line only, never from the web).
//   php <home>/domains/neboolyte.com/public_html/admin/lib/cron/nightly.php
// 1. Backs up the database to domains/<domain>/neboolyte-backups (outside the web root), keeps 14 days.
// 2. Deletes enquiries and chats older than the retention settings (won clients are kept).
// 3. Clears expired sessions and old sign-in attempts.
// 4. Emails the owner a short morning digest when there is something to act on.
// 5. Sends Growth Check re-check reminders (30 and 90 days after a saved plan, once each, never after "stop").
// 6. On Mondays: asks the AI for better playbook plays from the last 30 days of outcomes; they wait for approval.
// Test the learning step on any day with:  php nightly.php --force-learning

declare(strict_types=1);

if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require dirname(__DIR__) . '/core.php';
require dirname(__DIR__) . '/learning.php';

$db = nb_db();
if (!$db) { fwrite(STDERR, "No database\n"); exit(1); }
if ((int) setting('schema', '0') < NB_SCHEMA) nb_migrate();

// 1. Backup: plain SQL, gzipped, readable only by the account.
$dir = nb_conf_dir() . '/neboolyte-backups';
if (!is_dir($dir)) mkdir($dir, 0700, true);
@file_put_contents($dir . '/.htaccess', "Require all denied\n");
$file = $dir . '/neboolyte-' . gmdate('Y-m-d-His') . '.sql.gz';
$gz = gzopen($file, 'wb6');
gzwrite($gz, "-- Neboolyte backup " . gmdate('c') . "\nSET NAMES utf8mb4;\nSET FOREIGN_KEY_CHECKS = 0;\n");
foreach ($db->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN) as $t) {
    $create = $db->query("SHOW CREATE TABLE `$t`")->fetch(PDO::FETCH_NUM)[1];
    gzwrite($gz, "\nDROP TABLE IF EXISTS `$t`;\n$create;\n");
    $st = $db->query("SELECT * FROM `$t`", PDO::FETCH_ASSOC);
    foreach ($st as $row) {
        $vals = array_map(fn ($v) => $v === null ? 'NULL' : $db->quote((string) $v), array_values($row));
        gzwrite($gz, "INSERT INTO `$t` (`" . implode('`,`', array_keys($row)) . "`) VALUES (" . implode(',', $vals) . ");\n");
    }
}
gzclose($gz);
chmod($file, 0600);
$kept = 0;
foreach (glob($dir . '/neboolyte-*.sql.gz') ?: [] as $f) { if (filemtime($f) < time() - 14 * 86400) unlink($f); else $kept++; }

// 2. Retention (Australian Privacy Principle 11: do not keep personal data longer than needed).
$leadCut = gmdate('Y-m-d H:i:s', strtotime('-' . max(6, (int) setting('keep_leads_months', '24')) . ' months'));
$chatCut = gmdate('Y-m-d H:i:s', strtotime('-' . max(1, (int) setting('keep_chats_months', '12')) . ' months'));
$old = q("SELECT id FROM leads WHERE updated_at < ? AND stage != 'won'", [$leadCut])->fetchAll(PDO::FETCH_COLUMN);
foreach ($old as $id) { q('DELETE FROM lead_events WHERE lead_id = ?', [$id]); q('UPDATE chats SET lead_id = NULL WHERE lead_id = ?', [$id]); q('DELETE FROM leads WHERE id = ?', [$id]); }
$oldChats = q('SELECT id FROM chats WHERE last_at < ?', [$chatCut])->fetchAll(PDO::FETCH_COLUMN);
foreach ($oldChats as $id) { q('DELETE FROM chat_messages WHERE chat_id = ?', [$id]); q('DELETE FROM chats WHERE id = ?', [$id]); }

// 3. Housekeeping.
q('DELETE FROM sessions WHERE seen_at < ?', [gmdate('Y-m-d H:i:s', time() - 9 * 3600)]);
q('DELETE FROM login_attempts WHERE at < ?', [gmdate('Y-m-d H:i:s', time() - 90 * 86400)]);
q('DELETE FROM audit WHERE at < ?', [gmdate('Y-m-d H:i:s', time() - 2 * 365 * 86400)]);
q("UPDATE users SET invite_hash = NULL WHERE invite_expires < ? AND invite_hash IS NOT NULL", [now()]);

audit('nightly', 'system', 'backup ok, ' . $kept . ' kept; removed ' . count($old) . ' enquiries, ' . count($oldChats) . ' chats', 0);

// 4. Morning digest: only when something needs the owner.
$to = setting('notify_email');
$newN = (int) qv("SELECT COUNT(*) FROM leads WHERE stage = 'new'");
$due = (int) qv("SELECT COUNT(*) FROM leads WHERE follow_up IS NOT NULL AND follow_up <= ? AND stage NOT IN ('won','lost')", [gmdate('Y-m-d', time() + 10 * 3600)]);
if ($to !== '' && ($newN || $due)) {
    nb_mail($to, "Neboolyte: $newN new enquir" . ($newN === 1 ? 'y' : 'ies') . ", $due follow-up" . ($due === 1 ? '' : 's') . ' due',
        "Good morning.\n\n$newN enquir" . ($newN === 1 ? 'y is' : 'ies are') . " waiting for a first reply, and $due follow-up" . ($due === 1 ? ' is' : 's are') . " due today.\n\nOpen the admin: https://neboolyte.com/admin/\n");
}
// 5. Re-check reminders. 6. Weekly learning. Failures here never stop the backup and digest above.
try { $sentN = recheck_reminders(); echo "reminders: $sentN sent\n"; } catch (Throwable $e) { error_log('nb-reminders ' . $e->getMessage()); }
try { echo 'learning: ' . learning_weekly(in_array('--force-learning', $argv ?? [], true)) . "\n"; } catch (Throwable $e) { error_log('nb-learning ' . $e->getMessage()); }
echo "ok\n";
