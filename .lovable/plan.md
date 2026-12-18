# ZIP-Projekt einbinden

## Ziel
Das Portal aus der hochgeladenen ZIP in diesem Lovable-Projekt übernehmen. Die bestehende Gestaltung und Funktionen erhalten. Daten, Benutzerkonten und Dateien bleiben auf Ihrem eigenen Server unter `api.portalmitarbeiter.com`. Lovable Cloud wird dafür nicht aktiviert.

## Geprüfte Grundlage
- Die ZIP enthält ein TanStack-Start-Projekt mit React, Admin- und Mitarbeiterseiten sowie eigenen Serverfunktionen.
- Die Konfigurationsvorlage nennt `api.portalmitarbeiter.com` als bestehenden Server. Der Anbindungs-Code unterstützt eine konfigurierbare Serveradresse und einen öffentlichen Zugriffsschlüssel.
- Die ZIP enthält SQL-Skripte und zusätzliche Serverprogramme. Daraus lässt sich nicht feststellen, welche davon auf Ihrem Server bereits aktiv sind.
- In diesem Lovable-Projekt gibt es noch keine App. Die Erreichbarkeit Ihres Servers, seine aktuellen Einstellungen und die Anmeldung wurden bislang nicht live geprüft.

## Umsetzung
1. **Projekt sicher übernehmen**
   Eine Web-App als Ziel anlegen und die geprüften Quelldateien, Seiten, Gestaltung und benötigten Medien aus der ZIP übernehmen. Geheimnisse, Git-Verzeichnisse, Abhängigkeiten und alte Ausgabeordner ausschließen. Die vom Ziel vorgegebenen TanStack-Versionen beibehalten und übrige Abhängigkeiten kompatibel zusammenführen.
2. **Bestehenden Server anbinden**
   Die vorhandene Daten- und Anmeldeanbindung erhalten und auf Ihren Server konfigurieren. Fehlende Schlüssel ausschließlich über eine sichere Eingabe abfragen, niemals im Chattext. Ohne Zugangsdaten die Oberfläche vorbereiten, aber keine erfolgreiche Datenanbindung behaupten.
3. **Portal und Zusatzdienste erhalten**
   Admin- und Mitarbeiterbereiche sowie vorhandene öffentliche Seiten und Serverfunktionen übernehmen. Für Mail, SMS, Automatisierungen und zusätzliche Serverprogramme festhalten, was übernommen wird, auf dem bestehenden Server verbleibt oder eine gesonderte Einrichtung benötigt. Keine bestehenden Zeitpläne erneut starten und keine laufenden Dienste ersetzen.
4. **Vorschau und Anmeldung prüfen**
   Seiten in der Vorschau öffnen und Fehler beheben. Mit vorhandenen, autorisierten Zugangsmöglichkeiten Anmeldung, Rollenabgrenzung und einen repräsentativen Datenabruf prüfen. Benötigte Freigaben für Vorschauadresse, Anmelderückleitungen und Browserzugriff konkret benennen. Keine Serverfreigaben ohne Zustimmung erweitern.
5. **Verifikation und Übergabe**
   Die vorhandenen relevanten Tests sowie die Projektprüfungen ausführen. Schreibtests nur mit ausdrücklicher Freigabe und isolierten Testdaten durchführen; keine echten Nachrichten, Zahlungen oder Automatisierungen auslösen. Für jede erkannte Funktion den Prüfstand und noch benötigte Angaben dokumentieren. Veröffentlichung erst nach den notwendigen Prüfungen; bestehende Domains und externe Aufrufer bleiben unverändert.

## Technische Details
- Öffentliche Konfiguration: `VITE_SUPABASE_URL` und `VITE_SUPABASE_PUBLISHABLE_KEY`; serverseitig die entsprechenden `SUPABASE_*`-Werte verwenden.
- Privilegierte Schlüssel werden nur für tatsächlich benötigte serverseitige Funktionen sicher hinterlegt und niemals an den Browser ausgeliefert.
- Bestehende Anmeldung und Benutzer-IDs bleiben erhalten; keine neue Authentifizierung und kein Passwortumzug.
- SQL-Skripte nicht automatisch auf dem bestehenden Server ausführen. Zunächst mit dessen tatsächlichem Stand abgleichen, falls eine Funktion eine Schemaänderung benötigt.
- Zusätzliche eigenständige Serverprogramme nicht als automatisch in Lovable lauffähig behandeln; Laufzeitbedarf prüfen und bestehende Bereitstellung beibehalten.
- Einen Importnachweis mit getrennten Einträgen für Code, Datenanbindung, Anmeldung, Berechtigungen, Dateien, externe Dienste, Endpunkte, Zeitpläne und Prüfung führen.

## Benötigte Mitwirkung
Die sichere Bereitstellung fehlender Zugriffsschlüssel und gegebenenfalls eine Freigabe der Vorschauadresse auf Ihrem Server. Falls Anmeldung oder Live-Funktionen ohne Ihre Mitwirkung nicht geprüft werden können, bleiben sie ausdrücklich als ungeprüft markiert. Ein Datenexport ist nicht nötig, solange die Daten auf Ihrem Server verbleiben.

## Fertig, wenn
Die übernommenen Seiten in der Vorschau erscheinen, die Projektprüfungen erfolgreich sind und die verfügbaren Serverzugriffe überprüft wurden. Fehlende externe Voraussetzungen werden einzeln genannt; der Import gilt nicht als vollständig geprüft, solange diese fehlen.
