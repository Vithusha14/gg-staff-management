# Admin employee delegation

## Trust model

An Admin's Supabase Auth cookie remains the only browser session. Starting a
delegation creates a database row tied to the Admin user and the Admin's live
auth.sessions row. The browser receives only a random session UUID in an
HttpOnly, SameSite=Strict cookie.

For each request, the server verifies the original Admin with Supabase Auth,
loads the matching active delegation row through an Admin-authorized RPC, and
mints a 60-second ES256 JWT. The JWT uses the employee UUID as sub and
authenticated as role; existing RLS policies therefore evaluate as the
employee. Signed custom claims carry actor_id and delegation_id. The Admin
cookie is not replaced. Only Data API, Storage, and Edge Function requests get
the delegated bearer token; Supabase Auth requests continue to use the Admin
cookie.

The database validates delegation claims against the live session row, the
Admin's auth.sessions row, active Admin and employee profiles, employee role,
and token expiry. Restrictive RLS policies add this check to existing table,
Storage, and Realtime policies. Exposed SECURITY DEFINER PL/pgSQL functions
are guarded as well, because RLS alone does not constrain their internal SQL.
Mutation audit events preserve the Admin actor and employee subject separately.
Storage signed URL lifetimes are capped at the delegated JWT lifetime.

## Eligibility

Only active staff and hr_manager accounts can be selected. Admin, student,
inactive, on-leave, banned, forced-password-change, and founder_ceo accounts
are rejected by the database start function. Existing role, position, and RLS
rules continue to decide what the selected employee can access.

Password changes, Auth profile metadata writes, session management, and logout
are blocked while delegated so they cannot mutate or terminate the Admin's
preserved Auth session. Employee profile row changes use the delegated token
and the employee's RLS permissions.

## Required Supabase and Vercel setup

The application fails closed until both server-only variables are configured:

- SUPABASE_IMPERSONATION_JWT_PRIVATE_KEY: the imported P-256 private JWK
  (including d) or its PKCS#8 PEM form.
- SUPABASE_IMPERSONATION_JWT_KEY_ID: the exact kid imported in Supabase.

Store the key only in the server environment's encrypted secret manager (for
example, a Vercel Production/Preview/Development secret). Never use a
NEXT_PUBLIC_ prefix, commit a local key, or log the value.

Supabase must trust the key used for these tokens. An imported standby signing
key is not yet accepted for minted JWTs; the project signing-key rotation flow
must activate it. That is a production Auth configuration change and requires
separate approval. Activating it changes the signing key for newly issued
Supabase Auth tokens, although Supabase documents existing tokens remain
accepted during asymmetric key rotation. Do not enable the feature in
production until the key is active, the key ID matches, the migration is
reviewed against the production schema, and integration checks pass.

## Database change and verification

Migration: 20261218170000_admin_employee_impersonation.sql.

It creates delegation/session and audit tables, database authorization
functions, restrictive context checks, and delegated mutation audit triggers.
It also adds a guard to exposed SECURITY DEFINER functions, including the SQL helpers used by RLS. Review
the generated function definitions and policy set on a staging clone before
applying it to production. The migration is transactional and aborts if it
finds an exposed public table without RLS or cannot add a function guard.

Database verifier boundary checks are in
supabase/tests/admin_impersonation_security.sql. Run them with
supabase test db after the migration is present in a local Supabase stack.
The test does not replace end-to-end checks with a real imported signing key:
test normal Admin and employee sessions, valid delegated access, role and
account boundaries, expiration, revocation, Storage URLs, Realtime, and audit
attribution before production activation.

## Rollback

To disable new sessions immediately, remove the server signing variables and
revoke the active imported key in Supabase. Existing delegated JWTs also fail
when their key is revoked; database session revocation blocks them earlier.
To roll back application code, redeploy the previous application build. The
migration intentionally adds guards and audit objects rather than weakening or
removing existing employee policies. Do not drop its tables/functions or
remove restrictive policies until all delegated tokens have expired and a
separate rollback migration has been reviewed.
