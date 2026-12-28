/** How long an unanswered call rings. Matches chat_expire_ringing in the database. */
export const RING_TIMEOUT_MS = { call: 45_000, meeting: 60_000 } as const;

const RESUME_WINDOW_MS = 150_000;
const key = (userId: string) => `gg-live-call:${userId}`;

export function rememberCall(userId: string, callId: string) {
  try {
    window.sessionStorage.setItem(key(userId), JSON.stringify({ callId, at: Date.now() }));
  } catch {
    // Without storage the call simply cannot be resumed after a refresh.
  }
}

export function rememberedCall(userId: string) {
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(key(userId)) ?? "null") as { callId?: string; at?: number } | null;
    return saved?.callId && Date.now() - (saved.at ?? 0) < RESUME_WINDOW_MS ? saved.callId : null;
  } catch {
    return null;
  }
}

export function forgetCall(userId: string) {
  try {
    window.sessionStorage.removeItem(key(userId));
  } catch {
    // Nothing to clear.
  }
}
