# Final Position Portals – Gap Report

**Date:** 2026-12-16
**Method:** Repo audit (routes, actions, migrations, RLS), then fixes. Classification: **Working**, **Needs UI**, **Partial**, **Broken**, **Missing**, **Duplicated**.
"Before" is the state at the start of this pass. "After" is the state in the repo now.

## 1. Cross-cutting findings

| # | Finding | Before | After |
|---|---------|--------|-------|
| 1 | Software Engineer route name (`/portal/engineering` vs `/portal/software-engineer`) | Partial (mismatch with spec) | **Working.** Canonical route is `/portal/software-engineer`. Old URLs redirect. |
| 2 | RLS on position tables | Partial. Policies let any staff user read and write. | **Working.** Position-scoped via `has_position()`. Ownership rules for BD logs and expenses, interview prep, and confidential documents. |
| 3 | Training | Partial. Policy acknowledgements only. | **Working.** Shared module for staff, HR and admin. |
| 4 | Admissions views | **Broken.** Read the legacy `admissions` table, no create or status update. | **Working.** Use `student_applications` with create and update actions. |
| 5 | Payments / SOP / interview prep | **Missing** (interview prep was not saved) | **Working.** `application_payments`, `sop_drafts`, `interview_preps`. |
| 6 | Sidebar duplicate React key warning (`COO Portal-/staff/dashboard`) | **Broken** (console warning) | **Working.** Keys include label and href. Mobile list is de-duplicated. |
| 7 | Prerender error on `/portal/*` (cookies outside Suspense) | **Broken** under `cacheComponents` | **Working.** `src/app/portal/layout.tsx` adds Suspense and `instant = false`. |
| 8 | Admin view of staff by position | **Missing** | **Working.** "Team by position" widget on the Admin dashboard. |
| 9 | CEO approval request submission | **Missing** (Admin could decide, nobody could submit) | **Working.** `/portal/coo/approvals`. RLS also lets Head BD & Visa and Head Admissions/HR insert. |
| 10 | Username changes by users | **Partial** | **Working.** DB trigger blocks non-service changes to a set username. |
| 11 | Nav driven by `position_permissions` | Partial | **Partial (unchanged).** Nav is hardcoded per position. The matrix exists but does not drive it. |
| 12 | Duplicate implementations of common modules | None found. All positions link to the shared role pages. | Unchanged. |

## 2. Position-by-position

| # | Position | Before | After |
|---|----------|--------|-------|
| 1 | Founder & CEO (Admin) | Partial. No position visibility. | **Working.** Headcount by position, EOD outstanding. |
| 2 | COO | Partial. Missing approval requests. Read access too wide. | **Working.** Approvals page. COO is read-only on commission and revenue. |
| 3 | Head BD & Visa | Working UI. RLS too wide. | **Working.** Position-scoped RLS. Partner meetings covered by the partner communications log. |
| 4 | Head Admissions/HR | **Broken** applications views. Training redirected nowhere. | **Working.** Applications, payments, SOP, training management. |
| 5 | Admissions Executive | **Broken** (wrong table, read only). | **Working.** Applications CRUD, payments, SOP, interview prep. |
| 6 | Student Counsellor | Partial. Interview prep not saved. | **Working.** Interview prep (own rows), SOP builder. Application tracking stays read-only on purpose. |
| 7 | Jr. Counsellor & TikTok | Working. Nav gaps. | **Working.** Interview prep and appointments added. |
| 8 | BD Executive | Working UI. Executives could read each other's rows. | **Working.** Own rows only. |
| 9 | Marketing | Working. | **Working.** Scoped RLS. |
| 10 | Comms Coordinator | Working. No confidentiality enforcement. | **Working.** `strictly_confidential` hidden. |
| 11 | Front Desk | Working. | **Working.** Scoped RLS. |
| 12 | Software Engineer | **Partial.** Basic list pages only. | **Working.** Full workspace: projects, members, repositories and refs, bugs with attachments, workflow board, docs, reports. |

## 3. Remaining known gaps (not done in this pass)

| Gap | Class | Notes |
|-----|-------|-------|
| Nav not driven by `position_permissions` | Partial | Safe today. Admin edits to the matrix do not change sidebars. |
| GitHub auto-sync | Missing, by design | Repo / PR / branch links are stored manually. |
| Live Supabase end-to-end testing | Not done | See the implementation summary. |
| Automated test suite | Missing | The repo has no test runner configured. |
| Lint errors in older files | Partial | 30 `react-hooks` errors exist in files not touched here (see summary). |
| Reports are on-screen counts | Partial | PDF export for BD reports and others was not added. |
| Partner meetings as a separate entity | Partial | Logged through partner communications and `partner_meetings` table. No separate calendar view. |
