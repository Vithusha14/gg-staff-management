BEGIN;

-- Extend connected mailboxes for Gmail OAuth (tokens written only via service role)
ALTER TABLE public.comm_mail_accounts
  ADD COLUMN IF NOT EXISTS access_token_encrypted text,
  ADD COLUMN IF NOT EXISTS refresh_token_encrypted text,
  ADD COLUMN IF NOT EXISTS token_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS scopes text,
  ADD COLUMN IF NOT EXISTS last_history_id text,
  ADD COLUMN IF NOT EXISTS last_synced_at timestamptz,
  ADD COLUMN IF NOT EXISTS sync_status text NOT NULL DEFAULT 'idle';

ALTER TABLE public.comm_mail_accounts DROP CONSTRAINT IF EXISTS comm_mail_accounts_sync_status_check;
ALTER TABLE public.comm_mail_accounts
  ADD CONSTRAINT comm_mail_accounts_sync_status_check
  CHECK (sync_status IN ('idle', 'syncing', 'ok', 'error', 'needs_reauth'));

-- Email messages linked to staff mailbox + optional lead
CREATE TABLE IF NOT EXISTS public.comm_email_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email_account_id uuid NOT NULL REFERENCES public.comm_mail_accounts (id) ON DELETE CASCADE,
  staff_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  lead_id uuid REFERENCES public.leads (id) ON DELETE SET NULL,
  gmail_message_id text,
  gmail_thread_id text,
  direction text NOT NULL CHECK (direction IN ('sent', 'received', 'draft')),
  status text NOT NULL DEFAULT 'received'
    CHECK (status IN ('draft', 'sending', 'sent', 'failed', 'received', 'reply_received')),
  sender text NOT NULL,
  recipient text NOT NULL,
  cc text,
  subject text NOT NULL DEFAULT '',
  body_text text,
  body_html text,
  snippet text,
  sent_at timestamptz,
  received_at timestamptz,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS comm_email_messages_gmail_msg_uidx
  ON public.comm_email_messages (email_account_id, gmail_message_id);

CREATE INDEX IF NOT EXISTS comm_email_messages_staff_created_idx
  ON public.comm_email_messages (staff_id, created_at DESC);

CREATE INDEX IF NOT EXISTS comm_email_messages_lead_created_idx
  ON public.comm_email_messages (lead_id, created_at DESC)
  WHERE lead_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS comm_email_messages_thread_idx
  ON public.comm_email_messages (gmail_thread_id)
  WHERE gmail_thread_id IS NOT NULL;

-- Sync metadata per mailbox
CREATE TABLE IF NOT EXISTS public.comm_email_sync_state (
  email_account_id uuid PRIMARY KEY REFERENCES public.comm_mail_accounts (id) ON DELETE CASCADE,
  last_history_id text,
  last_synced_at timestamptz,
  synchronization_status text NOT NULL DEFAULT 'idle'
    CHECK (synchronization_status IN ('idle', 'syncing', 'ok', 'error', 'needs_reauth')),
  last_error text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Company email templates
CREATE TABLE IF NOT EXISTS public.comm_email_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  template_name text NOT NULL,
  subject text NOT NULL,
  body text NOT NULL,
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS comm_email_templates_name_uidx
  ON public.comm_email_templates (lower(template_name));

ALTER TABLE public.comm_email_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comm_email_sync_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comm_email_templates ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.comm_email_messages TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.comm_email_sync_state TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.comm_email_templates TO authenticated;

-- Staff: own mailbox messages only. Admin: metadata for monitoring (own + all staff_id rows).
DROP POLICY IF EXISTS comm_email_messages_select ON public.comm_email_messages;
CREATE POLICY comm_email_messages_select ON public.comm_email_messages
  FOR SELECT TO authenticated
  USING (
    staff_id = (SELECT auth.uid())
    OR public.has_app_role(ARRAY['admin']::text[])
  );

DROP POLICY IF EXISTS comm_email_messages_insert ON public.comm_email_messages;
CREATE POLICY comm_email_messages_insert ON public.comm_email_messages
  FOR INSERT TO authenticated
  WITH CHECK (staff_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS comm_email_messages_update ON public.comm_email_messages;
CREATE POLICY comm_email_messages_update ON public.comm_email_messages
  FOR UPDATE TO authenticated
  USING (
    staff_id = (SELECT auth.uid())
    OR public.has_app_role(ARRAY['admin']::text[])
  )
  WITH CHECK (
    staff_id = (SELECT auth.uid())
    OR public.has_app_role(ARRAY['admin']::text[])
  );

DROP POLICY IF EXISTS comm_email_sync_own ON public.comm_email_sync_state;
CREATE POLICY comm_email_sync_own ON public.comm_email_sync_state
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.comm_mail_accounts a
      WHERE a.id = email_account_id
        AND (a.user_id = (SELECT auth.uid()) OR public.has_app_role(ARRAY['admin']::text[]))
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.comm_mail_accounts a
      WHERE a.id = email_account_id
        AND (a.user_id = (SELECT auth.uid()) OR public.has_app_role(ARRAY['admin']::text[]))
    )
  );

