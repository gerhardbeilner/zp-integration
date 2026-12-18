# Automation: Bestandsaufnahme und Abnahme

## Vor Umsetzung geprüft

| Anforderung | Stand vor diesem Auftrag | Beleg / Abgrenzung |
|---|---|---|
| Playwright-Worker | Teilweise vorhanden | `bot-runner/server.ts`: Queue, Browserkontext und Schrittverarbeitung |
| Atomare Übernahme | Vorhanden, unzureichend für neue Tests | `bot_claim_next_run`: SKIP LOCKED, aber keine Lease/Fencing-ID |
| Browser-Sicherheit | Fehlend | Root-Dienst, `--no-sandbox`, beliebige Ziele, ungeprüfte Klick-Fallbacks |
| Bankverwaltung / Testumgebungen | Fehlend | Legacy-Provider in bot_profiles sind keine freigegebenen Sandbox-Umgebungen |
| Ablaufeditor / Recording | Teilweise vorhanden | `cleanRecording`, Bookmarklet, editierbare Schritte; keine unveränderlichen Freigabeversionen |
| Synthetische Aufträge | Fehlend | Legacy `createBotRun` übernimmt Personendaten; wird NICHT für die Testplattform verwendet |
| Livebild / echte Übernahme | Teilweise / fehlend | Screenshots vorhanden; bisher Sitzung sichern und Browser schließen, keine laufende Übernahme |
| Abbruch / Heartbeat / Neustart | Fehlend | Alter Worker prüft keinen Abbruch zwischen Schritten und hat kein Lease-Fencing |
| Diagnose | Teilweise vorhanden | Unbereinigtes HTML, Kandidaten, Trace und Screenshot im documents-Bucket |
| Testmail | Fehlend | Bestehendes Geschäfts-Postfach ist keine isolierte Test-Mailinfrastruktur |
| KI optional | Separat vorhanden | Bestehende Anbindung bleibt unverändert; Testplattform braucht keine KI |
| Produktivschema | Nicht live ausgelesen | Kein autorisierter Produktions-Datenbankzugang für diesen Auftrag; SQL bleibt manuell, Preflight erforderlich |

## Sicherheitsentscheidung

Die alten Bot-Tabellen enthalten Mitarbeiterbezüge, mutable Profile und ältere RLS-/Artefaktregeln. Neue Sandbox-Objekte werden deshalb additiv in derselben Datenbank isoliert. Runner-Verzeichnis, Playwright, Recording-Bereinigung, Admin-Authentifizierung und UI-Komponenten werden wiederverwendet. Kein Import alter Bankprofile, Konten oder Personendaten. Kein Deploy und keine produktive SQL-Ausführung.

## Nach Umsetzung (16.12.2026)

| Paket | Stand | Lokal geprüft |
|---|---|---|
| A Runner/Sicherheit | Neuer Einstieg `bot-runner/automation-worker.ts`: kein Root, Chromium-Sandbox, Loopback-Proxy mit DNS-Prüfung und IP-Pinning, exakte Ziel-Origins (Portal + unabhängige Worker-Freigabe), Lease/Heartbeat, Laufzeitlimit | Regel- und Browsertests |
| B Banken/Abläufe | `/admin/automation`: Banken, Testumgebungen, unveränderliche Ablaufversionen (Entwurf → getestet → freigegeben → deaktiviert) | SQL-Tests |
| C Testauftrag | Dynamische Felder je Ablauf, serverseitige Prüfung, Pflichtbestätigung synthetischer Daten, eigenes Testpostfach je Auftrag | Formular- und Regeltests |
| D Aufträge/Worker | Acht Status, Detailansicht, Protokoll, Worker-Status, Parallelitätsgrenze, Abbruch gewinnt immer | SQL-Tests |
| E Livebild/Übernahme | Bild alle ~3 s (Eingabefelder maskiert), Pausieren, Übernehmen, Zurückgeben in derselben Sitzung | Browsertest gegen lokale Testseite |
| F Fehler/Testmail | Pausieren statt Raten, Screenshot, bereinigtes Protokoll; Mailpit-Abfrage per Betreff | Fehlerfälle im Browsertest; Mailpit selbst nicht |
| G Tests | `src/test/automation-*.test.ts(x)` | 35 Tests grün |

## Bewusst eingeschränkt oder offen

- Manuelle Übernahme: nur die im Ablauf definierten Aktionen mit den hinterlegten Testwerten, keine freie Maus-/Tastatursteuerung. Grund: Sicherheits- und Identitätsprüfungen dürfen nicht umgangen werden.
- Recording-Übernahme in den Ablaufeditor und KI-Vorschläge: nicht gebaut.
- Mailpit: Abfrage vorbereitet, gegen keinen echten Mailpit-Server getestet.
- Löschfristen: abgelaufene Bilder sind im Portal gesperrt; das physische Löschen der Dateien ist noch nicht automatisiert.
- Netzwerkisolierung auf Betriebssystem-Ebene (Firewall des Worker-Servers) ist Serverarbeit und nicht eingerichtet.
- Das Portal wurde nicht gegen eine echte Datenbank mit diesem Schema durchgeklickt; ohne Migration zeigt die Seite den Hinweis „noch nicht eingerichtet“.
- Der alte Runner `bot-runner/server.ts` bleibt unverändert im Projekt. `scripts/setup-bot-runner.sh` installiert nur noch den neuen Sandbox-Worker und nur mit `CONFIRM_AUTOMATION_INSTALL=sandbox-only`; `deploy.sh` meldet deshalb eine Warnung statt den alten Dienst neu aufzusetzen.
