-- Landing-Daten: die tote Adresse "mb-portal.com" durch die live Adresse "mb-portal.de" ersetzen.
--
-- Grund: Der Landing-Server hat den in der Landing gespeicherten API-Endpoint
-- immer vorgezogen. Viele Seiten enthalten deshalb noch
-- https://portal.mb-portal.com/api/public/applications — diese Adresse existiert
-- nicht mehr, das Bewerbungsformular konnte nicht mehr senden.
--
-- Die Änderung ist eng gefasst: nur api_endpoint und portal_url in
-- landing_pages.branding, und nur Zeilen, die wirklich mb-portal.com enthalten.
-- Kein Löschen, keine anderen Felder, mehrfach ausführbar (idempotent).

BEGIN;

UPDATE public.landing_pages
SET branding = jsonb_set(
      branding,
      '{api_endpoint}',
      to_jsonb(replace(branding->>'api_endpoint', 'mb-portal.com', 'mb-portal.de'))
    )
WHERE branding->>'api_endpoint' LIKE '%mb-portal.com%';

UPDATE public.landing_pages
SET branding = jsonb_set(
      branding,
      '{portal_url}',
      to_jsonb(replace(branding->>'portal_url', 'mb-portal.com', 'mb-portal.de'))
    )
WHERE branding->>'portal_url' LIKE '%mb-portal.com%';

COMMIT;
