BEGIN;

CREATE TABLE public.lead_flags (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  lead_id uuid NOT NULL REFERENCES public.leads (id) ON DELETE RESTRICT,
  reason text NOT NULL CHECK (
    pg_catalog.length(pg_catalog.btrim(reason)) BETWEEN 1 AND 2000
  ),
  is_active boolean NOT NULL DEFAULT true,
  flagged_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  flagged_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  cleared_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  cleared_at timestamptz,
  CONSTRAINT lead_flags_clear_pair CHECK (
    (is_active AND cleared_by IS NULL AND cleared_at IS NULL)
    OR (NOT is_active AND cleared_by IS NOT NULL AND cleared_at IS NOT NULL)
  )
);
CREATE INDEX lead_flags_active_created_idx
  ON public.lead_flags (is_active, flagged_at DESC);
CREATE INDEX lead_flags_lead_active_idx
  ON public.lead_flags (lead_id, is_active);

CREATE TABLE public.lead_flag_events (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  flag_id uuid NOT NULL REFERENCES public.lead_flags (id) ON DELETE RESTRICT,
  lead_id uuid NOT NULL REFERENCES public.leads (id) ON DELETE RESTRICT,
  actor_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  event_type text NOT NULL CHECK (
    event_type IN ('flagged', 'updated', 'cleared')
  ),
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);
CREATE INDEX lead_flag_events_parent_created_idx
  ON public.lead_flag_events (flag_id, created_at DESC);

ALTER TABLE public.lead_flags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_flag_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lead_flags, public.lead_flag_events FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON public.lead_flags TO authenticated;
GRANT SELECT ON public.lead_flag_events TO authenticated;

CREATE POLICY lead_flags_select_admin
  ON public.lead_flags FOR SELECT TO authenticated
  USING (public.has_app_role(ARRAY['admin']::text[]));
CREATE POLICY lead_flags_insert_admin
  ON public.lead_flags FOR INSERT TO authenticated
  WITH CHECK (
    public.has_app_role(ARRAY['admin']::text[])
    AND flagged_by = (SELECT auth.uid())
  );
CREATE POLICY lead_flags_update_admin
  ON public.lead_flags FOR UPDATE TO authenticated
  USING (public.has_app_role(ARRAY['admin']::text[]))
  WITH CHECK (public.has_app_role(ARRAY['admin']::text[]));
CREATE POLICY lead_flag_events_select_admin
  ON public.lead_flag_events FOR SELECT TO authenticated
  USING (public.has_app_role(ARRAY['admin']::text[]));

CREATE FUNCTION public.record_lead_flag_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.lead_flag_events (flag_id, lead_id, actor_id, event_type, reason)
    VALUES (NEW.id, NEW.lead_id, (SELECT auth.uid()), 'flagged', NEW.reason);
  ELSIF NEW.is_active IS DISTINCT FROM OLD.is_active AND NOT NEW.is_active THEN
    INSERT INTO public.lead_flag_events (flag_id, lead_id, actor_id, event_type, reason)
    VALUES (NEW.id, NEW.lead_id, (SELECT auth.uid()), 'cleared', NEW.reason);
  ELSIF NEW.reason IS DISTINCT FROM OLD.reason THEN
    INSERT INTO public.lead_flag_events (flag_id, lead_id, actor_id, event_type, reason)
    VALUES (NEW.id, NEW.lead_id, (SELECT auth.uid()), 'updated', NEW.reason);
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.record_lead_flag_event() FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.prepare_lead_flag_write()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.flagged_by := (SELECT auth.uid());
    NEW.flagged_at := pg_catalog.now();
    NEW.is_active := true;
    NEW.cleared_by := NULL;
    NEW.cleared_at := NULL;
  ELSE
    IF NEW.id IS DISTINCT FROM OLD.id
      OR NEW.lead_id IS DISTINCT FROM OLD.lead_id
      OR NEW.flagged_by IS DISTINCT FROM OLD.flagged_by
      OR NEW.flagged_at IS DISTINCT FROM OLD.flagged_at
      OR NOT OLD.is_active
    THEN
      RAISE EXCEPTION USING
        ERRCODE = '42501',
        MESSAGE = 'Lead flag identity is immutable; cleared flags cannot be reactivated.';
    END IF;
    IF NEW.is_active IS DISTINCT FROM OLD.is_active THEN
      NEW.cleared_by := (SELECT auth.uid());
      NEW.cleared_at := pg_catalog.now();
    ELSE
      NEW.cleared_by := OLD.cleared_by;
      NEW.cleared_at := OLD.cleared_at;
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.prepare_lead_flag_write() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER lead_flags_prepare_write
  BEFORE INSERT OR UPDATE ON public.lead_flags
  FOR EACH ROW EXECUTE FUNCTION public.prepare_lead_flag_write();
CREATE TRIGGER lead_flags_record_history
  AFTER INSERT OR UPDATE ON public.lead_flags
  FOR EACH ROW EXECUTE FUNCTION public.record_lead_flag_event();
CREATE TRIGGER lead_flags_audit
  AFTER INSERT OR UPDATE ON public.lead_flags
  FOR EACH ROW EXECUTE FUNCTION public.write_audit_log();
CREATE TRIGGER lead_flag_events_audit
  AFTER INSERT ON public.lead_flag_events
  FOR EACH ROW EXECUTE FUNCTION public.write_audit_log();

COMMIT;
