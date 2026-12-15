# Global Guidance CRM – Position Portals Feature Gap Report

**Date:** 2026-12-15  
**Scope:** Balanced Admin enhancement + separate position portals  
**Constraint:** Preserve existing roles (`admin`, `hr_manager`, `staff`, `student`) and existing Admin Portal behaviour.

---

## Architecture decisions (locked)

| Decision | Choice |
|----------|--------|
| System roles | Unchanged — Admin / HR Manager / Staff / Student |
| Founder & CEO | Continues on existing Admin Portal (`admin` role) |
| Positions | Separate `position_code` catalog + permission matrix |
| Common modules | Reuse attendance, EOD, tasks, leave, comms, docs, notifications |
| Delivery | Phased (Phase 1 → 5) |

```mermaid
flowchart LR
  subgraph systemRoles [System Roles Unchanged]
    Admin
    HRManager[hr_manager]
    Staff
    Student
  end
  subgraph positions [Position Catalog]
    CEO[founder_ceo]
    COO[coo]
    Heads[heads]
    Ops[operational_positions]
    Eng[software_engineer]
  end
  Admin --> CEO
  HRManager --> Heads
  Staff --> Ops
  Staff --> Eng
  positions --> PermMatrix[position_permissions]
  PermMatrix --> Nav[Position Nav and Modules]
```

---

## A. Existing Admin Portal inventory

| Area | Routes / modules | Status |
|------|------------------|--------|
| Overview | `/admin/dashboard` | Live counts: team, leads, open tasks, pending leave |
| Dashboards | leads, admissions, counselling, staff | Implemented |
| Staff mgmt | create, profiles, activity, performance | Implemented |
| Leads | centre, distribution, pipeline, red flags, follow-ups | Implemented (uni follow-ups = placeholder) |
| HR oversight | activity (audit_logs), staff/lead monitoring, daily reports | Implemented |
| Ops | tasks, attendance, leave, petty cash, events, notifications | Implemented |
| Reports | `/admin/reports` | Partial (ops counts + lead CSV) |
| Settings | `/admin/settings` | Self account only |
| Comms | Communication Centre | Implemented |

---

## B. CEO features vs existing Admin

| CEO requirement | Status | Action |
|-----------------|--------|--------|
| Revenue Review | Implemented | `/admin/finance/revenue` (live entries only) |
| Strategic Planning Overview | Partial (`/admin/planner`) | Link from CEO section; deeper OKRs later |
| Company-Wide Pipeline Oversight | Partial (pipeline + leads dashboard) | Phase 1: add pipeline snapshot on Admin dashboard |
| Team Performance Overview | Partial (staff performance / EOD) | Phase 1: deep-links + presence snapshot |
| Red Flags & Risks | Exists | Phase 1: dashboard widget + link |
| Reports & Analytics | Partial | Phase 1: CEO quick links; Phase 5 finance reports |
| Finance & Commission Overview | Implemented | `/admin/finance` + commission ledger |
| Payroll Overview | Implemented (shell + headcount) | `/admin/finance/payroll` — no fake payslip amounts |
| CEO Notes on Student Files | Missing | Phase 1: `leads.ceo_notes` + Admin UI |
| Final Approvals (Leave / Expenses / Discounts) | Implemented | Leave + petty cash + `/admin/finance/approvals` |
| Partner / University Meeting Overview | Missing (placeholder page) | Phase 2/5 partner meetings |
| Super Admin Controls | Partial | Phase 1: Positions & Permissions admin UI |

---

## C. Common employee modules (reuse — do not duplicate)

| Module | Exists | Notes |
|--------|--------|-------|
| Attendance / check-in / GPS / WFH | Yes | Preserve EOD ≠ auto check-out |
| Morning plan / daily to-do / tasks | Yes | Staff daily planner |
| EOD reports | Yes | |
| Follow-ups / leave / notifications | Yes | |
| Communication / documents | Yes | |
| Training | Partial | Policy acknowledgements; expand later |
| My Profile | Yes | |

---

## D. Position-wise gap summary

### 1. Founder & CEO (Admin Portal)
- **Available:** Full Admin modules, leave/petty approvals, red flags, pipeline, audit feed, staff create
- **Incomplete:** Dashboard CEO overview depth, audit console, settings = self-only
- **Missing:** Revenue, commission, payroll UI, CEO notes, discounts, partner meetings
- **Phase 1:** Dashboard CEO sections + CEO notes + positions/permissions
- **Later:** Finance/payroll/commission/discounts/partner meetings

