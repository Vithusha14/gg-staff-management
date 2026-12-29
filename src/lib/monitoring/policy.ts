export const MONITORING_TZ = "Asia/Colombo";
export const MONITORED_ROLES = ["staff", "hr_manager"];
export const HEARTBEAT_MS = 30_000;
export const IDLE_AFTER_MS = 5 * 60_000;
export const ONLINE_WINDOW_MS = 3 * 60_000;
export const BREAK_STATUSES = ["lunch", "prayer", "break", "checked_out"];

export type ActivityState = "active" | "idle" | "away";
export type ScreenSurface = "monitor" | "window" | "browser" | "unknown";

export type MonitoringSettings = {
  enabled: boolean;
  version: number;
  weekdayStart: string;
  weekdayEnd: string;
  saturdayEnabled: boolean;
  saturdayStart: string;
  saturdayEnd: string;
  screenshotsEnabled: boolean;
  screenshotMinutes: number;
  followShift: boolean;
  desktopEnabled: boolean;
};

export const MONITORING_UPDATE = "20261229110000_staff_monitoring_v2.sql";
export const MONITORING_REFRESH_EVENT = "gg-monitoring-refresh";

export const DEFAULT_MONITORING: MonitoringSettings = {
  enabled: false,
  version: 1,
  weekdayStart: "08:30",
  weekdayEnd: "17:30",
  saturdayEnabled: true,
  saturdayStart: "09:00",
  saturdayEnd: "14:00",
  screenshotsEnabled: true,
  screenshotMinutes: 10,
  followShift: true,
  desktopEnabled: true,
};

export type MonitoringStatus =
  | { state: "off" }
  | { state: "consent"; userId: string; settings: MonitoringSettings; agreement: string[] }
  | {
      state: "agreed";
      userId: string;
      settings: MonitoringSettings;
      agreement: string[];
      acceptedAt: string;
      paused: string | null;
      sharing?: boolean;
    };

export function isMonitoredPath(path: string) {
  return /^\/(staff|hr|portal|workspace)(\/|$)/.test(path);
}

/** Pages whose content is never captured in a screenshot. */
export function isPrivatePage(path: string) {
  return /(^|\/)(communications|email|personal-documents|profile|settings|payslips|salary-sheet|payroll|change-password|password[\w-]*)(\/|$)/.test(path);
}

/** Keeps the page and a simple tab name only, so searches and other query values are not stored. */
export function monitoringPage(pathname: string, search = "") {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (!isMonitoredPath(path) || !/^[A-Za-z0-9/_.%-]{1,160}$/.test(path)) return null;
  const tab = new URLSearchParams(search).get("tab");
  return tab && /^[a-z0-9_-]{1,30}$/i.test(tab) ? `${path}?tab=${tab}` : path;
}

export function pageLabel(page: string) {
  const [path, query] = page.split("?");
  const parts = path.split("/").filter(Boolean);
  const nice = (value: string) => value.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\b(Coo|Hr|Bd|Eod)\b/g, (word) => word.toUpperCase());
  let area = nice(parts[0] ?? "");
  let rest = parts.slice(1);
  if (parts[0] === "hr") area = "HR";
  if (parts[0] === "portal" && parts[1]) {
    area = nice(parts[1]);
    rest = parts.slice(2);
  }
  if (parts[0] === "workspace" && parts[1] === "team-chat") return "GG Connect";
  const names = rest.map((part) => (/^[0-9a-f-]{20,}$|^\d+$/i.test(part) ? "Details" : nice(part)));
  const tab = new URLSearchParams(query ?? "").get("tab");
  return [area, ...(names.length ? names : ["Home"]), ...(tab ? [nice(tab)] : [])].join(" › ");
}

function colomboNow(now: Date) {
  const shifted = new Date(now.getTime() + 330 * 60_000);
  return {
    date: shifted.toISOString().slice(0, 10),
    weekday: shifted.getUTCDay(),
    time: shifted.toISOString().slice(11, 16),
  };
}

export function monitoringDate(now = new Date()) {
  return colomboNow(now).date;
}

export function withinWorkHours(settings: MonitoringSettings, now = new Date()) {
  if (settings.followShift) return true;
  const { weekday, time } = colomboNow(now);
  if (weekday === 0) return false;
  if (weekday === 6) return settings.saturdayEnabled && time >= settings.saturdayStart && time < settings.saturdayEnd;
  return time >= settings.weekdayStart && time < settings.weekdayEnd;
}

export function hoursLabel(settings: MonitoringSettings) {
  if (settings.followShift) return "From when staff open the portal until they check out";
  const week = `Monday to Friday ${settings.weekdayStart}–${settings.weekdayEnd}`;
  return settings.saturdayEnabled ? `${week} and Saturday ${settings.saturdayStart}–${settings.saturdayEnd} (Sri Lanka time)` : `${week} (Sri Lanka time)`;
}

