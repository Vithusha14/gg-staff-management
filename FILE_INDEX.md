# File Index

## Application shell, theme, and authentication

- `src/app/layout.tsx` — root layout and persisted theme initialization.
- `src/app/globals.css` — shared theme tokens and lead workspace styles.
- `src/components/dashboard/theme-toggle.tsx` — dark/light preference control.
- `src/components/dashboard/role-dashboard-shell.tsx` — authenticated portal shell.
- `src/components/dashboard/portal-navigation.tsx` — role-aware sidebar navigation.
- `src/components/auth/login-form.tsx` — login fields, role selector, and remember-me control.
- `src/app/auth-actions.ts` — server-side sign-in and selected-role verification.
- `src/lib/auth/roles.config.ts` — role labels and dashboard/capability configuration.
- `src/lib/auth/server.ts` — server-side profile and role verification.
- `src/lib/supabase/server.ts` — server Supabase client and session cookie behavior.

## Leads

- `src/app/admin/leads/page.tsx` — Lead Management overview route.
- `src/components/leads/lead-management-page.tsx` — overview metrics, filters, imports, and lead table.
- `src/app/admin/leads/centre/page.tsx` — Lead Centre route.
- `src/components/leads/lead-directory.tsx` — Lead Centre filtering and pagination orchestration.
- `src/components/leads/lead-centre-controls.tsx` — source/stage filters, search controls, and pagination.
- `src/components/leads/lead-centre-card.tsx` — responsive lead card and actions.
- `src/app/admin/leads/distribution/page.tsx` — Lead Distribution route and data loading.
- `src/components/leads/lead-distribution-page.tsx` — counselor pool, rules, settings, dry run, and assignment history UI.
- `src/app/admin/leads/distribution-actions.ts` — validated server actions for distribution configuration and runs.
- `src/lib/leads/distribution.ts` — distribution data queries and dry-run result validation.
- `src/lib/leads/server.ts` — lead list, count, filter, application, and follow-up queries.
- `src/lib/leads/types.ts` — lead, follow-up, and staff data schemas.
- `src/app/staff-actions.ts` — validated lead create/edit/import/assignment/status actions.
- `src/components/leads/lead-form.tsx` — create/edit lead form.
- `src/components/leads/lead-import-form.tsx` — CSV preview and import form.
- `src/app/api/leads.csv/route.ts` — filtered CSV export.
- `src/app/api/leads/template.csv/route.ts` — CSV import template.

## Database

- `supabase/migrations/20261204090000_restrict_lead_access_to_admin_and_assigned_staff.sql` — lead access and assignment security policies.
- `supabase/migrations/20261205090000_lead_distribution.sql` — destination field, distribution settings/pool/rules/history, assignment functions, and optional `pg_cron` setup.
- `supabase/proposals/remaining_workflows.sql` — unapplied proposals for other lead workflows.
