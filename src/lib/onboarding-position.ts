// Wo steht eine Person im einzigen Bewerbungsweg? Eine Quelle für KI-Antworten
// (Status im Prompt) und die Massen-Reminder-Zentrale (Filter + {{was_fehlt}}).
import { kycSubmitted } from "./applicant-funnel";

export type StuckStage = "ohne_vertrag" | "ohne_ausweis" | "bereit" | "ohne_auftrag";
export type OnboardingPositionKey = "kein_konto" | StuckStage | "aktiv" | "abgelehnt";

export interface OnboardingPositionInput {
  hasAccount: boolean;
  profileStatus: string | null;
  lastSeenAt: string | null;
  contractSigned: boolean;
  kycStatus: string | null;
  /** Mindestens ein Auftrag (z. B. der Startauftrag) ist zugewiesen. */
  hasAssignment: boolean;
}

export interface OnboardingPosition {
  key: OnboardingPositionKey;
  steps: { label: string; done: boolean }[];
  /** Für {{was_fehlt}}: passt hinter „Es fehlt nur noch …“, ohne Du/Sie. Leer, wenn nichts fehlt. */
  missing: string;
  /** Der eine nächste Schritt, als sachlicher Satz für den KI-Kontext. */
  nextStep: string;
}

export function onboardingPosition(i: OnboardingPositionInput): OnboardingPosition {
  const idDone = kycSubmitted(i.kycStatus);
  const activated = i.profileStatus === "angenommen";
  const steps = [
    { label: "Portal-Konto erstellt", done: i.hasAccount },
    { label: "Im Portal eingeloggt", done: i.hasAccount && !!i.lastSeenAt },
    { label: "Arbeitsvertrag unterschrieben", done: i.contractSigned },
    { label: "Ausweis hochgeladen", done: idDone },
    { label: "Vom Team freigeschaltet", done: activated },
    { label: "Startauftrag zugewiesen", done: i.hasAssignment },
  ];
  const at = (key: OnboardingPositionKey, missing: string, nextStep: string): OnboardingPosition => ({ key, steps, missing, nextStep });

  if (i.profileStatus === "abgelehnt" || i.profileStatus === "deaktiviert") {
    return at("abgelehnt", "", "Die Person ist abgelehnt oder deaktiviert. Keine nächsten Schritte zusagen.");
  }
  if (!i.hasAccount) {
    return at("kein_konto", "das Portal-Konto", "Es gibt noch kein Portal-Konto. Die Zugangsdaten kommen direkt nach der Bewerbung per E-Mail und SMS.");
  }
  if (activated) {
    return i.hasAssignment
      ? at("aktiv", "", "Freigeschaltet, Auftrag ist zugewiesen. Der Auftrag liegt im Portal unter „Aufträge“.")
      : at("ohne_auftrag", "der Start des ersten Auftrags", "Freigeschaltet, aber noch kein Auftrag zugewiesen. Der erste Auftrag wird im Portal unter „Aufträge“ gestartet.");
  }
  if (!i.contractSigned) {
    return at("ohne_vertrag", "die Unterschrift unter dem Arbeitsvertrag", "Im Portal einloggen und den Arbeitsvertrag unterschreiben (ein Klick, dauert etwa zwei Minuten).");
  }
  if (!idDone) {
    return i.kycStatus === "abgelehnt"
      ? at("ohne_ausweis", "ein neues Foto vom Ausweis", "Das Ausweisfoto wurde abgelehnt. Im Portal ein neues, gut lesbares Foto mit der Handykamera aufnehmen.")
      : at("ohne_ausweis", "das Foto vom Ausweis", "Vertrag ist unterschrieben. Jetzt im Portal den Ausweis mit der Handykamera fotografieren.");
  }
  return at("bereit", "unsere Freigabe", "Vertrag und Ausweis liegen vor. Das Team prüft und schaltet frei; die Person muss selbst nichts mehr tun.");
}

export function isStuckStage(key: OnboardingPositionKey): key is StuckStage {
  return key === "ohne_vertrag" || key === "ohne_ausweis" || key === "bereit" || key === "ohne_auftrag";
}
