import { createBrowserClient } from "@supabase/ssr";
import { getSupabaseConfig } from "./env";

export function createClient() {
  const { url, publishableKey } = getSupabaseConfig();

  const originalFetch = globalThis.fetch.bind(globalThis);
  return createBrowserClient(url, publishableKey, {
    global: {
      fetch: async (input, init) => {
        const requestUrl = new URL(input instanceof Request ? input.url : input.toString());
        const usesDataApi = ["/rest/v1/", "/storage/v1/", "/functions/v1/"].some((path) => requestUrl.pathname.startsWith(path));
        if (!usesDataApi) return originalFetch(input, init);

        const headers = new Headers(input instanceof Request ? input.headers : undefined);
        new Headers(init?.headers).forEach((value, key) => headers.set(key, value));
        const delegation = await getBrowserDelegationAuth();
        let requestInit = init;
        if (delegation.token) {
          headers.set("Authorization", `Bearer ${delegation.token}`);
          if (requestUrl.pathname.includes("/object/sign/")) {
            try {
              const rawBody = typeof init?.body === "string"
                ? init.body
                : input instanceof Request
                  ? await input.clone().text()
                  : "";
              const body = JSON.parse(rawBody) as Record<string, unknown>;
              if (typeof body.expiresIn === "number") {
                body.expiresIn = Math.min(Math.max(1, body.expiresIn), 60);
                requestInit = { ...init, body: JSON.stringify(body) };
              }
            } catch {
              // Preserve Supabase's normal handling for malformed request bodies.
            }
          }
        } else if (delegation.required) {
          return new Response(JSON.stringify({ message: "Delegated session is expired or revoked." }), {
            status: 401,
            headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
          });
        }
        return originalFetch(input, { ...requestInit, headers });
      },
    },
  });
}

export type BrowserDelegationAuth = {
  token: string | null;
  required: boolean;
  active: boolean;
  subjectName: string | null;
};

const NO_DELEGATION: BrowserDelegationAuth = { token: null, required: false, active: false, subjectName: null };
let cachedDelegation: BrowserDelegationAuth = NO_DELEGATION;
let cachedDelegationUntil = 0;
let delegationTokenRequest: Promise<BrowserDelegationAuth> | null = null;
let delegationCookiePresent: boolean | null = null;

export function primeBrowserDelegationCookie(present: boolean) {
  delegationCookiePresent = present;
  if (!present) {
    cachedDelegation = NO_DELEGATION;
    cachedDelegationUntil = Number.POSITIVE_INFINITY;
    delegationTokenRequest = null;
    return;
  }
  if (cachedDelegationUntil === Number.POSITIVE_INFINITY) cachedDelegationUntil = 0;
}

export function invalidateBrowserDelegationAuth() {
  cachedDelegation = NO_DELEGATION;
  cachedDelegationUntil = 0;
  delegationTokenRequest = null;
}

export async function getBrowserDelegationAuth(force = false): Promise<BrowserDelegationAuth> {
  if (delegationCookiePresent === false) return NO_DELEGATION;
  if (!force && Date.now() < cachedDelegationUntil) return cachedDelegation;
  if (!delegationTokenRequest) {
    delegationTokenRequest = fetch("/api/admin-impersonation/token", {
      cache: "no-store",
      credentials: "same-origin",
    })
      .then(async (response) => {
        const body = (await response.json()) as { active?: boolean; required?: boolean; token?: string | null; subjectName?: string | null };
        const active = Boolean(response.ok && body.active && typeof body.token === "string");
        return {
          token: active ? body.token ?? null : null,
          required: Boolean(body.required || (body.active && !active)),
          active,
          subjectName: typeof body.subjectName === "string" ? body.subjectName : null,
        };
      })
      .catch(() => NO_DELEGATION)
      .then((delegation) => {
        cachedDelegation = delegation;
        // Cache only a confirmed result, and only briefly. Start and exit reload
        // the document so an inactive answer cannot outlive a new delegation.
        cachedDelegationUntil = Date.now() + (delegation.token ? 10_000 : 5_000);
        return delegation;
      })
      .finally(() => {
        delegationTokenRequest = null;
      });
  }
  return delegationTokenRequest;
}
