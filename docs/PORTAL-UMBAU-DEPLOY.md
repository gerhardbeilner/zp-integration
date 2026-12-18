# Portal-Umbau: Deploy und Abnahme

## Was sich ändert

Schlankes Admin-Menü, Onboarding-FAQ nur in Einstellungen, professionelles Postfach mit Ordnern und Papierkorb, Firmen-Support für WhatsApp, auf den direkten Bewerbungsweg abgestimmte Personenlisten. Alte Verwaltungsseiten leiten zur Übersicht weiter. Konten, Chats, Mails, Verträge und Ausweise werden durch die Umstellung nicht gelöscht.

SMS-/Mail-Versand und bestehende Firmen-Websites bleiben aktiv. Buchungs-Limits werden nicht mehr erklärt oder als Zähler gezeigt; die bisherigen Buchungsregeln bleiben unverändert und können bei einer unzulässigen Buchung weiterhin eine Fehlermeldung auslösen. Der Firmen-Startauftrag bei manueller Freischaltung bleibt erhalten.

## Portal-Server

Lokale Änderungen am Server vor dem Deploy sichern: das vorhandene Deploy-Skript setzt den Checkout auf den Stand von GitHub zurück. Die Datenbank wird dabei nicht ersetzt.

```bash
cd /opt/apps/portal
bash scripts/deploy.sh
systemctl status portal.service --no-pager
```

Das Skript versucht auch, neue SQL-Dateien einzuspielen. Entscheidend ist die Erfolgsmeldung für:

```text
20261215080000_portal_mailbox.sql
```

Diese additive Migration enthält den Papierkorb, gemeinsamen Gelesen-Status und die Firmen-WhatsApp-Einstellungen. Wenn ihr Einspielen fehlschlägt, Postfach/WhatsApp noch nicht abnehmen und den Migrationsteil des Deploy-Logs prüfen. Keine Ersatzdatenbank anlegen, keine alten Tabellen löschen. Ein leeres Postfach ist bei einem Fehler keine Abnahme: die neue Ansicht zeigt dann eine Fehlermeldung.

## WebID-Server separat aktualisieren

Das Portal-Deploy aktualisiert den separaten WebID-Dienst nicht. Auf seinem Host liegen laut Setup die Dateien unter `/opt/apps/webid-sim`. Nur die beiden geänderten Quelldateien aus dem öffentlichen Repository holen; `.env`, Zertifikate und gespeicherte Domains bleiben unverändert:

```bash
cd /opt/apps/webid-sim
cp server.ts server.ts.before-portal-cleanup
curl -fSL https://raw.githubusercontent.com/gerhardbeilner/project-integration/main/webid-sim-server/server.ts -o server.ts
curl -fSL https://raw.githubusercontent.com/gerhardbeilner/project-integration/main/webid-sim-server/redirect.ts -o redirect.ts
bun build server.ts --target=node --outfile=server.js
systemctl restart webid-sim.service
systemctl status webid-sim.service --no-pager
```

Danach muss ein Aufruf von `http://webid-portal.com/` beziehungsweise `https://webid-portal.com/` auf `https://webid-gateway.com/` führen. Die Weiterleitung greift im WebID-Dienst vor jedem Proxy-Aufruf; damit sie öffentlich erreicht wird, müssen DNS und der bereits vorhandene Nginx/Caddy-Virtualhost die Hauptdomain an diesen Dienst weiterreichen. Diese Host-Konfiguration und die öffentliche Weiterleitung sind aus der Entwicklungsumgebung nicht überprüft. Keine fremden Identifikationsseiten unter einer eigenen Domain als Originalanbieter ausgeben; echte Identifikation direkt beim Originalanbieter durchführen.

## Nach dem Deploy testen

1. Als Admin anmelden. Menü enthält weder SMS, Lead-Mailing, automatische Nachrichten, Anruf-Liste, Statistiken noch To-Dos. Alte gespeicherte Links leiten zur Übersicht weiter.
2. Einstellungen: FAQ erstellen/bearbeiten, Firmen-Absender und Startauftrag ansehen. KI-, Vertragsvorlagen-, Caller- und Erscheinungsbild-Verwaltung sind nicht mehr dort.
3. Bestehende Bewerbung öffnen: alte Termin-/Interviewdaten bleiben im Personenverlauf. Neue Bewerbung: kein Termin-/Interviewschritt in der Fortschrittsanzeige.
4. Eine neue Testbewerbung mit eigener E-Mail/Telefonnummer auf einer bestehenden Firmen-Website absenden. Zugangsdaten anzeigen, Zugangsmail und SMS prüfen; Login, Vertrag und Ausweis testen.
5. Mitarbeiter manuell freischalten. Firmen-Startauftrag genau einmal vorhanden; erneute Freischaltung erzeugt keinen zweiten. Aktivierungsmail/-SMS prüfen. Die Mitarbeiter-Terminseite bietet weiter eigene Buchung an.
6. Postfach: Eingang/Gesendet, Suche nach Betreff/Inhalt, lesen/ungelesen, eigene Ordner, Mehrfachauswahl. Zwei Testunterhaltungen in den Papierkorb verschieben und wiederherstellen. Endgültiges Löschen nur mit entbehrlichen Testmails prüfen. Ein neuer Eingang zur gleichen Person bleibt erhalten, wenn nur deren Papierkorb geleert wird.
7. Mail aus dem Postfach an die eigene Adresse senden und beantworten; Anhänge herunterladen. Firmen-Signatur und Eingangssynchronisation prüfen.
8. WhatsApp-Support pro Firma einstellen. Nummer/Begrüßung testen, ausschalten und im Firmenportal prüfen. Bestehende Websites behalten ihre bisherigen Support-Einstellungen.
9. WebID-Hauptdomain nach separatem Dienst-Update prüfen. Schulungshinweise müssen sichtbar bleiben.

## Prüfung hier

Die automatischen Tests laufen gegen isolierte Testdaten, niemals gegen eure Produktionsdaten. Anmeldung und Zugriffsschutz wurden in der Vorschau geprüft. Die Ordner- und Listenbedienung wurde zusätzlich mit isolierten Testdaten auf Desktop und Handy geprüft, ohne einen echten Admin-Zugang zu simulieren. Die freigeschaltete Admin-Sicht mit echten Daten, reale Zustellung über Resend/Twilio und die öffentliche WebID-Domain warten auf diesen Server-Test. Hier wurden keine echten Mails/SMS verschickt.

## Spätere Schritte

Neuer KI-Agent mit deinen Fakten/Regeln, Massen-Erinnerungen und individuelle Firmen-Websites wurden bewusst nicht mit diesem Umbau erstellt.
