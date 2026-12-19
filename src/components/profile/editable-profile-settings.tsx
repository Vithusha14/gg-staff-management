"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  BadgeCheck,
  Bell,
  Check,
  Info,
  KeyRound,
  Loader2,
  LogOut,
  Monitor,
  Palette,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  User,
  UserCircle2,
  type LucideIcon,
} from "lucide-react";
import { ProfilePhotoUpload } from "@/components/profile/profile-photo-upload";
import {
  changePassword,
  saveProfileSettings,
  signOutOtherSessions,
} from "@/lib/profile/actions";
import {
  AVATAR_STYLES,
  LANGUAGES,
  NOTIFICATION_ITEMS,
  THEMES,
  TIMEZONES,
  type ProfileSettings,
} from "@/lib/profile/settings-config";

export type ProfileInfo = {
  email: string;
  username: string;
  roleLabel: string;
  employeeCode: string | null;
  department: string | null;
  accessLevel: string | null;
  status: string | null;
  lastSignIn: string | null;
  photoUrl?: string | null;
};

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const inputCls =
  "w-full rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors focus:border-sky-400 focus:outline-none focus:ring-1 focus:ring-sky-400 disabled:cursor-not-allowed disabled:opacity-60";
const primaryBtn =
  "inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-sky-600 disabled:opacity-60";
const ghostBtn =
  "inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[color-mix(in_srgb,var(--bg-surface)_80%,transparent)] px-3 py-1.5 text-sm font-medium text-[var(--text-primary)] transition-colors hover:border-sky-400/50 disabled:cursor-not-allowed disabled:opacity-40";
const panel =
  "rounded-xl border border-[var(--border)] bg-[var(--bg-card)] shadow-sm";

function initials(name: string) {
  return (
    name
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((n) => n[0]?.toUpperCase())
      .join("") || "?"
  );
}

function gradientOf(id: string) {
  return AVATAR_STYLES.find((a) => a.id === id)?.gradient ?? "from-indigo-500 to-violet-500";
}

function tzLabel(tz: string) {
  try {
    const offset = new Intl.DateTimeFormat("en", { timeZone: tz, timeZoneName: "shortOffset" })
      .formatToParts(new Date())
      .find((p) => p.type === "timeZoneName")?.value;
    return offset ? `${tz.replace(/_/g, " ")} (${offset})` : tz;
  } catch {
    return tz;
  }
}

