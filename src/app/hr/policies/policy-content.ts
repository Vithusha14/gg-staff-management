/**
 * HR policy pack content.
 *
 * To publish another policy, fill its `sections` array below (same format as
 * the Staff Handbook). Use **double asterisks** for bold lead-ins.
 */

export type Block =
  | { type: "p"; text: string }
  | { type: "h3"; text: string }
  | { type: "ul"; items: string[] }
  | { type: "ol"; items: string[] }
  | { type: "table"; head: string[]; rows: string[][] };

export type PolicySection = { id: string; title: string; blocks: Block[] };

export type PolicyDoc = {
  code: string;
  title: string;
  kind: "policy" | "form";
  version: string;
  effective: string;
  approvedBy: string;
  /** Staff must acknowledge this document. */
  signable: boolean;
  summary: string;
  intro?: string;
  sections: PolicySection[];
};

export const PACK = {
  version: "v1.0",
  effective: "1 November 2026",
  approvedBy: "CEO, Global Guidance",
  note: "Sri Lankan law always prevails over the handbook",
};

/* ------------------------------------------------------------------ */
/* Shared tables (used in the handbook AND in the dedicated tabs)      */
/* ------------------------------------------------------------------ */

export const PACK_DOCUMENTS: string[][] = [
  ["Staff Handbook (this document)", "Conduct, clients, pay, data, devices, discipline, leaving", "Yes"],
  ["Leave & Attendance Policy", "Working hours, leave types, approvals, emergency leave, deductions", "Yes"],
  ["Attendance & Discipline Policy", "Rs 5,000 Discipline Allowance, daily slip-ups, warnings", "Yes"],
  ["Travel Policy", "Travel allowance, official trips, claims", "Yes"],
  ["Leave Application Form", "Filled in for every leave request", "Per request"],
  ["Salary Sheet (Excel)", "Monthly payroll, EPF/ETF, payslips", "No - kept by COO"],
  ["Commission Rate Card & Claims (Excel)", "Commission rates, claims, monthly statement", "Rate Card shared with all"],
];

export const APPROVALS = {
  principle:
    "No one prepares, checks and approves the same thing: every money or people decision passes through at least two people.",
  head: ["Area", "Prepared by", "Checked by", "Approved by"],
  rows: [
    ["Monthly payroll and EPF/ETF", "Accountant", "COO", "CEO"],
    ["Commission claims", "Each staff member (own claims)", "COO", "CEO"],
    ["Leave requests", "Employee", "COO (balance and records)", "CEO (COO when CEO absent)"],
    ["Attendance and Slip-up Log", "COO", "CEO", "-"],
    ["Recruitment and interviews", "HR Manager", "COO", "CEO (hiring and salary offer)"],
    ["Offer and appointment letters", "HR Manager (draft)", "COO", "CEO signs"],
    ["Travel claims", "Employee", "COO", "CEO"],
    ["Policy changes", "HR Manager / COO", "-", "CEO"],
  ],
  notes: [
    "The COO's own leave, attendance and claims are checked by the CEO.",
    "Salary offers and increments are decided only by the CEO and confirmed in writing.",
  ],
};

/* ------------------------------------------------------------------ */
/* GG-HR-001 Staff Handbook                                            */
/* ------------------------------------------------------------------ */

