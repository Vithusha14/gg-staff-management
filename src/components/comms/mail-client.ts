export class MailRequestError extends Error {
  constructor(message: string, readonly reconnect: boolean) {
    super(message);
  }
}

export async function mailRequest<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { cache: "no-store", ...init });
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === "AbortError") throw cause;
    throw new MailRequestError("Could not reach the server. Check your connection.", false);
  }
  const body = (await response.json().catch(() => null)) as (T & { error?: string; reconnect?: boolean }) | null;
  if (!response.ok || !body) {
    const fallback = response.status === 413 ? "These attachments are too large." : "Something went wrong with email. Try again.";
    throw new MailRequestError(body?.error || fallback, Boolean(body?.reconnect));
  }
  return body;
}

export function mailDate(value: string | null, full = false) {
  if (!value) return "";
  const date = new Date(value);
  if (full) return date.toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
  const today = new Date();
  if (date.toDateString() === today.toDateString()) return date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short", ...(date.getFullYear() === today.getFullYear() ? {} : { year: "numeric" }) });
}

export function fileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
