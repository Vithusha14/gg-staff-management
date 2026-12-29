-- Keep Gmail tokens readable and writable only by the server.
begin;

revoke all on public.comm_mail_accounts from public, anon, authenticated;
grant select (id, user_id, provider, email_address, display_name, status, notes, created_at, updated_at, last_synced_at, sync_status)
  on public.comm_mail_accounts to authenticated;
grant all on public.comm_mail_accounts to service_role;

notify pgrst, 'reload schema';

commit;
