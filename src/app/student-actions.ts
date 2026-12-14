"use server";

import { revalidatePath } from "next/cache";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { requireAnyRole, requireRole } from "@/lib/auth/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getLinkedStudentLead } from "@/lib/student/server";

export type StudentActionResult =
  | { ok: true; message: string; userId?: string }
  | { ok: false; message: string };

async function notifyStudent(userId: string, title: string, body: string, actorId: string) {
  const admin = createAdminClient();
  if (!admin) return;
  await admin.from("notifications").insert({
    user_id: userId,
    created_by: actorId,
    notification_type: "student_portal",
    title,
    body,
  });
}

async function notifyStaff(userId: string | null, title: string, body: string, actorId: string) {
  if (!userId) return;
  const admin = createAdminClient();
  if (!admin) {
    const supabase = await createClient();
    await supabase.from("notifications").insert({
      user_id: userId,
      created_by: actorId,
      notification_type: "student_portal",
      title,
      body,
    });
    return;
  }
  await admin.from("notifications").insert({
    user_id: userId,
    created_by: actorId,
    notification_type: "student_portal",
    title,
    body,
  });
}

export async function inviteStudentPortalAction(input: {
  leadId: string;
}): Promise<StudentActionResult> {
  const actor = await requireAnyRole(["staff", "hr_manager", "admin"]);
  const leadId = z.string().uuid().parse(input.leadId);
  const admin = createAdminClient();
  if (!admin) {
    return {
      ok: false,
      message:
        "Student invite is not configured. Add SUPABASE_SERVICE_ROLE_KEY on the server and restart.",
    };
  }

  const { data: lead, error: leadError } = await admin
    .from("leads")
    .select("id, student_name, student_email, student_user_id, assigned_to")
    .eq("id", leadId)
    .maybeSingle();

  if (leadError || !lead) {
    return { ok: false, message: "Lead not found." };
  }

  if (actor.role === "staff" && lead.assigned_to !== actor.id) {
    return { ok: false, message: "You can only invite students on leads assigned to you." };
  }

  const email = String(lead.student_email ?? "")
    .trim()
    .toLowerCase();
  if (!email || !email.includes("@")) {
    return { ok: false, message: "Add a valid student email on the lead before inviting." };
  }

  if (lead.student_user_id) {
    return {
      ok: true,
      message: "This lead is already linked to a student portal account.",
      userId: String(lead.student_user_id),
    };
  }

  const nameParts = String(lead.student_name ?? "Student")
    .trim()
    .split(/\s+/);
  const firstName = nameParts[0] || "Student";
  const lastName = nameParts.slice(1).join(" ") || "";

  const { data: existingProfile } = await admin
    .from("profiles")
    .select("id, role")
    .ilike("work_email", email)
    .maybeSingle();

  let userId = existingProfile?.id ? String(existingProfile.id) : null;
  let createdNew = false;

  if (userId) {
    if (existingProfile?.role && existingProfile.role !== "student") {
      return {
        ok: false,
        message: "This email belongs to a staff/admin account and cannot be used for a student portal login.",
      };
    }

    const { data: otherLead } = await admin
      .from("leads")
      .select("id")
      .eq("student_user_id", userId)
      .neq("id", leadId)
      .maybeSingle();
    if (otherLead) {
      return {
        ok: false,
        message: "This email is already linked to another student lead.",
      };
    }

    await admin
      .from("profiles")
      .update({
        role: "student",
        first_name: firstName,
        last_name: lastName || null,
        work_email: email,
        employment_status: "active",
      })
      .eq("id", userId);
  } else {
    const temporaryPassword = randomBytes(24).toString("base64url");
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password: temporaryPassword,
      email_confirm: true,
      app_metadata: { require_password_change: true },
      user_metadata: {
        first_name: firstName,
        last_name: lastName,
        portal_role: "student",
      },
    });

    if (createError || !created.user) {
      console.error("student invite create failed", createError?.message);
      return {
        ok: false,
        message: createError?.message || "Could not create student account.",
      };
    }

    userId = created.user.id;
    createdNew = true;
    await admin
      .from("profiles")
      .update({
        role: "student",
        first_name: firstName,
        last_name: lastName || null,
        work_email: email,
        employment_status: "active",
      })
      .eq("id", userId);
  }

  const { error: linkError } = await admin
    .from("leads")
    .update({ student_user_id: userId })
    .eq("id", leadId)
    .is("student_user_id", null);

  if (linkError) {
    console.error("student lead link failed", linkError.message);
    return { ok: false, message: "Account created but lead link failed. Try again." };
  }

  await notifyStudent(
    userId,
    "Welcome to the Student Portal",
    "Your Global Guidance student portal account is ready. Sign in with Student role using this email, then set your password if prompted.",
    actor.id,
  );

  revalidatePath("/staff/leads/centre");
  revalidatePath("/hr/leads/centre");
  revalidatePath("/admin/leads/centre");
  revalidatePath("/student/dashboard");

  return {
    ok: true,
    userId,
    message: createdNew
      ? "Student portal account created and linked. Ask the student to sign in as Student and change password on first login."
      : "Existing account linked to this lead as a student portal user.",
  };
}

