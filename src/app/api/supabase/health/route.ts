import { NextResponse } from "next/server";

export async function GET() {
  if (process.env.NODE_ENV !== "development") {
    return new NextResponse(null, { status: 404 });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !publishableKey) {
    return NextResponse.json(
      { ok: false, error: "Required Supabase public configuration is missing." },
      { status: 503 },
    );
  }

  try {
    const response = await fetch(new URL("/auth/v1/health", url), {
      headers: { apikey: publishableKey },
      cache: "no-store",
    });

    if (!response.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: "Supabase Auth returned an unsuccessful response.",
          status: response.status,
        },
        { status: 502 },
      );
    }

    return NextResponse.json({ ok: true, service: "supabase-auth" });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Could not connect to Supabase Auth." },
      { status: 502 },
    );
  }
}