DROP POLICY IF EXISTS comm_email_templates_select ON public.comm_email_templates;
CREATE POLICY comm_email_templates_select ON public.comm_email_templates
  FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['admin', 'hr_manager', 'staff']::text[])
    AND is_active = true
  );

DROP POLICY IF EXISTS comm_email_templates_write ON public.comm_email_templates;
CREATE POLICY comm_email_templates_write ON public.comm_email_templates
  FOR ALL TO authenticated
  USING (public.has_app_role(ARRAY['admin', 'hr_manager']::text[]))
  WITH CHECK (public.has_app_role(ARRAY['admin', 'hr_manager']::text[]));

-- Seed default templates (idempotent)
INSERT INTO public.comm_email_templates (template_name, subject, body)
SELECT v.template_name, v.subject, v.body
FROM (
  VALUES
    (
      'Initial Student Enquiry',
      'Thank you for your enquiry — {{lead_name}}',
      E'Dear {{lead_name}},\n\nThank you for contacting Global Guidance. I am {{staff_name}} and I will support you with your study plans.\n\nPlease reply with any questions or documents you would like us to review.\n\nKind regards,\n{{staff_name}}\nGlobal Guidance'
    ),
    (
      'Student Visa Follow-up',
      'Visa follow-up — {{lead_name}}',
      E'Dear {{lead_name}},\n\nI am following up on your student visa progress. Please share any updates or documents we are waiting for.\n\nKind regards,\n{{staff_name}}\nGlobal Guidance'
    ),
    (
      'Application Document Request',
      'Documents required for your application',
      E'Dear {{lead_name}},\n\nTo proceed with your application, please send the required documents at your earliest convenience.\n\nKind regards,\n{{staff_name}}\nGlobal Guidance'
    ),
    (
      'Payment Reminder',
      'Payment reminder — Global Guidance',
      E'Dear {{lead_name}},\n\nThis is a friendly reminder regarding the outstanding payment for your application. Please contact me if you need support.\n\nKind regards,\n{{staff_name}}\nGlobal Guidance'
    ),
    (
      'Application Status Update',
      'Update on your application',
      E'Dear {{lead_name}},\n\nI wanted to share a quick update on your application. Please reply if you have any questions.\n\nKind regards,\n{{staff_name}}\nGlobal Guidance'
    ),
    (
      'General Follow-up',
      'Following up — Global Guidance',
      E'Dear {{lead_name}},\n\nI am checking in to see how we can help next. Feel free to reply to this email.\n\nKind regards,\n{{staff_name}}\nGlobal Guidance'
    )
) AS v(template_name, subject, body)
WHERE NOT EXISTS (
  SELECT 1 FROM public.comm_email_templates t
  WHERE lower(t.template_name) = lower(v.template_name)
);

COMMIT;
