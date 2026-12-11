-- Team Communications Hub + Documents & E-sign (staff / admin / hr)

CREATE TABLE IF NOT EXISTS public.comm_channels (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  kind text NOT NULL DEFAULT 'channel'
    CHECK (kind IN ('channel', 'dm', 'mail')),
  description text,
  is_private boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

CREATE TABLE IF NOT EXISTS public.comm_channel_members (
  channel_id uuid NOT NULL REFERENCES public.comm_channels (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'admin')),
  joined_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  PRIMARY KEY (channel_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.comm_messages (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  channel_id uuid NOT NULL REFERENCES public.comm_channels (id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  body text NOT NULL,
  message_type text NOT NULL DEFAULT 'text'
    CHECK (message_type IN (
      'text', 'system', 'whatsapp_import', 'location', 'screenshot',
      'webcam', 'screen_share', 'recording', 'file', 'mail'
    )),
  meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

CREATE INDEX IF NOT EXISTS comm_messages_channel_created_idx
  ON public.comm_messages (channel_id, created_at DESC);
CREATE INDEX IF NOT EXISTS comm_channel_members_user_idx
  ON public.comm_channel_members (user_id);

CREATE TABLE IF NOT EXISTS public.comm_mail_accounts (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('gmail', 'outlook', 'imap', 'webmail')),
  email_address text NOT NULL,
  display_name text,
  status text NOT NULL DEFAULT 'connected'
    CHECK (status IN ('connected', 'pending', 'error', 'disconnected')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  UNIQUE (user_id, email_address)
);

CREATE TABLE IF NOT EXISTS public.document_checklists (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  lead_id uuid NOT NULL REFERENCES public.leads (id) ON DELETE CASCADE,
  counsellor_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  country text,
  status text NOT NULL DEFAULT 'collecting'
    CHECK (status IN ('collecting', 'complete', 'review')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  UNIQUE (lead_id)
);

CREATE TABLE IF NOT EXISTS public.document_checklist_items (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  checklist_id uuid NOT NULL REFERENCES public.document_checklists (id) ON DELETE CASCADE,
  title text NOT NULL,
  status text NOT NULL DEFAULT 'needed'
    CHECK (status IN ('needed', 'received', 'verified', 'waived')),
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

CREATE TABLE IF NOT EXISTS public.document_agreements (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  lead_id uuid REFERENCES public.leads (id) ON DELETE CASCADE,
  title text NOT NULL,
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'sent', 'signed', 'void')),
  signer_name text,
  signer_email text,
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  signed_at timestamptz,
  notes text,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

CREATE TABLE IF NOT EXISTS public.document_interviews (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  lead_id uuid REFERENCES public.leads (id) ON DELETE CASCADE,
  advisor_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  kind text NOT NULL DEFAULT 'mock'
    CHECK (kind IN ('advisor', 'mock')),
  scheduled_at timestamptz,
  outcome text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

ALTER TABLE public.comm_channels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comm_channel_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comm_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comm_mail_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_checklists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_checklist_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_agreements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_interviews ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS comm_channels_select ON public.comm_channels;
CREATE POLICY comm_channels_select ON public.comm_channels FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
    OR EXISTS (
      SELECT 1 FROM public.comm_channel_members m
      WHERE m.channel_id = comm_channels.id AND m.user_id = auth.uid()
    )
    OR kind = 'channel'
  );

DROP POLICY IF EXISTS comm_channels_write ON public.comm_channels;
CREATE POLICY comm_channels_write ON public.comm_channels FOR ALL TO authenticated
  USING (public.has_app_role(ARRAY['admin', 'hr_manager', 'staff']::text[]))
  WITH CHECK (public.has_app_role(ARRAY['admin', 'hr_manager', 'staff']::text[]));

DROP POLICY IF EXISTS comm_members_all ON public.comm_channel_members;
CREATE POLICY comm_members_all ON public.comm_channel_members FOR ALL TO authenticated
  USING (public.has_app_role(ARRAY['admin', 'hr_manager', 'staff']::text[]))
  WITH CHECK (public.has_app_role(ARRAY['admin', 'hr_manager', 'staff']::text[]));

DROP POLICY IF EXISTS comm_messages_select ON public.comm_messages;
CREATE POLICY comm_messages_select ON public.comm_messages FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
    OR EXISTS (
      SELECT 1 FROM public.comm_channel_members m
      WHERE m.channel_id = comm_messages.channel_id AND m.user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.comm_channels c
      WHERE c.id = comm_messages.channel_id AND c.kind = 'channel'
    )
  );

DROP POLICY IF EXISTS comm_messages_insert ON public.comm_messages;
CREATE POLICY comm_messages_insert ON public.comm_messages FOR INSERT TO authenticated
  WITH CHECK (
    author_id = auth.uid()
    AND public.has_app_role(ARRAY['admin', 'hr_manager', 'staff']::text[])
  );

DROP POLICY IF EXISTS comm_mail_own ON public.comm_mail_accounts;
CREATE POLICY comm_mail_own ON public.comm_mail_accounts FOR ALL TO authenticated
  USING (user_id = auth.uid() OR public.has_app_role(ARRAY['admin']::text[]))
  WITH CHECK (user_id = auth.uid() OR public.has_app_role(ARRAY['admin']::text[]));

DROP POLICY IF EXISTS document_checklists_access ON public.document_checklists;
CREATE POLICY document_checklists_access ON public.document_checklists FOR ALL TO authenticated
  USING (public.has_app_role(ARRAY['admin', 'hr_manager', 'staff']::text[]))
  WITH CHECK (public.has_app_role(ARRAY['admin', 'hr_manager', 'staff']::text[]));

DROP POLICY IF EXISTS document_items_access ON public.document_checklist_items;
CREATE POLICY document_items_access ON public.document_checklist_items FOR ALL TO authenticated
  USING (public.has_app_role(ARRAY['admin', 'hr_manager', 'staff']::text[]))
  WITH CHECK (public.has_app_role(ARRAY['admin', 'hr_manager', 'staff']::text[]));

DROP POLICY IF EXISTS document_agreements_access ON public.document_agreements;
CREATE POLICY document_agreements_access ON public.document_agreements FOR ALL TO authenticated
  USING (public.has_app_role(ARRAY['admin', 'hr_manager', 'staff']::text[]))
  WITH CHECK (public.has_app_role(ARRAY['admin', 'hr_manager', 'staff']::text[]));

DROP POLICY IF EXISTS document_interviews_access ON public.document_interviews;
CREATE POLICY document_interviews_access ON public.document_interviews FOR ALL TO authenticated
  USING (public.has_app_role(ARRAY['admin', 'hr_manager', 'staff']::text[]))
  WITH CHECK (public.has_app_role(ARRAY['admin', 'hr_manager', 'staff']::text[]));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.comm_channels TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.comm_channel_members TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.comm_messages TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.comm_mail_accounts TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.document_checklists TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.document_checklist_items TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.document_agreements TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.document_interviews TO authenticated;

-- Seed default team channels
INSERT INTO public.comm_channels (slug, name, kind, description)
VALUES
  ('general', 'general', 'channel', 'Company-wide updates'),
  ('admissions', 'admissions', 'channel', 'Admissions coordination'),
  ('visa-team', 'visa-team', 'channel', 'Visa processing'),
  ('marketing', 'marketing', 'channel', 'Campaigns and outreach'),
  ('finance', 'finance', 'channel', 'Fees and payments'),
  ('urgent-cases', 'urgent-cases', 'channel', 'Priority student cases'),
  ('events', 'events', 'channel', 'Company events'),
  ('email-hub', 'Email Hub', 'mail', 'Unified mailbox workspace')
ON CONFLICT (slug) DO NOTHING;