function relativeTime(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diff / 60_000);
  if (min < 2) return "just now";
  if (min < 60) return `${min} min ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} hr ago`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `${day} day${day === 1 ? "" : "s"} ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function browserLabel(ua: string) {
  if (/Edg\//.test(ua)) return "Microsoft Edge";
  if (/OPR\//.test(ua)) return "Opera";
  if (/Firefox\//.test(ua)) return "Firefox";
  if (/Chrome\//.test(ua)) return "Chrome";
  if (/Safari\//.test(ua)) return "Safari";
  return "This browser";
}

type Notice = { kind: "success" | "error"; text: string } | null;

function NoticeBar({ notice }: { notice: Notice }) {
  if (!notice) return null;
  const ok = notice.kind === "success";
  return (
    <p
      role={ok ? "status" : "alert"}
      className={`flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm ${
        ok
          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
          : "border-rose-200 bg-rose-50 text-rose-800"
      }`}
    >
      {ok ? <Check className="mt-0.5 h-4 w-4 shrink-0" /> : <Info className="mt-0.5 h-4 w-4 shrink-0" />}
      <span>{notice.text}</span>
    </p>
  );
}

function Section({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon: LucideIcon;
  children: React.ReactNode;
}) {
  return (
    <section className={`${panel} p-5`}>
      <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
        <Icon className="h-4 w-4 text-sky-500" />
        {title}
      </h3>
      {children}
    </section>
  );
}

function Row({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2 border-b border-[var(--border)] py-3.5 first:pt-0 last:border-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <div className="min-w-0">
        <p className="text-sm font-medium text-[var(--text-primary)]">{label}</p>
        {hint ? <p className="mt-0.5 text-xs text-[var(--text-muted)]">{hint}</p> : null}
      </div>
      <div className="w-full sm:w-64 sm:shrink-0">{children}</div>
    </div>
  );
}

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
        checked ? "bg-sky-500" : "bg-[var(--border)]"
      }`}
    >
      <span
        className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
          checked ? "translate-x-5" : ""
        }`}
      />
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Main component                                                      */
/* ------------------------------------------------------------------ */

const SECTION_META: Record<string, string> = {
  personal: "personal information display name email mobile username role",
  avatar: "avatar style gradient colour color",
  password: "change password security",
  notifications: "notification preferences email push whatsapp digest sound",
  preferences: "preferences language theme time zone working hours status message",
  sessions: "active sessions sign out devices browser",
};

export function ProfileSettingsForm({
  initial,
  info,
  allowPasswordChange = true,
}: {
  initial: ProfileSettings;
  info: ProfileInfo;
  allowPasswordChange?: boolean;
}) {
  const router = useRouter();
  const [saved, setSaved] = useState<ProfileSettings>(initial);
  const [form, setForm] = useState<ProfileSettings>(initial);
  const [notice, setNotice] = useState<Notice>(null);
  const [saving, startSaving] = useTransition();

  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });
  const [pwNotice, setPwNotice] = useState<Notice>(null);
  const [pwPending, startPw] = useTransition();

  const [sessionNotice, setSessionNotice] = useState<Notice>(null);
  const [sessionPending, startSession] = useTransition();

  const [query, setQuery] = useState("");
  const [device, setDevice] = useState<{ browser: string; platform: string } | null>(null);
  const [lastLogin, setLastLogin] = useState<string | null>(null);

  useEffect(() => {
    setDevice({ browser: browserLabel(navigator.userAgent), platform: navigator.platform });
    if (info.lastSignIn) setLastLogin(relativeTime(info.lastSignIn));
  }, [info.lastSignIn]);

  // Keep form in sync after server refresh (e.g. cleared invalid mobile).
  useEffect(() => {
    setSaved(initial);
    setForm(initial);
  }, [initial]);

  const dirty = useMemo(() => JSON.stringify(form) !== JSON.stringify(saved), [form, saved]);

  const timezones = useMemo(() => {
    const list: string[] = [...TIMEZONES];
    if (form.preferences.timezone && !list.includes(form.preferences.timezone)) {
      list.unshift(form.preferences.timezone);
    }
    return list;
  }, [form.preferences.timezone]);

  const q = query.trim().toLowerCase();
  const show = (id: string) => {
    if (id === "password" && !allowPasswordChange) return false;
    return !q || `${id} ${SECTION_META[id]}`.includes(q);
  };
  const anyVisible = Object.keys(SECTION_META).some(show);

  const setPref = <K extends keyof ProfileSettings["preferences"]>(
    key: K,
    value: ProfileSettings["preferences"][K],
  ) => setForm((f) => ({ ...f, preferences: { ...f.preferences, [key]: value } }));

  function handleSave() {
    setNotice(null);
    startSaving(async () => {
      try {
        const res = await saveProfileSettings(form);
        setNotice({ kind: res.ok ? "success" : "error", text: res.message });
        if (res.ok) {
          setSaved(form);
          router.refresh();
        }
      } catch {
        setNotice({
          kind: "error",
          text: "Could not save. Stay on this page and try again.",
        });
      }
    });
  }

  function handleReset() {
    setForm(saved);
    setNotice(null);
  }

  function handlePassword() {
    setPwNotice(null);
    if (!pw.current || !pw.next || !pw.confirm) {
      setPwNotice({ kind: "error", text: "Fill in all three password fields." });
      return;
    }
    if (pw.next.length < 8) {
      setPwNotice({ kind: "error", text: "New password must be at least 8 characters." });
      return;
    }
    if (pw.next !== pw.confirm) {
      setPwNotice({ kind: "error", text: "New password and confirmation do not match." });
      return;
    }
    startPw(async () => {
      const res = await changePassword({ current: pw.current, next: pw.next });
      setPwNotice({ kind: res.ok ? "success" : "error", text: res.message });
      if (res.ok) setPw({ current: "", next: "", confirm: "" });
    });
  }

  function handleSignOutOthers() {
    setSessionNotice(null);
    startSession(async () => {
      const res = await signOutOtherSessions();
      setSessionNotice({ kind: res.ok ? "success" : "error", text: res.message });
    });
  }

  const heroLine = [info.employeeCode, info.roleLabel, info.department]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="space-y-5 text-[var(--text-primary)]">
      {/* Banner */}
      <div className={`${panel} bg-[var(--bg-card)] p-5 sm:p-6`}>
        <h1 className="flex items-center gap-2.5 text-xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-2xl">
          <Settings className="h-5 w-5 text-sky-500" />
          My Profile
        </h1>
        <p className="mt-1.5 max-w-2xl text-sm font-medium leading-relaxed text-[var(--text-primary)]">
          {allowPasswordChange
            ? "Manage your personal profile, password and notification preferences. For organisation-wide settings, contact the CEO/COO or Super Admin."
            : "Manage your personal profile and notification preferences. Login passwords are managed by Admin. For organisation-wide settings, contact the CEO/COO or Super Admin."}
        </p>
        <div className="mt-4 flex flex-wrap gap-2.5">
          {[
            { label: "Employee ID", value: info.employeeCode },
            { label: "Your role", value: info.roleLabel },
            { label: "Access level", value: info.accessLevel },
          ]
            .filter((c) => c.value)
            .map((c) => (
              <div
                key={c.label}
                className="rounded-lg border border-[var(--border)] bg-[color-mix(in_srgb,var(--bg-surface)_85%,transparent)] px-3.5 py-2"
              >
                <p className="text-sm font-semibold text-sky-700">{c.value}</p>
                <p className="text-[11px] text-[var(--text-muted)]">{c.label}</p>
              </div>
            ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
        {/* Left rail */}
        <aside className="space-y-3 lg:sticky lg:top-4 lg:self-start">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search settings…"
              aria-label="Search settings"
              className={`${inputCls} pl-9`}
            />
          </div>

          <div className={`${panel} p-3`}>
            <p className="px-1 pb-2 text-[11px] font-medium text-[var(--text-muted)]">My account</p>
            <div className="flex items-center justify-between rounded-lg border border-sky-200 bg-sky-50 px-3 py-2">
              <span className="flex items-center gap-2 text-sm font-medium text-sky-800">
                <UserCircle2 className="h-4 w-4" />
                My profile
              </span>
              <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700">
                You
              </span>
            </div>
          </div>

          <div className={`flex gap-2 ${panel} p-3 text-xs leading-relaxed text-[var(--text-muted)]`}>
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-500" />
            <p>
              Need a different setting changed? Reach out to the{" "}
              <span className="font-medium text-[var(--text-primary)]">CEO/COO</span> or{" "}
              <span className="font-medium text-[var(--text-primary)]">Super Admin</span>.
            </p>
          </div>
        </aside>

        {/* Main */}
        <div className={`min-w-0 ${panel} p-4 sm:p-5`}>
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-sky-500/15 text-sky-600">
                <User className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-[var(--text-primary)]">My profile</h2>
                <p className="mt-0.5 text-sm text-[var(--text-muted)]">
                  {allowPasswordChange
                    ? "Manage your personal details, avatar, password and notification preferences."
                    : "Manage your personal details, avatar and notification preferences. Request a password change below if needed."}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleReset}
              disabled={!dirty || saving}
              className={ghostBtn}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
          </div>

          <div className="mt-5 space-y-4">
            {/* Hero */}
            <div className="flex flex-wrap items-center gap-4 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] p-4 sm:p-5">
              <ProfilePhotoUpload name={form.displayName || "You"} initialUrl={info.photoUrl} large />
              <div className="min-w-0">
                <p className="truncate text-xl font-semibold text-[var(--text-primary)]">
                  {form.displayName || "Your name"}
                </p>
                {heroLine ? <p className="mt-0.5 text-sm font-medium text-[var(--text-secondary)]">{heroLine}</p> : null}
                <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-semibold">
                  {info.accessLevel ? (
                    <span className="rounded-md border border-sky-200 bg-sky-100 px-2 py-1 text-sky-900">
                      {info.accessLevel} Access
                    </span>
                  ) : null}
                  {info.status ? (
                    <span className="rounded-md border border-emerald-200 bg-emerald-100 px-2 py-1 capitalize text-emerald-900">
                      {info.status}
                    </span>
                  ) : null}
                  {lastLogin ? (
                    <span className="rounded-md border border-amber-300 bg-amber-100 px-2 py-1 text-amber-950">
                      Last login: {lastLogin}
                    </span>
                  ) : null}
                </div>
              </div>
            </div>

            {!anyVisible ? (
              <p className={`${panel} px-4 py-6 text-center text-sm text-[var(--text-muted)]`}>
                No settings match “{query}”.
              </p>
            ) : null}

            {/* Personal information */}
            {show("personal") && (
              <Section title="Personal information" icon={BadgeCheck}>
                <Row label="Display name" hint="How your name appears across the portal">
                  <input
                    className={inputCls}
                    value={form.displayName}
                    maxLength={80}
                    onChange={(e) => setForm({ ...form, displayName: e.target.value })}
                  />
                </Row>
                <Row label="Email address" hint={allowPasswordChange ? "Used for notifications and password resets" : "Used for notifications"}>
                  <input className={inputCls} value={info.email} disabled readOnly />
                </Row>
                <Row label="Mobile number" hint="Optional. Examples: 0771234567 or +94 77 123 4567">
                  <input
                    className={inputCls}
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="+94 77 123 4567"
                    value={form.mobile}
                    onChange={(e) => {
                      setForm({ ...form, mobile: e.target.value });
                      if (notice?.kind === "error" && /mobile/i.test(notice.text)) {
                        setNotice(null);
                      }
                    }}
                  />
                  {notice?.kind === "error" && /mobile/i.test(notice.text) ? (
                    <p role="alert" className="mt-1.5 text-xs font-medium text-rose-600">
                      {notice.text}
                    </p>
                  ) : null}
                </Row>
                <Row label="Username" hint="Your login username, managed by admin">
                  <input className={inputCls} value={info.username} disabled readOnly />
                </Row>
                <Row label="Role" hint="Your role, managed by admin">
                  <input className={inputCls} value={info.roleLabel} disabled readOnly />
                </Row>
              </Section>
            )}

            {/* Avatar */}
            {show("avatar") && (
              <Section title="Avatar style" icon={Palette}>
                <p className="mb-3 text-sm text-[var(--text-muted)]">
                  Choose a gradient that represents you across the portal.
                </p>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
                  {AVATAR_STYLES.map((a) => {
                    const active = form.avatarStyle === a.id;
                    return (
                      <button
                        key={a.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setForm({ ...form, avatarStyle: a.id })}
                        className={`flex flex-col items-center gap-1.5 rounded-lg border px-2 py-3 transition-colors ${
                          active
                            ? "border-sky-400 bg-sky-50"
                            : "border-[var(--border)] bg-[color-mix(in_srgb,var(--bg-elevated)_80%,transparent)] hover:border-sky-300"
                        }`}
                      >
                        <span
                          className={`grid h-10 w-10 place-items-center rounded-full bg-gradient-to-br text-xs font-bold text-white ${a.gradient}`}
                        >
                          {initials(form.displayName)}
                        </span>
                        <span className="text-xs font-medium text-[var(--text-primary)]">{a.label}</span>
                      </button>
                    );
                  })}
                </div>
              </Section>
            )}

            {/* Password */}
            {allowPasswordChange && show("password") && (
              <Section title="Change password" icon={KeyRound}>
                <div className="grid gap-3 sm:grid-cols-3">
                  {(
                    [
                      ["current", "Current password", "Enter current password", "current-password"],
                      ["next", "New password", "Min 8 characters", "new-password"],
                      ["confirm", "Confirm new", "Repeat new password", "new-password"],
                    ] as const
                  ).map(([key, label, placeholder, auto]) => (
                    <label key={key} className="block">
                      <span className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]">
                        {label}
                      </span>
                      <input
                        type="password"
                        autoComplete={auto}
                        className={inputCls}
                        placeholder={placeholder}
                        value={pw[key]}
                        onChange={(e) => setPw({ ...pw, [key]: e.target.value })}
                      />
                    </label>
                  ))}
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <NoticeBar notice={pwNotice} />
                  </div>
                  <button
                    type="button"
                    onClick={handlePassword}
                    disabled={pwPending}
                    className={primaryBtn}
                  >
                    {pwPending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <ShieldCheck className="h-4 w-4" />
                    )}
                    Update password
                  </button>
                </div>
              </Section>
            )}

            {/* Notifications */}
            {show("notifications") && (
              <Section title="Notification preferences" icon={Bell}>
                {NOTIFICATION_ITEMS.map((item) => (
                  <div
                    key={item.key}
                    className="flex items-center justify-between gap-4 border-b border-[var(--border)] py-3.5 first:pt-0 last:border-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[var(--text-primary)]">{item.label}</p>
                      <p className="mt-0.5 text-xs text-[var(--text-muted)]">{item.hint}</p>
                    </div>
                    <Toggle
                      label={item.label}
                      checked={form.notifications[item.key]}
                      onChange={(v) =>
                        setForm({
                          ...form,
                          notifications: { ...form.notifications, [item.key]: v },
                        })
                      }
                    />
                  </div>
                ))}
              </Section>
            )}

            {/* Preferences */}
            {show("preferences") && (
              <Section title="Preferences" icon={SlidersHorizontal}>
                <Row label="Language" hint="Display language">
                  <select
                    className={inputCls}
                    value={form.preferences.language}
                    onChange={(e) => setPref("language", e.target.value)}
                  >
                    {LANGUAGES.map((l) => (
                      <option key={l.value} value={l.value}>
                        {l.label}
                      </option>
                    ))}
                  </select>
                </Row>
                <Row label="Theme" hint="Light or dark mode">
                  <select
                    className={inputCls}
                    value={form.preferences.theme}
                    onChange={(e) => setPref("theme", e.target.value)}
                  >
                    {THEMES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </Row>
                <Row label="Time zone" hint="Used for schedules and reports">
                  <select
                    className={inputCls}
                    value={form.preferences.timezone}
                    onChange={(e) => setPref("timezone", e.target.value)}
                  >
                    {timezones.map((tz) => (
                      <option key={tz} value={tz}>
                        {tzLabel(tz)}
                      </option>
                    ))}
                  </select>
                </Row>
                <Row label="Working hours" hint="Your standard working window">
                  <div className="flex items-center gap-2">
                    <input
                      type="time"
                      aria-label="Work start"
                      className={inputCls}
                      value={form.preferences.workStart}
                      onChange={(e) => setPref("workStart", e.target.value)}
                    />
                    <span className="text-xs text-[var(--text-muted)]">to</span>
                    <input
                      type="time"
                      aria-label="Work end"
                      className={inputCls}
                      value={form.preferences.workEnd}
                      onChange={(e) => setPref("workEnd", e.target.value)}
                    />
                  </div>
                </Row>
                <Row label="Status message" hint="Short status shown to teammates">
                  <input
                    className={inputCls}
                    maxLength={80}
                    placeholder="e.g. Available · In a meeting"
                    value={form.preferences.statusMessage}
                    onChange={(e) => setPref("statusMessage", e.target.value)}
                  />
                </Row>
              </Section>
            )}

            {/* Sessions */}
            {show("sessions") && (
              <Section title="Active sessions" icon={Monitor}>
                <div className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[color-mix(in_srgb,var(--bg-elevated)_75%,transparent)] px-4 py-3">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 text-sm font-medium text-[var(--text-primary)]">
                      <Monitor className="h-4 w-4 text-[var(--text-muted)]" />
                      {device ? device.browser : "This browser"} · Active now
                    </p>
                    {device?.platform ? (
                      <p className="mt-0.5 truncate text-xs text-[var(--text-muted)]">{device.platform}</p>
                    ) : null}
                  </div>
                  <span className="rounded-md bg-emerald-500/15 px-2 py-1 text-[11px] font-semibold text-emerald-700">
                    Current
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleSignOutOthers}
                  disabled={sessionPending}
                  className={`${ghostBtn} mt-3 w-full justify-center`}
                >
                  {sessionPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <LogOut className="h-4 w-4" />
                  )}
                  Sign out of all other sessions
                </button>
                {sessionNotice ? (
                  <div className="mt-3">
                    <NoticeBar notice={sessionNotice} />
                  </div>
                ) : null}
              </Section>
            )}
          </div>

          {/* Save bar */}
          <div className="sticky bottom-3 z-10 mt-5 space-y-2">
            {notice ? <NoticeBar notice={notice} /> : null}
            {dirty || saving ? (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-sky-200 bg-[color-mix(in_srgb,var(--bg-surface)_92%,transparent)] px-4 py-3 shadow-lg backdrop-blur">
                <p className="text-sm text-[var(--text-primary)]">You have unsaved changes.</p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleReset}
                    disabled={saving}
                    className={ghostBtn}
                  >
                    Discard
                  </button>
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={saving}
                    className={primaryBtn}
                  >
                    {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                    Save changes
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}