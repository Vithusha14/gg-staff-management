/**
 * Shared (server + client) config for the HR profile settings page.
 * No "use server" / "use client" here, so it can be imported by both sides.
 */

export const AVATAR_STYLES = [
  { id: "crimson", label: "Crimson", gradient: "from-red-700 to-orange-600" },
  { id: "royal", label: "Royal", gradient: "from-blue-800 to-indigo-600" },
  { id: "ocean", label: "Ocean", gradient: "from-sky-600 to-cyan-500" },
  { id: "emerald", label: "Emerald", gradient: "from-emerald-600 to-teal-500" },
  { id: "amber", label: "Amber", gradient: "from-amber-500 to-orange-500" },
  { id: "violet", label: "Violet", gradient: "from-violet-600 to-purple-500" },
  { id: "rose", label: "Rose", gradient: "from-pink-600 to-rose-500" },
  { id: "indigo", label: "Indigo", gradient: "from-indigo-500 to-violet-500" },
  { id: "teal", label: "Teal", gradient: "from-teal-600 to-emerald-500" },
  { id: "ruby", label: "Ruby", gradient: "from-rose-600 to-red-600" },
] as const;

export const LANGUAGES = [
  { value: "en", label: "English" },
  { value: "si", label: "Sinhala" },
  { value: "ta", label: "Tamil" },
] as const;

