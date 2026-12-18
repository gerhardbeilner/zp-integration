# Auslieferung aus Lovable über GitHub

## GitHub verbinden

1. In Lovable **Projekteinstellungen → Git → GitHub** öffnen und verbinden. Dafür werden Eigentümer- oder Administratorrechte benötigt.
2. Lovable erstellt ein **neues privates Repository**. Das vorhandene Repository `gerhardbeilner/github-project-integration` kann nicht als Sync-Ziel verknüpft werden.
3. Die neue Repository-Adresse und den synchronisierten Branch aus den Einstellungen übernehmen. Der Portal-Server braucht Lesezugriff auf dieses private Repository; keine Zugangsdaten in die Repository-Adresse schreiben.

## Auf dem bestehenden Portal-Server ausliefern

Das unveränderte `scripts/deploy.sh` verwendet standardmäßig noch das bisherige Repository. Deshalb müssen bei der Auslieferung `REPO_URL` und gegebenenfalls `REPO_BRANCH` auf das neue Repository zeigen. Beide Werte werden bereits vom Skript unterstützt.

Im bestehenden Portal-Verzeichnis ausführen; die Beispieladresse und den Branch durch die tatsächlichen Werte ersetzen:

```bash
REPO_URL="https://github.com/IHR-KONTO/IHR-NEUES-REPOSITORY.git" REPO_BRANCH="main" ./scripts/deploy.sh
```

Diese Werte auch für zukünftige Deploy-Aufrufe verwenden. Ohne `REPO_URL` würde das Skript wieder den alten Stand herunterladen.

Die Originalpfade `supabase/manual-migrations`, `supabase/legacy-migrations`, `supabase/functions`, `supabase/config.toml` und `db-migrations` sind wiederhergestellt. Die 231 Serverdateien wurden vor dem Verschieben bytegenau mit der ZIP verglichen. Die bestehenden Daten und Benutzerkonten bleiben auf dem eigenen Server.

## Vor dem Deploy beachten

- Die Wiederherstellung hier führt keine SQL-Datei aus, startet keine Serverprogramme und verändert keine externen Daten.
- Das vorhandene Deploy-Skript gleicht beim späteren Aufruf jedoch fehlende SQL-Dateien und geänderte Serverfunktionen ab. Vorher muss die Liste bereits eingespielter Änderungen auf dem bestehenden Server stimmen. Bei unbekanntem Datenbankstand bricht das Skript ab.
- Die GitHub-Verbindung und der echte Server-Deploy wurden hier nicht durchgeführt. Die lokale Deploy-Prüfung verwendet nachgestellte Dienste, keine Produktionsdienste.
- Der Import ist keine vollständige 1:1-Kopie: Die Lovable-Projektkonfiguration und unterstützten Paketversionen bleiben erhalten; private Einstellungen werden nicht aus der ZIP ins Repository übernommen, und große Medien werden über Asset-Verweise geladen.