export async function sendStudentMessageAction(body: string): Promise<StudentActionResult> {
  const profile = await requireRole("student");
  const text = z.string().trim().min(1).max(4000).parse(body);
  const lead = await getLinkedStudentLead(profile.id);
  if (!lead) return { ok: false, message: "No linked student record." };

  const supabase = await createClient();
  const { error } = await supabase.from("student_messages").insert({
    lead_id: lead.id,
    sender_id: profile.id,
    body: text,
  });
  if (error) {
    console.error("student message failed", error.message);
    return { ok: false, message: "Could not send message." };
  }

  await notifyStaff(
    lead.assigned_to,
    "New student message",
    `${lead.student_name}: ${text.slice(0, 140)}`,
    profile.id,
  );

  revalidatePath("/student/communication");
  revalidatePath("/staff/communications");
  revalidatePath("/hr/communications");
  revalidatePath("/admin/communications");
  return { ok: true, message: "Message sent." };
}

export type LeadChatMessage = {
  id: string;
  sender_id: string;
  body: string;
  created_at: string;
  mine: boolean;
  sender_label: string;
};

export async function listStudentLeadMessagesAction(
  leadId: string,
): Promise<
  | { ok: true; messages: LeadChatMessage[]; leadName: string }
  | { ok: false; message: string }
> {
  const actor = await requireAnyRole(["staff", "hr_manager", "admin"]);
  const id = z.string().uuid().parse(leadId);
  const supabase = await createClient();

  const { data: lead } = await supabase
    .from("leads")
    .select("id, student_name, student_user_id, assigned_to")
    .eq("id", id)
    .maybeSingle();

  if (!lead) return { ok: false, message: "Lead not found." };
  if (actor.role === "staff" && lead.assigned_to !== actor.id) {
    return { ok: false, message: "Not your assigned lead." };
  }

  const { data, error } = await supabase
    .from("student_messages")
    .select("id, sender_id, body, created_at")
    .eq("lead_id", id)
    .order("created_at", { ascending: true });

  if (error) {
    console.error("list student messages failed", error.message);
    return { ok: false, message: "Could not load messages." };
  }

  const studentId = lead.student_user_id ? String(lead.student_user_id) : null;
  const messages: LeadChatMessage[] = (data ?? []).map((row) => {
    const mine = row.sender_id === actor.id;
    const fromStudent = studentId != null && row.sender_id === studentId;
    return {
      id: String(row.id),
      sender_id: String(row.sender_id),
      body: String(row.body),
      created_at: String(row.created_at),
      mine,
      sender_label: mine
        ? "You"
        : fromStudent
          ? String(lead.student_name || "Student")
          : "Staff",
    };
  });

  return {
    ok: true,
    messages,
    leadName: String(lead.student_name || "Lead"),
  };
}

export async function replyStudentMessageAction(input: {
  leadId: string;
  body: string;
}): Promise<StudentActionResult> {
  const actor = await requireAnyRole(["staff", "hr_manager", "admin"]);
  const leadId = z.string().uuid().parse(input.leadId);
  const text = z.string().trim().min(1).max(4000).parse(input.body);
  const supabase = await createClient();

  const { data: lead } = await supabase
    .from("leads")
    .select("id, student_user_id, assigned_to, student_name")
    .eq("id", leadId)
    .maybeSingle();

  if (!lead) return { ok: false, message: "Lead not found." };
  if (actor.role === "staff" && lead.assigned_to !== actor.id) {
    return { ok: false, message: "Not your assigned lead." };
  }

  const { error } = await supabase.from("student_messages").insert({
    lead_id: leadId,
    sender_id: actor.id,
    body: text,
  });
  if (error) return { ok: false, message: "Could not send reply." };

  if (lead.student_user_id) {
    await notifyStudent(
      String(lead.student_user_id),
      "Message from your counsellor",
      text.slice(0, 200),
      actor.id,
    );
  }

  revalidatePath("/student/communication");
  revalidatePath("/staff/communications");
  revalidatePath("/hr/communications");
  revalidatePath("/admin/communications");
  return { ok: true, message: "Reply sent." };
}

