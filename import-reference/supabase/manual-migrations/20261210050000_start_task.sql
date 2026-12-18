-- Startauftrag pro Firma: wird beim manuellen Freischalten automatisch einmal zugewiesen.
begin;
alter table public.tenants add column if not exists start_task_template_id uuid references public.task_templates(id) on delete set null;
commit;
