#!/usr/bin/env bash
# =============================================================================
#  setup-all-in-one.sh — Neue, LEERE Instanz einrichten
#  Keine alten Daten: neue Schlüssel, nur das leere Datenbank-Gerüst.
#
#  ROLE=backend   Datenbank, Logins, Dateien (Supabase) + nginx/HTTPS für API_DOMAIN
#  ROLE=frontend  Mitarbeiter-/Admin-Portal + nginx/HTTPS für PORTAL_DOMAIN + Zeitpläne
#  ROLE=all       alles auf einem Host (Backend + Portal + WebID), wie früher
#
#  Vier-Server-Aufteilung (docs/NEUINSTANZ.md):
#   1) Backend:   ROLE=backend  API_DOMAIN=api.example.com PORTAL_DOMAIN=example.com \
#                 ADMIN_EMAIL=… FRONTEND_IP=… bash scripts/setup-all-in-one.sh
#      → schreibt /root/frontend.env (nur Adresse + Schlüssel fürs Portal)
#   2) Frontend:  scp root@<backend>:/root/frontend.env /root/frontend.env
#                 ROLE=frontend PORTAL_DOMAIN=example.com API_DOMAIN=api.example.com \
#                 ADMIN_EMAIL=… bash scripts/setup-all-in-one.sh
#   WebID läuft auf dem Landing-Server: scripts/setup-webid-on-landing.sh
#
#  Debian/Ubuntu (apt) und AlmaLinux/Rocky (dnf) werden automatisch erkannt.
#  Sicher wiederholbar: vorhandene Schlüssel und Datenbank bleiben erhalten.
# =============================================================================
set -euo pipefail

ROLE="${ROLE:-all}"
case "$ROLE" in all|backend|frontend) ;; *) echo "ROLE muss all, backend oder frontend sein." >&2; exit 1;; esac
: "${PORTAL_DOMAIN:?PORTAL_DOMAIN fehlt (z. B. portalfuermitarbeiter.com)}"
: "${API_DOMAIN:?API_DOMAIN fehlt (z. B. api.portalfuermitarbeiter.com)}"
: "${ADMIN_EMAIL:?ADMIN_EMAIL fehlt (für HTTPS-Zertifikate)}"
if [ "$ROLE" = all ]; then : "${WEBID_DOMAIN:?WEBID_DOMAIN fehlt (z. B. webid.example.de)}"; fi
# www.<domain> zusätzlich bedienen, wenn PORTAL_DOMAIN eine Hauptdomain ist (example.com)
PORTAL_WWW="${PORTAL_WWW:-auto}"
if [ "$PORTAL_WWW" = auto ]; then
  [ "$(printf '%s' "$PORTAL_DOMAIN" | tr -cd '.' | wc -c)" = 1 ] && PORTAL_WWW=yes || PORTAL_WWW=no
fi
BACKUP_SERVER_IP="${BACKUP_SERVER_IP:-}"
FRONTEND_IP="${FRONTEND_IP:-}"
LANDING_SERVER_IP="${LANDING_SERVER_IP:-}"
REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
SUPABASE_DIR="${SUPABASE_DIR:-/opt/supabase}"
PORTAL_DIR="${PORTAL_DIR:-/opt/apps/portal}"
WEBID_DIR="${WEBID_DIR:-/opt/apps/webid-sim}"
SECRETS_FILE="$SUPABASE_DIR/.instance-secrets"
FRONTEND_ENV_FILE="${FRONTEND_ENV_FILE:-/root/frontend.env}"

has_backend()  { [ "$ROLE" = all ] || [ "$ROLE" = backend ]; }
has_frontend() { [ "$ROLE" = all ] || [ "$ROLE" = frontend ]; }

log()  { printf "\n\033[1;36m▸ %s\033[0m\n" "$*"; }
ok()   { printf "\033[1;32m  ✓ %s\033[0m\n" "$*"; }
warn() { printf "\033[1;33m  ! %s\033[0m\n" "$*"; }

