import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getSupabaseConfig } from "./env";

export async function createClient(clientOptions?: { rememberMe?: boolean }) {
  const cookieStore = await cookies();
  const { url, publishableKey } = getSupabaseConfig();

  return createServerClient(url, publishableKey, {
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