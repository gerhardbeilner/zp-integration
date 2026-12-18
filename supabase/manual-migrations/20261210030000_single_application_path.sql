-- Einziger Bewerbungsweg: alle Landing Pages auf "Sofort ins Portal" (email).
-- Idempotent, löscht nichts; alte Calendly-/Quiz-Einstellungen bleiben als Historie in branding.
begin;
update public.landing_pages set booking_mode = 'email' where booking_mode is distinct from 'email';
commit;
