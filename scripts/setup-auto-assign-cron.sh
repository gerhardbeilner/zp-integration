#!/usr/bin/env bash
# Richtet den Auftrags-Zuweisungs-Zeitplan (jede Minute) auf dem Portal-Server ein.
# Idempotent: ein vorhandener Eintrag wird ersetzt, nie doppelt angelegt.
#   bash scripts/setup-auto-assign-cron.sh            (Domain: mb-portal.de)
#   PORTAL_DOMAIN=portal.example.com bash scripts/setup-auto-assign-cron.sh
set -euo pipefail
REPO_DIR="${REPO_DIR:-/opt/apps/portal}"
PORTAL_DOMAIN="${PORTAL_DOMAIN:-mb-portal.de}"
if [ -z "${CRON_SECRET:-}" ]; then
  for f in "$REPO_DIR/.env.server" "$REPO_DIR/.env"; do
    [ -f "$f" ] || continue
    val="$(grep -E '^CRON_SECRET=' "$f" | tail -1 | cut -d= -f2- | tr -d "\"'")"
    [ -n "$val" ] && CRON_SECRET="$val" && break
  done
fi
if [ -z "${CRON_SECRET:-}" ]; then echo "✗ CRON_SECRET fehlt in $REPO_DIR/.env.server – Zuweisungs-Zeitplan nicht eingerichtet."; exit 1; fi
URL="https://${PORTAL_DOMAIN}/api/public/auto-assign-cron?key=${CRON_SECRET}"
(crontab -l 2>/dev/null | grep -v 'auto-assign-cron' || true; echo "* * * * * curl -fsS \"$URL\" >/dev/null 2>&1") | crontab -
echo "✓ Zuweisungs-Zeitplan aktiv (jede Minute, ${PORTAL_DOMAIN})"
