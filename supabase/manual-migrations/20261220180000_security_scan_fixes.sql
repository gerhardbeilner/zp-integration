-- Sicherheits-Update aus der Prüfung vom 20.12.2026.
-- Verschärft nur Regeln; ändert und löscht keine Daten. Mehrfach ausführbar.

-- 1) Beschäftigungsart: Sobald der Vertrag unterschrieben oder der Mitarbeiter freigeschaltet ist,
--    darf er sie nicht mehr selbst ändern (sie bestimmt u. a. sein Termin-Kontingent).
--    Verwaltung und Server dürfen weiterhin.
CREATE OR REPLACE FUNCTION public.guard_profile_employment_type()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR public.is_admin_staff(auth.uid()) THEN
    RETURN NEW;
  END IF;
  -- Die erste Angabe ist keine Änderung: wer vor dem Ausfüllen freigeschaltet wurde, darf sie noch setzen.
  IF OLD.employment_type IS NOT NULL
     AND NEW.employment_type IS DISTINCT FROM OLD.employment_type
     AND (OLD.contract_signed_at IS NOT NULL OR OLD.status::text = 'angenommen') THEN
    RAISE EXCEPTION 'Die Beschäftigungsart kann nach Vertragsabschluss nur die Verwaltung ändern';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_guard_profile_employment_type ON public.profiles;
CREATE TRIGGER trg_guard_profile_employment_type BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_profile_employment_type();

-- 2) Vergütung: Niemand aus der Verwaltung darf Buchungen für das eigene Konto anlegen, ändern oder löschen.
--    Buchungen für andere Mitarbeiter bleiben unverändert möglich.
DROP POLICY IF EXISTS "Staff cannot insert own transactions" ON public.user_transactions;
CREATE POLICY "Staff cannot insert own transactions" ON public.user_transactions
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (NOT (public.is_admin_staff(auth.uid()) AND user_id = auth.uid()));

DROP POLICY IF EXISTS "Staff cannot update own transactions" ON public.user_transactions;
CREATE POLICY "Staff cannot update own transactions" ON public.user_transactions
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (NOT (public.is_admin_staff(auth.uid()) AND user_id = auth.uid()))
  WITH CHECK (NOT (public.is_admin_staff(auth.uid()) AND user_id = auth.uid()));

DROP POLICY IF EXISTS "Staff cannot delete own transactions" ON public.user_transactions;
CREATE POLICY "Staff cannot delete own transactions" ON public.user_transactions
  AS RESTRICTIVE FOR DELETE TO authenticated
  USING (NOT (public.is_admin_staff(auth.uid()) AND user_id = auth.uid()));

-- 3) Verträge: Deaktivierte oder gesperrte Mitarbeiter lesen ihre Verträge nicht mehr,
--    auch wenn ihre Anmeldung noch läuft. Die Verwaltung liest weiterhin alles.
CREATE OR REPLACE FUNCTION public.portal_access_revoked(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.user_id = _user_id
      AND (p.status::text = 'deaktiviert' OR p.is_blocked = true)
  )
$$;
REVOKE EXECUTE ON FUNCTION public.portal_access_revoked(uuid) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.portal_access_revoked(uuid) TO authenticated;

DROP POLICY IF EXISTS "No contract access after deactivation" ON public.contracts;
CREATE POLICY "No contract access after deactivation" ON public.contracts
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING (public.is_admin_staff(auth.uid()) OR NOT public.portal_access_revoked(auth.uid()));
