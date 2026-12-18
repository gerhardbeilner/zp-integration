#!/usr/bin/env bash
# Einmalig auf dem Portal-Server: richtet den Zugang zum Backend-Server ein,
# damit scripts/deploy.sh Datenbank-Änderungen und Funktionen automatisch einspielt.
# Aufruf: bash scripts/setup-backend-access.sh root@<Backend-IP>
set -euo pipefail

target="${1:-}"
PROJECT_DIR="${PROJECT_DIR:-/opt/apps/portal}"
BACKEND_SUPABASE_DIR="${BACKEND_SUPABASE_DIR:-/opt/supabase}"
[ -n "$target" ] || { echo "Aufruf: bash scripts/setup-backend-access.sh root@<Backend-IP>" >&2; exit 1; }
case "$target" in *[!A-Za-z0-9@._:-]*) echo "Ungültiges Ziel: $target" >&2; exit 1 ;; esac

key="$HOME/.ssh/id_ed25519"
mkdir -p "$HOME/.ssh" && chmod 700 "$HOME/.ssh"
[ -f "$key" ] || ssh-keygen -q -t ed25519 -N '' -f "$key" -C "portal-deploy"

if ! ssh -o BatchMode=yes -o ConnectTimeout=10 -o StrictHostKeyChecking=accept-new "$target" true 2>/dev/null; then
  echo "Bitte jetzt einmal das Passwort des Backend-Servers eingeben:"
  ssh-copy-id -i "$key.pub" -o StrictHostKeyChecking=accept-new "$target"
fi

ssh -o BatchMode=yes -o ConnectTimeout=10 "$target" \
  "test -d '$BACKEND_SUPABASE_DIR/volumes/functions' && docker exec supabase-db pg_isready -U postgres >/dev/null" || {
  echo "Zugang klappt, aber das Backend wurde unter $BACKEND_SUPABASE_DIR nicht gefunden." >&2
  exit 1
}

env_file="$PROJECT_DIR/.env.server"
[ -f "$env_file" ] || env_file="$PROJECT_DIR/.env"
[ -f "$env_file" ] || { echo "Server-Einstellungen fehlen in $PROJECT_DIR." >&2; exit 1; }
tmp="$(mktemp)"
grep -v '^BACKEND_SSH=' "$env_file" > "$tmp" || true
printf 'BACKEND_SSH=%s\n' "$target" >> "$tmp"
cat "$tmp" > "$env_file"
rm -f "$tmp"

echo "Backend-Zugang eingerichtet: $target"
echo "Ab jetzt gleicht ./scripts/deploy.sh das Backend automatisch ab."
