"use client";

import { useActionState } from "react";
import {
  checkoutVisitorAction,
  createAppointmentAction,
  createDocumentRegistryAction,
  createMarketingCampaignAction,
  createMarketingContentAction,
  createVisitorAction,
  type Phase3ActionState,
} from "@/app/phase3-portal-actions";

const initial: Phase3ActionState = {};
const input =
  "h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-card)] px-3 text-sm outline-none focus:border-sky-500";
const btn =
  "inline-flex h-10 items-center rounded-xl bg-sky-600 px-4 text-sm font-bold text-white hover:bg-sky-500 disabled:opacity-60";

function Msg({ state }: { state: Phase3ActionState }) {
  if (!state.message) return null;
  return (
    <p
      className={`text-sm font-medium ${
        state.status === "error" ? "text-rose-700" : "text-emerald-700"
      }`}
    >
      {state.message}
    </p>
  );
}

export function MarketingContentForm() {
  const [state, action, pending] = useActionState(createMarketingContentAction, initial);
  return (
    <form action={action} className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
      <h3 className="text-sm font-bold">Add content item</h3>
      <input name="title" required placeholder="Title" className={input} />
      <div className="grid gap-3 sm:grid-cols-3">
        <select name="format" defaultValue="post" className={input}>
          <option value="post">Post</option>
          <option value="video">Video</option>
          <option value="reel">Reel</option>
          <option value="graphic">Graphic</option>
          <option value="story">Story</option>
          <option value="other">Other</option>
        </select>
        <select name="platform" defaultValue="instagram" className={input}>
          <option value="instagram">Instagram</option>
          <option value="tiktok">TikTok</option>
          <option value="facebook">Facebook</option>
          <option value="linkedin">LinkedIn</option>
          <option value="whatsapp">WhatsApp</option>
          <option value="youtube">YouTube</option>
          <option value="other">Other</option>
        </select>
        <select name="status" defaultValue="idea" className={input}>
          <option value="idea">Idea</option>
          <option value="in_production">In production</option>
          <option value="review">Review</option>
          <option value="scheduled">Scheduled</option>
          <option value="published">Published</option>
          <option value="archived">Archived</option>
        </select>
      </div>
      <input name="link" placeholder="Link (optional)" className={input} />
      <textarea name="performance_notes" rows={2} placeholder="Notes" className={`${input} h-auto py-2`} />
      <button type="submit" disabled={pending} className={btn}>
        {pending ? "Saving…" : "Save content"}
      </button>
      <Msg state={state} />
    </form>
  );
}

export function MarketingCampaignForm() {
  const [state, action, pending] = useActionState(createMarketingCampaignAction, initial);
  return (
    <form action={action} className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
      <h3 className="text-sm font-bold">Add campaign</h3>
      <input name="name" required placeholder="Campaign name" className={input} />
      <textarea name="action_summary" rows={2} placeholder="Action" className={`${input} h-auto py-2`} />
      <div className="grid gap-3 sm:grid-cols-3">
        <input name="spend" type="number" min={0} step="0.01" defaultValue={0} placeholder="Spend" className={input} />
        <input name="leads_count" type="number" min={0} defaultValue={0} placeholder="Leads" className={input} />
        <select name="status" defaultValue="active" className={input}>
          <option value="planned">Planned</option>
          <option value="active">Active</option>
          <option value="paused">Paused</option>
          <option value="completed">Completed</option>
        </select>
      </div>
      <textarea name="result_summary" rows={2} placeholder="Result" className={`${input} h-auto py-2`} />
      <button type="submit" disabled={pending} className={btn}>
        {pending ? "Saving…" : "Save campaign"}
      </button>
      <Msg state={state} />
    </form>
  );
}

export function VisitorCheckInForm() {
  const [state, action, pending] = useActionState(createVisitorAction, initial);
  return (
    <form action={action} className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
      <h3 className="text-sm font-bold">Visitor check-in</h3>
      <input name="visitor_name" required placeholder="Visitor name" className={input} />
      <select name="category" defaultValue="student" className={input}>
        <option value="student">Student</option>
        <option value="parent">Parent</option>
        <option value="partner">Partner</option>
        <option value="vendor">Vendor</option>
        <option value="other">Other</option>
      </select>
      <input name="phone" placeholder="Phone" className={input} />
      <input name="purpose" placeholder="Purpose" className={input} />
      <textarea name="notes" rows={2} placeholder="Notes" className={`${input} h-auto py-2`} />
      <button type="submit" disabled={pending} className={btn}>
        {pending ? "Saving…" : "Check in"}
      </button>
      <Msg state={state} />
    </form>
  );
}

export function VisitorCheckoutButton({ id }: { id: string }) {
  const [state, action, pending] = useActionState(checkoutVisitorAction, initial);
  return (
    <form action={action} className="inline">
      <input type="hidden" name="id" value={id} />
      <button type="submit" disabled={pending} className="text-xs font-semibold text-sky-700 hover:underline">
        {pending ? "…" : "Check out"}
      </button>
      <Msg state={state} />
    </form>
  );
}

export function AppointmentForm() {
  const [state, action, pending] = useActionState(createAppointmentAction, initial);
  return (
    <form action={action} className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
      <h3 className="text-sm font-bold">Book appointment</h3>
      <input name="visitor_name" required placeholder="Name" className={input} />
      <select name="category" defaultValue="student" className={input}>
        <option value="student">Student</option>
        <option value="parent">Parent</option>
        <option value="partner">Partner</option>
        <option value="vendor">Vendor</option>
        <option value="other">Other</option>
      </select>
      <input name="scheduled_at" type="datetime-local" required className={input} />
      <input name="duration_minutes" type="number" min={15} defaultValue={30} className={input} />
      <textarea name="notes" rows={2} placeholder="Notes" className={`${input} h-auto py-2`} />
      <button type="submit" disabled={pending} className={btn}>
        {pending ? "Saving…" : "Book"}
      </button>
      <Msg state={state} />
    </form>
  );
}

export function DocumentRegistryForm() {
  const [state, action, pending] = useActionState(createDocumentRegistryAction, initial);
  return (
    <form action={action} className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
      <h3 className="text-sm font-bold">Register document</h3>
      <input name="title" required placeholder="Title" className={input} />
      <select name="confidentiality" defaultValue="restricted" className={input}>
        <option value="public">Public</option>
        <option value="restricted">Restricted</option>
        <option value="strictly_confidential">Strictly confidential</option>
      </select>
      <textarea name="description" rows={2} placeholder="Description" className={`${input} h-auto py-2`} />
      <button type="submit" disabled={pending} className={btn}>
        {pending ? "Saving…" : "Register"}
      </button>
      <Msg state={state} />
    </form>
  );
}
