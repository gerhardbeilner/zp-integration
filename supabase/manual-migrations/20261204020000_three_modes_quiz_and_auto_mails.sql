-- Drei Bewerbungs-Wege (E-Mail, Calendly, Fragen-Strecke), Fragen/Antworten und sichere automatische Mails.

ALTER TYPE public.landing_booking_mode ADD VALUE IF NOT EXISTS 'off';
ALTER TYPE public.landing_booking_mode ADD VALUE IF NOT EXISTS 'email';
ALTER TYPE public.landing_booking_mode ADD VALUE IF NOT EXISTS 'quiz';

ALTER TABLE public.landing_pages
  ADD COLUMN IF NOT EXISTS quiz_end_mode text NOT NULL DEFAULT 'register_only';

CREATE TABLE IF NOT EXISTS public.quiz_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES public.tenants(id) ON DELETE CASCADE,
  question text NOT NULL,
  options jsonb NOT NULL DEFAULT '[]'::jsonb,
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.quiz_questions TO authenticated;
GRANT ALL ON public.quiz_questions TO service_role;
ALTER TABLE public.quiz_questions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage quiz_questions" ON public.quiz_questions;
CREATE POLICY "Admins manage quiz_questions" ON public.quiz_questions
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

INSERT INTO public.quiz_questions (tenant_id, question, options, sort_order, active)
SELECT NULL, q.question, q.options, q.sort_order, true
FROM (VALUES
  ('Wie viele Stunden pro Woche möchten Sie arbeiten?', '["Bis 10 Stunden","10–20 Stunden","20–30 Stunden","Vollzeit (35+ Stunden)"]'::jsonb, 1),
  ('Ab wann können Sie starten?', '["Sofort","In 1–2 Wochen","Nächsten Monat","Nach Absprache"]'::jsonb, 2),
  ('Haben Sie ein Smartphone oder einen PC mit Internetzugang?', '["Ja, Smartphone & PC","Ja, Smartphone","Ja, PC / Laptop","Noch nicht"]'::jsonb, 3),
  ('Wie schätzen Sie Ihre Deutschkenntnisse ein?', '["Muttersprache","Fließend","Gut verständlich","Grundkenntnisse"]'::jsonb, 4),
  ('Wie haben Sie von uns erfahren?', '["Stellenanzeige / Indeed","Social Media","Empfehlung","Google / Website"]'::jsonb, 5)
) AS q(question, options, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM public.quiz_questions WHERE tenant_id IS NULL);

CREATE TABLE IF NOT EXISTS public.application_quiz_answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES public.applications(id) ON DELETE CASCADE,
  question_id uuid REFERENCES public.quiz_questions(id) ON DELETE SET NULL,
  question_text text NOT NULL,
  answer_text text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (application_id, question_text)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.application_quiz_answers TO authenticated;
GRANT ALL ON public.application_quiz_answers TO service_role;
ALTER TABLE public.application_quiz_answers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage application_quiz_answers" ON public.application_quiz_answers;
CREATE POLICY "Admins manage application_quiz_answers" ON public.application_quiz_answers
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE TABLE IF NOT EXISTS public.auto_mail_settings (
  id text PRIMARY KEY DEFAULT 'global',
  paused boolean NOT NULL DEFAULT false,
  enabled_kinds jsonb NOT NULL DEFAULT '{"no_booking_24h":false,"no_booking_72h":false,"interview_reminder_1h":false,"registration_pending_24h":false,"registration_pending_72h":false}'::jsonb,
  max_per_person_per_day integer NOT NULL DEFAULT 1,
  max_per_kind integer NOT NULL DEFAULT 2,
  window_start_hour integer NOT NULL DEFAULT 8,
  window_end_hour integer NOT NULL DEFAULT 20,
  max_bounce_rate_pct numeric NOT NULL DEFAULT 5,
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.auto_mail_settings TO authenticated;
GRANT ALL ON public.auto_mail_settings TO service_role;
ALTER TABLE public.auto_mail_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage auto_mail_settings" ON public.auto_mail_settings;
CREATE POLICY "Admins manage auto_mail_settings" ON public.auto_mail_settings
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

INSERT INTO public.auto_mail_settings (id) VALUES ('global') ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.auto_mail_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dedupe_key text NOT NULL UNIQUE,
  application_id uuid REFERENCES public.applications(id) ON DELETE SET NULL,
  tenant_id uuid REFERENCES public.tenants(id) ON DELETE SET NULL,
  recipient_email text NOT NULL,
  kind text NOT NULL,
  attempt_no integer NOT NULL DEFAULT 1,
  status text NOT NULL CHECK (status IN ('scheduled', 'sent', 'skipped', 'failed')),
  reason text,
  subject text,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS auto_mail_logs_created_idx ON public.auto_mail_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS auto_mail_logs_recipient_idx ON public.auto_mail_logs (lower(recipient_email), created_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.auto_mail_logs TO authenticated;
GRANT ALL ON public.auto_mail_logs TO service_role;
ALTER TABLE public.auto_mail_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage auto_mail_logs" ON public.auto_mail_logs;
CREATE POLICY "Admins manage auto_mail_logs" ON public.auto_mail_logs
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));