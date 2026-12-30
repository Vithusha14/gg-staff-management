import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { closeMailbox, listThreads, openMailbox } from "@/lib/email/mailbox";
import { MailError } from "@/lib/email/errors";
import type { MailFolder, MailThreadSummary } from "@/lib/email/types";

export type UnifiedMailAccount = {
  id: string;
  email_address: string;
  provider: string;
  status: string;
};

export type UnifiedThread = MailThreadSummary & {
  accountId: string;
  accountEmail: string;
  key: string;
};

export async function listOwnMailAccounts(userId: string) {
  const admin = createAdminClient();
  if (!admin) throw new MailError("Email is not set up yet.", 503);
  const { data, error } = await admin
    .from("comm_mail_accounts")
    .select("id, email_address, provider, status")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw new MailError("Connected mailboxes could not be loaded.", 500);
  return (data ?? []) as UnifiedMailAccount[];
}

export async function listUnifiedThreads(userId: string, folder: MailFolder, query: string, accountId?: string | null) {
  const accounts = (await listOwnMailAccounts(userId)).filter((account) => account.status === "connected");
  const selected = accountId ? accounts.filter((account) => account.id === accountId) : accounts;
  if (accountId && selected.length === 0) throw new MailError("Mailbox not found.", 404);

  const threads: UnifiedThread[] = [];
  const errors: Array<{ accountId: string; email: string; message: string }> = [];
  let unread = 0;

  for (const account of selected) {
    try {
      const box = await openMailbox(account.id, userId);
      try {
        const listing = await listThreads(box, folder, query);
        unread += listing.unread ?? 0;
        for (const thread of listing.threads) {
          threads.push({
            ...thread,
            accountId: account.id,
            accountEmail: account.email_address,
            key: `${account.id}:${thread.id}`,
          });
        }
      } finally {
        await closeMailbox(box).catch(() => undefined);
      }
    } catch (cause) {
      errors.push({
        accountId: account.id,
        email: account.email_address,
        message: cause instanceof Error ? cause.message : "This mailbox could not be synced.",
      });
    }
  }

  const seen = new Set<string>();
  const unique = threads.filter((thread) => {
    if (seen.has(thread.key)) return false;
    seen.add(thread.key);
    return true;
  });
  unique.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));

  return {
    threads: unique.slice(0, 60),
    unread,
    accounts,
    errors,
  };
}