export const THEMES = [
  { value: "system", label: "Auto (system)" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
] as const;

export const TIMEZONES = [
  "Asia/Colombo",
  "Asia/Kolkata",
  "Asia/Dubai",
  "Asia/Singapore",
  "Asia/Kuala_Lumpur",
  "Asia/Tokyo",
  "Europe/London",
  "Europe/Paris",
  "America/New_York",
  "America/Los_Angeles",
  "Australia/Sydney",
  "UTC",
] as const;

export type NotificationKey =
  | "email"
  | "push"
  | "inApp"
  | "whatsapp"
  | "dailyDigest"
  | "mentionSound";

export const NOTIFICATION_ITEMS: {
  key: NotificationKey;
  label: string;
  hint: string;
}[] = [
  { key: "email", label: "Email notifications", hint: "Receive important updates by email" },
  { key: "push", label: "Push notifications", hint: "Browser push alerts for messages and tasks" },
  { key: "inApp", label: "In-app notifications", hint: "Bell-icon alerts inside the portal" },
  { key: "whatsapp", label: "WhatsApp alerts", hint: "Urgent alerts via WhatsApp" },
  { key: "dailyDigest", label: "Daily digest", hint: "Morning email summary" },
  { key: "mentionSound", label: "Mention sound", hint: "Play a sound when someone @mentions you" },
];

export type ProfileSettings = {
  displayName: string;
  mobile: string;
  avatarStyle: string;
  notifications: Record<NotificationKey, boolean>;
  preferences: {
    language: string;
    theme: string;
    timezone: string;
    workStart: string;
    workEnd: string;
    statusMessage: string;
  };
};

export const DEFAULT_NOTIFICATIONS: Record<NotificationKey, boolean> = {
  email: true,
  push: true,
  inApp: true,
  whatsapp: false,
  dailyDigest: true,
  mentionSound: true,
};

function obj(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

function text(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : fallback;
}

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Drop emails / junk and normalise phone input.
 * Accepts common formats: 0771234567, +94 77 123 4567, (077) 123-4567.
 * Empty is allowed (optional field).
 */
export function sanitizeMobile(value: unknown): string {
  const v = typeof value === "string" ? value.trim() : "";
  if (!v || v.includes("@")) return "";

  const hasPlus = v.trimStart().startsWith("+");
  const digits = v.replace(/\D/g, "");
  // E.164 allows up to 15 digits; local numbers often 7–12.
  if (digits.length < 7 || digits.length > 15) return "";

  return hasPlus ? `+${digits}` : digits;
}

function pickMobile(metaValue: unknown, fallback: string): string {
  return sanitizeMobile(metaValue) || sanitizeMobile(fallback);
}

/** Build settings from auth user_metadata (+ fallbacks from the profiles row). */
export function parseSettings(
  metadata: unknown,
  fallback: { displayName: string; mobile: string },
): ProfileSettings {
  const s = obj(obj(metadata).settings);
  const n = obj(s.notifications);
  const p = obj(s.preferences);

  const notifications = { ...DEFAULT_NOTIFICATIONS };
  for (const item of NOTIFICATION_ITEMS) {
    if (typeof n[item.key] === "boolean") notifications[item.key] = n[item.key] as boolean;
  }

  return {
    displayName: fallback.displayName.trim() || text(s.displayName),
    mobile: pickMobile(s.mobile, fallback.mobile),
    avatarStyle: AVATAR_STYLES.some((a) => a.id === s.avatarStyle)
      ? (s.avatarStyle as string)
      : "indigo",
    notifications,
    preferences: {
      language: text(p.language, "en"),
      theme: text(p.theme, "system"),
      timezone: text(p.timezone, "Asia/Colombo"),
      workStart: text(p.workStart),
      workEnd: text(p.workEnd),
      statusMessage: text(p.statusMessage),
    },
  };
}

/** Server-side validation. Never trust the client. */
export function validateSettings(
  input: unknown,
): { ok: true; value: ProfileSettings } | { ok: false; message: string } {
  const i = obj(input);
  const n = obj(i.notifications);
  const p = obj(i.preferences);

  const displayName = text(i.displayName).trim();
  if (displayName.length < 2 || displayName.length > 80) {
    return { ok: false, message: "Display name must be between 2 and 80 characters." };
  }

  const mobileRaw = text(i.mobile).trim();
  if (mobileRaw && !sanitizeMobile(mobileRaw)) {
    return { ok: false, message: "Enter a valid mobile number, e.g. +94 77 123 4567." };
  }
  const mobile = sanitizeMobile(mobileRaw);

  const avatarStyle = text(i.avatarStyle);
  if (!AVATAR_STYLES.some((a) => a.id === avatarStyle)) {
    return { ok: false, message: "Choose a valid avatar style." };
  }

  const notifications = { ...DEFAULT_NOTIFICATIONS };
  for (const item of NOTIFICATION_ITEMS) {
    if (typeof n[item.key] !== "boolean") {
      return { ok: false, message: "Notification preferences are invalid." };
    }
    notifications[item.key] = n[item.key] as boolean;
  }

  const language = text(p.language);
  const theme = text(p.theme);
  const timezone = text(p.timezone);
  const workStart = text(p.workStart);
  const workEnd = text(p.workEnd);
  const statusMessage = text(p.statusMessage).trim();

  if (!LANGUAGES.some((l) => l.value === language)) {
    return { ok: false, message: "Choose a valid language." };
  }
  if (!THEMES.some((t) => t.value === theme)) {
    return { ok: false, message: "Choose a valid theme." };
  }
  if (!timezone || timezone.length > 60) {
    return { ok: false, message: "Choose a valid time zone." };
  }
  try {
    new Intl.DateTimeFormat("en", { timeZone: timezone });
  } catch {
    return { ok: false, message: "Choose a valid time zone." };
  }
  if ((workStart && !TIME_RE.test(workStart)) || (workEnd && !TIME_RE.test(workEnd))) {
    return { ok: false, message: "Working hours must be valid times." };
  }
  if (workStart && workEnd && workStart >= workEnd) {
    return { ok: false, message: "Working hours end time must be after the start time." };
  }
  if (statusMessage.length > 80) {
    return { ok: false, message: "Status message can be at most 80 characters." };
  }

  return {
    ok: true,
    value: {
      displayName,
      mobile,
      avatarStyle,
      notifications,
      preferences: { language, theme, timezone, workStart, workEnd, statusMessage },
    },
  };
}