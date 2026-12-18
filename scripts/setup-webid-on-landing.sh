#!/usr/bin/env bash
# =============================================================================
#  setup-webid-on-landing.sh — WebID-Server zusätzlich auf dem Landing-Server
#
#  Voraussetzung: Landing-Server ist über das Portal eingerichtet (Caddy läuft,
#  /etc/caddy/Caddyfile stammt vom Bootstrap-Skript).
#
#  AUF DEM LANDING-SERVER ALS ROOT:
#    API_DOMAIN=api.portalfuermitarbeiter.com \
#    SUPABASE_PUBLISHABLE_KEY=<ANON_KEY> \
#    WEBID_DOMAINS=webid.portalfuermitarbeiter.com \
#    bash scripts/setup-webid-on-landing.sh
#
#  WEBID_DOMAINS: eine oder mehrere Adressen, durch Komma getrennt. Jede bekommt
#  ein eigenes HTTPS-Zertifikat (DNS-Eintrag muss auf diesen Server zeigen).
#  Liegt /etc/caddy/origin.crt + origin.key (Cloudflare-Origin-Zertifikat) vor,
#  wird dieses statt Let's Encrypt verwendet. Gefahrlos wiederholbar.
# =============================================================================
set -euo pipefail
: "${API_DOMAIN:?API_DOMAIN fehlt (z. B. api.portalfuermitarbeiter.com)}"
: "${SUPABASE_PUBLISHABLE_KEY:?SUPABASE_PUBLISHABLE_KEY (ANON_KEY aus /root/frontend.env des Backends) fehlt}"
: "${WEBID_DOMAINS:?WEBID_DOMAINS fehlt (z. B. webid.portalfuermitarbeiter.com)}"
REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
WEBID_DIR="${WEBID_DIR:-/opt/apps/webid-sim}"
EXTRA_DIR=/etc/caddy/sites-extra
CADDYFILE=/etc/caddy/Caddyfile

log()  { printf "\n\033[1;36m▸ %s\033[0m\n" "$*"; }
ok()   { printf "\033[1;32m  ✓ %s\033[0m\n" "$*"; }
warn() { printf "\033[1;33m  ! %s\033[0m\n" "$*"; }

[ "$(id -u)" -eq 0 ] || { echo "Bitte als root ausführen." >&2; exit 1; }
command -v caddy >/dev/null || { echo "Caddy fehlt — zuerst den Landing-Server über das Portal einrichten." >&2; exit 1; }
[ -f "$CADDYFILE" ] || { echo "$CADDYFILE fehlt — zuerst den Landing-Server über das Portal einrichten." >&2; exit 1; }

log "1/4  Node + Bun"
if ! command -v node >/dev/null; then
  if command -v apt-get >/dev/null; then curl -fsSL https://deb.nodesource.com/setup_22.x | bash -; apt-get install -y -qq nodejs
  else curl -fsSL https://rpm.nodesource.com/setup_22.x | bash -; dnf install -y -q nodejs; fi
fi
if ! command -v bun >/dev/null; then
  command -v unzip >/dev/null || { command -v apt-get >/dev/null && apt-get install -y -qq unzip || dnf install -y -q unzip; }
  curl -fsSL https://bun.sh/install | bash
  ln -sf /root/.bun/bin/bun /usr/local/bin/bun
fi
ok "node $(node -v), bun $(bun --version)"

log "2/4  WebID-Server nach $WEBID_DIR"
FIRST_DOMAIN="$(printf '%s' "$WEBID_DOMAINS" | cut -d, -f1 | tr -d ' ')"
mkdir -p "$WEBID_DIR"
cp -a "$REPO_DIR/webid-sim-server/." "$WEBID_DIR/"
(cd "$WEBID_DIR" && (bun install --production >/dev/null 2>&1 || true) && bun build server.ts --target=node --outfile=server.js)
cat > "$WEBID_DIR/.env" <<EOF
SUPABASE_URL=https://$API_DOMAIN
SUPABASE_PUBLISHABLE_KEY=$SUPABASE_PUBLISHABLE_KEY
PORT=3002
SIM_BASE_DOMAIN=$FIRST_DOMAIN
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
systemctl daemon-reload && systemctl enable --now webid-sim.service >/dev/null && systemctl restart webid-sim.service
ok "WebID läuft auf 127.0.0.1:3002"

log "3/4  Caddy: eigener Block für $WEBID_DOMAINS"
mkdir -p "$EXTRA_DIR"
HOSTS="$(printf '%s' "$WEBID_DOMAINS" | tr -d ' ')"
if [ -s /etc/caddy/origin.crt ] && [ -s /etc/caddy/origin.key ]; then
  chown root:caddy /etc/caddy/origin.crt /etc/caddy/origin.key 2>/dev/null || true
  chmod 640 /etc/caddy/origin.crt /etc/caddy/origin.key
  TLS_LINE="tls /etc/caddy/origin.crt /etc/caddy/origin.key"
else
  TLS_LINE=""   # normales Let's-Encrypt-Zertifikat je Adresse
fi
cat > "$EXTRA_DIR/webid.caddy" <<EOF
# Verwaltet von scripts/setup-webid-on-landing.sh — nicht von Hand ändern.
${HOSTS//,/, } {
	$TLS_LINE
	header -Server
	encode zstd gzip
	reverse_proxy 127.0.0.1:3002 {
		header_up Host {host}
		header_up X-Real-IP {remote_host}
		header_up X-Forwarded-For {remote_host}
		header_up X-Forwarded-Proto {scheme}
	}
}
EOF
# Import einmalig nach dem globalen Block einfügen (ältere Bootstrap-Skripte ohne Import)
if ! grep -q 'sites-extra' "$CADDYFILE"; then
  python3 - "$CADDYFILE" <<'PY'
import sys
p = sys.argv[1]; t = open(p).read()
line = "import /etc/caddy/sites-extra/*.caddy\n"
if t.lstrip().startswith("{"):
    depth = 0; idx = None
    for i, ch in enumerate(t):
        if ch == "{": depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0: idx = i + 1; break
    t = t[:idx] + "\n\n" + line + t[idx:] if idx else line + t
else:
    t = line + t
open(p, "w").write(t)
PY
fi
caddy validate --config "$CADDYFILE" >/dev/null || { warn "Caddy-Konfiguration ungültig — Caddy nicht neu geladen."; exit 1; }
systemctl reload caddy || systemctl restart caddy
ok "Caddy neu geladen"

log "4/4  Prüfung"
sleep 2
curl -fsS http://127.0.0.1:3002/_health >/dev/null && ok "WebID antwortet lokal" || warn "WebID antwortet nicht (journalctl -u webid-sim -n 50)"
for h in ${HOSTS//,/ }; do
  c=$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 "https://$h/_health" || true)
  [ "$c" = 200 ] && ok "https://$h erreichbar" || warn "https://$h noch nicht erreichbar ($c) — zeigt der DNS-Eintrag auf diesen Server?"
done
echo
echo "Fertig. WebID-Adressen im Portal unter Admin → WebID eintragen."
