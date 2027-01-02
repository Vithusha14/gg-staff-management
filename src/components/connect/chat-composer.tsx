"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Mic, Paperclip, Send, Square } from "lucide-react";
import { CHAT_FILE_ACCEPT, chatHandle, isChatAudio, isChatImage, mentionQuery } from "@/lib/connect/chat-format";

export type ChatMentionPerson = { id: string; name: string; username?: string | null };

const MAX_VOICE_MS = 120_000;

function recorderMime() {
  if (typeof MediaRecorder === "undefined") return "";
  return ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find((type) => MediaRecorder.isTypeSupported(type)) ?? "";
}

function voiceFile(blob: Blob, mimeType: string) {
  const mime = (mimeType || blob.type || "audio/webm").split(";")[0] || "audio/webm";
  const ext = mime === "audio/mp4" ? "m4a" : mime === "audio/ogg" ? "ogg" : mime === "audio/mpeg" ? "mp3" : "webm";
  return new File([blob], `Voice message.${ext}`, { type: mime });
}

function clock(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export function ChatComposer({
  value,
  placeholder,
  people,
  disabled,
  compact,
  pendingFile,
  onChange,
  onSend,
  onAttach,
  onClearFile,
}: {
  value: string;
  placeholder: string;
  people: ChatMentionPerson[];
  disabled?: boolean;
  compact?: boolean;
  pendingFile?: File | null;
  onChange: (value: string) => void;
  onSend: () => void;
  onAttach?: (file: File) => void;
  onClearFile?: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedAt = useRef(0);
  const tickRef = useRef<number | null>(null);
  const limitRef = useRef<number | null>(null);
  const [query, setQuery] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const canSend = Boolean(value.trim() || pendingFile) && !recording;
  const voicePending = Boolean(pendingFile && isChatAudio(pendingFile.type, pendingFile.name));
  const matches = useMemo(() => {
    if (query === null) return [];
    const needle = query.toLowerCase();
    return people
      .filter((person) => {
        const handle = chatHandle(person.name, person.username);
        return !needle || handle.includes(needle) || person.name.toLowerCase().includes(needle);
      })
      .slice(0, 6);
  }, [people, query]);

  function stopTracks() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (tickRef.current) window.clearInterval(tickRef.current);
    if (limitRef.current) window.clearTimeout(limitRef.current);
    tickRef.current = null;
    limitRef.current = null;
  }

  useEffect(() => () => {
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
    stopTracks();
  }, []);

  function update(next: string, caret: number) {
    onChange(next);
    setQuery(mentionQuery(next, caret));
  }

  function insert(person: ChatMentionPerson) {
    const area = areaRef.current;
    const caret = area?.selectionStart ?? value.length;
    const before = value.slice(0, caret).replace(/@([a-zA-Z0-9._-]*)$/, `@${chatHandle(person.name, person.username)} `);
    const next = before + value.slice(caret);
    onChange(next);
    setQuery(null);
    window.setTimeout(() => area?.focus(), 0);
  }

  async function startRecording() {
    if (!onAttach || disabled || recording) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setVoiceError("This browser cannot record a voice message.");
      return;
    }
    setVoiceError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = recorderMime();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      chunksRef.current = [];
      recorderRef.current = recorder;
      streamRef.current = stream;
      recorder.ondataavailable = (event) => {
        if (event.data.size) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
        stopTracks();
        setRecording(false);
        if (blob.size) onAttach(voiceFile(blob, recorder.mimeType));
        else setVoiceError("The voice message was empty. Record it again.");
      };
      recorder.start();
      startedAt.current = Date.now();
      setElapsed(0);
      setRecording(true);
      tickRef.current = window.setInterval(() => setElapsed(Date.now() - startedAt.current), 250);
      limitRef.current = window.setTimeout(() => stopRecording(), MAX_VOICE_MS);
    } catch {
      stopTracks();
      setRecording(false);
      setVoiceError("Allow the microphone to record a voice message.");
    }
  }

  function stopRecording() {
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
    else {
      stopTracks();
      setRecording(false);
    }
  }

  return (
    <div className="relative">
      {matches.length > 0 ? (
        <ul className="absolute bottom-full z-20 mb-2 max-h-48 w-full overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-1 shadow-lg">
          {matches.map((person) => (
            <li key={person.id}>
              <button type="button" className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-[var(--bg-elevated)]" onClick={() => insert(person)}>
                <span className="flex size-7 items-center justify-center rounded-full bg-slate-600 text-[10px] font-bold text-white">
                  {person.name.slice(0, 1).toUpperCase()}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{person.name}</span>
                  <span className="block text-[11px] text-[var(--text-muted)]">@{chatHandle(person.name, person.username)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {recording ? (
        <div className="mb-2 flex items-center gap-2 rounded-xl border border-rose-300/50 bg-rose-500/10 px-2.5 py-2">
          <span className="size-2 rounded-full bg-rose-500" />
          <p className="min-w-0 flex-1 text-xs font-semibold text-[var(--text-primary)]">Recording {clock(elapsed)}</p>
          <button type="button" onClick={stopRecording} className="text-xs font-semibold text-rose-600">Stop</button>
        </div>
      ) : pendingFile ? (
        <div className="mb-2 flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-2.5 py-2">
          <p className="min-w-0 flex-1 truncate text-xs font-semibold text-[var(--text-primary)]">{voicePending ? "Voice message" : pendingFile.name}</p>
          <button type="button" disabled={disabled} onClick={() => (voicePending ? void startRecording() : fileRef.current?.click())} className="text-xs font-semibold text-[var(--accent)] disabled:opacity-60">
            {voicePending ? "Record again" : isChatImage(pendingFile.type, pendingFile.name) ? "Replace image" : "Replace file"}
          </button>
          <button type="button" disabled={disabled} onClick={onClearFile} className="text-xs font-semibold text-[var(--text-muted)] disabled:opacity-60">Remove</button>
        </div>
      ) : null}
      {voiceError ? <p role="alert" className="mb-2 text-xs text-rose-600">{voiceError}</p> : null}
      <div className="flex items-end gap-1.5">
        {onAttach ? (
          <>
            <button type="button" aria-label="Attach image or file" disabled={disabled || recording} onClick={() => fileRef.current?.click()} className="rounded-full border border-[var(--border)] p-2 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] disabled:opacity-60">
              <Paperclip className="size-4" />
            </button>
            <button
              type="button"
              aria-label={recording ? "Stop voice message" : "Record voice message"}
              disabled={disabled}
              onClick={() => (recording ? stopRecording() : void startRecording())}
              className={`rounded-full border p-2 disabled:opacity-60 ${recording ? "border-rose-300 bg-rose-500 text-white" : "border-[var(--border)] text-[var(--text-muted)] hover:bg-[var(--bg-elevated)]"}`}
            >
              {recording ? <Square className="size-4" /> : <Mic className="size-4" />}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept={CHAT_FILE_ACCEPT}
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) onAttach(file);
                event.target.value = "";
              }}
            />
          </>
        ) : null}
        <textarea
          ref={areaRef}
          value={value}
          rows={compact ? 1 : 2}
          maxLength={4000}
          aria-label={placeholder}
          placeholder={placeholder}
          disabled={disabled || recording}
          onChange={(event) => update(event.target.value, event.target.selectionStart ?? event.target.value.length)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              if (canSend) onSend();
            }
          }}
          className="min-h-11 flex-1 resize-none rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
        />
        <button type="button" aria-label="Send" disabled={disabled || !canSend} onClick={onSend} className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-white disabled:opacity-50">
          <Send className="size-4" />
        </button>
      </div>
      <p className="mt-1.5 truncate text-[11px] text-[var(--text-muted)]">@ to tag · images, files, and voice up to 10 MB</p>
    </div>
  );
}
