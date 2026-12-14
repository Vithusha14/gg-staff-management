-- New Leads claim is HR/Admin only (assign to staff). Drop staff claim policies.
-- Ensure has_app_role is executable by roles that hit lead update triggers.

BEGIN;

DROP POLICY IF EXISTS leads_select_staff_portal_new ON public.leads;
DROP POLICY IF EXISTS leads_update_staff_claim_portal ON public.leads;

GRANT EXECUTE ON FUNCTION public.has_app_role(text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_app_role(text[]) TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
