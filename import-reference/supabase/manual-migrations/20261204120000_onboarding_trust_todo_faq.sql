-- Onboarding-Vertrauen, Vollständigkeits-To-Do, Teamleiter-Begrüßung & bearbeitbare FAQ
-- Rein additiv: keine bestehenden Daten werden gelöscht oder überschrieben.

-- 1) Firmendaten & Begrüßungstext auf tenants
ALTER TABLE public.tenants
  ADD COLUMN IF NOT EXISTS welcome_chat_message text,
  ADD COLUMN IF NOT EXISTS company_register_court text,
  ADD COLUMN IF NOT EXISTS company_register_number text,
  ADD COLUMN IF NOT EXISTS company_phone text;

-- 2) Zeitpunkt, wann ein Mitarbeiter seinen Vertrag erstmals geöffnet hat
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS contract_opened_at timestamptz;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'employee_contracts'
  ) THEN
    ALTER TABLE public.employee_contracts
      ADD COLUMN IF NOT EXISTS contract_opened_at timestamptz;
  END IF;
END $$;

-- 3) Bearbeitbare Onboarding-FAQ
CREATE TABLE IF NOT EXISTS public.onboarding_faqs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES public.tenants(id) ON DELETE CASCADE,
  question text NOT NULL,
  answer text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS onboarding_faqs_tenant_sort_idx
  ON public.onboarding_faqs (tenant_id, sort_order);

GRANT SELECT ON public.onboarding_faqs TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.onboarding_faqs TO authenticated;
GRANT ALL ON public.onboarding_faqs TO service_role;

ALTER TABLE public.onboarding_faqs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated can read active onboarding faqs" ON public.onboarding_faqs;
CREATE POLICY "Authenticated can read active onboarding faqs"
  ON public.onboarding_faqs
  FOR SELECT
  TO authenticated
  USING (
    is_active = true
    OR (SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role))
  );

DROP POLICY IF EXISTS "Admins can manage onboarding faqs" ON public.onboarding_faqs;
CREATE POLICY "Admins can manage onboarding faqs"
  ON public.onboarding_faqs
  FOR ALL
  TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)))
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));

-- Standard-FAQ nur einfügen, wenn noch keine Einträge vorhanden sind
INSERT INTO public.onboarding_faqs (tenant_id, question, answer, sort_order, is_active)
SELECT NULL, v.question, v.answer, v.sort_order, true
FROM (VALUES
  (1, 'Wie läuft der Start bei {firma} ab?',
      'In drei klaren Schritten: 1. Sie prüfen und unterschreiben Ihren Arbeitsvertrag digital. 2. Sie bestätigen Ihre Identität mit Ihrem Ausweis. 3. Wir prüfen Ihre Unterlagen meist noch am selben Werktag und schalten Sie für Ihre ersten Aufträge frei.'),
  (2, 'Wann geht es los und wann kommt das erste Geld?',
      'Nach der Freigabe erhalten Sie Ihre ersten Aufträge ab Ihrem vereinbarten Startdatum. Jeder abgeschlossene Auftrag wird Ihrem Guthaben gutgeschrieben und monatlich auf Ihr angegebenes Bankkonto überwiesen.'),
  (3, 'Entstehen mir irgendwelche Kosten?',
      'Nein. Die Registrierung, der Arbeitsvertrag und die Zusammenarbeit sind für Sie vollständig kostenlos. Sie müssen weder etwas kaufen noch in Vorleistung gehen.'),
  (4, 'Warum benötigen Sie meinen Personalausweis?',
      'Als Arbeitgeber sind wir gesetzlich verpflichtet, die Identität neuer Mitarbeiter vor Arbeitsbeginn zu prüfen (u. a. für Sozialversicherung, Lohnsteuer und Nachweispflichten). Ihr Ausweis wird ausschließlich dafür verwendet und niemals an Dritte weitergegeben.'),
  (5, 'Kann ich wieder kündigen?',
      'Ja. Es gelten die gesetzlichen bzw. im Arbeitsvertrag festgehaltenen Kündigungsfristen. Sie gehen keine versteckte Bindung ein.'),
  (6, 'Was passiert mit meinen persönlichen Daten?',
      'Ihre Daten werden verschlüsselt übertragen, DSGVO-konform gespeichert und ausschließlich für das Arbeitsverhältnis genutzt. Nur unsere Personalabteilung hat Zugriff. Nach Ablauf der gesetzlichen Aufbewahrungsfristen werden die Daten gelöscht.'),
  (7, 'An wen kann ich mich bei Fragen wenden?',
      'Ihr persönlicher Ansprechpartner {teamleiter} hilft Ihnen jederzeit direkt hier im Chat weiter.')
) AS v(sort_order, question, answer)
WHERE NOT EXISTS (SELECT 1 FROM public.onboarding_faqs LIMIT 1);

-- 4) Persönliche Begrüßung im Chat vom hinterlegten Teamleiter (is_system = true)
CREATE OR REPLACE FUNCTION public.send_welcome_chat_message()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _first_name text;
  _company_name text;
  _leader_name text;
  _template text;
  _msg text;
BEGIN
  IF NEW.team_leader_id IS NULL THEN
    RETURN NEW;
  END IF;

  _first_name := COALESCE(NULLIF(trim(split_part(COALESCE(NEW.full_name, ''), ' ', 1)), ''), 'willkommen');

  SELECT
    COALESCE(NULLIF(trim(t.name), ''), 'unserem Unternehmen'),
    COALESCE(NULLIF(trim(t.team_leader_name), ''), 'Ihr Teamleiter'),
    NULLIF(trim(t.welcome_chat_message), '')
  INTO _company_name, _leader_name, _template
  FROM public.tenants t
  WHERE t.id = NEW.tenant_id;

  _company_name := COALESCE(_company_name, 'unserem Unternehmen');
  _leader_name := COALESCE(_leader_name, 'Ihr Teamleiter');

  IF _template IS NULL THEN
    _template :=
      'Hallo {vorname},' || E'\n\n' ||
      'herzlich willkommen bei {firma} – schön, dass Sie dabei sind!' || E'\n' ||
      'Ich bin {teamleiter}, Ihr persönlicher Ansprechpartner, und begleite Sie bei den ersten Schritten.' || E'\n\n' ||
      'Damit wir Sie freischalten und Ihnen die ersten Aufträge geben können, fehlen nur noch zwei Schritte (ca. 5 Minuten):' || E'\n\n' ||
      '1. Arbeitsvertrag prüfen und digital unterschreiben' || E'\n' ||
      '2. Identität mit Ihrem Ausweis bestätigen' || E'\n\n' ||
      'Danach prüfen wir Ihre Angaben, meist am selben Werktag, und schalten Sie frei.' || E'\n\n' ||
      'Bei Fragen schreiben Sie mir einfach hier im Chat.' || E'\n\n' ||
      'Viele Grüße' || E'\n' ||
      '{teamleiter} · {firma}';
  END IF;

  _msg := replace(_template, '{vorname}', _first_name);
  _msg := replace(_msg, '{firma}', _company_name);
  _msg := replace(_msg, '{teamleiter}', _leader_name);
  _msg := replace(_msg, '{link}', '/contract');

  INSERT INTO public.chat_messages (sender_id, receiver_id, message, is_system)
  VALUES (NEW.team_leader_id, NEW.user_id, _msg, true);

  RETURN NEW;
END;
$$;