export async function requestStudentFollowupAction(
  notes: string,
): Promise<StudentActionResult> {
  const profile = await requireRole("student");
  const text = z.string().trim().min(3).max(2000).parse(notes);
  const lead = await getLinkedStudentLead(profile.id);
  if (!lead) return { ok: false, message: "No linked student record." };

  const supabase = await createClient();
  const { error } = await supabase.from("lead_followups").insert({
    lead_id: lead.id,
    author_id: profile.id,
    interaction_type: "note",
    notes: `Student follow-up request: ${text}`,
    outcome: "student_request",
  });
  if (error) {
    console.error("student followup request failed", error.message);
    return { ok: false, message: "Could not submit request." };
  }

  await notifyStaff(
    lead.assigned_to,
    "Student requested a follow-up",
    `${lead.student_name}: ${text.slice(0, 140)}`,
    profile.id,
  );

  revalidatePath("/student/follow-ups");
  return { ok: true, message: "Follow-up request sent to your counsellor." };
}

export async function expressProgrammeInterestAction(input: {
  university: string;
  program: string;
  study_level: string;
}): Promise<StudentActionResult> {
  const profile = await requireRole("student");
  const parsed = z
    .object({
      university: z.string().min(1).max(200),
      program: z.string().min(1).max(300),
      study_level: z.string().min(1).max(80),
    })
    .parse(input);

  const lead = await getLinkedStudentLead(profile.id);
  if (!lead) return { ok: false, message: "No linked student record." };

  const supabase = await createClient();
  const { error } = await supabase.from("lead_followups").insert({
    lead_id: lead.id,
    author_id: profile.id,
    interaction_type: "note",
    notes: `Student expressed interest in ${parsed.program} at ${parsed.university} (${parsed.study_level}).`,
    outcome: "course_interest",
  });
  if (error) return { ok: false, message: "Could not save interest." };

  await notifyStaff(
    lead.assigned_to,
    "Student programme interest",
    `${lead.student_name} is interested in ${parsed.program} (${parsed.university}).`,
    profile.id,
  );

  revalidatePath("/student/course-finder");
  return { ok: true, message: "Interest shared with your counsellor." };
}

export async function claimStudentPortalLeadAction(
  leadId: string,
  staffId: string,
): Promise<StudentActionResult> {
  const actor = await requireAnyRole(["hr_manager", "admin"]);
  const id = z.string().uuid().parse(leadId);
  const assigneeId = z.string().uuid().parse(staffId);

  const supabase = await createClient();

  const { data: assignee, error: assigneeError } = await supabase
    .from("profiles")
    .select("id, first_name, last_name, work_email")
    .eq("id", assigneeId)
    .eq("role", "staff")
    .eq("employment_status", "active")
    .maybeSingle();

  if (assigneeError || !assignee) {
    return { ok: false, message: "Choose an active staff member." };
  }

  const { data: lead, error: leadError } = await supabase
    .from("leads")
    .select("id, student_name, student_user_id, assigned_to, source")
    .eq("id", id)
    .maybeSingle();

  if (leadError || !lead) return { ok: false, message: "Lead not found." };
  if (lead.source !== "student_portal") {
    return { ok: false, message: "Only student portal enrolments can be claimed here." };
  }
  if (lead.assigned_to) {
    return { ok: false, message: "This lead is already assigned." };
  }

  const { error } = await supabase
    .from("leads")
    .update({ assigned_to: assigneeId })
    .eq("id", id)
    .is("assigned_to", null);

  if (error) {
    console.error("claim portal lead failed", error.message);
    return { ok: false, message: error.message || "Could not claim lead." };
  }

  const assigneeName = [assignee.first_name, assignee.last_name]
    .filter((part): part is string => Boolean(part?.trim()))
    .join(" ")
    .trim() || assignee.work_email || "Staff";

  if (lead.student_user_id) {
    await notifyStudent(
      String(lead.student_user_id),
      "Counsellor assigned",
      `${assigneeName} is now your Global Guidance counsellor.`,
      actor.id,
    );
  }

  await notifyStaff(
    assigneeId,
    "New lead assigned",
    `${lead.student_name} was assigned to you from New Leads.`,
    actor.id,
  );

  revalidatePath("/hr/leads/new-portal");
  revalidatePath("/admin/leads/new-portal");
  revalidatePath("/staff/leads");
  revalidatePath("/staff/leads/centre");
  revalidatePath("/hr/leads/centre");
  revalidatePath("/admin/leads/centre");

  return {
    ok: true,
    message: `${lead.student_name} assigned to ${assigneeName}.`,
  };
}
