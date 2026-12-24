#!/bin/zsh
# Off-server backup of the lead store, for a computer that is NOT the server (your Mac).
# ./scripts/backup-schedule.sh on   -> every morning, copy the newest snapshot from the server and check it opens
# ./scripts/backup-schedule.sh off  -> stop
# ./scripts/backup-schedule.sh      -> show whether it is on, and the last result
set -e
DIR="$(cd "$(dirname "$0")/.." && pwd)"
PLIST="$HOME/Library/LaunchAgents/com.neboolyte.sales-agent-backup.plist"
case "$1" in
  on)
    mkdir -p "$DIR/logs" "$HOME/Library/LaunchAgents"
    cat > "$PLIST" <<EOP
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>com.neboolyte.sales-agent-backup</string>
  <key>ProgramArguments</key><array><string>$DIR/agent</string><string>backup-pull</string></array>
  <key>WorkingDirectory</key><string>$DIR</string>
  <key>StartCalendarInterval</key><dict><key>Hour</key><integer>7</integer><key>Minute</key><integer>35</integer></dict>
  <key>RunAtLoad</key><true/>
  <key>StandardOutPath</key><string>$DIR/logs/backup.log</string>
  <key>StandardErrorPath</key><string>$DIR/logs/backup.log</string>
</dict></plist>
EOP
    launchctl bootout "gui/$(id -u)" "$PLIST" 2>/dev/null || true
    launchctl bootstrap "gui/$(id -u)" "$PLIST"
    echo "Backup is ON: 07:35 every morning, and whenever this computer starts. Copies: $DIR/data/server-backups/  Log: $DIR/logs/backup.log";;
  off)
    launchctl bootout "gui/$(id -u)" "$PLIST" 2>/dev/null || true
    rm -f "$PLIST"; echo "Backup is OFF. Copies already made stay in $DIR/data/server-backups/";;
  *)
    if launchctl print "gui/$(id -u)/com.neboolyte.sales-agent-backup" >/dev/null 2>&1; then echo "ON"; else echo "OFF"; fi
    tail -n 3 "$DIR/logs/backup.log" 2>/dev/null || true;;
esac