const HANDBOOK_SECTIONS: PolicySection[] = [
  {
    id: "s1",
    title: "1. The GG HR pack",
    blocks: [
      {
        type: "p",
        text: "The HR pack has seven parts; every staff member receives and signs the four policies.",
      },
      {
        type: "table",
        head: ["Document", "What it covers", "Signed by staff?"],
        rows: PACK_DOCUMENTS,
      },
      {
        type: "p",
        text: "The CEO may update any part with 2 weeks' written notice to staff. The latest signed version applies.",
      },
    ],
  },
  {
    id: "s2",
    title: "2. Roles and approvals",
    blocks: [
      { type: "p", text: APPROVALS.principle },
      { type: "table", head: APPROVALS.head, rows: APPROVALS.rows },
      { type: "ul", items: APPROVALS.notes },
    ],
  },
  {
    id: "s3",
    title: "3. Joining GG",
    blocks: [
      {
        type: "p",
        text: "Every new joiner receives a signed appointment letter and a staff ID on their first day.",
      },
      {
        type: "ul",
        items: [
          "**Appointment letter:** states title, start date, salary breakdown (basic, allowances), working hours, probation and notice period. Signed by the CEO and the employee before the first salary.",
          "**Staff ID:** issued on day one to every employee and intern, in the order GG-0001, GG-0002… It is used for email, CRM login, payroll and EPF. IDs are never reused.",
          "**Probation:** 3 months, with a review at the end. It may be extended once by up to 3 months. Notice during probation is 1 week on either side.",
          "**Documents on joining:** NIC copy, CV, certificates, bank details, emergency contact and two references. Kept only in the HR personnel file.",
          "**EPF/ETF:** every employee (not interns on a written internship agreement) is registered from their first month.",
          "**Induction:** this handbook and all policies are explained and signed in the first week.",
        ],
      },
    ],
  },
  {
    id: "s4",
    title: "4. Working hours, attendance and leave",
    blocks: [
      {
        type: "p",
        text: "Office hours are 8:30 am – 5:30 pm Monday to Friday (1-hour break) and 9:00 am – 2:00 pm Saturday; full details are in the Leave & Attendance Policy and the Attendance & Discipline Policy.",
      },
      {
        type: "ul",
        items: [
          "Record your arrival and departure on the office fingerprint machine every working day. This is compulsory for every staff member, including the CEO and COO, and nobody may record attendance for anyone else.",
          "Post your daily to-do list by 9:00 am (9:30 am Saturday) and your daily report by 5:30 pm (2:00 pm Saturday).",
          "Leave is taken only after the Leave Application Form is approved in writing. Emergency leave covers only a funeral or a serious medical emergency, with proof.",
          "Field work and work from home need advance approval and are recorded in the attendance system.",
          "Managers may use a 9:30 am start one weekday a week if approved by the previous Friday.",
        ],
      },
    ],
  },
  {
    id: "s5",
    title: "5. Pay, payroll, commission and advances",
    blocks: [
      {
        type: "p",
        text: "Salary is paid by bank transfer on the last working day of the month, and commission separately by bank transfer on the 10th of the following month.",
      },
      {
        type: "table",
        head: ["Pay item", "When", "How it is decided"],
        rows: [
          ["Basic salary + fixed allowances", "Last working day of the month", "Appointment letter; changes only in writing from the CEO"],
          ["Discipline Allowance (Rs 5,000)", "With salary", "Attendance & Discipline Policy"],
          ["Leave deductions (no-pay)", "With salary", "Leave & Attendance Policy"],
          ["Commission", "10th of the following month", "Commission Rate Card; paid only on approved claims for money GG has received"],
          ["Travel claims", "10th of the following month", "Travel Policy"],
        ],
      },
      {
        type: "ul",
        items: [
          "EPF (8% employee, 12% employer) and ETF (3% employer) are paid for every employee by the last working day of the following month.",
          "Every employee receives a payslip (and a commission statement when commission is paid).",
          "All pay is by bank transfer to an account in the employee's own name. No cash payments.",
          "**Commission:** one rate card for everyone; each student event is paid once, to one named person; claims are submitted by the 3rd, checked by the COO against the CRM and bank receipts, and approved by the CEO. Claiming commission that is not due is gross misconduct (Section 11).",
          "**Salary advance:** at most once a month, up to 25% of net salary, approved in writing by the CEO, deducted in full from the same month's salary.",
          "**Staff loans:** only with a written agreement signed by the CEO showing the repayment schedule.",
          "Any pay error must be reported within 7 days of the payslip; overpayments are recovered from the next salary.",
        ],
      },
    ],
  },
  {
    id: "s6",
    title: "6. Code of conduct",
    blocks: [
      {
        type: "p",
        text: "GG's reputation with students, parents, universities and embassies depends on every staff member being honest, accurate and professional.",
      },
      {
        type: "ul",
        items: [
          "**Honest advice:** give students accurate information on courses, costs, entry requirements and visa chances. Never promise an offer or a visa.",
          "**Genuine documents only:** never prepare, alter, supply or submit any document that is not genuine - bank statements, sponsor letters, employment or experience letters, certificates or qualifications. Doing so, or helping anyone else do so, is gross misconduct and may be reported to the authorities.",
          "**Accurate records:** every lead, student, document and payment is recorded in the Manual Book and GG CRM on the day it happens. Updates to the CEO about a student's status must be true and complete.",
          "**Professional behaviour:** respectful to students, colleagues and partners; office-appropriate dress; no harassment or discrimination of any kind.",
          "**Social media:** do not post GG student information, internal matters or partner details without approval. Personal views must not be presented as GG's.",
          "**Compliance:** follow university agent agreements, ICEF standards and visa rules at all times.",
        ],
      },
    ],
  },
  {
    id: "s7",
    title: "7. Clients, services and outside work",
    blocks: [
      {
        type: "p",
        text: "Every enquiry, lead, application and student that reaches any staff member through GG - by office visit, phone, WhatsApp, email, social media, event or referral - belongs to GG, and nothing about them may be given, shared or acted on outside GG without the CEO's written approval.",
      },
      { type: "h3", text: "Clients, leads and applications" },
      {
        type: "ul",
        items: [
          "Do not give, refer, transfer or sell any GG lead, application or student to another agent, consultancy, institute or provider, and do not help a student apply on their own or through anyone else, without the CEO's knowledge and written approval.",
          "Do not share lead lists, contact details, applications or student files with anyone outside GG. All leads and student data are GG's confidential property.",
          "All student fees are paid into GG's bank account and receipted by GG. Never accept money personally from a student, parent, agent or provider.",
        ],
      },
      { type: "h3", text: "Documents, qualifications and advice" },
      {
        type: "ul",
        items: [
          "Do not prepare, arrange, supply or advise on any document, qualification or service - including any \"fast-track\" qualification or document - without the CEO's knowledge and written approval.",
          "GG staff advise on student visas only. Advice on any other visa or immigration route (work visa, visit visa, dependant visa, residency or any other) is given only by the CEO, or by a staff member the CEO has approved in writing for that specific case.",
        ],
      },
      { type: "h3", text: "Outside work" },
      {
        type: "ul",
        items: [
          "Any other work, paid or unpaid, needs the CEO's written approval before it starts.",
          "It can be approved only if it is completely outside education, student recruitment, study abroad, visas and migration - a different organisation in a different industry.",
          "While employed by GG, advising, helping or working for any other agent, consultancy, institute, university representative or education provider, in any way, is strictly prohibited.",
        ],
      },
      { type: "h3", text: "Gifts and conflicts" },
      {
        type: "ul",
        items: [
          "Gifts or hospitality above Rs 5,000 in value from a student, agent, university or provider must be declared to the CEO within 3 days.",
          "If a family member or friend works for, or owns, a competing agent or provider, tell the CEO in writing.",
        ],
      },
      {
        type: "p",
        text: "Breaking any rule in this section is gross misconduct (Section 11). GG may recover any fee or commission lost as a result.",
      },
    ],
  },
  {
    id: "s8",
    title: "8. Confidentiality and student data",
    blocks: [
      {
        type: "p",
        text: "Student, staff and partner information is confidential and is handled under Sri Lanka's Personal Data Protection Act No. 9 of 2022.",
      },
      {
        type: "ul",
        items: [
          "Student files, passports, financial documents and test results are kept only in the GG CRM and GG's own Google Drive - never on personal email, personal drives or personal phones' galleries.",
          "Staff CVs, NIC numbers and bank details are kept only in the HR personnel file. Do not share them in WhatsApp groups.",
          "Share a student's information only with the university, embassy or provider handling that student's application, and only what is needed.",
          "Report any lost device, wrongly sent document or suspected data leak to the CEO the same day.",
          "Confidentiality continues after you leave GG.",
        ],
      },
    ],
  },
  {
    id: "s9",
    title: "9. Company phones, numbers, email and systems",
    blocks: [
      {
        type: "p",
        text: "GG phone numbers, SIM cards, WhatsApp Business accounts, email accounts, CRM logins and university portal logins belong to GG, and GG may access and review business communications on them.",
      },
      {
        type: "ul",
        items: [
          "GG numbers and WhatsApp Business accounts are used only on GG-owned devices. Existing GG numbers on personal phones move to GG devices by 31 December 2026.",
          "All student communication happens through GG numbers, GG email or the CRM - not personal numbers or accounts.",
          "The CEO holds owner or admin access to every GG account, page, portal and shared file. Do not create GG accounts in your own name.",
          "Do not delete business chats, emails or files. They are GG records.",
          "Passwords are not shared between staff; the CEO is told of any password change to a shared GG account.",
          "On leaving, every GG device, SIM, number and login is handed back on the last day (Section 12).",
        ],
      },
    ],
  },
  {
    id: "s10",
    title: "10. Performance reviews and increments",
    blocks: [
      {
        type: "p",
        text: "Pay increases are earned through results and discipline, reviewed twice a year in January and July.",
      },
      {
        type: "ul",
        items: [
          "Each role has a monthly scorecard of 3–4 measurable targets (for example applications, offers, deposits, visas lodged, revenue collected), agreed with the CEO.",
          "The COO or CEO holds a 20-minute one-to-one with each staff member every month.",
          "In January and July, the CEO decides increments using the last 6 months' scorecards and discipline record. There are no automatic or across-the-board increases.",
          "When GG makes a monthly profit, 20% of that profit is shared with the team as a performance bonus, as set by the CEO.",
          "A daily 15-minute stand-up at 8:45 am covers each person's top 3 tasks; a Friday review covers the week's numbers.",
        ],
      },
    ],
  },
  {
    id: "s11",
    title: "11. Discipline and grievances",
    blocks: [
      {
        type: "p",
        text: "Discipline is fair, evidence-based and in proportion: every employee is told what they are accused of and given the chance to respond before any decision.",
      },
      {
        type: "table",
        head: ["Level", "Used for", "Action"],
        rows: [
          ["Minor", "Lateness, late reports, missed fingerprint entries", "Discipline Allowance deductions, then the warning steps in the Attendance & Discipline Policy"],
          ["Misconduct", "Repeated minor issues, unapproved absence, rudeness, ignoring instructions", "Written warning, then final written warning"],
          ["Gross misconduct", "See list below", "Suspension pending a disciplinary inquiry; may lead to dismissal"],
        ],
      },
      { type: "h3", text: "Gross misconduct includes" },
      {
        type: "ul",
        items: [
          "Giving GG leads, applications or students to anyone outside GG; arranging documents, qualifications or non-student visa advice without the CEO's approval; or working for or helping another agent or education provider (Section 7).",
          "Accepting money personally from students, parents, agents or providers.",
          "Preparing, supplying or submitting non-genuine documents.",
          "Claiming pay, commission or allowances that are not due, or altering payroll, attendance or leave records.",
          "Giving false information to the CEO or COO about students, payments or work done.",
          "Leaking or misusing student or company data.",
          "Violence, harassment, theft or fraud.",
        ],
      },
      {
        type: "p",
        text: "**Process for gross misconduct:** written charge sheet → written reply within 3 working days → suspension during the inquiry if needed (pay as required by law) → disciplinary inquiry where the employee may answer and bring a colleague → written decision from the CEO.",
      },
      {
        type: "p",
        text: "**Grievances:** any employee may raise a concern in writing with the COO, or directly with the CEO if it involves the COO. A written response is given within 7 working days. Raising a genuine concern never leads to any penalty.",
      },
    ],
  },
  {
    id: "s12",
    title: "12. Leaving GG",
    blocks: [
      {
        type: "p",
        text: "A resignation is given in writing with one month's notice (one week during probation), unless the appointment letter says otherwise, and every exit follows the same handover checklist.",
      },
      {
        type: "ul",
        items: [
          "**Notice:** written resignation to the CEO. GG may ask the employee to stop work and stay away during the notice period (garden leave) on full pay.",
          "**Handover:** a written list of every active student, application, deadline, lead, partner contact and pending payment, plus all documents and files, handed to the person named by the CEO.",
          "**Return of GG property:** laptop, SIM cards, GG phone numbers and WhatsApp accounts, keys, ID card, and all passwords and logins, on or before the last day.",
          "**Access removed:** all GG systems on the last working day.",
          "**Final settlement:** salary to the last day, approved commission for money already received, leave balance as the law requires, and EPF/ETF to the last month, paid within 14 days of the handover being completed. Amounts owed to GG (advances, loans, unreturned property) are settled first, as the law allows.",
          "Service letter issued on request after the settlement.",
          "**After leaving:** confidentiality continues. For 12 months, former staff must not use GG's student or partner information to approach GG's students, leads or partners, as far as the law allows.",
        ],
      },
    ],
  },
  {
    id: "s13",
    title: "13. Staff acknowledgement",
    blocks: [
      {
        type: "p",
        text: "By signing, I confirm I have received and read this Staff Handbook, the Leave & Attendance Policy, the Attendance & Discipline Policy and the Travel Policy, and I agree to follow them, including GG's right to review business communications on GG accounts and devices.",
      },
      {
        type: "table",
        head: ["Name", "Designation", "Staff ID", "Signature", "Date"],
        rows: [
          ["Nashif Abdul Razzak", "Chief Executive Officer", "", "", ""],
          ["Nafees", "Chief Operating Officer", "", "", ""],
          ["Mohamed Razan", "Head of Visa & BDM", "", "", ""],
          ["Fathima Thasbiha", "Head of Admissions & HR Manager", "", "", ""],
        ],
      },
      { type: "p", text: "**Issued and approved by**" },
      { type: "p", text: "Chief Executive Officer - Nashif Abdul Razzak" },
      { type: "table", head: ["Signature", "Date"], rows: [["", ""]] },
    ],
  },
];

