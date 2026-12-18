# Externe Landing Page → Portal (für Claude-Landingpages)

Eine externe Landing Page braucht genau einen Aufruf: einen `POST` mit vier Feldern an das Portal.
Das Portal legt sofort Bewerbung und Portal-Konto an, verschickt Begrüßungs-Mail und SMS mit den
Zugangsdaten und liefert einen Direkt-Login zurück, mit dem die Seite ins Portal weiterleitet.

## Endpunkt

```
POST https://<PORTAL-DOMAIN>/api/public/applications
Content-Type: application/json
```

`<PORTAL-DOMAIN>` ist die Domain, unter der das Portal läuft (dieselbe wie `/admin`).
CORS ist für alle Domains offen (`OPTIONS` und `POST`), es ist kein API-Schlüssel nötig.

| Feld        | Pflicht | Beschreibung                                                        |
|-------------|---------|---------------------------------------------------------------------|
| `tenant_id` | ja      | ID der Firma aus Admin → Firmen (UUID)                              |
| `name`      | ja      | Vor- und Nachname in einem Feld                                     |
| `email`     | ja      | E-Mail-Adresse, wird zum Login                                      |
| `phone`     | ja      | Handynummer für die SMS mit den Zugangsdaten (mind. 7 Ziffern, sonst Antwort 400 `phone_required`) |
| `website`   | nein    | Honeypot: verstecktes Feld, muss leer bleiben. Gefüllt = Bot, es wird nichts angelegt. |

## Antwort

```json
{
  "success": true,
  "portal_access": {
    "email": "anna@example.de",
    "direct_login_url": "https://portal.firma.de/login#direct=…",
    "login_url": "https://portal.firma.de/login",
    "password": "…"
  }
}
```

- `direct_login_url` meldet die Person einmalig direkt an (Einmal-Code im URL-Fragment, kein Passwort in der URL, etwa eine Stunde gültig).
- `portal_access` ist `null`, wenn dieselbe E-Mail bei dieser Firma schon ein Konto hat (z. B. Formular doppelt abgeschickt). Dann meldet sich die Person mit den Zugangsdaten aus der ersten Mail an.
- Fehler: `400` mit `error` = `Validation failed` (Feld fehlt/ungültig), `tenant_unknown` (falsche `tenant_id`) oder `tenant_missing`.

## Snippet (kopieren, zwei Werte anpassen)

```html
<form id="apply">
  <input name="name" placeholder="Vor- und Nachname" required>
  <input name="email" type="email" placeholder="E-Mail" required>
  <input name="phone" type="tel" required placeholder="Handynummer">
  <input name="website" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px" aria-hidden="true">
  <button>Jetzt bewerben</button>
  <p id="apply-msg" role="status"></p>
</form>
<script>
const PORTAL = "https://<PORTAL-DOMAIN>";                 // Domain des Portals
const TENANT_ID = "00000000-0000-0000-0000-000000000000"; // Firma aus Admin → Firmen
document.getElementById("apply").addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.target, msg = document.getElementById("apply-msg");
  form.querySelector("button").disabled = true;
  msg.textContent = "Wird gesendet …";
  try {
    const res = await fetch(PORTAL + "/api/public/applications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tenant_id: TENANT_ID, ...Object.fromEntries(new FormData(form)) }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.error || "Fehler");
    const a = data.portal_access;
    if (a) location.href = a.direct_login_url; // direkt ins Portal
    else msg.textContent = "Sie haben sich bereits beworben. Ihre Zugangsdaten stehen in unserer ersten E-Mail.";
  } catch {
    msg.textContent = "Das hat nicht geklappt. Bitte prüfen Sie Ihre Angaben und versuchen Sie es erneut.";
    form.querySelector("button").disabled = false;
  }
});
</script>
```

## Prompt-Baustein für Claude

> Baue das Bewerbungsformular mit genau drei sichtbaren Feldern (Name, E-Mail, Handynummer) und dem
> versteckten Feld `website`. Beim Absenden sende einen JSON-`POST` an
> `https://<PORTAL-DOMAIN>/api/public/applications` mit `tenant_id`, `name`, `email`, `phone`.
> Bei `success: true` leite sofort auf `portal_access.direct_login_url` weiter. Ist `portal_access`
> `null`, zeige den Hinweis auf die bereits verschickten Zugangsdaten. Verwende kein `<form action>`
> und speichere keine Antwortdaten im Browser.

## Was im Portal passiert

1. Bewerbung wird gespeichert (gleiche E-Mail bei derselben Firma innerhalb von 60 Tagen wird nicht doppelt angelegt).
2. Portal-Konto mit sicherem Zufallspasswort wird angelegt; beim ersten Login muss das Passwort geändert werden.
3. Begrüßungs-Mail und SMS mit Portal-Adresse, E-Mail und Passwort gehen sofort raus.
4. Die Person landet im Portal beim Arbeitsvertrag; danach folgen Ausweis, Freischaltung und Startauftrag.
