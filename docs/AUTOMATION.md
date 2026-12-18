# Automation einrichten (erst nach gesonderter Freigabe)

Nichts davon wurde auf einem Server ausgeführt.

1. Backend, nur lesend: `docker exec -i supabase-db psql -U supabase_admin -d postgres < scripts/automation-preflight.sql` – Ausgabe prüfen (keine `automation_*`-Tabellen, `has_role` vorhanden).
2. Nach Freigabe: `supabase/manual-migrations/20261216000000_sandbox_automation.sql` einspielen (eine Transaktion, rein additiv).
3. Worker-Server (eigener Server empfohlen, nie Root): `/etc/portal-automation/worker.env` mit
   `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `AUTOMATION_WORKER_ID` (UUID), `AUTOMATION_WORKER_TOKEN` (JWT mit `role=automation_worker`, `sub=<Worker-ID>`), `AUTOMATION_ALLOWED_ORIGINS` (kommagetrennt, exakt wie im Portal), optional `AUTOMATION_MAILPIT_URL`, `AUTOMATION_MAILPIT_TOKEN`. Kein Service-Role-Schlüssel.
4. `CONFIRM_AUTOMATION_INSTALL=sandbox-only bash scripts/setup-bot-runner.sh`
5. Firewall des Worker-Servers: ausgehend nur Backend, Mailpit und die freigegebenen Sandbox-Adressen.
6. Im Portal: Bank → Testumgebung → Ablauf → Validierungslauf → Version freigeben → Testauftrag.

Stand und offene Punkte: `docs/AUTOMATION-STATUS.md`.