### 2. COO Portal
- **Available (via Admin/HR pieces):** Staff, attendance, leave, petty cash, reports, tasks
- **Missing:** Dedicated COO shell, payroll overview, commission tracking, marketing oversight, process compliance
- **Phase:** 2

### 3. Head of BD & Visa
- **Available:** Leads, counselling records, pipeline stages (visa_stage), commissions (none)
- **Missing:** Entire BD/Visa portal (visa cases, partners, agents, BD logs, expenses, CP status, PDF reports)
- **Phase:** 2 (+ schema)

### 4. Head of Admissions / HR
- **Available:** Closest = existing `hr_manager` portal (staff, leave, attendance, leads, admissions admin pages)
- **Incomplete:** Dedicated admissions executive overview, blocked apps, training mgmt, counsellor assignment UX
- **Phase:** 2 (position shell over HR + admissions widgets)

### 5. Admissions Executive
- **Available:** Admissions table (admin-heavy), document checklists, lead attachments
- **Missing:** Submitted-today workspace, SOP builder, admissions sheet sync, payment tracker UI, status workflow alignment
- **Phase:** 3 + 5

### 6. Student Counsellor
- **Available:** Staff leads, course finder, shortlist, follow-ups, docs, comms
- **Incomplete:** Counselling log UX, appointments, interview prep, WhatsApp quick contact
- **Phase:** 3

### 7. Jr. Counsellor & TikTok
- **Available:** Counsellor base (staff)
- **Missing:** Marketing content / TikTok tracker tables and UI
- **Phase:** 3

### 8. BD Executive
- **Missing:** Partner leads, field visits, BD logs, expense claims (beyond petty cash)
- **Phase:** 3

### 9. Marketing / Graphic Designer
- **Missing:** Content calendar, campaigns, spend, engagement, lead-source analytics
- **Phase:** 3

### 10. Communications & Executive Coordinator
- **Available:** Comms hub, email integration, documents (partial confidentiality)
- **Missing:** Confidentiality levels matrix, executive coordination board, remote check-in UX
- **Phase:** 3

### 11. Front Desk / Receptionist
- **Available:** Lead create, petty cash (staff route off-nav)
- **Missing:** Visitor log, appointments calendar, walk-in registration flows
- **Phase:** 3

### 12. Software Engineer
- **Missing:** All engineering modules (projects, bugs, PRs, deploys, health)
- **Phase:** 4

---

## E. Courses / Universities / Applications

| Capability | Status |
|------------|--------|
| Course Finder (CSV programmes) | Exists — reuse |
| `programme_shortlist` / quotations | Exists |
| University / Course master tables | Implemented — Phase 5 (`universities`, `courses`) |
| Application portals master | Implemented — Phase 5 (`application_portals`) |
| Fixed application status flow (Draft→Enrolled) | Implemented — `student_applications` (legacy `admissions` kept) |
| Commission on uni/portal | Implemented — Phase 5 (Admin/Management edit) |

---

## F. Implementation phases

| Phase | Deliverables |
|-------|----------------|
| **1** | Gap report; position catalog + permission matrix; Admin assign position; Admin CEO dashboard enhancements; `ceo_notes`; preserve all existing Admin behaviour |
| **2** | COO, Head BD & Visa, Head Admissions/HR portals (nav + dashboards + first working modules) — **implemented** |
| **3** | Remaining operational staff portals — **implemented** |
| **4** | Software Engineer portal — **implemented** |
| **5** | Universities/Courses/Applications masters; finance/commission/payroll; remaining Admin CEO widgets — **implemented** |

---

## G. Phase 1 acceptance

- [x] Existing Admin routes and workflows untouched except additive dashboard sections
- [x] Migration `20261215150000_position_catalog_permissions.sql` (apply in Supabase)
- [x] `company_positions` seeded with 12 positions (app + DB)
- [x] `position_permissions` matrix editable by Admin (`/admin/positions/permissions`)
- [x] `profiles.position_code` assignable on staff create/edit
- [x] Admin dashboard shows CEO snapshot from live data (approvals, red flags, pipeline)
- [x] Admin can read/write `ceo_notes` on leads
- [x] Roles and login unchanged
- [x] Dedicated portals for positions 2–12 (Phases 2–4)
- [x] Universities / finance / payroll (Phase 5)
