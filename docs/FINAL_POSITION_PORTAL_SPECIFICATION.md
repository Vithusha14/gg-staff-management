# Final Position Portal Specification

**Date:** 2026-12-16
**Scope:** Final shape of the 12 position portals in the Global Guidance Staff Management Portal.
**Status:** Implemented. Needs Supabase migrations applied (see the implementation summary).

---

## 1. Architecture rules (locked)

| Rule | Detail |
|------|--------|
| System roles | `admin`, `hr_manager`, `staff`, `student`. Unchanged. Login and redirects are unchanged. |
| Positions | Stored separately in `profiles.position_code` (12-row catalog in `src/lib/positions/catalog.ts` and `company_positions`). |
| Founder & CEO | Uses the **Admin portal**. There is no separate CEO login or portal. |
| Position portals | `/portal/<slug>/*`. Layout calls `requirePosition([...])`. Admin always passes. |
| Authorization | Three layers. (1) Layout and page `requirePosition`. (2) Server actions call `requirePosition` again. (3) Postgres RLS via `has_position(text[])` and `has_app_role(text[])`. |
| Service role | Server-only. Used only for display names (engineering member lists) and admin account tools. |
| Audit | `write_audit_log()` triggers on the sensitive tables listed in section 6. |

## 2. Position â†’ portal map

| # | Position | `position_code` | System role | Portal |
|---|----------|-----------------|-------------|--------|
| 1 | Founder & CEO | `founder_ceo` | admin | `/admin/*` |
| 2 | COO | `coo` | staff / hr_manager | `/portal/coo` |
| 3 | Head of BD & Visa | `head_bd_visa` | staff / hr_manager | `/portal/bd-visa` |
| 4 | Head of Admissions / HR | `head_admissions_hr` | hr_manager | `/portal/admissions-hr` |
| 5 | Admissions Executive | `admissions_executive` | staff | `/portal/admissions-executive` |
| 6 | Student Counsellor | `student_counsellor` | staff | `/portal/counsellor` |
| 7 | Jr. Counsellor & TikTok | `jr_counsellor_tiktok` | staff | `/portal/jr-counsellor` |
| 8 | BD Executive | `bd_executive` | staff | `/portal/bd-executive` |
| 9 | Marketing / Graphic Designer | `marketing_social_lead` | staff | `/portal/marketing` |
| 10 | Communications & Executive Coordinator | `comms_coordinator` | staff | `/portal/comms-coordinator` |
| 11 | Front Desk / Receptionist | `front_desk` | staff | `/portal/front-desk` |
| 12 | Software Engineer | `software_engineer` | staff | `/portal/software-engineer` |

**Route reconciliation.** The Software Engineer portal is canonically `/portal/software-engineer`. The old `/portal/engineering/*` URLs permanently redirect (`next.config.ts`).

## 3. Common modules (one shared implementation)

Every position sidebar has a **My Work** group that links to the same pages for the user's system role. Paths come from `commonModulePaths(role)`.

| Module | Staff path | HR path | Admin path |
|--------|-----------|---------|-----------|
| Tasks / morning plan | `/staff/task-board` | `/hr/my-tasks` | `/admin/tasks` |
| EOD report | `/staff/end-of-day-report` | `/hr/end-of-day-report` | `/admin/daily-work-reports` |
| Attendance, check-in/out | `/staff/dashboard?tab=history` | `/hr/attendance` | `/admin/attendance` |
| Leave | `/staff/leave` | `/hr/leave` | `/admin/leave` |
| Follow-ups | `/staff/follow-ups` | `/hr/follow-ups` | `/admin/leads/follow-ups` |
| Communication | `/staff/communications` | `/hr/communications` | `/admin/communications` |
| Documents | `/staff/documents` | `/hr/policies` | `/admin/information` |
| **Training (new, shared)** | `/staff/training` | `/hr/training` | `/admin/training` |
| Notifications | `/staff/notifications` | `/hr/notifications` | `/admin/notifications` |
| Profile | `/staff/profile` | `/hr/profile` | `/admin/settings` |
| Work reports | `/staff/work-reports` | `/hr/daily-work-reports` | `/admin/daily-work-reports` |

**Training module.** One `TrainingWorkspace` component serves all three role routes. All staff see modules for their position (or all positions) and record their own progress. HR and Admin also create and archive modules and see completion counts. Tables: `training_modules`, `training_progress`.

## 4. Position-specific features

### 2. COO
Operations dashboard, operational tasks, employee management, attendance oversight, staff performance, leave approvals, petty cash, payroll overview (read-only), commission tracking (read-only), marketing oversight, reports, process compliance, **CEO approval requests** (`/portal/coo/approvals`: COO submits, only the Founder & CEO decides).

### 3. Head of BD & Visa
BD dashboard, counselling sessions, visa cases and checklist, partners and agents, partner communications (covers partner meetings), commission and expenses, CP status, all BD daily logs, BD reports, team performance, lead centre, course finder.

### 4. Head of Admissions / HR
Admissions dashboard, application overview with create and status edit, pending/blocked, counsellor assignment, student pipeline, **payment overview**, **SOP builder**, HR group (employees, attendance, leave, **training management**, policies, team and daily reports, performance).

### 5. Admissions Executive
Dashboard, submitted today, offers and updates, pending/blocked, applications (create and update), **payment tracker**, **SOP builder** (8-section drafts), **interview prep** (7-item checklist and outcome), daily report, course finder, documents.

### 6. Student Counsellor
Dashboard, assigned leads, follow-ups, course finder, shortlist and interests, appointments, **persistent interview prep** (own rows only), WhatsApp contact, application tracking (read-only), **SOP builder**.

