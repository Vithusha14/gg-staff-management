# Staff username login & first-time password change

## Apply migration

Run in Supabase SQL editor (or CLI):

`supabase/migrations/20261215200000_staff_username_auth_flow.sql`

Requires server env: `SUPABASE_SERVICE_ROLE_KEY` (never `NEXT_PUBLIC_*`).

## Flow

1. **Admin → Staff → Add Staff** — username, temporary password, position, optional work email.
2. Auth user is created with a **synthetic** email `staff.{username}@auth.gg.internal` (server-only mapping in `staff_auth_identities`).
3. Staff signs in with **username + temporary password** (Students still use email).
4. Server redirects to `/auth/change-password` while `app_metadata.require_password_change` is true.
5. After password update + session refresh → **position portal** via `getHomePath` (e.g. COO → `/portal/coo`).
6. Admin can **reset temporary password** on the staff profile page (forces change again). Work email updates do not break login.

## Security

- No plain-text passwords stored.
- Internal auth emails never returned to the client.
- Dashboards blocked by `requireRole` / `requireAnyRole` / `requirePosition` until password change.
- Events logged in `staff_account_events`.

## Manual test matrix

| Account | Expect |
|--------|--------|
| New COO username | Create → login → force password → `/portal/coo` |
| Head BD & Visa | → `/portal/bd-visa` |
| Head Admissions/HR | → `/portal/admissions-hr` |
| Front Desk / other ops | → their portal |
| Admin / CEO | Admin portal; no username required for existing admins |
| Student | Email login unchanged; username login rejected for student role |
| Password reset | Admin reset → next login forces `/auth/change-password` again |
| Unauthorized portal URL | Redirected by `requirePosition` |
