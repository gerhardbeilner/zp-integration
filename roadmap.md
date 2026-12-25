# ZIP-Import

## Auftragsimport und Postfach
- [x] ChatGPT-Markdown beim Auftragsimport bereinigen, Zieladressen erhalten.
- [x] E-Mail-Duplikatprüfung in kleinere Pakete teilen und HTML-Fehler durch kurze Hinweise ersetzen.
- [x] 17 gezielte Tests bestanden; Originaldatei mit 50 Aufträgen und Postfach-Neuladen im Browser mit isolierten Testantworten geprüft.
- [ ] Auf eigenem Server ausliefern und „Neue Mails abrufen“ live prüfen — wartet auf Deploy und autorisierten Serverzugang.

- [x] Serverdateien bytegenau mit der ZIP abgleichen und Originalpfade für Deploy wiederherstellen.
- [x] Testpfade wieder an die Originalstruktur anpassen und Auslieferung über GitHub dokumentieren.
- [ ] GitHub-Verbindung herstellen und neue Repository-Adresse beim Server-Deploy verwenden — wartet auf den Projekteigentümer in Projekteinstellungen → Git.
- [x] Quelle prüfen und Entscheidung für bestehenden Server übernehmen.
- [x] Portalquellen, Originalmedien und Referenzdateien übernehmen.
- [x] Öffentlichen Schlüssel aus ZIP anbinden; Anmeldedienst antwortet mit HTTP 200.
- [x] Originale Anmeldeseite auf Desktop und Mobilgerät prüfen.
- [x] Projektprüfung erfolgreich; 369 Tests in 60 Testdateien bestanden.
- [x] Schlüsselfrage beantworten: öffentlicher Schlüssel vorhanden, privater Service-Schlüssel fehlt.
- [ ] Bestehende Anmeldung, geschützte Daten und Dateien live prüfen — wartet auf autorisierten Kontozugang.
- [ ] Privilegierte Funktionen und externe Dienste prüfen — wartet auf Service-Schlüssel (sichere Eingabe abgelehnt) und Testfreigabe.
- [ ] Zwei eigenständige Server-Testgruppen ausführen — wartet auf kompatible Chromium-/PostgreSQL-Laufzeit des Serverprogramms; bestehende Tests bleiben erhalten.

# Bewerber-Ablauf (SMS/E-Mail)

- [x] Erinnerungen verschlankt: 24 h Mail + SMS, 72 h nur Mail; keine Erinnerungen an freigeschaltete Mitarbeiter.
- [x] „Portal betreten" zählt erst ab echtem Login; Versandfehler stehen mit Grund in der Bewerberliste.
- [x] Schritte „Entscheidung" und „Lifecycle" von der Personenseite entfernt.
- [ ] Auf dem Server ausliefern und mit einer echten Testbewerbung prüfen — wartet auf Deploy durch den Inhaber (kein Serverzugang von hier).
- [x] Absender je Firma automatisch (eigener Eintrag → Kontakt-E-Mail der Firma → info@Domain); keine Pflicht-Eingabe mehr.
- [x] Vertrag, Ausweis und Einführung auf Handy und Laptop geprüft und aufgeräumt (Ränder, kurzer Kopf, kein Bankdaten-Hinweis vor Abschluss).
- [ ] Anrede im Portal selbst prüfen — Inhaber hat die automatische Umstellung abgebrochen und übernimmt die Prüfung.
- [ ] SMS-Anbieter anbinden — wartet auf Entscheidung des Inhabers; bis dahin Versand nur per E-Mail.
- [ ] WhatsApp-Nummer je Firma unter Einstellungen → WhatsApp eintragen — Aufgabe des Inhabers.
- [x] Sicherheitsprüfung vor dem Deploy durchgeführt (20.12.2026).

# Orientierung für neue Mitarbeiter

- [x] Zugangsdaten-E-Mail für Landingpage und Import um die drei nächsten Schritte ergänzen.
- [x] Gewünschtes Startdatum ab heute ermöglichen und „Ab sofort“ vorauswählen; vorhandene Auswahl erhalten.
- [x] Freischaltungs-E-Mail um Anleitung zum ersten Auftrag und Hilfe ergänzen.
- [x] Änderungen mit 395 Portaltests, Handy-/Desktopvorschau und unabhängiger Prüfung kontrollieren.
- [ ] Neue E-Mail-Texte und Startdatum auf dem eigenen Server ausliefern — wartet auf Deploy durch den Inhaber.

# Klarer Abschluss nach dem Ausweis

- [x] Übersicht: veralteten Hinweis „ersten Termin buchen“ durch Prüfung → Bescheid per E-Mail → erster Auftrag ersetzt.
- [x] Nach dem Ausweis-Upload dieselben drei Schritte als Bestätigung anzeigen.
- [x] Gründliche Sicherheitsprüfung ausgewertet: 6 kritische Funde, 30 Warnungen.
- [x] Alle 36 Sicherheitsfunde im Code behoben (6 kritisch, 30 Warnungen); neue Tests und lokale Datenbankprüfung bestanden.
- [ ] Sicherheitskorrekturen ausliefern — wartet auf Deploy durch den Inhaber; drei Funde (Beschäftigungsart, Eigen-Buchungen, Vertrag nach Deaktivierung) wirken erst, wenn der Deploy die neue Datenbank-Regel einspielt.
- [ ] Nach dem Deploy Testbewerbung und Landing Pages prüfen (Pixel, Darstellung) — Aufgabe des Inhabers.
- [ ] Leads aus Meta/Indeed per Datei importieren (vom Inhaber gewählter Weg) — Import ist vorhanden, Aufgabe des Inhabers.
- [ ] Aufträge und Teamleiter-Bild hinterlegen — Aufgabe des Inhabers.

# Standardverträge überarbeiten

- [x] Hochgeladene Vorlage als gemeinsame Basis für Minijob, Teilzeit und Vollzeit mit Prozessoptimierung und klaren Absätzen überarbeitet.
- [x] Lesbare Vertragsanzeige auf 390/1280 px geprüft; PDF-Absätze erhalten und Seitenwechsel vor Überschriften ergänzt. Unterschriebene und individuelle Texte bleiben unverändert; echter PDF-Download wartet auf Serverzugang.
- [x] Neue Standardtexte für den nächsten Server-Deploy vorbereitet; 33 Vertragstests bestanden, Übernahme zweimal in isolierter Datenbank getestet. Unabhängige Prüfung ohne Funde; gesamter Lauf 423 bestanden, 3 bekannte Fehlschläge in separaten Server-Testgruppen.
- [x] Vergütung bestätigt: bestehende Gehälter und Wochenstunden bleiben erhalten.

- [ ] Neue Standardverträge auf dem eigenen Server ausliefern und arbeitsrechtlich vor Verwendung prüfen — wartet auf den Inhaber.
