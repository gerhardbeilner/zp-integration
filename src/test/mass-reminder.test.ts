import { describe, it, expect } from "vitest";
import {
  REMINDER_STAGES, defaultReminderTemplate, reminderPortalPath, renderReminderTemplate, smsSegments,
  summarizeReminderAudience, unknownReminderTags, type ReminderPerson,
} from "@/lib/mass-reminder";

const vars = { vorname: "Anna", nachname: "Beispiel", firma: "Muster GmbH", portal_link: "https://portal.muster.de/login", was_fehlt: "das Foto vom Ausweis" };

const person = (over: Partial<ReminderPerson> = {}): ReminderPerson => ({
  userId: "u", applicationId: null, tenantId: "t", stage: "ohne_vertrag", firstName: "Anna", lastName: "Beispiel", company: "Muster GmbH",
  email: "anna@example.de", phone: "+491701234567", portalLink: "https://portal.muster.de/login", missing: "die Unterschrift unter dem Arbeitsvertrag",
  mailBlock: null, smsBlock: null, recentlyReminded: false, ...over,
});

describe("Reminder-Zentrale: Platzhalter", () => {
  it("ersetzt alle fünf Platzhalter", () => {
    expect(renderReminderTemplate("{{vorname}} {{nachname}} · {{firma}} · {{portal_link}} · {{was_fehlt}}", vars))
      .toBe("Anna Beispiel · Muster GmbH · https://portal.muster.de/login · das Foto vom Ausweis");
  });
  it("ist tolerant bei Leerzeichen und Großschreibung", () => {
    expect(renderReminderTemplate("Hallo {{ Vorname }}", vars)).toBe("Hallo Anna");
  });
  it("{{direkt_link}} führt wie {{portal_link}} ins Portal", () => {
    expect(renderReminderTemplate("{{direkt_link}}", vars)).toBe("https://portal.muster.de/login");
  });
  it("leerer Vorname hinterlässt keine Lücke vor dem Komma", () => {
    expect(renderReminderTemplate("Hallo {{vorname}},", { ...vars, vorname: "" })).toBe("Hallo,");
  });
  it("meldet Tippfehler in Platzhaltern", () => {
    expect(unknownReminderTags("Hallo {{vorrname}}, {{firma}}")).toEqual(["vorrname"]);
    expect(unknownReminderTags("Hallo {{vorname}}")).toEqual([]);
  });
  it("jede Standard-Vorlage nutzt nur bekannte Platzhalter und lässt keinen stehen", () => {
    for (const s of REMINDER_STAGES) {
      const t = defaultReminderTemplate(s.key);
      const all = `${t.subject}\n${t.body}\n${t.sms}`;
      expect(unknownReminderTags(all)).toEqual([]);
      expect(renderReminderTemplate(all, vars)).not.toContain("{{");
    }
  });
});

describe("Reminder-Zentrale: Filter", () => {
  it("bietet genau die vier Schnellklicks", () => {
    expect(REMINDER_STAGES.map((s) => s.label)).toEqual(["Ohne Vertrag", "Ohne Ausweis", "Bereit zur Freischaltung", "Freigeschaltet ohne Auftrag"]);
  });
  it("Freigeschaltete landen bei den Aufträgen, alle anderen beim Login", () => {
    expect(reminderPortalPath("ohne_auftrag")).toBe("/tasks");
    expect(reminderPortalPath("ohne_vertrag")).toBe("/login");
  });
});

describe("Reminder-Zentrale: Zahlen vor dem Versand", () => {
  const people = [
    person(),
    person({ userId: "b", smsBlock: "keine_nummer", phone: null }),
    person({ userId: "c", mailBlock: "abgemeldet_oder_unzustellbar" }),
    person({ userId: "d", mailBlock: "keine_adresse", smsBlock: "sms_abgemeldet" }),
    person({ userId: "e", recentlyReminded: true }),
  ];
  it("zählt Empfänger, E-Mails und SMS getrennt", () => {
    expect(summarizeReminderAudience(people, { mail: true, sms: true })).toEqual({ matched: 5, recipients: 3, emails: 2, sms: 2, recentlyReminded: 1, unreachable: 1 });
  });
  it("nur SMS: wer keine Nummer hat, ist kein Empfänger", () => {
    expect(summarizeReminderAudience(people, { mail: false, sms: true })).toMatchObject({ recipients: 2, emails: 0, sms: 2, unreachable: 2 });
  });
  it("wer in den letzten 24 Stunden erinnert wurde, bekommt nichts", () => {
    expect(summarizeReminderAudience([person({ recentlyReminded: true })], { mail: true, sms: true })).toMatchObject({ recipients: 0, emails: 0, sms: 0, recentlyReminded: 1 });
  });
  it("rechnet SMS-Teile", () => {
    expect(smsSegments("a".repeat(160))).toBe(1);
    expect(smsSegments("a".repeat(161))).toBe(2);
    expect(smsSegments("Grüße 😀")).toBe(1);
    expect(smsSegments("😀".repeat(40))).toBe(2);
  });
});
