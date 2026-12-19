import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getSupabaseConfig } from "./env";
import { getDelegatedAccessToken, hasDelegationCookie } from "./impersonation";

async function createServerClientForRequest(
  clientOptions?: { rememberMe?: boolean },
  customFetch?: typeof fetch,
) {
  const cookieStore = await cookies();
  const { url, publishableKey } = getSupabaseConfig();

  return createServerClient(url, publishableKey, {
    ...(customFetch ? { global: { fetch: customFetch } } : {}),
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options: cookieOptions }) => {
            const resolvedOptions = clientOptions?.rememberMe === false
              ? {
                  ...cookieOptions,
                  maxAge: cookieOptions?.maxAge === 0 ? 0 : undefined,
                }
              : cookieOptions;
            cookieStore.set(name, value, resolvedOptions);
          });
        } catch {
          // Server Components cannot write cookies; the Proxy persists refreshed cookies.
        }
      },
    },
  });
}

/** Original cookie-backed Supabase identity; use for auth and delegation RPCs. */
export async function createActorClient(clientOptions?: { rememberMe?: boolean }) {
  return createServerClientForRequest(clientOptions);
}

/**
 * Request-scoped data client. During delegation, only Data API, Storage, and
 * Edge Function requests receive the short-lived employee JWT. Auth requests
 * continue to use the Admin's untouched cookie session.
 */
export async function createClient(clientOptions?: { rememberMe?: boolean }) {
  const token = await getDelegatedAccessToken();
  const delegationRequired = !token && await hasDelegationCookie();
  if (!token && !delegationRequired) return createServerClientForRequest(clientOptions);

  const originalFetch = globalThis.fetch.bind(globalThis);
  const dataFetch: typeof fetch = async (input, init) => {
        const requestUrl = new URL(input instanceof Request ? input.url : input.toString());
        if (
          requestUrl.pathname.startsWith("/rest/v1/") ||
          requestUrl.pathname.startsWith("/storage/v1/") ||
          requestUrl.pathname.startsWith("/functions/v1/")
        ) {
          // An expired or revoked delegation cookie must not fall back to the Admin identity.
          if (!token) {
            return new Response(JSON.stringify({ message: "Delegated session is expired or revoked." }), {
              status: 401,
              headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
            });
          }
          const headers = new Headers(input instanceof Request ? input.headers : undefined);
          new Headers(init?.headers).forEach((value, key) => headers.set(key, value));
          headers.set("Authorization", `Bearer ${token}`);
          let requestInit = init;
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
              // Let Supabase return its normal validation error for malformed bodies.
            }
          }
          return originalFetch(input, { ...requestInit, headers });
        }
        return originalFetch(input, init);
      };
  return createServerClientForRequest(clientOptions, dataFetch);
}
