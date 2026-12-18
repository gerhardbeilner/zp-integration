# Neue, leere Instanz — 4 Server (portalmitarbeiter.com)

```text
Frontend 190.97.165.55        Backend 190.97.165.82          Landing 190.97.165.80
- Mitarbeiter-/Admin-Portal   - Datenbank, Logins, Dateien   - Landing Pages der Firmen
- Zeitpläne (Mails, SMS)      - Datenbank-Ports gesperrt     - WebID-Server

Backup 190.97.165.56
- holt jede Nacht alles von den drei Servern ab
- kein Produktions-Server hat Zugang zum Backup-Server
```

Alles startet leer: neue Schlüssel, leere Datenbank, keine alten Daten.
Die bisherige Instanz wird nicht berührt.

## Vorbereitung

1. DNS-Einträge (A-Record) bei `portalmitarbeiter.com`:

   | Name | Ziel | Wofür |
   | --- | --- | --- |
   | `@` | 190.97.165.55 | Portal |
   | `www` | 190.97.165.55 | Portal (leitet auf dieselbe Seite) |
   | `api` | 190.97.165.82 | Backend |
   | `webid` | 190.97.165.80 | WebID |

   Bei Cloudflare für `@`, `www` und `api` zunächst die **graue Wolke** (nur DNS),
   sonst klappt das HTTPS-Zertifikat nicht. `webid`: siehe Teil D.
2. Alle Server: Ubuntu/Debian oder AlmaLinux/Rocky, Zugang als root per SSH.
3. Auf jedem Server das Projekt holen:
   ```bash
   git clone https://github.com/gerhardbeilner/github-project-integration.git /opt/apps/portal
   ```

## Teil A — Backend (190.97.165.82)

```bash
ssh root@190.97.165.82
cd /opt/apps/portal
ROLE=backend \
PORTAL_DOMAIN=portalmitarbeiter.com \
API_DOMAIN=api.portalmitarbeiter.com \
ADMIN_EMAIL=ihre@mail.de \
FRONTEND_IP=190.97.165.55 \
bash scripts/setup-all-in-one.sh
```

Erzeugt neue Schlüssel (`/opt/supabase/.instance-secrets` → sofort in den
Passwortmanager), spielt nur das leere Datenbank-Gerüst ein, richtet HTTPS für
`api.portalmitarbeiter.com` ein und sperrt die Datenbank- und Gateway-Ports
von außen (Dienst `portal-port-guard`). Am Ende liegt `/root/frontend.env` bereit:
nur Adresse und Schlüssel, die das Portal braucht.

## Teil B — Frontend / Portal (190.97.165.55)

```bash
ssh root@190.97.165.55
scp root@190.97.165.82:/root/frontend.env /root/frontend.env
cd /opt/apps/portal
ROLE=frontend \
PORTAL_DOMAIN=portalmitarbeiter.com \
API_DOMAIN=api.portalmitarbeiter.com \
ADMIN_EMAIL=ihre@mail.de \
bash scripts/setup-all-in-one.sh
rm /root/frontend.env
```

Baut und startet das Portal, HTTPS für `portalmitarbeiter.com` und `www`,
und richtet die Zeitpläne ein (Lead-Versand, Erinnerungen, SMS-Abruf alle 30 s).

### Erster Admin

1. `https://portalmitarbeiter.com` öffnen und registrieren.
2. Auf dem **Backend**: `bash /opt/apps/portal/scripts/make-admin.sh ihre@mail.de`
3. Im Portal unter Einstellungen den OpenAI-Schlüssel (Reiter „KI“) und den Mail-Versand eintragen.

## Teil C — Landing-Server (190.97.165.80)

1. Im Portal: Admin → Infrastruktur → Landing-Server anlegen, den angezeigten
   Einrichtungs-Befehl kopieren.
2. `ssh root@190.97.165.80` und den Befehl dort ausführen.
3. Optional absichern: `bash /opt/apps/portal/scripts/harden-landing-server.sh`
   (danach erreichen nur noch Cloudflare-Adressen die Seiten auf 80/443).

## Teil D — WebID auf dem Landing-Server (190.97.165.80)

Den ANON_KEY aus `/opt/supabase/.instance-secrets` des Backends verwenden.

```bash
ssh root@190.97.165.80
cd /opt/apps/portal
API_DOMAIN=api.portalmitarbeiter.com \
SUPABASE_PUBLISHABLE_KEY='<ANON_KEY>' \
WEBID_DOMAINS=webid.portalmitarbeiter.com \
bash scripts/setup-webid-on-landing.sh
```

WebID läuft neben den Landing Pages; Caddy bedient die WebID-Adressen über
einen eigenen Block, der auch eine Neueinrichtung des Landing-Servers übersteht.
Weitere WebID-Adressen: Skript mit allen Adressen (Komma-getrennt) erneut starten.
Ist der Landing-Server abgesichert (Teil C, Schritt 3), muss `webid` bei Cloudflare
über die **orange Wolke** laufen, sonst graue Wolke.

## Teil E — Backup-Server (190.97.165.56)

