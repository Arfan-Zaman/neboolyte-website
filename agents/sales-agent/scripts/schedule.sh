#!/bin/zsh
# ./scripts/schedule.sh on   -> run the agent every morning (launchd)
# ./scripts/schedule.sh off  -> stop the daily run
# ./scripts/schedule.sh      -> show whether it is on
set -e
DIR="$(cd "$(dirname "$0")/.." && pwd)"
PLIST="$HOME/Library/LaunchAgents/com.neboolyte.sales-agent.plist"
SYNC="$HOME/Library/LaunchAgents/com.neboolyte.sales-agent-sync.plist"
case "$1" in
  on)
    mkdir -p "$DIR/logs" "$HOME/Library/LaunchAgents"
    sed "s#__AGENT_DIR__#$DIR#g" "$DIR/scripts/com.neboolyte.sales-agent.plist" > "$PLIST"
    launchctl bootout "gui/$(id -u)" "$PLIST" 2>/dev/null || true
    launchctl bootstrap "gui/$(id -u)" "$PLIST"
    # Every 10 minutes: pick up decisions made in the admin and mirror the store there (no Claude calls).
    cat > "$SYNC" <<EOP
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>com.neboolyte.sales-agent-sync</string>
  <key>ProgramArguments</key><array><string>$DIR/agent</string><string>sync</string></array>
  <key>WorkingDirectory</key><string>$DIR</string>
  <key>StartInterval</key><integer>600</integer>
  <key>StandardOutPath</key><string>$DIR/logs/sync.out.log</string>
  <key>StandardErrorPath</key><string>$DIR/logs/sync.err.log</string>
</dict></plist>
EOP
    launchctl bootout "gui/$(id -u)" "$SYNC" 2>/dev/null || true
    launchctl bootstrap "gui/$(id -u)" "$SYNC"
    echo "Daily run is ON (06:30 local time). Logs: $DIR/logs/";;
  off)
    launchctl bootout "gui/$(id -u)" "$PLIST" 2>/dev/null || true
    launchctl bootout "gui/$(id -u)" "$SYNC" 2>/dev/null || true
    rm -f "$PLIST" "$SYNC"; echo "Daily run and admin sync are OFF.";;
  *)
    if launchctl print "gui/$(id -u)/com.neboolyte.sales-agent" >/dev/null 2>&1; then echo "ON"; else echo "OFF"; fi;;
esac
