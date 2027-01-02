export const CHAT_FILE_ACCEPT =
  ".jpg,.jpeg,.png,.webp,.gif,.pdf,.txt,.html,.htm,.csv,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.webm,.ogg,.mp3,.m4a,.wav,image/jpeg,image/png,image/webp,image/gif,application/pdf,text/plain,text/html,text/csv,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,audio/webm,audio/ogg,audio/mpeg,audio/mp4,audio/wav,audio/x-wav,audio/aac";

export const CHAT_LIKE = "❤️";

const MIME_BY_EXT: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  pdf: "application/pdf",
  txt: "text/plain",
  html: "text/html",
  htm: "text/html",
  csv: "text/csv",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  webm: "audio/webm",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  mp4: "audio/mp4",
  aac: "audio/aac",
  wav: "audio/wav",
};

export const CHAT_ALLOWED_MIME = new Set(Object.values(MIME_BY_EXT));

export function chatInitials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "GG"
  );
}

export function chatHandle(name: string, username?: string | null) {
  const clean = username?.trim();
  if (clean) return clean.replace(/^@/, "");
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ".")
      .replace(/^\.+|\.+$/g, "") || "member"
  );
}

export function mentionQuery(value: string, caret: number) {
  const before = value.slice(0, caret);
  const match = before.match(/(^|[\s\n])@([a-zA-Z0-9._-]*)$/);
  return match ? match[2] : null;
}

export function fileMime(file: File) {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (MIME_BY_EXT[ext]) return MIME_BY_EXT[ext];
  const type = file.type.split(";")[0]?.trim() ?? "";
  if (type === "audio/x-wav" || type === "audio/wave") return "audio/wav";
  if (type === "audio/x-m4a") return "audio/mp4";
  if (type && CHAT_ALLOWED_MIME.has(type)) return type;
  return type || file.type;
}

export function chatFileError(file: File) {
  if (file.size > 10 * 1024 * 1024) return "Files must be 10 MB or smaller.";
  const mime = fileMime(file);
  if (!CHAT_ALLOWED_MIME.has(mime)) return "This file type is not allowed. Use an image, voice note, PDF, Word, Excel, PowerPoint, HTML, or text file.";
  return null;
}

export function isChatImage(mime: string | null | undefined, name: string) {
  return Boolean(mime?.startsWith("image/")) || /\.(png|jpe?g|webp|gif)$/i.test(name);
}

export function isChatHtml(mime: string | null | undefined, name: string) {
  return mime === "text/html" || /\.html?$/i.test(name);
}

export function isChatAudio(mime: string | null | undefined, name: string) {
  const type = mime?.split(";")[0]?.trim() ?? "";
  return type.startsWith("audio/") || /\.(webm|ogg|oga|mp3|m4a|aac|wav|mp4)$/i.test(name);
}

export function chatAttachmentBody(text: string, file: File | null) {
  if (text) return text;
  if (file && isChatAudio(file.type, file.name)) return "Voice message";
  return file?.name ?? "";
}

export function sameChatGroup(
  previous: { senderId: string; createdAt: string } | null | undefined,
  next: { senderId: string; createdAt: string },
) {
  if (!previous || previous.senderId !== next.senderId) return false;
  return Math.abs(new Date(next.createdAt).getTime() - new Date(previous.createdAt).getTime()) < 5 * 60 * 1000;
}

export function setupMessage(message: string) {
  if (/permission denied for function chat_meeting_can_post|permission denied for function chat_file_allowed/i.test(message)) {
    return "Chat upload needs one more database permission. Run supabase/scripts/gg_connect_chat_upload_fix.sql in the Supabase SQL editor.";
  }
  return /schema cache|could not find|does not exist|PGRST202|42883/i.test(message)
    ? "Chat features need the latest database update. Run supabase/scripts/gg_connect_chat_features.sql in the Supabase SQL editor."
    : message;
}