export function agreementText(settings: MonitoringSettings) {
  return [
    settings.followShift
      ? "Global Guidance monitors your work from the time you open the portal until you check out. Monitoring pauses while you are on leave or on a break and stops after you check out."
      : `Global Guidance monitors work activity during working hours: ${hoursLabel(settings)}. Monitoring pauses while you are on leave or on a break and stops after you check out.`,
    "While the portal is open, it records which portal page you are on, whether you are active, idle, or on another tab or app, the types of records you change, and the browser and type of device you are using.",
    ...(settings.desktopEnabled
      ? ["When the GG Work Monitor is installed on your work computer, it records the app you are using, its window or browser tab title, the website name, and how long you use it. Full website addresses are not saved, and titles of private browsing windows and password managers are left out."]
      : []),
    ...(settings.screenshotsEnabled
      ? [
          "When you open the portal you are asked to share your screen. Admins can watch your shared screen live at any time while monitoring is running, without a separate notice each time. The live picture is not saved as a recording.",
          `Screenshots of your shared screen are saved every ${settings.screenshotMinutes} minutes. Your shared screen and screenshots can include other websites and apps that are open on that screen.`,
          "Screenshots are skipped and the live view is hidden while you are viewing your email, personal documents, salary pages, profile, or settings in the portal.",
        ]
      : []),
    "Monitoring does not record what you type or your passwords.",
    `Only admins can see this information, and the portal logs when an admin opens ${settings.screenshotsEnabled ? "your activity, screenshots or live screen" : "your activity"}. Monitoring history is kept until an admin deletes it.`,
    "A monitoring indicator stays on the portal while you are monitored. You can review or withdraw this agreement from it at any time.",
  ];
}

export const MONITORING_PRIVATE_APPS = /(1password|keepass|bitwarden|lastpass|dashlane|nordpass|proton ?pass|enpass|roboform|keeper ?(password|security)|password manager)/i;
export const MONITORING_PRIVATE_WINDOWS = /(incognito|inprivate|private browsing|private window)/i;

function clean(value: string | null | undefined, max: number) {
  const text = (value ?? "").replace(/[\u0000-\u001f\u007f\u200b-\u200f\ufeff]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
  return text || null;
}

/** Reduces computer activity to an app name, a window title and a website host. */
export function cleanDesktopItem(item: { app: string; title?: string | null; website?: string | null }) {
  const app = clean(item.app, 80);
  if (!app) return null;
  let title = clean(item.title, 200);
  if (MONITORING_PRIVATE_APPS.test(app) || (title && (MONITORING_PRIVATE_WINDOWS.test(title) || MONITORING_PRIVATE_APPS.test(title)))) {
    return { app, title: title && MONITORING_PRIVATE_WINDOWS.test(title) ? "Private window" : null, website: null };
  }
  if (title) title = clean(title.replace(/\s[-—–]\s(Google Chrome|Microsoft\s?Edge|Mozilla Firefox|Brave|Opera|Opera GX)$/i, ""), 200);
  let website: string | null = null;
  const raw = clean(item.website, 400);
  if (raw && !/\s/.test(raw)) {
    const url = /^[a-z]+:\/\//i.test(raw) ? raw : `https://${raw}`;
    if (URL.canParse(url)) {
      const parsed = new URL(url);
      const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
      if (/^https?:$/.test(parsed.protocol) && /^[a-z0-9.-]+$/.test(host) && (host.includes(".") || host === "localhost")) website = host.slice(0, 120);
    }
  }
  // Addresses shown inside titles keep only the website name.
  if (title) title = clean(title.replace(/(https?:\/\/[^\s/?#]+)[/?#]\S*/gi, "$1"), 200);
  return { app, title, website };
}

export function desktopLabel(item: { app: string; title?: string | null; website?: string | null }) {
  const detail = item.title && item.title !== item.app ? item.title : null;
  return [item.app, item.website, detail].filter(Boolean).join(" · ");
}

export function describeDevice(agent: string) {
  const version = (pattern: RegExp) => pattern.exec(agent)?.[1] ?? "";
  const named = (name: string, v: string) => (v ? `${name} ${v}` : name);
  let browser = "Other browser";
  if (/Edg(e|A|iOS)?\//.test(agent)) browser = named("Edge", version(/Edg(?:e|A|iOS)?\/(\d+)/));
  else if (/OPR\/|Opera/.test(agent)) browser = named("Opera", version(/OPR\/(\d+)/));
  else if (/SamsungBrowser\//.test(agent)) browser = named("Samsung Internet", version(/SamsungBrowser\/(\d+)/));
  else if (/Firefox\/|FxiOS\//.test(agent)) browser = named("Firefox", version(/(?:Firefox|FxiOS)\/(\d+)/));
  else if (/Chrome\/|CriOS\//.test(agent)) browser = named("Chrome", version(/(?:Chrome|CriOS)\/(\d+)/));
  else if (/Safari\//.test(agent)) browser = named("Safari", version(/Version\/(\d+)/));

  let os = "Other";
  if (/Windows/.test(agent)) os = "Windows";
  else if (/Android/.test(agent)) os = "Android";
  else if (/iPhone|iPad|iPod/.test(agent)) os = "iOS";
  else if (/CrOS/.test(agent)) os = "ChromeOS";
  else if (/Mac OS X|Macintosh/.test(agent)) os = "macOS";
  else if (/Linux/.test(agent)) os = "Linux";

  const deviceType: "desktop" | "mobile" | "tablet" =
    /iPad|Tablet/.test(agent) || (/Android/.test(agent) && !/Mobile/.test(agent)) ? "tablet" : /Mobi|iPhone|iPod/.test(agent) ? "mobile" : "desktop";
  return { browser, os, deviceType };
}

export const LIVE_TIMEOUT_MS = 60_000;

export function monitoringPersonPath(id: string, date?: string) {
  return `/admin/staff/monitoring/${id}${date ? `?date=${date}` : ""}`;
}

export function secondsLabel(seconds: number) {
  if (seconds < 60) return `${Math.max(1, Math.round(seconds))}s`;
  return durationLabel(Math.round(seconds / 60));
}

export function durationLabel(minutes: number) {
  if (minutes < 60) return `${minutes}m`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}
