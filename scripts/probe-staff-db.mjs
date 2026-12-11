/**
 * Live DB probe using service role (read-only checks).
 * Usage: node --env-file=.env.local scripts/probe-staff-db.mjs
 */
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  process.exit(1);
}

const supabase = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function checkTable(name, select = "*") {
  const { data, error, count, status, statusText } = await supabase
    .from(name)
    .select(select, { count: "exact" })
    .limit(1);
  if (error) {
    return {
      name,
      ok: false,
      error: error.message || "(empty message)",
      code: error.code,
      details: error.details,
      hint: error.hint,
      status,
      statusText,
    };
  }
  return { name, ok: true, count: count ?? 0, cols: data?.[0] ? Object.keys(data[0]) : [] };
}

async function checkRpc(fn, args) {
  const { error } = await supabase.rpc(fn, args);
  if (!error) return { fn, ok: true };
  // function missing vs arg/auth errors
  const missing = /Could not find the function|does not exist|schema cache/i.test(error.message);
  return { fn, ok: !missing, error: error.message, missing };
}

const tables = [
  "staff_presence",
  "comm_channels",
  "comm_messages",
  "comm_mail_accounts",
  "document_checklists",
  "document_agreements",
  "company_events",
  "tasks",
  "leads",
  "lead_followups",
  "leave_requests",
  "notifications",
  "staff_daily_attendance",
  "attendance",
];

console.log("=== Table probe (service role) ===");
for (const t of tables) {
  console.log(JSON.stringify(await checkTable(t)));
}

console.log("\n=== Lead columns probe ===");
{
  const { data, error } = await supabase.from("leads").select("id, pipeline_stage, is_flagged, destination").limit(1);
  console.log(JSON.stringify({ ok: !error, error: error?.message, sample: data?.[0] ?? null }));
}

console.log("\n=== RPC probe ===");
for (const item of [
  { fn: "staff_update_lead", args: {
    p_lead_id: "00000000-0000-0000-0000-000000000000",
    p_phone: "", p_email: "", p_destination: "", p_course: "", p_study_level: "",
    p_english_test: "", p_source: "", p_university: "", p_intake: "", p_budget: "",
    p_score: null, p_pipeline_stage: "new_enquiry", p_next_action: "", p_notes: "",
  }},
  { fn: "staff_flag_lead", args: { p_lead_id: "00000000-0000-0000-0000-000000000000", p_reason: "probe", p_flag: true }},
  { fn: "delete_my_task", args: { p_task_id: "00000000-0000-0000-0000-000000000000" }},
  { fn: "submit_staff_daily_report", args: {} },
  { fn: "has_app_role", args: { roles: ["staff"] } },
]) {
  console.log(JSON.stringify(await checkRpc(item.fn, item.args)));
}

console.log("\n=== Staff presence upsert privilege simulation ===");
{
  // Service role bypasses RLS; this only confirms table writable.
  const fakeId = "00000000-0000-0000-0000-000000000001";
  const { error } = await supabase.from("staff_presence").upsert({
    user_id: fakeId,
    work_status: "available",
    branch: "Colombo",
  });
  console.log(JSON.stringify({
    note: "service_role write test (may fail on FK to profiles)",
    ok: !error,
    error: error?.message,
  }));
}

console.log("\nDone.");