### 7. Jr. Counsellor & TikTok
Dashboard, assigned leads, follow-ups, course finder, WhatsApp contact, interview prep, appointments, content tracker, content calendar, performance.

### 8. BD Executive
Dashboard, lead capture, partners, partner communications, field visits, daily BD log, expense claims, follow-ups, BD reports. **Executives only see their own logs and expenses** (RLS).

### 9. Marketing / Graphic Designer
Dashboard, content production, content calendar, campaigns, lead sources, analytics.

### 10. Communications & Executive Coordinator
Dashboard, key tasks, meetings, email/communications, **document registry** (the coordinator cannot see or write `strictly_confidential` documents), daily report.

### 11. Front Desk / Receptionist
Dashboard, visitor log, appointments, walk-in lead, visitor history, petty cash, daily report.

### 12. Software Engineer (full Engineering workspace)
| Page | Purpose |
|------|---------|
| Overview | Active projects, open bugs, critical bugs, testing, PRs, deployments, health |
| Projects | Create and edit projects: priority, objective, requirements, dates, progress %, workflow stage, owner, team members |
| Repositories | Store repo links and branch / PR / commit references. **Links are stored manually. There is no GitHub auto-sync.** |
| Bugs & Tasks | Issues with severity, steps to reproduce, expected/actual behaviour, environment, branch, commit URL, due date, attachments (private bucket, signed URLs) |
| Workflow Board | Kanban stages: backlog, in development, code review, testing, staging, released |
| Pull Requests / Deployments / Releases / System Health | Record-keeping pages (manual entries) |
| Documentation | Technical docs by category, linked to a project |
| Reports | Engineering summary counts |

## 5. Navigation

Each sidebar is generated from `getPortalNavGroups(positionCode, role)` in `src/lib/positions/portal-nav.ts`, so every user sees only the items for their own position. Note: the nav is hardcoded per position. It is **not yet driven by** the `position_permissions` matrix (the matrix is editable at `/admin/positions/permissions` and is used for module keys only).

## 6. Data access model (RLS)

Migration `20261216090000_final_position_portal_completion.sql`.

| Area | Read | Write |
|------|------|-------|
| `eng_*` tables, `eng-attachments` bucket | software_engineer, admin | software_engineer, admin |
| `bd_partners`, `bd_partner_communications`, `bd_cp_status`, `visa_cases` | BD positions, COO, admin | BD positions, admin |
| `bd_daily_logs`, `bd_expenses` | BD Executive: own rows. Head BD & Visa, COO: all | BD Executive: own (expenses only while pending) |
| `marketing_content`, `marketing_campaigns` | Marketing, Jr. Counsellor, COO, admin | Marketing, Jr. Counsellor (content), admin |
| `office_visitors`, `office_appointments` | Front Desk, Counsellors, COO, admin | Front Desk, admin |
| `student_applications`, `application_payments`, `sop_drafts` | Admissions, Counsellor, COO, admin | Admissions Executive, Head Admissions/HR, COO, admin |
| `interview_preps` | Counsellors: own rows | Counsellors: own rows |
| `universities`, `courses`, `application_portals` | Admissions, Counsellors, COO | Head Admissions/HR, COO, admin |
| `commission_entries`, `finance_revenue_entries` | COO read-only | admin only |
| `ceo_approval_requests` | Requester, admin | Insert by COO / Head BD & Visa / Head Admissions-HR (status pending, requested_by = self). Update and delete admin only |
| `company_document_registry` | Comms Coordinator cannot see `strictly_confidential` | same |
| `training_modules`, `training_progress` | Staff: modules for own position, own progress | HR/admin manage modules. Staff update own progress |

Audit triggers: `student_applications`, `application_payments`, `sop_drafts`, `commission_entries`, `finance_revenue_entries`, `ceo_approval_requests`, `eng_projects`, `eng_issues`, `bd_expenses`, `visa_cases`, `training_modules`.

## 7. Admin dashboard additions

"Team by position": active headcount for each of the 12 positions, count of employees with no position, and number of EOD reports outstanding today.

## 8. Unified portal layout (update 2026-12-16, later)

- **One shell per employee.** `/staff/*` and `/hr/*` layouts use `EmployeeShell` (`src/components/portal/employee-shell.tsx`). If the signed-in employee has a position (other than Founder & CEO), every common page renders inside `PositionPortalShell` (position sidebar, header, breadcrumbs, notifications, theme toggle, attendance control). Employees without a position, and the Admin / Founder & CEO, keep the standard role shell.
- **Sidebar order for every position** (`getPortalNavGroups`): Overview (Dashboard) ? My Work (My Tasks, Attendance, Morning Plan, EOD Reports, My Follow-ups) ? Employee Services (Leave Management, Training, Communication Centre, Notifications, My Profile, My Documents, Work Reports) ? Position Workspace (position-only modules; items that duplicate a common module are dropped).
- **Dashboard.** Every position dashboard starts with the shared `EmployeeOverview` block (identity, department, reporting manager, Colombo date and time, attendance with check-in / check-out, working hours, tasks, morning plan, EOD status, follow-ups link, notifications, announcements, recent activity), followed by the position's own widgets.
- **Breadcrumbs.** `PortalBreadcrumbs`: Position › Section › Page, derived from the sidebar.
- **Active item matching.** `matchPortalNavItem` understands `?tab=` links (shared staff dashboard tabs: attendance history, morning plan).
- Route access is unchanged: `/portal/*` is guarded by `requirePosition`, `/staff/*` and `/hr/*` by `requireRole`, and RLS applies underneath. No new tables or migrations.