/* ------------------------------------------------------------------ */
/* Shared signature blocks (end of each signable policy)               */
/* ------------------------------------------------------------------ */

function acknowledgementBlocks(statement: string): Block[] {
  return [
    { type: "p", text: statement },
    {
      type: "table",
      head: ["Name", "Designation", "Signature", "Date"],
      rows: [
        ["Nashif Abdul Razzak", "Chief Executive Officer", "", ""],
        ["Nafees", "Chief Operating Officer", "", ""],
        ["Mohamed Razan", "Head of Visa & BDM", "", ""],
        ["Fathima Thasbiha", "Head of Admissions & HR Manager", "", ""],
      ],
    },
    { type: "p", text: "**Issued and approved by**" },
    { type: "p", text: "Chief Executive Officer - Nashif Abdul Razzak" },
    { type: "table", head: ["Signature", "Date"], rows: [["", ""]] },
  ];
}

const FORM_HEAD = ["Field", "Details"];

/* ------------------------------------------------------------------ */
/* GG-HR-002 Leave & Attendance Policy                                 */
/* ------------------------------------------------------------------ */

const LEAVE_SECTIONS: PolicySection[] = [
  {
    id: "s1",
    title: "1. Working hours",
    blocks: [
      {
        type: "p",
        text: "Official hours are 8:30 am to 5:30 pm, Monday to Friday, with one hour for meals, prayers and washroom breaks, and 9:00 am to 2:00 pm on Saturday (half day). Sunday is the weekly holiday. That is 8 working hours a weekday plus 5 on Saturday: 45 hours a week, the Shop & Office Employees Act maximum.",
      },
      {
        type: "table",
        head: ["Day", "Hours", "Break"],
        rows: [
          ["Monday – Friday", "8:30 am – 5:30 pm", "1 hour (meals, prayers, washroom), taken in turns"],
          ["Saturday", "9:00 am – 2:00 pm", "Short prayer and washroom breaks only"],
          ["Sunday", "Closed", "Weekly holiday"],
        ],
      },
      {
        type: "ul",
        items: [
          "The break hour is taken in turns so the office is never unattended.",
          "Every staff member, including the CEO and COO, must record arrival and departure on the office fingerprint machine every working day, and post the daily to-do list and daily report (Attendance & Discipline Policy). Nobody may record attendance for another person.",
          "Arrival after 8:45 am on weekdays or 9:15 am on Saturday (5-minute grace) is a late mark, handled under the Attendance & Discipline Policy. Arriving more than 30 minutes late counts as half a day of unapproved leave (Section 5).",
          "Leaving before closing time without approval is treated the same as a late mark.",
          "**Manager flexibility:** the COO, Head of Visa & BDM and Head of Admissions may arrive up to 9:30 am on one weekday per week and leave at 6:30 pm that day. It must be requested in writing by Friday of the previous week and approved by the CEO. Unused days do not carry over. Without advance approval, a 9:30 am arrival is a late arrival.",
          "**Field work and work from home:** university, client or embassy visits and work from home need the CEO's (or COO's) approval in advance. The daily to-do list and report are still due. Approved field work is not absence.",
          "**False attendance:** checking in for someone else, or recording false times, is serious misconduct and goes straight to a disciplinary inquiry.",
        ],
      },
    ],
  },
  {
    id: "s2",
    title: "2. Leave entitlement",
    blocks: [
      {
        type: "p",
        text: "Each employee gets 21 paid leave days a year (14 annual + 7 casual), the minimum under the Shop & Office Employees Act. Unused leave does not carry over or convert to cash.",
      },
      {
        type: "table",
        head: ["Leave type", "Days per year", "Paid?", "Notice needed", "Proof"],
        rows: [
          ["Annual leave", "14 (from 2nd year; pro-rated in 1st year of joining)", "Yes", "Apply at least 5 working days before", "None"],
          ["Casual leave (incl. minor sickness)", "7 (1 day per 2 months in 1st year)", "Yes", "Apply at least 1 working day before", "Medical certificate if 2+ consecutive days"],
          ["Emergency leave", "Up to 3 days per event (Section 4)", "Yes", "Inform CEO by 9:00 am same day", "Mandatory"],
          ["Maternity leave", "84 working days (statutory)", "Yes", "1 month before", "Medical certificate"],
          ["Leave beyond the above", "-", "No (deducted)", "Must still be approved", "-"],
        ],
      },
      {
        type: "ul",
        items: [
          "Leave cannot be taken during intake peaks or university deadline weeks unless the CEO approves it.",
          "Half-days count as 0.5 day, and a Saturday off counts as 0.5 day.",
        ],
      },
    ],
  },
  {
    id: "s3",
    title: "3. How to apply",
    blocks: [
      {
        type: "p",
        text: "Leave counts as approved only when the CEO has signed (or approved in writing) the Leave Application Form before the leave starts. A verbal OK, a WhatsApp message to a colleague, or simply informing the office is not approval.",
      },
      {
        type: "ol",
        items: [
          "Fill in the Leave Application Form (GG-HR-F01) within the notice period in Section 2.",
          "Arrange a handover: name who covers your students, files and calls.",
          "Submit the form to the COO, who checks your balance and records it.",
          "The CEO approves or rejects it within 1 working day. In the CEO's absence, the COO decides.",
          "The COO returns the signed copy to you and updates the Leave Register.",
          "Only then is the leave confirmed. Leave taken while the form is pending or after rejection is unapproved leave (Section 5).",
        ],
      },
      { type: "p", text: "The COO's own leave is approved and recorded by the CEO." },
    ],
  },
  {
    id: "s4",
    title: "4. Emergency leave",
    blocks: [
      {
        type: "p",
        text: "Emergency leave is the only leave that may start without prior approval, and it is granted for two reasons only: a funeral, or a serious medical emergency. Every other reason needs the normal application.",
      },
      {
        type: "table",
        head: ["Reason", "Covers", "Days", "Proof (within 3 working days of return)"],
        rows: [
          ["Funeral", "Spouse, child, parent, sibling, parent-in-law, grandparent", "Up to 3 days per event", "Death certificate, funeral notice or Janaza announcement"],
          ["Serious medical emergency", "Hospital admission or emergency treatment of yourself, spouse, child or parent", "Up to 3 days per event", "Hospital admission record or medical certificate from a registered doctor"],
        ],
      },
      {
        type: "ul",
        items: [
          "Inform the CEO by phone or WhatsApp before 8:45 am on the first day (or as soon as possible if it happens during the day).",
          "Fill in the Leave Application Form on your first day back and attach the proof.",
          "No proof within 3 working days = the days become unapproved leave and are deducted (Section 5).",
          "Days needed beyond 3 come from your annual or casual balance, with CEO approval.",
          "Emergency leave is capped at 6 days per year.",
        ],
      },
    ],
  },
  {
    id: "s5",
    title: "5. Unapproved and excess leave",
    blocks: [
      {
        type: "p",
        text: "Every unapproved day, and every day beyond the paid entitlement, is deducted at one full day's pay, taken first from the Travel Allowance and then from Basic Salary as no-pay.",
      },
      { type: "p", text: "**Deduction per day = (Basic Salary + Travel Allowance) ÷ 30**" },
      { type: "p", text: "A day counts as unapproved leave when any of these apply:" },
      {
        type: "ul",
        items: [
          "Absent without an approved Leave Application Form.",
          "Emergency leave without proof within 3 working days.",
          "Leave taken after the application was rejected, or extended beyond the approved dates.",
          "Arriving more than 30 minutes late, or leaving more than 30 minutes early without approval (counted as half a day).",
        ],
      },
      {
        type: "p",
        text: "Unapproved days are deducted even when the employee still has leave balance. Example: an employee on Basic Rs 75,000 + Travel Rs 15,000 loses Rs 3,000 per unapproved day; after 5 such days the whole Travel Allowance is gone and further days come off Basic. Three unapproved absences in 3 months lead to a written warning under the disciplinary procedure.",
      },
    ],
  },
  {
    id: "s6",
    title: "6. Leave Application Form",
    blocks: [
      {
        type: "p",
        text: "Use the separate GG Leave Application Form (GG-HR-F01) for every leave request. Leave is not confirmed until Part B is signed by the CEO (or the COO in the CEO's absence).",
      },
    ],
  },
  {
    id: "s7",
    title: "7. Staff acknowledgement",
    blocks: acknowledgementBlocks(
      "By signing, I confirm I have read this policy and accept that leave without approval, and emergency leave without proof, will be deducted from my Travel Allowance and then my salary as set out above.",
    ),
  },
];

