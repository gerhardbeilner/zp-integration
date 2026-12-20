/** Regeln für automatische Portal-Mails (Zugangsdaten, Freischaltung, Erinnerungen) – ohne Server-Abhängigkeiten. */

/** Gleiche Orientierung für Landingpage-Bewerbungen und direkt importierte Bewerber. */
export function portalAccessMailIntro(input: { company: string; loginUrl: string; email: string; password: string }): string {
  return `Willkommen bei ${input.company}! Ihr Zugang zum Mitarbeiter-Portal ist eingerichtet. Hier erledigen Sie die nächsten Schritte für Ihren Einstieg bei uns.

Ihre Zugangsdaten:
Portal: ${input.loginUrl}
E-Mail: ${input.email}
Passwort: ${input.password}

So geht es weiter:
1. Anmelden: Nutzen Sie Ihre Zugangsdaten und ändern Sie Ihr Passwort nach dem ersten Login.
2. Angaben prüfen: Vervollständigen Sie Ihr Profil und wählen Sie die passende Vertragsart sowie Ihr gewünschtes Startdatum.
3. Arbeitsvertrag unterzeichnen: Unterschreiben Sie digital am Smartphone oder Computer und laden Sie Ihren Ausweis zur Verifizierung hoch.

Anschließend prüft unser Team Ihre Unterlagen und schaltet Ihren Zugang für die Mitarbeit frei. Sie erhalten dazu eine Nachricht.

Bei Fragen antworten Sie einfach auf diese E-Mail oder nutzen Sie den Portal-Chat. Wir helfen Ihnen gerne weiter.`;
}

export function portalActivationMailIntro(firstName: string, hasStartTask: boolean): string {
  return `${firstName ? `Hallo ${firstName},\n\n` : ""}herzlich willkommen im Team! Ihr Zugang ist jetzt vollständig freigeschaltet.

So starten Sie:
1. ${hasStartTask ? 'Klicken Sie auf „Ersten Auftrag starten“, um Ihren zugewiesenen Startauftrag aufzurufen.' : 'Klicken Sie auf „Zum Portal“ und öffnen Sie den Bereich „Aufträge“.'}
2. Lesen Sie die Anleitung zum Auftrag in Ruhe durch. Dort finden Sie die einzelnen Schritte und die zugehörige Vergütung.
3. Bearbeiten Sie den Auftrag wie beschrieben und reichen Sie ihn anschließend im Portal zur Prüfung ein.

Falls Sie keinen Auftrag sehen oder Fragen zum Ablauf haben, melden Sie sich im Portal-Chat oder antworten Sie auf diese E-Mail. Wir unterstützen Sie gerne beim Einstieg.`;
}

/** Kopie fürs Postfach: Das Passwort steht nur in der verschickten Mail, nie im gespeicherten Verlauf. */
export function redactPassword(text: string): string {
  return text.replace(/^(\s*Passwort:)[^\n]*$/gim, "$1 •••••• (steht nur in der versendeten E-Mail)");
}

/**
 * Schutz vor Doppelversand: derselbe Anlass mit demselben Inhalt geht nur einmal raus.
 * Ändert sich der Inhalt (z. B. neues Passwort nach erneuter Bewerbung), wird neu gesendet.
 */
export function portalMailKey(requestId: string, content: string): string {
  let h = 5381;
  for (let i = 0; i < content.length; i++) h = ((h << 5) + h + content.charCodeAt(i)) >>> 0;
  return `${requestId}-${h.toString(36)}`.slice(0, 250);
}
