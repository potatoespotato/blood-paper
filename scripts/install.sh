#!/usr/bin/env bash
# Adds Paper to the application menu and lets systemd start it on demand, all for the current user.
#   scripts/install.sh [--port N]   install, or update after moving the project
#   scripts/install.sh --remove     take everything back; settings and saved places stay
set -euo pipefail
cd "$(dirname "$0")/.."
bin="$PWD/paper"
port=7410
data="${XDG_DATA_HOME:-$HOME/.local/share}"
units="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
desktop="$data/applications/paper-blood.desktop"
icon="$data/icons/hicolor/scalable/apps/paper-blood.svg"

case "${1:-}" in
  "") ;;
  --port) port="${2:?a port number}"; [[ "$port" =~ ^[0-9]+$ ]] || { echo "not a port: $port" >&2; exit 2; } ;;
  --remove)
    systemctl --user disable --now paper-blood.socket || true
    systemctl --user stop paper-blood.service || true
    rm -f "$desktop" "$icon" "$units/paper-blood.socket" "$units/paper-blood.service"
    systemctl --user daemon-reload
    echo "removed"
    exit ;;
  *) echo "usage: scripts/install.sh [--port N | --remove]" >&2; exit 2 ;;
esac

[[ -x "$bin" ]] || { echo "build it first: scripts/build.sh" >&2; exit 1; }
# Its own socket may hold the port already; anything else must go first.
if ! systemctl --user is-active --quiet paper-blood.socket && [[ -n "$(ss -Hltn "sport = :$port")" ]]; then
  echo "port $port is taken:" >&2
  ss -Hltnp "sport = :$port" >&2
  echo "stop that program, or choose another port with --port" >&2
  exit 1
fi

mkdir -p "$units" "$(dirname "$desktop")" "$(dirname "$icon")"
cat > "$units/paper-blood.socket" <<UNIT
[Unit]
Description=Paper, on demand

[Socket]
ListenStream=127.0.0.1:$port

[Install]
WantedBy=sockets.target
UNIT
cat > "$units/paper-blood.service" <<UNIT
[Unit]
Description=Paper, a viewer for Markdown and code
Requires=paper-blood.socket

[Service]
ExecStart="$bin" --no-open
UNIT
cp share/paper.svg "$icon"
cat > "$desktop" <<ENTRY
[Desktop Entry]
Type=Application
Name=Paper
Comment=Markdown, code and diagrams
Exec=xdg-open http://paper.localhost:$port/
Icon=paper-blood
Terminal=false
Categories=Utility;Viewer;
Keywords=markdown;md;mermaid;docs;code;
ENTRY
systemctl --user daemon-reload
systemctl --user enable paper-blood.socket
systemctl --user restart paper-blood.socket
echo "Paper is in the menu and at http://paper.localhost:$port/"