/* ------------------------------------------------------------------ */
/* GG-HR-003 Attendance & Discipline Policy                            */
/* ------------------------------------------------------------------ */

const DISCIPLINE_SECTIONS: PolicySection[] = [
  {
    id: "s1",
    title: "1. Discipline Allowance",
    blocks: [
      {
        type: "p",
        text: "The Discipline Allowance is Rs 5,000 a month, paid with salary and earned in full by a month with no slip-ups.",
      },
      {
        type: "ul",
        items: [
          "It is a conditional allowance: it is earned only when the conditions in Section 2 are met. It is not part of basic salary. Because the allowance is earned rather than taken away, a slip-up is never a fine on salary. Basic salary and other allowances are reduced only for time not worked (unapproved leave or no-pay), under the Leave & Attendance Policy.",
          "Deductions for slip-ups come only from this allowance. The most anyone can lose in a month is Rs 5,000.",
          "A month with zero slip-ups also earns a Rs 1,000 clean-month bonus.",
          "Staff on approved leave for a whole month receive no Discipline Allowance for that month; partial months are paid in full minus slip-ups.",
          "Deductions are counted per calendar month and reset on the 1st.",
        ],
      },
    ],
  },
  {
    id: "s2",
    title: "2. Slip-ups and deductions",
    blocks: [
      {
        type: "p",
        text: "Four daily duties are checked, and each miss is deducted from the Discipline Allowance.",
      },
      {
        type: "table",
        head: ["Slip-up", "On time means", "Deduction per occurrence"],
        rows: [
          ["Late arrival", "Fingerprint recorded on the office machine by 8:35 am on weekdays, 9:05 am on Saturday (5-minute grace)", "Rs 500"],
          ["Attendance not recorded", "Fingerprint recorded on arrival and on leaving (5:30 pm or later; 2:00 pm on Saturday), every working day", "Rs 500 per missed entry"],
          ["Daily to-do list late", "Today's planned tasks posted in the staff WhatsApp group by 9:00 am (9:30 am on Saturday)", "Rs 250"],
          ["Daily work report late", "Report of work completed, students handled and next steps sent by 5:30 pm (2:00 pm on Saturday)", "Rs 250"],
        ],
      },
      {
        type: "ul",
        items: [
          "Arriving more than 30 minutes late is not a slip-up under this table: it counts as half a day of unapproved leave under the Leave & Attendance Policy.",
          "**Example:** 3 late arrivals and 2 late reports in a month = Rs 1,500 + Rs 500 = Rs 2,000 off, so Rs 3,000 of the allowance is paid.",
        ],
      },
    ],
  },
  {
    id: "s3",
    title: "3. Evidence and approved exceptions",
    blocks: [
      {
        type: "p",
        text: "No slip-up is deducted without evidence, and the COO logs every one on the day it happens.",
      },
      {
        type: "ul",
        items: [
          "Evidence = the office fingerprint machine record (compulsory for everyone, including the CEO and COO) and the WhatsApp or email timestamp of the to-do list and daily report.",
          "Each slip-up is entered in the Slip-up Log with date, type and evidence. Staff can see their own log at any time.",
          "Not a slip-up when approved in advance by the CEO (COO in the CEO's absence): a client, university or embassy visit, an off-site event, approved half-day leave, or a manager's weekly 9:30 am arrival approved by the previous Friday (Leave & Attendance Policy, Section 1).",
          "Not a slip-up when the COO confirms a system outage (fingerprint machine, CRM, internet or WhatsApp down) or a public transport strike announced that day.",
          "Disputes must be raised with the COO within 2 working days; the CEO's decision is final.",
          "The COO's own log is checked by the CEO.",
        ],
      },
    ],
  },
  {
    id: "s4",
    title: "4. Repeated slip-ups",
    blocks: [
      {
        type: "p",
        text: "Once a person keeps losing the allowance, repeated slip-ups move to formal warnings instead of further money.",
      },
      {
        type: "table",
        head: ["Slip-ups in a calendar month", "Action"],
        rows: [
          ["6 or more", "Verbal warning from the CEO, noted in the personnel file"],
          ["6 or more again within 3 months", "Written warning"],
          ["6 or more a third time within 6 months", "Final written warning"],
          ["After a final warning", "Disciplinary inquiry under Sri Lankan labour law"],
        ],
      },
      { type: "p", text: "Warnings expire 12 months after they are issued if there is no repeat." },
    ],
  },
  {
    id: "s5",
    title: "5. Staff acknowledgement",
    blocks: acknowledgementBlocks(
      "By signing, I accept the Rs 5,000 Discipline Allowance on the conditions above and agree that slip-ups are deducted from it as set out in Section 2.",
    ),
  },
];

