#!/usr/bin/env bash
# Explicit opt-in installation only; this file is never executed by normal portal deploys.
set -euo pipefail
[ "${CONFIRM_AUTOMATION_INSTALL:-}" = "sandbox-only" ] || { echo 'Nicht ausgeführt. Erst Schema, isolierten Netzwerkzugang und Worker-Konfiguration abnehmen; dann CONFIRM_AUTOMATION_INSTALL=sandbox-only setzen.' >&2; exit 1; }
[ "$(id -u)" = 0 ] || { echo 'Installation benötigt root; Browser läuft danach ausschließlich als botrunner.' >&2; exit 1; }
PROJECT_DIR="${PROJECT_DIR:-/opt/apps/portal}"
RUNNER_DIR="$PROJECT_DIR/bot-runner"
ENV_FILE="${AUTOMATION_ENV_FILE:-/etc/portal-automation/worker.env}"
[ -f "$RUNNER_DIR/automation-worker.ts" ] && [ -f "$ENV_FILE" ] || { echo 'Runner oder dedizierte Konfiguration fehlt.' >&2; exit 1; }
for key in SUPABASE_URL SUPABASE_PUBLISHABLE_KEY AUTOMATION_WORKER_TOKEN AUTOMATION_WORKER_ID AUTOMATION_ALLOWED_ORIGINS; do
 grep -qE "^${key}=.+" "$ENV_FILE" || { echo "Konfiguration fehlt: $key" >&2; exit 1; }
done
if grep -qE '^(SUPABASE_SERVICE_ROLE_KEY|SERVICE_ROLE_KEY|JWT_SECRET)=' "$ENV_FILE"; then echo 'Keine administrativen Datenbankschlüssel im Worker erlauben.' >&2; exit 1; fi
command -v node >/dev/null && node -e 'if(Number(process.versions.node.split(".")[0])<22)process.exit(1)' || { echo 'Node.js >=22 erforderlich.' >&2; exit 1; }
id botrunner >/dev/null 2>&1 || useradd --system --create-home --home-dir /var/lib/portal-automation --shell /usr/sbin/nologin botrunner
install -d -o botrunner -g botrunner -m 700 /var/lib/portal-automation/browsers
chown root:root "$ENV_FILE"; chmod 600 "$ENV_FILE"
cd "$RUNNER_DIR"
# bun is used only for dependency management, never to launch the production browser.
bun install --frozen-lockfile
node_modules/.bin/playwright install-deps chromium
runuser -u botrunner -- env PLAYWRIGHT_BROWSERS_PATH=/var/lib/portal-automation/browsers "$RUNNER_DIR/node_modules/.bin/playwright" install chromium
# Never chmod/chown the whole project or expose .env. Grant the service only read/execute access to runner source/dependencies as needed.
cat > /etc/systemd/system/bot-runner.service <<UNIT
[Unit]
Description=Portal Sandbox Automation Worker
After=network-online.target
Wants=network-online.target
[Service]
User=botrunner
Group=botrunner
WorkingDirectory=$RUNNER_DIR
EnvironmentFile=$ENV_FILE
Environment=NODE_ENV=production
Environment=PLAYWRIGHT_BROWSERS_PATH=/var/lib/portal-automation/browsers
ExecStart=/usr/bin/node --import tsx automation-worker.ts
Restart=on-failure
RestartSec=10
TimeoutStopSec=15
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/var/lib/portal-automation
UMask=0077
LimitNOFILE=4096
MemoryMax=2G
TasksMax=256
[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable --now bot-runner.service
echo 'Dienst gestartet. Status, Chromium-Sandbox und externe Netzwerkisolierung vor jedem Sandbox-Betrieb separat prüfen.'