```bash
ssh root@190.97.165.56
cd /opt/apps/portal
cp scripts/backup-orchestrator.neuinstanz.env.example scripts/backup-orchestrator.env
age-keygen -o key.txt     # Zeile "age1..." in AGE_PUBLIC_KEY eintragen,
                          # key.txt in den Passwortmanager, dann: rm key.txt
nano scripts/backup-orchestrator.env
bash scripts/install-backup-orchestrator.sh
```

Das Skript zeigt einen Schlüssel an. Diesen auf **Backend, Frontend und
Landing-Server** in `/root/.ssh/authorized_keys` eintragen und das Skript erneut
starten, bis alle drei Adressen „erreichbar" melden. Umgekehrt bekommt kein
Server Zugang zum Backup-Server.

## Teil F — Prüfung

- Backup-Server: `bash scripts/backup-orchestrator.sh` (Test-Sicherung), dann
  `bash scripts/backup-status.sh` und `bash scripts/backup-verify.sh`.
- Test-Wiederherstellung nach `docs/DISASTER-RECOVERY.md` mit `scripts/restore.sh`.
- Browser: Portal öffnet sich, Admin-Login klappt, `https://webid.portalmitarbeiter.com/_health` zeigt „ok“.
- Von außen gesperrt (muss scheitern): `nc -zv 190.97.165.82 5432` und `nc -zv 190.97.165.82 8000`.

## Alles auf einem Server

Weiterhin möglich mit `ROLE=all` (Backend + Portal + WebID, zusätzlich `WEBID_DOMAIN=…`).

## Bestehenden Portal-Server aktualisieren

Die Quelle ist `https://github.com/gerhardbeilner/github-project-integration.git`, Branch `main`.
Lovables Git-Verbindung muss dieses Repository mit dem aktuellen Projektstand versorgen; die Server-Skripte ändern die Lovable-Verbindung nicht. Private Repositorys benötigen Lesezugriff für den Server. Kein Token in Chat oder Git-URL eintragen.

Auf der bereits eingerichteten „zweiteinstanz“ das neue Deploy-Skript einmal laden, ohne vorher die Server-Einstellungen zu überschreiben:

```bash
cd /opt/apps/portal && git fetch origin main && git show FETCH_HEAD:scripts/deploy.sh > /tmp/portal-deploy.sh && bash /tmp/portal-deploy.sh
```

Danach reicht bei jeder Aktualisierung:

```bash
cd /opt/apps/portal && ./scripts/deploy.sh
```

Das Skript sichert `.env`, `.env.server`, lokale Git-Änderungen und die bisherigen Commit-/Release-Verweise unter `.deploy-backups/`. Es ersetzt anschließend die Projektdateien durch den neuesten Stand und stellt die Server-Einstellungen wieder her. Abhängigkeiten und Build laufen mit npm/Node.js, nicht Bun. Die aktive Verknüpfung ist `.current`, passend zum vorhandenen Dienst `portal.service` (`PORTAL_BUILD_DIR=/opt/apps/portal/.current`).

Ein fehlgeschlagener Build schaltet nicht um. Nach der Umschaltung werden `/login` auf Port 3000 und der Dienststatus geprüft; bei Fehlern wird das bisherige Release wieder verknüpft und gestartet. Die Prüfung ersetzt keine echte Anmeldung oder Bewerbung. `PORT`, `SERVICE_NAME`, `PROJECT_DIR`, `ACTIVE_RELEASE_LINK` und `REPO_URL` sind bei abweichender Einrichtung überschreibbar.

Vor dem Umschalten gleicht das Skript das Backend ab: fehlende Dateien aus `supabase/manual-migrations` werden einzeln und transaktional eingespielt (vorher `pg_dump` nach `/opt/supabase/backups/`), geänderte `supabase/functions` werden über die vorhandenen gelegt (vorheriger Stand in `volumes/functions.previous`) und der Funktions-Container neu gestartet. Schlägt etwas fehl, bleibt die bisherige Portal-Version aktiv. Eingespielt gilt, was in `/opt/supabase/.migrations-applied` (Backend) oder `.deploy-migrations-applied` (Portal-Server) steht; ohne eine der beiden Listen wird nichts automatisch eingespielt.

Dafür braucht der Portal-Server einmalig Zugang zum Backend-Server:

```bash
cd /opt/apps/portal && bash scripts/setup-backend-access.sh root@190.97.165.82
```

Das legt einen SSH-Schlüssel an, fragt einmal das Backend-Passwort ab und trägt `BACKEND_SSH` in `.env.server` ein. Ohne diesen Zugang stoppt der Deploy, sobald neue Datenbank-Änderungen warten. Das Skript lädt sich bei jedem Lauf selbst in der neuesten Fassung.

Nach dem Umschalten meldet das Skript geänderte Website-Themes (`src/landing-themes`) an alle Landing-Server (`themes_resync_requested_at`); deren Agent lädt sie binnen etwa einer Minute selbst nach. Bot-Server sind nicht Teil dieses Portal-Deploys. Bestehende Zeitpläne bleiben erhalten; fehlende Lead-/Zuweisungs-Zeitpläne werden für `portalmitarbeiter.com` eingerichtet, sofern der Cron-Schlüssel verfügbar ist. Kein automatischer Deploy bei GitHub-Push: den Befehl auf dem Server ausführen.