/* ------------------------------------------------------------------ */
/* GG-HR-004 Travel Policy                                             */
/* ------------------------------------------------------------------ */

const TRAVEL_SECTIONS: PolicySection[] = [
  {
    id: "s1",
    title: "1. Monthly travel and fuel allowances",
    blocks: [
      {
        type: "p",
        text: "The Travel Allowance and Fuel Allowance are fixed monthly amounts in each appointment letter, and they replace day-to-day claims for local travel.",
      },
      {
        type: "table",
        head: ["Allowance", "Covers", "Not claimable separately"],
        rows: [
          ["Travel Allowance", "Daily travel to and from the office; routine trips within Colombo (banks, VFS, embassies, courier, university offices in Colombo)", "Bus, train, three-wheeler, PickMe/Uber fares within Colombo"],
          ["Fuel Allowance (where given)", "Fuel for the employee's own vehicle on GG business", "Mileage for trips covered by the allowance"],
        ],
      },
      {
        type: "ul",
        items: [
          "Both allowances are reduced for unapproved or excess leave, as set out in the Leave & Attendance Policy (deducted from Travel Allowance first).",
          "An employee who is absent for a whole month receives no Travel or Fuel Allowance for that month.",
        ],
      },
    ],
  },
  {
    id: "s2",
    title: "2. Official trips: approval and rates",
    blocks: [
      {
        type: "p",
        text: "Any trip outside routine Colombo travel - outstation student events, school visits, Kandy or Jaffna work, university or partner meetings, education fairs and overseas trips - needs the CEO's written approval before booking.",
      },
      {
        type: "ul",
        items: [
          "Send a Travel Request (Section 4, Part A) to the CEO at least 3 working days before a local or outstation trip, and 2 weeks before an overseas trip.",
          "The CEO (COO in the CEO's absence) approves the purpose, dates, transport and estimated cost in writing.",
          "Unapproved trips are not reimbursed.",
        ],
      },
      {
        type: "table",
        head: ["Expense", "Amount", "Rule"],
        rows: [
          ["Bus / train (outstation)", "Actual fare", "Ticket or photo of ticket"],
          ["Taxi / PickMe / Uber (outstation or late-night official work)", "Actual fare", "App receipt; only when approved"],
          ["Own vehicle (staff without Fuel Allowance)", "Decided by the CEO in the trip approval", "Start and end readings or map distance"],
          ["Meals on outstation days (over 8 hours away)", "Decided by the CEO in the trip approval", "Receipts"],
          ["Overnight accommodation", "Decided by the CEO in the trip approval", "Only when approved; hotel invoice"],
          ["Overseas trips (fairs, partners)", "Set by the CEO per trip", "Economy travel; budget agreed in the approval"],
        ],
      },
      {
        type: "p",
        text: "**Not reimbursed:** personal detours or extra days, traffic fines, alcohol, family members' costs, and anything without a receipt.",
      },
    ],
  },
  {
    id: "s3",
    title: "3. Travel advances and claims",
    blocks: [
      {
        type: "p",
        text: "Claims are submitted within 7 days of returning, checked by the COO, approved by the CEO, and paid by bank transfer on the 10th of the following month together with commission.",
      },
      {
        type: "ul",
        items: [
          "**Advance:** for approved outstation or overseas trips the CEO may approve an advance of up to 80% of the estimated cost. It is settled with receipts within 5 working days of return; any unspent amount is returned the same day.",
          "Unsettled advances after 5 working days are deducted from the next salary.",
          "**Claim:** Part B of the form, with every receipt attached, and the advance (if any) deducted.",
          "A false or inflated claim is gross misconduct under the Staff Handbook.",
        ],
      },
    ],
  },
  {
    id: "s4",
    title: "4. Travel Request and Claim Form",
    blocks: [
      {
        type: "p",
        text: "Part A is sent before the trip; Part B is completed after it with receipts attached.",
      },
      { type: "h3", text: "Part A - Travel Request (before the trip)" },
      {
        type: "table",
        head: FORM_HEAD,
        rows: [
          ["Name / Staff ID", ""],
          ["Destination", ""],
          ["Dates (from – to)", ""],
          ["Purpose (students, partner, event)", ""],
          ["Transport", "☐ Bus/train   ☐ Taxi/app   ☐ Own vehicle   ☐ Flight"],
          ["Overnight stay needed?", "☐ Yes   ☐ No   Nights:"],
          ["Estimated cost (Rs)", ""],
          ["Advance requested (Rs)", ""],
          ["Approved by CEO (name, signature, date)", ""],
        ],
      },
      { type: "h3", text: "Part B - Travel Claim (within 7 days of return)" },
      {
        type: "table",
        head: ["Date", "Expense", "Amount (Rs)", "Receipt no."],
        rows: [
          ["", "", "", ""],
          ["", "", "", ""],
          ["Total claimed", "", "", ""],
          ["Less advance received", "", "", ""],
          ["Balance payable / (returnable)", "", "", ""],
        ],
      },
      {
        type: "table",
        head: ["Employee", "Checked by COO", "Approved by CEO"],
        rows: [
          ["Signature", "Signature", "Signature"],
          ["Name and date", "Name and date", "Name and date"],
        ],
      },
    ],
  },
  {
    id: "s5",
    title: "5. Staff acknowledgement",
    blocks: acknowledgementBlocks(
      "By signing, I confirm I have read the Travel Policy and will claim only approved, genuine travel costs with receipts.",
    ),
  },
];

