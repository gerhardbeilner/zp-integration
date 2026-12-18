#!/usr/bin/env bash
# Portal-Deploy: Node.js, gesicherte Einstellungen, Backend-Abgleich und Rückkehr zum alten Release.
set -euo pipefail

PROJECT_DIR="${PROJECT_DIR:-/opt/apps/portal}"
REPO_BRANCH="${REPO_BRANCH:-main}"
REPO_URL="${REPO_URL:-https://github.com/gerhardbeilner/github-project-integration.git}"
SERVICE_NAME="${SERVICE_NAME:-portal.service}"
PORT="${PORT:-3000}"
RELEASES_DIR="${RELEASES_DIR:-$PROJECT_DIR/.releases}"
ACTIVE_RELEASE_LINK="${ACTIVE_RELEASE_LINK:-$PROJECT_DIR/.current}"
PORTAL_DOMAIN="${PORTAL_DOMAIN:-portalmitarbeiter.com}"

log() { printf '\n▸ %s\n' "$*"; }
warn() { printf '  ! %s\n' "$*" >&2; }
env_file_value() {
  local value
  value="$(grep -E "^${1}=" "$ENV_FILE" | tail -n1 | cut -d= -f2- || true)"
  value="${value%$'\r'}"
  value="${value#\"}"; value="${value%\"}"
  value="${value#\'}"; value="${value%\'}"
  printf '%s' "$value"
}
restore_settings() {
  local file
  for file in .env .env.server; do
    [ ! -f "$backup/$file" ] || cp -a "$backup/$file" "$PROJECT_DIR/$file"
  done
}
finish() {
  local status=$?
  trap - EXIT
  if [ -n "${backup:-}" ]; then
    restore_settings || status=1
  fi
  if [ "${switched:-0}" = 1 ] && [ "${healthy:-0}" != 1 ]; then
    warn "Neue Version konnte nicht bestätigt werden. Stelle bisheriges Release wieder her."
    ln -sfn "$old_release" "$ACTIVE_RELEASE_LINK" || status=1
    systemctl restart "$SERVICE_NAME" || status=1
    journalctl -u "$SERVICE_NAME" -n 30 --no-pager || true
    status=1
  fi
  [ "$status" = 0 ] || warn "Deploy abgebrochen. Sicherung: ${backup:-noch nicht angelegt}"
  exit "$status"
}

