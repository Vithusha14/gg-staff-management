# Position Portal Implementation Summary

**Date:** 2026-12-16

## 1. Before you run it

Apply these Supabase migrations in order (the last one is new):

1. `20261215150000` … `20261215201000` (earlier phases, staff username login)
2. **`20261216090000_final_position_portal_completion.sql`**

The new migration adds `has_position()`, engineering columns and tables, the private `eng-attachments` bucket, admissions payments / SOP / interview prep tables, training tables, position-scoped RLS, audit triggers and the username guard.
Confirm `SUPABASE_SERVICE_ROLE_KEY` is set (server only).
Without the migration, new pages show a database error message instead of data.

## 2. What changed

**Routing and shell**
- `/portal/engineering` → `/portal/software-engineer` (permanent redirect kept).
- `src/app/portal/layout.tsx`: Suspense and `instant = false` (fixes the production prerender error).
- Position sidebar: unique keys, de-duplicated mobile list, `aria-expanded` on the Menu button.

**Software Engineer workspace** (`/portal/software-engineer/*`)
Projects with members and progress, repositories and branch/PR/commit refs, bugs with severity and reproduction details, private attachments with signed URLs, workflow board, docs, reports. Server actions in `src/app/engineering-portal-actions.ts`.

**Admissions**
`student_applications` is now the source. Actions in `src/app/admissions-portal-actions.ts`. New pages: payments, SOP builder, interview prep. Head Admissions/HR gets payments overview and SOP.

**Shared Training module**
`/staff/training`, `/hr/training`, `/admin/training`. Shared component. Added to all three navs and every position's My Work group.

**COO approvals**
`/portal/coo/approvals`. Action in `src/app/approval-request-actions.ts`.

**Admin dashboard**
"Team by position" section (headcount per position, unassigned, EOD outstanding).

**RLS tightening**
See section 6 of the specification.

## 3. Verification results

| Check | Result |
|-------|--------|
| `npx tsc --noEmit` | **Pass** for `src`. (Before the final build, stale generated `.next/types` referenced the old `/portal/engineering` path. A rebuild regenerated them.) |
| `npx next build` (Next 16.4.6, Turbopack) | **Pass.** All routes compile and prerender. |
| `npx eslint src` | **Fails with 30 errors and 12 warnings, all in files this work did not change** (e.g. `staff-lead-centre.tsx`, `staff-task-board.tsx`, `theme-toggle.tsx`, `portal-navigation.tsx`). They are `react-hooks/set-state-in-effect`, `purity` and `immutability` rules. One of the errors is in `position-navigation.tsx` line 25 (an existing close-menu-on-navigate effect). No lint errors in any new file. Not fixed here to avoid unrelated behavioural changes. |
| Automated tests | **Not available.** `package.json` has no test script and the repo has no test files. |
| Live Supabase end-to-end (login per position, RLS denial, uploads) | **Not completed.** The migration was not applied to a live database from this environment, so RLS behaviour and storage uploads are verified by code and SQL review only. |
| Browser walk-through of each portal | **Not completed.** |

## 4. Suggested manual test pass

1. Apply the migration. Create one user per position (Admin → Staff → Create).
2. Log in as each user. Confirm the redirect goes to the right portal and the sidebar shows only that position's items.
3. Try a direct URL of another position (for example `/portal/software-engineer` as Front Desk). Expect a redirect to your own home.
4. As BD Executive A, confirm BD Executive B's logs and expenses are not listed.
5. As Software Engineer, create a project, add a bug, upload a PNG, and drag it through the workflow stages.
6. As Admissions Executive, create an application, record a payment, save an SOP draft.
7. As COO, submit a CEO approval request. As Admin, approve it at `/admin/finance/approvals`.
8. As HR, create a training module. As staff, update progress.
9. As Admin, open the dashboard and check "Team by position".

## 5. Design decisions worth knowing

- Position permissions are enforced in code and RLS. The editable `position_permissions` matrix does not yet drive sidebars.
- Repository, PR and branch data is entered by the user. No GitHub API integration is claimed.
- Counsellors have read-only application tracking on purpose. Writes belong to Admissions Executive, Head Admissions/HR, COO and Admin.
- Training modules can target specific positions through `audience_positions`.

## 6. Update: unified portal layout

Files: `src/components/portal/employee-shell.tsx`, `employee-overview.tsx`, `portal-breadcrumbs.tsx`; `src/lib/positions/portal-nav.ts` (new 4-section sidebar and `matchPortalNavItem`), `paths.ts` (`morningPlan`); `src/app/staff/layout.tsx` and `src/app/hr/layout.tsx` (use `EmployeeShell`); the 11 position dashboards now render `EmployeeOverview` first.
Verification: `tsc` pass, `next build` pass. No database migration is needed for this update. Live login and browser testing of the 12 portals is still outstanding.