/* ------------------------------------------------------------------ */
/* GG-HR-F01 Leave Application Form                                    */
/* ------------------------------------------------------------------ */

const LEAVE_FORM_SECTIONS: PolicySection[] = [
  {
    id: "a",
    title: "Part A - Employee",
    blocks: [
      {
        type: "table",
        head: FORM_HEAD,
        rows: [
          ["Employee name", ""],
          ["Staff ID", ""],
          ["Designation", ""],
          ["Date of application", ""],
          ["Leave type (tick one)", "☐ Annual   ☐ Casual   ☐ Emergency – Funeral   ☐ Emergency – Medical   ☐ Maternity   ☐ No-pay"],
          ["From (date)", ""],
          ["To (date)", ""],
          ["Number of days (half-day = 0.5; Saturday = 0.5)", ""],
          ["Reason", ""],
          ["Work handed over to (name)", ""],
          ["Students / tasks pending during leave", ""],
          ["Contact number while on leave", ""],
          ["Proof attached (emergency / medical)", "☐ Yes   ☐ No   Type:"],
        ],
      },
    ],
  },
  {
    id: "b",
    title: "Part B - Approval (CEO; COO in the CEO's absence)",
    blocks: [
      {
        type: "table",
        head: FORM_HEAD,
        rows: [
          ["Decision", "☐ Approved   ☐ Rejected   ☐ Approved with changes"],
          ["Approved dates / days", ""],
          ["Remarks", ""],
        ],
      },
    ],
  },
  {
    id: "c",
    title: "Part C - Record (COO)",
    blocks: [
      {
        type: "table",
        head: FORM_HEAD,
        rows: [
          ["Annual + casual balance before this leave", ""],
          ["Days charged to balance", ""],
          ["Days to be deducted (no-pay)", ""],
          ["Balance after this leave", ""],
          ["Proof received on (emergency leave)", ""],
          ["Entered in Leave Register on (date)", ""],
        ],
      },
      {
        type: "table",
        head: ["Employee", "Checked by COO", "Approved by CEO"],
        rows: [
          ["Signature", "Signature", "Signature"],
          ["Name and date", "Name and date", "Name and date"],
        ],
      },
    ],
  },
];