# ── 1) Pakete ──────────────────────────────────────────────────────────────
log "1/8  Pakete (Rolle: $ROLE)"
if command -v apt-get >/dev/null; then
  PM=apt
  apt-get update -qq
  apt-get install -y -qq git curl unzip openssl ca-certificates nginx certbot python3-certbot-nginx ufw python3 iptables
  command -v node >/dev/null || { curl -fsSL https://deb.nodesource.com/setup_22.x | bash -; apt-get install -y -qq nodejs; }
elif command -v dnf >/dev/null; then
  PM=dnf
  dnf install -y -q epel-release || true
  dnf install -y -q git curl unzip openssl nginx certbot python3-certbot-nginx firewalld python3 tar iptables
  command -v node >/dev/null || { curl -fsSL https://rpm.nodesource.com/setup_22.x | bash -; dnf install -y -q nodejs; }
  setsebool -P httpd_can_network_connect 1 2>/dev/null || true
else
  echo "Weder apt noch dnf gefunden." >&2; exit 1
fi
if has_backend; then
  command -v docker >/dev/null || curl -fsSL https://get.docker.com | sh
  systemctl enable --now docker
fi
if ! command -v bun >/dev/null; then
  curl -fsSL https://bun.sh/install | bash
  ln -sf /root/.bun/bin/bun /usr/local/bin/bun
fi
ok "Pakete bereit ($PM)"

# ── 2) Backend-Stack mit NEUEN Schlüsseln ──────────────────────────────────
if has_backend; then
log "2/8  Backend-Stack in $SUPABASE_DIR"
if [ ! -f "$SUPABASE_DIR/docker-compose.yml" ]; then
  tmp="$(mktemp -d)"
  git clone --depth 1 https://github.com/supabase/supabase "$tmp/sb"
  mkdir -p "$SUPABASE_DIR"
  cp -a "$tmp/sb/docker/." "$SUPABASE_DIR/"
  rm -rf "$tmp"
  cp "$SUPABASE_DIR/.env.example" "$SUPABASE_DIR/.env"
fi

b64url() { openssl base64 -A | tr '+/' '-_' | tr -d '='; }
make_jwt() { # $1=role $2=secret
  local h p s now exp
  now=$(date +%s); exp=$((now + 10*365*24*3600))
  h=$(printf '{"alg":"HS256","typ":"JWT"}' | b64url)
  p=$(printf '{"role":"%s","iss":"supabase","iat":%d,"exp":%d}' "$1" "$now" "$exp" | b64url)
  s=$(printf '%s.%s' "$h" "$p" | openssl dgst -sha256 -hmac "$2" -binary | b64url)
  printf '%s.%s.%s' "$h" "$p" "$s"
}
rnd() { openssl rand -hex "$1"; }

if [ ! -f "$SECRETS_FILE" ]; then
  JWT_SECRET=$(rnd 32)
  cat > "$SECRETS_FILE" <<EOF
POSTGRES_PASSWORD=$(rnd 24)
JWT_SECRET=$JWT_SECRET
ANON_KEY=$(make_jwt anon "$JWT_SECRET")
SERVICE_ROLE_KEY=$(make_jwt service_role "$JWT_SECRET")
DASHBOARD_PASSWORD=$(rnd 16)
SECRET_KEY_BASE=$(rnd 32)
VAULT_ENC_KEY=$(rnd 16)
PG_META_CRYPTO_KEY=$(rnd 16)
LOGFLARE_PUBLIC_ACCESS_TOKEN=$(rnd 24)
LOGFLARE_PRIVATE_ACCESS_TOKEN=$(rnd 24)
EOF
  chmod 600 "$SECRETS_FILE"
  ok "Neue Schlüssel erzeugt → $SECRETS_FILE (in den Passwortmanager übernehmen!)"
else
  ok "Vorhandene Schlüssel wiederverwendet"
fi
# shellcheck disable=SC1090
. "$SECRETS_FILE"

setenv() { # in .env setzen oder ergänzen
  if grep -q "^$1=" "$SUPABASE_DIR/.env"; then
    sed -i "s|^$1=.*|$1=$2|" "$SUPABASE_DIR/.env"
  else echo "$1=$2" >> "$SUPABASE_DIR/.env"; fi
}
for k in POSTGRES_PASSWORD JWT_SECRET ANON_KEY SERVICE_ROLE_KEY DASHBOARD_PASSWORD SECRET_KEY_BASE VAULT_ENC_KEY PG_META_CRYPTO_KEY LOGFLARE_PUBLIC_ACCESS_TOKEN LOGFLARE_PRIVATE_ACCESS_TOKEN; do
  setenv "$k" "${!k}"
done
REDIRECTS="https://$PORTAL_DOMAIN/**"
[ "$PORTAL_WWW" = yes ] && REDIRECTS="$REDIRECTS,https://www.$PORTAL_DOMAIN/**"
setenv DASHBOARD_USERNAME admin
setenv SITE_URL "https://$PORTAL_DOMAIN"
setenv API_EXTERNAL_URL "https://$API_DOMAIN"
setenv SUPABASE_PUBLIC_URL "https://$API_DOMAIN"
setenv ADDITIONAL_REDIRECT_URLS "$REDIRECTS"
setenv ENABLE_EMAIL_AUTOCONFIRM false
setenv DISABLE_SIGNUP false
chmod 600 "$SUPABASE_DIR/.env"

# Edge Functions des Portals
mkdir -p "$SUPABASE_DIR/volumes/functions"
cp -a "$REPO_DIR/supabase/functions/." "$SUPABASE_DIR/volumes/functions/"

(cd "$SUPABASE_DIR" && docker compose pull -q && docker compose up -d)
for i in $(seq 1 60); do
  docker exec supabase-db pg_isready -U postgres >/dev/null 2>&1 && break; sleep 3
done
ok "Backend läuft"

# Docker veröffentlicht Ports an der Firewall vorbei: Datenbank, Gateway und
# Analytics von außen sperren (nginx erreicht Kong lokal über 127.0.0.1).
log "2b/8 Port-Wächter für Datenbank und Gateway"
cat > /usr/local/sbin/portal-port-guard <<'GUARD'
#!/usr/bin/env bash
# Sperrt von außen: 5432/6543 (Datenbank), 8000/8443 (Gateway), 4000 (Analytics).
set -u
iptables -N DOCKER-USER 2>/dev/null || true
iptables -F DOCKER-USER
iptables -A DOCKER-USER -i lo -j RETURN
for p in 5432 6543 8000 8443 4000; do
  iptables -A DOCKER-USER -m conntrack --ctstate NEW --ctorigdstport "$p" ! -s 127.0.0.0/8 -j DROP
done
iptables -A DOCKER-USER -j RETURN
GUARD
chmod 755 /usr/local/sbin/portal-port-guard
cat > /etc/systemd/system/portal-port-guard.service <<'UNIT'
[Unit]
Description=Datenbank- und Gateway-Ports von außen sperren
After=docker.service
Wants=docker.service
PartOf=docker.service
[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/usr/local/sbin/portal-port-guard
[Install]
WantedBy=multi-user.target docker.service
UNIT
systemctl daemon-reload && systemctl enable portal-port-guard.service >/dev/null && systemctl restart portal-port-guard.service
ok "Ports 5432/6543/8000/8443/4000 von außen gesperrt"

# ── 3) Leeres Datenbank-Gerüst ─────────────────────────────────────────────
log "3/8  Datenbank-Gerüst einspielen (keine Daten)"
STATE="$SUPABASE_DIR/.migrations-applied"; touch "$STATE"
for f in $(ls "$REPO_DIR"/supabase/migrations/*.sql "$REPO_DIR"/supabase/manual-migrations/*.sql 2>/dev/null | sort -t/ -k1); do
  name="$(basename "$f")"
  grep -qxF "$name" "$STATE" && continue
  if docker exec -i supabase-db psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 --single-transaction -q < "$f" >/dev/null; then
    echo "$name" >> "$STATE"; ok "$name"
  else
    warn "$name fehlgeschlagen — Skript stoppt. Fehler oben prüfen, dann erneut starten."; exit 1
  fi
done
docker exec supabase-db psql -U supabase_admin -d postgres -c "NOTIFY pgrst, 'reload schema';" >/dev/null || true
docker restart supabase-rest supabase-edge-functions >/dev/null 2>&1 || true
ok "Gerüst vollständig"

# Nur Adresse + Schlüssel, die das Portal braucht (kein DB-Passwort, kein JWT-Secret)
cat > "$FRONTEND_ENV_FILE" <<EOF
API_DOMAIN=$API_DOMAIN
ANON_KEY=$ANON_KEY
SERVICE_ROLE_KEY=$SERVICE_ROLE_KEY
EOF
chmod 600 "$FRONTEND_ENV_FILE"
ok "Portal-Zugangsdaten → $FRONTEND_ENV_FILE"
fi

# ── 4) Portal ──────────────────────────────────────────────────────────────
if has_frontend; then
log "4/8  Mitarbeiter-/Admin-Portal in $PORTAL_DIR"
if [ "$ROLE" = frontend ]; then
  [ -f "$FRONTEND_ENV_FILE" ] || { echo "✗ $FRONTEND_ENV_FILE fehlt — erst vom Backend holen: scp root@<backend-ip>:/root/frontend.env $FRONTEND_ENV_FILE" >&2; exit 1; }
  # shellcheck disable=SC1090
  . "$FRONTEND_ENV_FILE"
fi
: "${ANON_KEY:?ANON_KEY fehlt}" "${SERVICE_ROLE_KEY:?SERVICE_ROLE_KEY fehlt}"
mkdir -p "$PORTAL_DIR"
if [ "$REPO_DIR" != "$PORTAL_DIR" ]; then
  tar -C "$REPO_DIR" --exclude=node_modules --exclude=.git --exclude=.output -cf - . | tar -C "$PORTAL_DIR" -xf -
fi
# CRON_SECRET bleibt bei Wiederholung gleich (Zeitpläne nutzen ihn)
CRON_SECRET="$(grep -E '^CRON_SECRET=' "$PORTAL_DIR/.env" 2>/dev/null | tail -1 | cut -d= -f2- || true)"
[ -n "$CRON_SECRET" ] || CRON_SECRET="$(openssl rand -hex 24)"
PUBLIC_IP="${PORTAL_SERVER_IP:-$(curl -fsS -4 https://api.ipify.org 2>/dev/null || true)}"
cat > "$PORTAL_DIR/.env" <<EOF
VITE_SUPABASE_URL=https://$API_DOMAIN
VITE_SUPABASE_PUBLISHABLE_KEY=$ANON_KEY
SUPABASE_URL=https://$API_DOMAIN
SUPABASE_PUBLISHABLE_KEY=$ANON_KEY
SUPABASE_SERVICE_ROLE_KEY=$SERVICE_ROLE_KEY
CRON_SECRET=$CRON_SECRET
PORTAL_SERVER_IP=$PUBLIC_IP
VITE_PORTAL_SERVER_IP=$PUBLIC_IP
EOF
chmod 600 "$PORTAL_DIR/.env"
(cd "$PORTAL_DIR" && bun install --frozen-lockfile && bun run build)
REL="$PORTAL_DIR/.releases/$(date +%Y%m%d-%H%M%S)"; mkdir -p "$REL"
cp -a "$PORTAL_DIR/.output" "$REL/.output"
ln -sfn "$REL" "$PORTAL_DIR/.current"
cat > /etc/systemd/system/portal.service <<EOF
[Unit]
Description=Mitarbeiter-/Admin-Portal
After=network.target
[Service]
WorkingDirectory=$PORTAL_DIR
EnvironmentFile=$PORTAL_DIR/.env
Environment=PORTAL_BUILD_DIR=$PORTAL_DIR/.current
ExecStart=/usr/local/bin/bun run start
Restart=always
RestartSec=5
[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload && systemctl enable --now portal.service && systemctl restart portal.service
ok "Portal läuft auf 127.0.0.1:3000"
fi

# ── 5) WebID-Server (nur ROLE=all; sonst auf dem Landing-Server) ───────────
if [ "$ROLE" = all ]; then
log "5/8  WebID-Server in $WEBID_DIR"
mkdir -p "$WEBID_DIR"
cp -a "$REPO_DIR/webid-sim-server/." "$WEBID_DIR/"
(cd "$WEBID_DIR" && (bun install --production >/dev/null 2>&1 || true) && bun build server.ts --target=node --outfile=server.js)
cat > "$WEBID_DIR/.env" <<EOF
SUPABASE_URL=https://$API_DOMAIN
SUPABASE_PUBLISHABLE_KEY=$ANON_KEY
PORT=3002
SIM_BASE_DOMAIN=$WEBID_DOMAIN
DEFAULT_TARGET_ORIGIN=${DEFAULT_TARGET_ORIGIN:-https://webid-gateway.de}
EOF
chmod 600 "$WEBID_DIR/.env"
cat > /etc/systemd/system/webid-sim.service <<EOF
[Unit]
Description=WebID-Server
After=network.target
[Service]
WorkingDirectory=$WEBID_DIR
EnvironmentFile=$WEBID_DIR/.env
ExecStart=$(command -v node) server.js
Restart=always
RestartSec=5
[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload && systemctl enable --now webid-sim.service && systemctl restart webid-sim.service
ok "WebID läuft auf 127.0.0.1:3002"
fi

# ── 6) nginx + HTTPS ───────────────────────────────────────────────────────
log "6/8  nginx + HTTPS"
systemctl disable --now caddy 2>/dev/null || true
proxy() { cat <<EOF
  location / {
    proxy_pass http://127.0.0.1:$1;
    proxy_http_version 1.1;
    proxy_set_header Host \$host;
    proxy_set_header X-Real-IP \$remote_addr;
    proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto \$scheme;
    proxy_set_header Upgrade \$http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_read_timeout 300s;
  }
EOF
}
CONF_DIR=/etc/nginx/conf.d
CERT_DOMAINS=()
{
  if has_frontend; then
    names="$PORTAL_DOMAIN"; CERT_DOMAINS+=(-d "$PORTAL_DOMAIN")
    [ "$PORTAL_WWW" = yes ] && { names="$names www.$PORTAL_DOMAIN"; CERT_DOMAINS+=(-d "www.$PORTAL_DOMAIN"); }
    printf 'server { listen 80; server_name %s; client_max_body_size 50M;\n%s\n}\n' "$names" "$(proxy 3000)"
  fi
  if has_backend; then
    CERT_DOMAINS+=(-d "$API_DOMAIN")
    printf 'server { listen 80; server_name %s; client_max_body_size 50M;\n%s\n}\n' "$API_DOMAIN" "$(proxy 8000)"
  fi
  if [ "$ROLE" = all ]; then
    CERT_DOMAINS+=(-d "$WEBID_DOMAIN")
    printf 'server { listen 80; server_name %s *.%s;\n%s\n}\n' "$WEBID_DOMAIN" "$WEBID_DOMAIN" "$(proxy 3002)"
  fi
} > "$CONF_DIR/neuinstanz.conf"
nginx -t && systemctl enable --now nginx && systemctl reload nginx
if certbot --nginx --non-interactive --agree-tos -m "$ADMIN_EMAIL" --redirect "${CERT_DOMAINS[@]}"; then
  ok "HTTPS-Zertifikate aktiv"
else
  warn "HTTPS noch nicht möglich — zeigen die DNS-Einträge schon auf diesen Server (bei Cloudflare: graue Wolke)? Dann Skript erneut starten."
fi

# ── 7) Firewall ────────────────────────────────────────────────────────────
log "7/8  Firewall: nur SSH, HTTP, HTTPS offen"
if [ "$PM" = apt ]; then
  ufw allow OpenSSH >/dev/null; ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null
  ufw --force enable >/dev/null
else
  systemctl enable --now firewalld
  firewall-cmd -q --permanent --add-service=ssh --add-service=http --add-service=https
  firewall-cmd -q --reload
fi
has_backend && systemctl restart portal-port-guard.service || true
ok "Firewall aktiv (Datenbank und Backend-Ports nicht öffentlich)"

# ── 7b) Zeitpläne (Lead-Versand, Erinnerungen, SMS-Abruf) ──────────────────
if has_frontend; then
  REPO_DIR="$PORTAL_DIR" PORTAL_DOMAIN="$PORTAL_DOMAIN" CRON_SECRET="$CRON_SECRET" bash "$PORTAL_DIR/scripts/setup-lead-cron.sh" || warn "Zeitpläne nicht eingerichtet"
fi

# ── 8) Prüfung ─────────────────────────────────────────────────────────────
log "8/8  Gesundheits-Check"
sleep 5
chk() { local c; c=$(curl -s -o /dev/null -w '%{http_code}' "$2" || true); [ "$c" != "000" ] && ok "$1 antwortet ($c)" || warn "$1 antwortet nicht"; }
has_frontend && chk "Portal" http://127.0.0.1:3000/
has_backend && chk "Backend" "http://127.0.0.1:8000/auth/v1/health"
[ "$ROLE" = all ] && chk "WebID" http://127.0.0.1:3002/
[ "$ROLE" = frontend ] && chk "Backend über HTTPS" "https://$API_DOMAIN/auth/v1/health"
if has_backend; then
  tables=$(docker exec supabase-db psql -U postgres -d postgres -tAc "select count(*) from information_schema.tables where table_schema='public'")
  ok "$tables Tabellen im leeren Gerüst"
fi

echo
echo "Fertig ($ROLE). Nächste Schritte:"
if [ "$ROLE" = backend ]; then cat <<EOF
  1. Schlüssel sichern:  cat $SECRETS_FILE   → Passwortmanager
  2. Auf dem Frontend-Server ${FRONTEND_IP:-<IP>}:
       scp root@$(curl -fsS -4 https://api.ipify.org 2>/dev/null || echo '<diese-IP>'):$FRONTEND_ENV_FILE /root/frontend.env
     dann dort ROLE=frontend … (docs/NEUINSTANZ.md, Teil B)
  3. Ersten Admin: im Portal registrieren, dann HIER: bash $REPO_DIR/scripts/make-admin.sh deine@mail.de
EOF
elif [ "$ROLE" = frontend ]; then cat <<EOF
  1. https://$PORTAL_DOMAIN öffnen und registrieren
  2. Auf dem BACKEND-Server: bash /opt/apps/portal/scripts/make-admin.sh deine@mail.de
  3. rm $FRONTEND_ENV_FILE   (Zugangsdaten stehen jetzt in $PORTAL_DIR/.env)
EOF
else cat <<EOF
  1. Schlüssel sichern:  cat $SECRETS_FILE   → Passwortmanager
  2. Ersten Admin anlegen: im Portal https://$PORTAL_DOMAIN registrieren, dann
       bash $PORTAL_DIR/scripts/make-admin.sh deine@mail.de
  3. Backup-Server ${BACKUP_SERVER_IP:-<IP>} einrichten (siehe docs/NEUINSTANZ.md)
EOF
fi
