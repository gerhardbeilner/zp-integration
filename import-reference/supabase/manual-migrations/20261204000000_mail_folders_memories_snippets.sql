-- Additive Migration: Postfach-Fächer, Kontakt-Erinnerungen und Antwort-Bausteine.

CREATE TABLE IF NOT EXISTS public.mail_folders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES public.tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  color text NOT NULL DEFAULT '#64748b',
  sort int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.mail_folders TO authenticated;
GRANT ALL ON public.mail_folders TO service_role;
ALTER TABLE public.mail_folders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage mail_folders" ON public.mail_folders;
CREATE POLICY "Admins manage mail_folders" ON public.mail_folders FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

DROP POLICY IF EXISTS "Callers read mail_folders" ON public.mail_folders;
CREATE POLICY "Callers read mail_folders" ON public.mail_folders FOR SELECT TO authenticated
  USING (public.is_caller(auth.uid()));

CREATE TABLE IF NOT EXISTS public.mail_thread_folders (
  peer_email text NOT NULL,
  kind text NOT NULL DEFAULT 'all',
  folder_id uuid NOT NULL REFERENCES public.mail_folders(id) ON DELETE CASCADE,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (peer_email, kind)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.mail_thread_folders TO authenticated;
GRANT ALL ON public.mail_thread_folders TO service_role;
ALTER TABLE public.mail_thread_folders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage mail_thread_folders" ON public.mail_thread_folders;
CREATE POLICY "Admins manage mail_thread_folders" ON public.mail_thread_folders FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

DROP POLICY IF EXISTS "Callers read assigned mail_thread_folders" ON public.mail_thread_folders;
CREATE POLICY "Callers read assigned mail_thread_folders" ON public.mail_thread_folders FOR SELECT TO authenticated
  USING (public.is_caller(auth.uid()));

CREATE TABLE IF NOT EXISTS public.contact_memories (
  peer_key text PRIMARY KEY,
  summary text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.contact_memories TO authenticated;
GRANT ALL ON public.contact_memories TO service_role;
ALTER TABLE public.contact_memories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage contact_memories" ON public.contact_memories;
CREATE POLICY "Admins manage contact_memories" ON public.contact_memories FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE TABLE IF NOT EXISTS public.reply_snippets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES public.tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  body text NOT NULL,
  sort int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.reply_snippets TO authenticated;
GRANT ALL ON public.reply_snippets TO service_role;
ALTER TABLE public.reply_snippets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage reply_snippets" ON public.reply_snippets;
CREATE POLICY "Admins manage reply_snippets" ON public.reply_snippets FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

DROP POLICY IF EXISTS "Callers read reply_snippets" ON public.reply_snippets;
CREATE POLICY "Callers read reply_snippets" ON public.reply_snippets FOR SELECT TO authenticated
  USING (public.is_caller(auth.uid()));

-- Startvorschläge für Postfach-Fächer (nur wenn noch keine Fächer existieren)
INSERT INTO public.mail_folders (name, color, sort)
SELECT v.name, v.color, v.sort
FROM (VALUES
  ('Keine Antwort', '#f59e0b', 10),
  ('Call', '#3b82f6', 20),
  ('Arbeitsvertrag erhalten', '#10b981', 30),
  ('Tot', '#64748b', 40)
) AS v(name, color, sort)
WHERE NOT EXISTS (SELECT 1 FROM public.mail_folders LIMIT 1);

-- Startvorschläge für Antwort-Bausteine (nur wenn noch keine Bausteine existieren)
INSERT INTO public.reply_snippets (name, body, sort)
SELECT v.name, v.body, v.sort
FROM (VALUES
  ('Terminabsprache', 'Terminvorschlag für ein kurzes Telefonat oder Gespräch abstimmen. Konkrete Zeiten anbieten und nach der passenden Uhrzeit fragen.', 10),
  ('Nachfrage zum Interesse', 'Kurz und freundlich nachfragen, ob die Stelle bzw. das Arbeitsverhältnis noch von Interesse ist und ob noch Fragen offen sind.', 20),
  ('Tätigkeit erklären', 'Die Tätigkeit kurz, verständlich und seriös erklären (feste Anstellung, Ablauf der Aufträge, Vergütung nach Modell) und Rückfragen anbieten.', 30),
  ('Vertrag zusenden', 'Den Arbeitsvertrag im Anhang ankündigen, kurz erklären was zu prüfen/unterschreiben ist und für Rückfragen zur Verfügung stehen.', 40),
  ('Absage', 'Höfliche, klare und wertschätzende Absage formulieren und für die Zukunft alles Gute wünschen.', 50)
) AS v(name, body, sort)
WHERE NOT EXISTS (SELECT 1 FROM public.reply_snippets LIMIT 1);