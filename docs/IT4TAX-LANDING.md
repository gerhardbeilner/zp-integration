# it 4 tax Firmenwebsite

Quelle: https://steuer-it-karriere-klar.lovable.app, übernommen als `site-26`.

Enthalten: Startseite, Leistungen, Karriere, App Tester, Kundensupport, Kontakt,
Bewerbung, Über uns, Impressum und Datenschutz. Originale Pastellgestaltung,
Formen, Schrift und Rechtstextinhalte bleiben enthalten. Die beiden Rechtstexte
sind eigene bearbeitbare Langtext-Felder; vor Veröffentlichung rechtlich prüfen.

Die kurze Bewerbung verwendet Name, E-Mail und optional Telefon. Die gewählte
Stelle wird als Bewerbungsnachricht gespeichert. Lebenslauf und Anschreiben sind
vorläufig weggelassen, passend zum bestehenden Direktzugang ins Portal.
Datenschutz-Zustimmung ist vor jeder Übermittlung erforderlich. Nach erfolgreicher
Bewerbung werden die vom Portal gelieferten Zugangsdaten angezeigt, nie in URLs.
Kontaktanfragen gehen an `/api/public/contact` und erscheinen im Admin-Postfach.
Keine fremden Formularanbieter und keine Zugangsschlüssel sind im Theme hinterlegt.

## Auf den eigenen Server bringen

Auf dem Frontend-Server im Projektordner:

```bash
cd /opt/apps/portal
git pull --ff-only
npm install --legacy-peer-deps
npm run build
systemctl restart portal
```

Anschließend im klassischen Landing-Generator die Vorlage **it 4 tax GmbH** wählen,
der richtigen Firma zuordnen, die endgültige Domain eintragen, Kontakt-E-Mail setzen,
Vorschau prüfen und speichern. In der Infrastrukturverwaltung die Themes des
Landing-Servers neu laden. Nicht den Baukasten verwenden.

Die Kontakt-E-Mail bleibt absichtlich leer, bis die tatsächliche Adresse bestätigt
ist. Resend wird nicht automatisch eingerichtet: Domain/Absender und Empfangsweg
müssen für diese Firma eingerichtet sein. Ein funktionierendes Kontaktformular
allein beweist nicht, dass E-Mails an die veröffentlichte Adresse empfangen werden.

## Abnahme

- Alle zehn Seiten auf Desktop und Mobilgerät öffnen; mobiles Menü prüfen.
- Kurze Bewerbung mit Testdaten senden: Firma, Stelle und Portalzugang prüfen.
- Kontaktanfrage senden und im Postfach der richtigen Firma prüfen.
- Separat eine E-Mail an die angegebene Kontaktadresse senden und den Eingang prüfen.
- Antwort aus dem Postfach senden; Absender und Zustellung prüfen.

Lokale Tests prüfen die Theme-Registrierung, Seitenausgabe, Pflicht-Zustimmung,
Versanddaten, Zugangsansicht und Wiederholung nach Fehlern. Es wurden dabei keine
echten Bewerbungen angelegt, keine Nachrichten versendet und keine Server geändert.