/* ------------------------------------------------------------------ */
/* The pack                                                            */
/* ------------------------------------------------------------------ */

const base = {
  version: PACK.version,
  effective: PACK.effective,
  approvedBy: PACK.approvedBy,
};

export const POLICIES: PolicyDoc[] = [
  {
    ...base,
    code: "GG-HR-001",
    title: "Staff Handbook",
    kind: "policy",
    signable: true,
    summary: "Conduct, clients, pay, data, devices, discipline, leaving",
    intro:
      "This handbook is GG's main HR policy. It applies to every employee, intern and manager of Global Guidance (Pvt) Ltd, including the CEO and COO, from 1 November 2026. Where it refers to the Leave & Attendance Policy, the Attendance & Discipline Policy, the Travel Policy or the Commission Rate Card, those documents form part of it. Sri Lankan law always prevails over this handbook.",
    sections: HANDBOOK_SECTIONS,
  },
  {
    ...base,
    code: "GG-HR-002",
    title: "Leave & Attendance Policy",
    kind: "policy",
    signable: true,
    summary: "Working hours, leave types, approvals, emergency leave, deductions",
    intro:
      "From 1 November 2026, no staff member may take leave unless it has been approved in writing in advance, except emergency leave for a funeral or a serious medical emergency, backed by proof. This policy applies to every employee of Global Guidance (Pvt) Ltd.",
    sections: LEAVE_SECTIONS,
  },
  {
    ...base,
    code: "GG-HR-003",
    title: "Attendance & Discipline Policy",
    kind: "policy",
    signable: true,
    summary: "Rs 5,000 Discipline Allowance, daily slip-ups, warnings",
    intro:
      "From 1 November 2026, every staff member earns a Rs 5,000 monthly Discipline Allowance on top of their current pay, and each late arrival, missed fingerprint entry, late to-do list or late daily report reduces it. Basic salary and other allowances are never touched. This policy works alongside the Leave & Attendance Policy and applies to everyone, including the CEO and COO.",
    sections: DISCIPLINE_SECTIONS,
  },
  {
    ...base,
    code: "GG-HR-004",
    title: "Travel Policy",
    kind: "policy",
    signable: true,
    summary: "Travel allowance, official trips, claims",
    intro:
      "The monthly Travel Allowance covers getting to work and routine trips within Colombo; any other official trip must be approved by the CEO in advance and is reimbursed only against receipts. This policy applies to all staff from 1 November 2026 and forms part of the Staff Handbook. Allowances for meals, accommodation and mileage are decided by GG management (the CEO) for each trip, in the approval.",
    sections: TRAVEL_SECTIONS,
  },
  {
    ...base,
    code: "GG-HR-F01",
    title: "Leave Application Form",
    kind: "form",
    signable: false,
    summary: "Filled in for every leave request",
    intro:
      "Submit to the COO at least 5 working days before annual leave and 1 working day before casual leave. Leave is confirmed only when Part B is signed before it starts. Emergency leave (funeral or serious medical emergency only): inform the CEO before 9:00 am and submit this form with proof on your first day back. Leave without a signed Part B, or emergency leave without proof within 3 working days, is unapproved and deducted.",
    sections: LEAVE_FORM_SECTIONS,
  },
];

export const SIGNABLE = POLICIES.filter((p) => p.signable);