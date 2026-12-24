#!/bin/zsh
# ./scripts/schedule.sh on   -> run the agent every morning (launchd)
# ./scripts/schedule.sh off  -> stop the daily run
# ./scripts/schedule.sh      -> show whether it is on
set -e
DIR="$(cd "$(dirname "$0")/.." && pwd)"
PLIST="$HOME/Library/LaunchAgents/com.neboolyte.sales-agent.plist"
case "$1" in
  on)
    mkdir -p "$DIR/logs" "$HOME/Library/LaunchAgents"
    sed "s#__AGENT_DIR__#$DIR#g" "$DIR/scripts/com.neboolyte.sales-agent.plist" > "$PLIST"
    launchctl bootout "gui/$(id -u)" "$PLIST" 2>/dev/null || true
    launchctl bootstrap "gui/$(id -u)" "$PLIST"
    echo "Daily run is ON (06:30 local time). Logs: $DIR/logs/";;
  off)
    launchctl bootout "gui/$(id -u)" "$PLIST" 2>/dev/null || true
    rm -f "$PLIST"; echo "Daily run is OFF.";;
  *)
    if launchctl print "gui/$(id -u)/com.neboolyte.sales-agent" >/dev/null 2>&1; then echo "ON"; else echo "OFF"; fi;;
esac
