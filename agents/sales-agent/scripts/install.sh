#!/bin/zsh
# Install (or update) the running copy of the agent in a permanent folder.
# Session worktrees can be deleted by the app, and with them git-ignored files
# (the lead database, .env). The running copy lives outside the repo so it survives.
#   ./scripts/install.sh            -> code to ~/neboolyte-sales-agent, data and .env moved there once
set -e
SRC="$(cd "$(dirname "$0")/.." && pwd)"
DEST="${SALES_AGENT_HOME:-$HOME/neboolyte-sales-agent}"
mkdir -p "$DEST"
rsync -a --delete --exclude .venv --exclude data --exclude logs --exclude digests --exclude reports \
  --exclude .env --exclude __pycache__ "$SRC/" "$DEST/"
for d in data logs digests reports; do
  if [ -d "$SRC/$d" ] && [ ! -e "$DEST/$d" ]; then mv "$SRC/$d" "$DEST/$d"; fi
  mkdir -p "$DEST/$d"
done
if [ -f "$SRC/.env" ] && [ ! -e "$DEST/.env" ]; then mv "$SRC/.env" "$DEST/.env"; chmod 600 "$DEST/.env"; fi
[ -x "$DEST/.venv/bin/python" ] || python3 -m venv "$DEST/.venv"
"$DEST/.venv/bin/pip" install -q -r "$DEST/requirements.txt"
echo "Installed to $DEST"
