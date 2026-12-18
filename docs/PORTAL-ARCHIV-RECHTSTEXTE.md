# Archiv und Rechtstexte – Prüfung nach Deploy

Die additive Migration `20261205002000_portal_legal_archive.sql` liegt im normalen
Deploy-Verzeichnis `supabase/manual-migrations`. Sie löscht keine Daten.
Sie wurde mit PostgreSQL in einer isolierten Testdatenbank geprüft; die Produktion
wurde in dieser Änderung weder migriert noch umgestellt.

## Bedienung

- Unter **Domains / Tenants** über das Archivsymbol eine Firma archivieren.
  Firma und ihre Landingpages werden offline geschaltet und aus aktuellen
  Firmenauswahlen sowie To-Dos ausgeblendet. Personen bleiben weiterhin sichtbar.
- **Archiv anzeigen** schaltet auf archivierte Firmen um. **Wiederherstellen**
  erhält sämtliche ursprünglichen Zuordnungen; die Firma bleibt inaktiv.
- Im **Landing-Page-Generator** gibt es denselben Archivschalter. Seiten lassen
  sich einzeln wiederherstellen, sobald die Firma wiederhergestellt ist. Sie
  bleiben pausiert bis zur bewussten Aktivierung. Vorher bereits archivierte
  Seiten bleiben beim Archivieren der Firma unverändert.
- Kein „Trotzdem löschen“ mehr: Auch Vertragsvorlagen bleiben erhalten. Alte
  Landingpage-Löschaufrufe archivieren ebenfalls, statt Herkunftsdaten zu lösen.
- Im Firmenformular sind optionale eigene Datenschutz- und Impressumstexte
  verfügbar. Ohne diese erscheinen Standardtexte mit den gespeicherten Firmendaten.
  Die Inhalte sind Klartext; HTML wird nicht ausgeführt.

## Live-Test

1. Deploy über den bestehenden Ablauf durchführen und erfolgreiche Migration prüfen.
2. Eine Testfirma mit Mitarbeiter, Bewerbung, Vertragsvorlage und Landingpage
   archivieren: Firma/Seite verschwinden aus aktuellen Listen und To-Dos,
   Mitarbeiter, Vorlagen, unterschriebene Verträge und Dokumente bleiben gespeichert.
3. Archiv öffnen, Firma und danach Seite wiederherstellen; Zuordnungen und Inhalte
   vergleichen. Beide bleiben offline, bis ausdrücklich aktiviert.
4. Datenschutz und Impressum über Login, Registrierung und Vertragsbereich öffnen.
   Firmenname und Kontakt müssen zur Firma des Mitarbeiters gehören, auch auf der
   gemeinsamen Portal-Domain. Die `t`-Angabe im Link hält diese Zuordnung fest.
5. Eigenen Rechtstext speichern und erneut öffnen; fehlende Impressumsangaben in
   der Admin-To-Do-Liste prüfen.
6. Vertrag mit fehlenden Pflichtangaben bleibt unverändert gesperrt.

Der Landingserver verwendet seinen bestehenden Cache: das Abschalten kann daher
erst nach dessen nächster erfolgreicher Aktualisierung sichtbar werden; bei
Backend-Ausfall kann dessen bisheriger Offline-Fallback einen älteren Stand liefern.
An dieser Veröffentlichungs-/Cache-Architektur wurde nichts geändert.

## Rechtliche Prüfung

Die Standardtexte sind ein Entwurf, keine Zusage rechtlicher Vollständigkeit.
Verantwortlicher, Dienstleister, tatsächliche Identitätsprüfung, Speicherfristen
und Drittlandtransfers müssen für jede Firma geprüft und gegebenenfalls ergänzt
werden. Lovable-Hosting/Analytik sind ausdrücklich nur für die Bereitstellung über
Lovable beschrieben; das bestehende Portal läuft auf eigenen Servern.