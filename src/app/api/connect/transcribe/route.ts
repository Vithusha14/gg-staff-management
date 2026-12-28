import { NextResponse } from "next/server";
import { getCurrentProfile } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";

function provider() {
  const openai = process.env.OPENAI_API_KEY?.trim();
  const groq = process.env.GROQ_API_KEY?.trim();
  if (openai) return { key: openai, url: "https://api.openai.com/v1/audio/transcriptions", model: process.env.GG_CONNECT_TRANSCRIBE_MODEL || "whisper-1" };
  if (groq) return { key: groq, url: "https://api.groq.com/openai/v1/audio/transcriptions", model: process.env.GG_CONNECT_TRANSCRIBE_MODEL || "whisper-large-v3" };
  return null;
}

async function signedIn() {
  const result = await getCurrentProfile();
  return result.status === "authenticated" ? result.profile : null;
}

export async function GET() {
  if (!(await signedIn())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ cloud: Boolean(provider()) });
}

/** Transcribes one claimed recording segment when a speech service key is configured. */
export async function POST(request: Request) {
  const profile = await signedIn();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const service = provider();
  if (!service) return NextResponse.json({ error: "No speech service is configured." }, { status: 501 });

  const body = (await request.json().catch(() => null)) as { recording?: string } | null;
  if (!body?.recording || !/^[0-9a-f-]{36}$/i.test(body.recording)) {
    return NextResponse.json({ error: "Choose a recording." }, { status: 400 });
  }
  const supabase = await createClient();
  const { data: row } = await supabase
    .from("chat_call_recordings")
    .select("storage_path, mime_type, transcribe_claimed_by, transcribed_at")
    .eq("id", body.recording)
    .maybeSingle();
  if (!row || row.transcribed_at || row.transcribe_claimed_by !== profile.id) {
    return NextResponse.json({ error: "This recording is not ready to transcribe." }, { status: 409 });
  }
  const file = await supabase.storage.from("gg-connect-recordings").download(row.storage_path);
  if (file.error || !file.data) return NextResponse.json({ error: "The recording could not be loaded." }, { status: 502 });

  const form = new FormData();
  form.append("file", new Blob([file.data], { type: row.mime_type }), row.storage_path.split("/").pop() ?? "call.webm");
  form.append("model", service.model);
  form.append("response_format", "verbose_json");
  const response = await fetch(service.url, { method: "POST", headers: { Authorization: `Bearer ${service.key}` }, body: form });
  if (!response.ok) return NextResponse.json({ error: "The speech service could not transcribe this call." }, { status: 502 });
  const result = (await response.json()) as { text?: string; segments?: { start: number; end: number; text: string; no_speech_prob?: number }[] };
  const segments = result.segments?.length
    ? result.segments.filter((item) => (item.no_speech_prob ?? 0) < 0.7).map((item) => ({ start: item.start * 1000, end: item.end * 1000, text: item.text.trim() }))
    : result.text?.trim() ? [{ start: 0, end: 0, text: result.text.trim() }] : [];
  return NextResponse.json({ segments });
}