backend_ssh() {
  ssh -o BatchMode=yes -o ConnectTimeout=10 -o StrictHostKeyChecking=accept-new "$BACKEND_SSH" "$@"
}
# Spielt fehlende Datenbank-Änderungen und geänderte Backend-Funktionen ein,
# bevor die neue Portal-Version aktiv wird. Bei Fehlern bleibt die alte aktiv.
sync_backend() {
  local mig_dir="$PROJECT_DIR/supabase/manual-migrations" fn_dir="$PROJECT_DIR/supabase/functions"
  local state="$PROJECT_DIR/.deploy-migrations-applied" known pending name file stage fn_hash remote_hash
  BACKEND_SSH="${BACKEND_SSH:-$(env_file_value BACKEND_SSH)}"
  BACKEND_SUPABASE_DIR="${BACKEND_SUPABASE_DIR:-$(env_file_value BACKEND_SUPABASE_DIR)}"
  BACKEND_SUPABASE_DIR="${BACKEND_SUPABASE_DIR:-/opt/supabase}"
  known="$backup/known-migrations.txt"
  { [ ! -f "$state" ] || cat "$state"; } > "$known"

  if [ -z "$BACKEND_SSH" ]; then
    pending="$(list_pending "$mig_dir" "$known")"
    if [ -n "$pending" ]; then
      warn "Neue Datenbank-Änderungen warten, aber der Backend-Zugang ist nicht eingerichtet:"
      printf '%s\n' "$pending" | sed 's/^/      /' >&2
      warn "Einmalig ausführen: bash scripts/setup-backend-access.sh root@<Backend-IP>"
      warn "Bisherige Version bleibt aktiv."
      exit 1
    fi
    warn "Backend-Zugang nicht eingerichtet: Backend-Funktionen werden nicht abgeglichen."
    warn "Einmalig ausführen: bash scripts/setup-backend-access.sh root@<Backend-IP>"
    return 0
  fi

  command -v ssh >/dev/null || { warn "ssh fehlt."; exit 1; }
  backend_ssh "test -d '$BACKEND_SUPABASE_DIR'" || {
    warn "Backend $BACKEND_SSH nicht erreichbar oder $BACKEND_SUPABASE_DIR fehlt. Bisherige Version bleibt aktiv."; exit 1;
  }
  backend_ssh "cat '$BACKEND_SUPABASE_DIR/.migrations-applied' 2>/dev/null || true" >> "$known"
  pending="$(list_pending "$mig_dir" "$known")"
  if [ -n "$pending" ] && [ ! -s "$known" ]; then
    warn "Der Datenbankstand ist unbekannt (keine Liste eingespielter Änderungen). Nichts wird automatisch eingespielt."
    exit 1
  fi
  fn_hash=""
  if [ -d "$fn_dir" ]; then
    fn_hash="$(cd "$fn_dir" && find . -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum | sha256sum | cut -d' ' -f1)"
  fi
  remote_hash="$(backend_ssh "cat '$BACKEND_SUPABASE_DIR/.portal-functions-version' 2>/dev/null || true")"

  if [ -z "$pending" ] && { [ -z "$fn_hash" ] || [ "$fn_hash" = "$remote_hash" ]; }; then
    printf '  Backend ist aktuell.\n'
  else
    stage="$backup/backend-sync"
    mkdir -p "$stage/migrations"
    for name in $pending; do cp "$mig_dir/$name" "$stage/migrations/$name"; done
    if [ -n "$fn_hash" ] && [ "$fn_hash" != "$remote_hash" ]; then
      [ -f "$fn_dir/main/index.ts" ] || { warn "supabase/functions/main/index.ts fehlt."; exit 1; }
      cp -a "$fn_dir" "$stage/functions"
    fi
    [ -z "$pending" ] || printf '  Neue Datenbank-Änderungen: %s\n' "$(printf '%s\n' "$pending" | wc -l | tr -d ' ')"
    [ ! -d "$stage/functions" ] || printf '  Backend-Funktionen werden aktualisiert.\n'
    tar -C "$stage" -cf - . | backend_ssh "rm -rf '$BACKEND_SUPABASE_DIR/.portal-sync' && mkdir -p '$BACKEND_SUPABASE_DIR/.portal-sync' && tar -C '$BACKEND_SUPABASE_DIR/.portal-sync' -xf -"
    backend_ssh bash -s -- "$BACKEND_SUPABASE_DIR" "$fn_hash" <<'REMOTE' || { warn "Backend-Abgleich fehlgeschlagen. Bisherige Version bleibt aktiv."; exit 1; }
set -euo pipefail
dir="$1"; fn_hash="$2"; stage="$dir/.portal-sync"
db="${BACKEND_DB_CONTAINER:-supabase-db}"
state="$dir/.migrations-applied"
touch "$state"
if ls "$stage"/migrations/*.sql >/dev/null 2>&1; then
  mkdir -p "$dir/backups"
  dump="$dir/backups/pre-deploy-$(date +%Y%m%d-%H%M%S).sql.gz"
  echo "  Datenbank-Sicherung: $dump"
  docker exec "$db" pg_dump -U postgres -d postgres </dev/null | gzip > "$dump"
  for sql in $(ls "$stage"/migrations/*.sql | sort); do
    name="$(basename "$sql")"
    echo "  Spiele ein: $name"
    docker exec -i "$db" psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 --single-transaction -q < "$sql"
    echo "$name" >> "$state"
  done
  docker exec "$db" psql -U supabase_admin -d postgres -c "NOTIFY pgrst, 'reload schema';" </dev/null >/dev/null || true
  docker restart "${BACKEND_REST_CONTAINER:-supabase-rest}" </dev/null >/dev/null || true
fi
if [ -d "$stage/functions" ]; then
  mkdir -p "$dir/volumes/functions"
  rm -rf "$dir/volumes/functions.previous"
  cp -a "$dir/volumes/functions" "$dir/volumes/functions.previous"
  # Überlagern statt ersetzen: nur auf dem Server vorhandene Funktionen bleiben.
  cp -a "$stage/functions/." "$dir/volumes/functions/"
  docker restart "${BACKEND_FUNCTIONS_CONTAINER:-supabase-edge-functions}" </dev/null >/dev/null
  printf '%s\n' "$fn_hash" > "$dir/.portal-functions-version"
  echo "  Backend-Funktionen aktualisiert."
fi
rm -rf "$stage"
REMOTE
  fi
  # Lokale Merkliste mit dem Backend abgleichen.
  { cat "$known"; printf '%s\n' $pending; } | sed '/^$/d' | LC_ALL=C sort -u > "$state.tmp"
  mv "$state.tmp" "$state"
}
# Geänderte Website-Themes: Landing-Server holen sie sich nach dieser Markierung selbst (binnen ca. 1 Minute).
request_theme_resync() {
  local themes="$PROJECT_DIR/src/landing-themes" marker="$PROJECT_DIR/.deploy-themes-version" hash
  [ -d "$themes" ] || return 0
  hash="$(cd "$themes" && find . -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum | sha256sum | cut -d' ' -f1)"
  [ "$hash" != "$(cat "$marker" 2>/dev/null || true)" ] || { printf '  Websites sind aktuell.\n'; return 0; }
  if [ -z "${BACKEND_SSH:-}" ]; then
    warn "Websites geändert, aber ohne Backend-Zugang nicht an die Landing-Server gemeldet."
    return 0
  fi
  if backend_ssh "docker exec ${BACKEND_DB_CONTAINER:-supabase-db} psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -q -c 'update public.landing_servers set themes_resync_requested_at = now()'" </dev/null; then
    printf '%s\n' "$hash" > "$marker"
    printf '  Geänderte Websites an die Landing-Server gemeldet.\n'
  else
    warn "Geänderte Websites konnten nicht an die Landing-Server gemeldet werden."
  fi
}
list_pending() {
  local file name
  [ -d "$1" ] || return 0
  for file in "$1"/*.sql; do
    [ -f "$file" ] || continue
    name="$(basename "$file")"
    grep -qxF "$name" "$2" || printf '%s\n' "$name"
  done
}

# Die Funktion wird vor dem Git-Update vollständig eingelesen.
main() {
  cd "$PROJECT_DIR"
  for cmd in node npm git curl systemctl flock; do
    command -v "$cmd" >/dev/null || { warn "$cmd fehlt."; exit 1; }
  done
  # Immer mit dem neuesten Deploy-Skript arbeiten, auch wenn es sich gerade geändert hat.
  if [ "${DEPLOY_SELF_UPDATED:-0}" != 1 ]; then
    git remote set-url origin "$REPO_URL"
    git fetch origin "$REPO_BRANCH"
    latest="$(mktemp)"
    if git show FETCH_HEAD:scripts/deploy.sh > "$latest" 2>/dev/null && [ -s "$latest" ] && ! cmp -s "$latest" "$0"; then
      printf 'Neueres Deploy-Skript gefunden, starte damit neu.\n'
      DEPLOY_SELF_UPDATED=1 exec bash "$latest" "$@"
    fi
    rm -f "$latest"
  fi
  exec 9>"$PROJECT_DIR/.deploy.lock"
  flock -n 9 || { warn "Ein anderer Deploy läuft bereits."; exit 1; }
  ENV_FILE="$PROJECT_DIR/.env.server"
  [ -f "$ENV_FILE" ] || ENV_FILE="$PROJECT_DIR/.env"
  [ -f "$ENV_FILE" ] || { warn "Server-Einstellungen fehlen."; exit 1; }
  old_release="$(readlink -f "$ACTIVE_RELEASE_LINK")"
  [ -d "$old_release/.output" ] || { warn "Bisheriges Release fehlt: $ACTIVE_RELEASE_LINK"; exit 1; }
  umask 077
  backup="$PROJECT_DIR/.deploy-backups/$(date +%Y%m%d-%H%M%S)-$$"
  mkdir -p "$backup"
  trap finish EXIT
  trap 'exit 130' INT
  trap 'exit 143' TERM
  for file in .env .env.server; do
    [ ! -f "$file" ] || cp -a "$file" "$backup/$file"
  done
  git diff --binary > "$backup/local-changes.patch"
  git rev-parse HEAD > "$backup/previous-commit.txt"
  printf '%s\n' "$old_release" > "$backup/previous-release.txt"

  log "1/5: Aktuellen Stand herunterladen"
  git remote set-url origin "$REPO_URL"
  git fetch origin "$REPO_BRANCH"
  git reset --hard FETCH_HEAD
  restore_settings

  log "2/5: Backend abgleichen (Datenbank-Änderungen und Funktionen)"
  sync_backend

  log "3/5: Neue Version mit Node.js vorbereiten"
  export VITE_SUPABASE_URL="$(env_file_value VITE_SUPABASE_URL)"
  export SUPABASE_URL="$(env_file_value SUPABASE_URL)"
  export VITE_SUPABASE_PUBLISHABLE_KEY="$(env_file_value VITE_SUPABASE_PUBLISHABLE_KEY)"
  export SUPABASE_PUBLISHABLE_KEY="$(env_file_value SUPABASE_PUBLISHABLE_KEY)"
  [ -n "$VITE_SUPABASE_URL" ] && [ -n "$VITE_SUPABASE_PUBLISHABLE_KEY" ] || {
    warn "Anmelde-Konfiguration fehlt. Bisherige Version bleibt aktiv."; exit 1;
  }
  npm install --no-package-lock --include=dev
  NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=1536}" npm run build
  test -f "$PROJECT_DIR/.output/server/index.mjs"
  test -d "$PROJECT_DIR/.output/public"

  log "4/5: Neue Version aktivieren"
  release_dir="$RELEASES_DIR/$(date +%Y%m%d-%H%M%S)-$$"
  mkdir -p "$release_dir"
  cp -a "$PROJECT_DIR/.output" "$release_dir/.output"
  switched=1
  ln -sfn "$release_dir" "$ACTIVE_RELEASE_LINK"
  systemctl restart "$SERVICE_NAME"
  for attempt in $(seq 1 20); do
    code="$(curl --max-time 3 -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/login" || true)"
    if [ "$code" = 200 ] && systemctl is-active --quiet "$SERVICE_NAME"; then
      healthy=1
      break
    fi
    sleep 2
  done
  [ "${healthy:-0}" = 1 ] || { warn "Anmeldeseite antwortet nicht korrekt."; exit 1; }

  log "5/5: Websites und Zeitpläne abgleichen"
  request_theme_resync
  if command -v crontab >/dev/null; then
    cron="$(crontab -l 2>/dev/null || true)"
    if ! printf '%s' "$cron" | grep -q 'lead-mailing-cron'; then
      REPO_DIR="$PROJECT_DIR" PORTAL_DOMAIN="$PORTAL_DOMAIN" bash "$PROJECT_DIR/scripts/setup-lead-cron.sh" || warn "Lead-Zeitplan nicht eingerichtet."
    fi
    if ! printf '%s' "$cron" | grep -q 'auto-assign-cron'; then
      REPO_DIR="$PROJECT_DIR" PORTAL_DOMAIN="$PORTAL_DOMAIN" bash "$PROJECT_DIR/scripts/setup-auto-assign-cron.sh" || warn "Zuweisungs-Zeitplan nicht eingerichtet."
    fi
  fi
  # Landing-Server ziehen geänderte Websites selbst; Bot-Server werden hier nicht verändert.
  printf '\nNEUE VERSION AKTIV: %s\n' "$release_dir"
  printf 'Sicherung: %s\n' "$backup"
}
main "$@"; exit $?
