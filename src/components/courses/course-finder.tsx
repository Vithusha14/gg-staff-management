"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  BookOpen,
  Building2,
  CalendarDays,
  Check,
  ChevronRight,
  ExternalLink,
  FileText,
  Handshake,
  Heart,
  Search,
  UserPlus,
  X,
} from "lucide-react";
import {
  assignProgrammesToLeadAction,
  expressProgrammeInterestAction,
  ensureUniversityLogosAction,
  listProgrammeShortlistAction,
  saveProgrammeQuotationAction,
  searchLeadsForAssignAction,
  toggleProgrammeShortlistAction,
  toggleUniversityFavouriteAction,
  trackProgrammeDetailViewAction,
} from "@/app/course-finder-actions";
import { markAppNavigation } from "@/components/navigation/history-back";
import { CountryFlag } from "@/components/courses/country-flag";
import { universityInterestId } from "@/lib/student/interest-ids";
import {
  formatTuition,
  officialHref,
  summarizeIntakes,
  universityFaviconUrl,
  universityInitials,
} from "@/lib/courses/format";
import {
  programmePassesFilters,
  universityMatchesQuery,
} from "@/lib/courses/finder-match";
import type { Programme, StudyLevel } from "@/lib/courses/types";

type LevelTab = "all" | StudyLevel | "universities" | "shortlist";

function parseLevelTab(raw: string | null): LevelTab {
  if (
    raw === "all" ||
    raw === "universities" ||
    raw === "shortlist" ||
    raw === "Undergraduate" ||
    raw === "Postgraduate" ||
    raw === "Diploma" ||
    raw === "Other"
  ) {
    return raw;
  }
  return "all";
}

const PAGE_SIZE = 20;
const UNI_AVATAR = [
  "bg-sky-600",
  "bg-indigo-600",
  "bg-emerald-600",
  "bg-amber-600",
  "bg-rose-600",
  "bg-teal-600",
  "bg-violet-600",
  "bg-cyan-700",
];

function avatarTone(name: string) {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) hash = (hash + name.charCodeAt(i) * (i + 1)) % UNI_AVATAR.length;
  return UNI_AVATAR[hash];
}

function LogoPlate({
  name,
  logoUrl,
  website,
}: {
  name: string;
  logoUrl: string | null;
  website?: string | null;
}) {
  const favicon = universityFaviconUrl(website);
  const sources = [logoUrl, favicon].filter((value): value is string => Boolean(value));
  const [sourceIndex, setSourceIndex] = useState(0);
  const src = sources[sourceIndex] ?? null;
  useEffect(() => {
    setSourceIndex(0);
  }, [logoUrl, website]);
  return (
    <span
      className="relative z-10 flex h-[4.75rem] w-36 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 p-2 shadow-[0_10px_24px_rgba(15,23,42,0.16)]"
      style={{ backgroundColor: "#ffffff" }}
    >
      {src ? (
        <img
          src={src}
          alt={`${name} logo`}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className="h-full max-h-full min-h-0 w-full max-w-full min-w-0 object-contain"
          onError={() => setSourceIndex((index) => index + 1)}
        />
      ) : (
        <span className="text-base font-black tracking-tight" style={{ color: "#0f172a" }}>
          {universityInitials(name)}
        </span>
      )}
    </span>
  );
}

function CampusPhoto({ src }: { src: string | null }) {
  const [broken, setBroken] = useState(false);
  if (!src || broken) {
    return <div className="h-full w-full bg-gradient-to-br from-slate-300 via-slate-400 to-slate-600" />;
  }
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      className="h-full w-full object-cover"
      onError={() => setBroken(true)}
    />
  );
}

function partnerPlace(city: string, country: string) {
  const short = country === "United Kingdom" ? "UK" : country === "United States" ? "USA" : country;
  return [city, short].filter(Boolean).join(", ");
}

function programmeOfficialLinks(programme: Programme) {
  const programmeHref = officialHref(programme.website);
  const universityHref = officialHref(programme.university_website || programme.website);
  return {
    programmeHref,
    universityHref,
    same: Boolean(programmeHref && universityHref && programmeHref === universityHref),
  };
}

function UniversityMark({
  name,
  logoUrl,
  website,
  box = "h-9 w-16",
}: {
  name: string;
  logoUrl?: string | null;
  website?: string | null;
  box?: string;
}) {
  const favicon = universityFaviconUrl(website);
  const sources = [logoUrl, favicon].filter((value): value is string => Boolean(value));
  const [sourceIndex, setSourceIndex] = useState(0);
  const src = sources[sourceIndex] ?? null;
  useEffect(() => {
    setSourceIndex(0);
  }, [logoUrl, website]);
  if (!src) {
    return (
      <span
        className={`inline-flex size-9 shrink-0 items-center justify-center rounded-xl text-[11px] font-black tracking-tight text-white ${avatarTone(name)}`}
      >
        {universityInitials(name)}
      </span>
    );
  }
  return (
    <span
      className={`inline-flex ${box} shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 p-1`}
      style={{ backgroundColor: "#ffffff" }}
    >
      <img
        src={src}
        alt={`${name} logo`}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        className="max-h-full max-w-full object-contain"
        onError={() => setSourceIndex((index) => index + 1)}
      />
    </span>
  );
}

type Props = {
  programmes: Programme[];
  basePath: string;
  preparedByName: string;
  initialShortlistIds?: string[];
  mode?: "staff" | "student";
};

export function CourseFinder({
  programmes,
  basePath,
  preparedByName,
  initialShortlistIds = [],
  mode = "staff",
}: Props) {
  const isStudent = mode === "student";
  const router = useRouter();
  const searchParams = useSearchParams();
  const navDepthRef = useRef({ uni: 0, detail: 0 });
  const [pending, start] = useTransition();
  const [query, setQuery] = useState(searchParams.get("q") ?? "");
  const [countries, setCountries] = useState<string[]>(() => {
    const raw = searchParams.get("c");
    return raw ? raw.split("|").filter(Boolean) : [];
  });
  const [universities, setUniversities] = useState<string[]>(() => {
    const uni = searchParams.get("uni");
    return uni ? [uni] : [];
  });
  const [levels, setLevels] = useState<StudyLevel[]>([]);
  const [levelTab, setLevelTab] = useState<LevelTab>(() =>
    parseLevelTab(searchParams.get("tab")),
  );
  const [page, setPage] = useState(() => {
    const n = Number(searchParams.get("page") || "1");
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 1;
  });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [shortlist, setShortlist] = useState<Set<string>>(
    () => new Set(initialShortlistIds),
  );
  const [resolvedLogos, setResolvedLogos] = useState<Record<string, string>>({});
  const [resolvedCovers, setResolvedCovers] = useState<Record<string, string>>({});
  const logoLookupStopped = useRef(false);
  const [expressed, setExpressed] = useState<Set<string>>(() => new Set());
  const [detail, setDetail] = useState<Programme | null>(() => {
    const id = searchParams.get("detail");
    return id ? programmes.find((p) => p.id === id) ?? null : null;
  });
  const trackedViewsRef = useRef<Set<string>>(new Set());
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [assignOpen, setAssignOpen] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [showShortlistPanel, setShowShortlistPanel] = useState(
    () => searchParams.get("tab") === "shortlist",
  );
  const [studentName, setStudentName] = useState("");
  const [message, setMessage] = useState("Hi, here are the options we discussed...");
  const [leadQuery, setLeadQuery] = useState("");
  const [leadHits, setLeadHits] = useState<
    Array<{
      id: string;
      student_name: string;
      student_email: string | null;
      student_phone: string | null;
    }>
  >([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function writeFinderParams(
    patch: {
      tab?: LevelTab;
      uni?: string | null;
      q?: string;
      page?: number;
      c?: string[];
      detail?: string | null;
    },
    modeNav: "push" | "replace",
  ) {
    const params = new URLSearchParams(searchParams.toString());
    const nextTab = patch.tab ?? levelTab;
    const nextUni =
      patch.uni !== undefined
        ? patch.uni
        : universities[0] ?? null;
    const nextQ = patch.q !== undefined ? patch.q : query;
    const nextPage = patch.page ?? page;
    const nextCountries = patch.c ?? countries;
    const nextDetail =
      patch.detail !== undefined ? patch.detail : detail?.id ?? null;

    if (nextTab && nextTab !== "all") params.set("tab", nextTab);
    else params.delete("tab");

    if (nextUni) params.set("uni", nextUni);
    else params.delete("uni");

    const trimmedQ = nextQ.trim();
    if (trimmedQ) params.set("q", trimmedQ);
    else params.delete("q");

    if (nextPage > 1) params.set("page", String(nextPage));
    else params.delete("page");

    if (nextCountries.length) params.set("c", nextCountries.join("|"));
    else params.delete("c");

    if (nextDetail) params.set("detail", nextDetail);
    else params.delete("detail");

    const qs = params.toString();
    const url = qs ? `${basePath}?${qs}` : basePath;
    if (modeNav === "push") {
      markAppNavigation();
      router.push(url, { scroll: false });
    } else {
      router.replace(url, { scroll: false });
    }
  }

  // Browser Back restores finder state from the URL.
  useEffect(() => {
    const nextTab = parseLevelTab(searchParams.get("tab"));
    const nextUni = searchParams.get("uni");
    const nextQ = searchParams.get("q") ?? "";
    const nextPageRaw = Number(searchParams.get("page") || "1");
    const nextPage =
      Number.isFinite(nextPageRaw) && nextPageRaw > 0
        ? Math.floor(nextPageRaw)
        : 1;
    const nextCountries = (searchParams.get("c") || "")
      .split("|")
      .filter(Boolean);
    const nextDetailId = searchParams.get("detail");

    setLevelTab(nextTab);
    setUniversities(nextUni ? [nextUni] : []);
    setQuery(nextQ);
    setPage(nextPage);
    setCountries(nextCountries);
    setShowShortlistPanel(nextTab === "shortlist");
    setDetail(
      nextDetailId
        ? programmes.find((p) => p.id === nextDetailId) ?? null
        : null,
    );
  }, [searchParams, programmes]);

  useEffect(() => {
    start(async () => {
      const res = await listProgrammeShortlistAction();
      if (res.ok) {
        setShortlist(new Set(res.favouriteIds));
        setExpressed(new Set(res.expressedIds));
      }
    });
  }, []);

  const universityDirectory = useMemo(() => {
    const byUni = new Map<
      string,
      {
        name: string;
        country: string;
        city: string;
        count: number;
        intakes: Set<string>;
        website: string;
        ranking: string;
        logoUrl: string | null;
        logoKnown: boolean;
        coverUrl: string | null;
        coverKnown: boolean;
      }
    >();
    for (const p of programmes) {
      const key = p.university;
      const existing = byUni.get(key);
      if (!existing) {
        byUni.set(key, {
          name: p.university,
          country: p.country,
          city: p.city,
          count: 1,
          intakes: new Set(p.intake ? [p.intake] : []),
          website: p.university_website || p.website,
          ranking: p.ranking,
          logoUrl: p.logo_url?.startsWith("https://") ? p.logo_url : null,
          logoKnown: p.logo_url != null,
          coverUrl: p.cover_url?.startsWith("https://") ? p.cover_url : null,
          coverKnown: p.cover_url != null,
        });
      } else {
        existing.count += 1;
        if (p.intake) existing.intakes.add(p.intake);
        if (!existing.website && (p.university_website || p.website)) {
          existing.website = p.university_website || p.website;
        }
        if (!existing.ranking && p.ranking) existing.ranking = p.ranking;
        if (!existing.logoUrl && p.logo_url?.startsWith("https://")) existing.logoUrl = p.logo_url;
        if (p.logo_url != null) existing.logoKnown = true;
        if (!existing.coverUrl && p.cover_url?.startsWith("https://")) existing.coverUrl = p.cover_url;
        if (p.cover_url != null) existing.coverKnown = true;
      }
    }
    return [...byUni.values()].map((u) => ({
      ...u,
      intakeLabel: summarizeIntakes(u.intakes),
    }));
  }, [programmes]);

  function logoFor(name: string, stored: string | null) {
    const resolved = resolvedLogos[name.trim().toLowerCase()];
    if (resolved !== undefined) return resolved || null;
    return stored;
  }

  function coverFor(name: string, stored: string | null) {
    const resolved = resolvedCovers[name.trim().toLowerCase()];
    if (resolved !== undefined) return resolved || null;
    return stored;
  }

  useEffect(() => {
    if (logoLookupStopped.current) return;
    const pendingLogos = universityDirectory
      .filter((uni) => {
        const key = uni.name.trim().toLowerCase();
        const logoPending = !uni.logoUrl && !(key in resolvedLogos);
        const coverPending = !uni.coverUrl && !(key in resolvedCovers);
        const campusRetry =
          uni.logoKnown &&
          !uni.logoUrl &&
          Boolean(uni.city) &&
          uni.name.toLowerCase().endsWith(uni.city.toLowerCase()) &&
          !(key in resolvedLogos);
        return logoPending || coverPending || campusRetry;
      })
      .sort((a, b) => {
        const aFocus = universities.includes(a.name) ? 1 : 0;
        const bFocus = universities.includes(b.name) ? 1 : 0;
        if (aFocus !== bFocus) return bFocus - aFocus;
        return b.count - a.count;
      });
    if (!pendingLogos.length) return;
    let cancelled = false;
    const batch = pendingLogos.slice(0, 4).map((uni) => ({
      name: uni.name,
      country: uni.country,
      city: uni.city,
      website: uni.website,
    }));
    ensureUniversityLogosAction(batch).then((result) => {
      if (cancelled) return;
      if (!result.ok) {
        logoLookupStopped.current = true;
        return;
      }
      setResolvedLogos((current) => ({ ...current, ...result.logos }));
      setResolvedCovers((current) => ({ ...current, ...result.covers }));
    });
    return () => {
      cancelled = true;
    };
  }, [universityDirectory, resolvedLogos, resolvedCovers, universities, query]);

  const facets = useMemo(() => {
    const countryMap = new Map<string, number>();
    const uniMap = new Map<string, number>();
    const levelMap = new Map<StudyLevel, number>();
    const uniCountByCountry = new Map<string, number>();
    for (const p of programmes) {
      countryMap.set(p.country, (countryMap.get(p.country) ?? 0) + 1);
      uniMap.set(p.university, (uniMap.get(p.university) ?? 0) + 1);
      levelMap.set(p.study_level, (levelMap.get(p.study_level) ?? 0) + 1);
    }
    for (const u of universityDirectory) {
      uniCountByCountry.set(
        u.country,
        (uniCountByCountry.get(u.country) ?? 0) + 1,
      );
    }
    return {
      countries: [...countryMap.entries()].sort((a, b) => b[1] - a[1]),
      universities: [...uniMap.entries()].sort((a, b) => a[0].localeCompare(b[0])),
      levels: [...levelMap.entries()],
      uniCountries: [...uniCountByCountry.entries()].sort((a, b) => b[1] - a[1]),
      partners: universityDirectory
        .slice()
        .sort((a, b) => b.count - a.count)
        .slice(0, 12),
    };
  }, [programmes, universityDirectory]);

  const universitiesByCountry = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filteredUnis = universityDirectory.filter((u) => {
      if (countries.length && !countries.includes(u.country)) return false;
      return universityMatchesQuery(u, query);
    });
    const groups = new Map<string, typeof filteredUnis>();
    for (const u of filteredUnis) {
      const list = groups.get(u.country) ?? [];
      list.push(u);
      groups.set(u.country, list);
    }
    return [...groups.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([country, unis]) => ({
        country,
        unis: unis.sort((a, b) => a.name.localeCompare(b.name)),
      }));
  }, [universityDirectory, countries, query]);

  function openUniversityPrograms(universityName: string) {
    setUniversities([universityName]);
    setCountries([]);
    setLevels([]);
    setLevelTab("all");
    setPage(1);
    setQuery("");
    setNotice(`Showing programmes for ${universityName}`);
    navDepthRef.current.uni += 1;
    writeFinderParams(
      {
        tab: "all",
        uni: universityName,
        q: "",
        page: 1,
        c: [],
        detail: null,
      },
      "push",
    );
  }

  function backToUniversities() {
    setUniversities([]);
    setLevelTab("universities");
    setPage(1);
    setNotice(null);
    if (navDepthRef.current.uni > 0) {
      navDepthRef.current.uni -= 1;
      router.back();
      return;
    }
    writeFinderParams(
      { tab: "universities", uni: null, page: 1, detail: null },
      "replace",
    );
  }

  function openProgrammeDetail(programme: Programme) {
    setDetail(programme);
    navDepthRef.current.detail += 1;
    writeFinderParams({ detail: programme.id }, "push");
    if (isStudent && !trackedViewsRef.current.has(programme.id)) {
      trackedViewsRef.current.add(programme.id);
      void trackProgrammeDetailViewAction({
        id: programme.id,
        university: programme.university,
        program: programme.program,
        country: programme.country,
      });
    }
  }

  function closeProgrammeDetail() {
    setDetail(null);
    if (navDepthRef.current.detail > 0) {
      navDepthRef.current.detail -= 1;
      router.back();
      return;
    }
    writeFinderParams({ detail: null }, "replace");
  }

  const filtered = useMemo(() => {
    return programmes.filter((p) =>
      programmePassesFilters(p, {
        query,
        countries,
        universities,
        levels,
        levelTab,
        shortlistIds: shortlist,
      }),
    );
  }, [programmes, query, countries, universities, levels, levelTab, shortlist]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageSafe = Math.min(page, totalPages);
  const slice = filtered.slice((pageSafe - 1) * PAGE_SIZE, pageSafe * PAGE_SIZE);
  const selectedProgrammes = programmes.filter((p) => selected.has(p.id));
  const shortlistedProgrammes = programmes.filter((p) => shortlist.has(p.id));

  function toggleSet(set: Set<string>, id: string) {
    const next = new Set(set);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  }

  function toggleFilter(list: string[], value: string, setter: (v: string[]) => void) {
    setter(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
    setPage(1);
  }

  function clearFilters() {
    setCountries([]);
    setUniversities([]);
    setLevels([]);
    setQuery("");
    setLevelTab("all");
    setPage(1);
    writeFinderParams(
      { tab: "all", uni: null, q: "", page: 1, c: [], detail: null },
      "replace",
    );
  }

  function onToggleShortlist(p: Programme) {
    setError(null);
    setNotice(null);
    // Optimistic UI
    setShortlist((prev) => toggleSet(prev, p.id));
    start(async () => {
      const res = await toggleProgrammeShortlistAction(p);
      if (!res.ok) {
        setShortlist((prev) => toggleSet(prev, p.id));
        setError(res.message);
        return;
      }
      setNotice(res.message);
    });
  }

  function onToggleUniversityFavourite(uni: {
    name: string;
    country: string;
    city: string;
  }) {
    if (!isStudent) return;
    setError(null);
    setNotice(null);
    const id = universityInterestId(uni.name);
    setShortlist((prev) => toggleSet(prev, id));
    start(async () => {
      const res = await toggleUniversityFavouriteAction({
        university: uni.name,
        country: uni.country,
        city: uni.city,
      });
      if (!res.ok) {
        setShortlist((prev) => toggleSet(prev, id));
        setError(res.message);
        return;
      }
      setNotice(res.message);
    });
  }

  function onExpressInterest(p: Programme) {
    setError(null);
    setNotice(null);
    start(async () => {
      const res = await expressProgrammeInterestAction({
        id: p.id,
        university: p.university,
        program: p.program,
        study_level: p.study_level,
        country: p.country,
        city: p.city,
        scope: "course",
      });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setExpressed((prev) => new Set(prev).add(p.id));
      setNotice(res.message);
    });
  }

  function openQuote(forProgrammes?: Programme[]) {
    const list = forProgrammes ?? selectedProgrammes;
    if (!list.length) {
      setError("Select at least one programme with Compare / quote.");
      return;
    }
    setSelected(new Set(list.map((p) => p.id)));
    setError(null);
    setQuoteOpen(true);
  }

  function saveAndOpenQuote() {
    setError(null);
    setNotice(null);
    start(async () => {
      const items = selectedProgrammes.map((p) => ({
        programme_id: p.id,
        university: p.university,
        city: p.city,
        country: p.country,
        program: p.program,
        study_level: p.study_level,
        duration: p.duration,
        tuition_label: formatTuition(p.tuition_amount, p.currency),
        intake: p.intake,
        ielts: p.ielts ? `IELTS ${p.ielts}` : "-",
        entry_requirements: p.entry_requirements || "-",
      }));
      const res = await saveProgrammeQuotationAction({
        studentName,
        message,
        items,
      });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setQuoteOpen(false);
      setNotice(`Quotation saved for ${studentName}.`);
      window.open(`${basePath}/quote?id=${res.id}`, "_blank", "noopener,noreferrer");
    });
  }

  function searchLeads(value: string) {
    setLeadQuery(value);
    if (value.trim().length < 2) {
      setLeadHits([]);
      return;
    }
    start(async () => {
      const res = await searchLeadsForAssignAction(value);
      if (res.ok) setLeadHits(res.rows);
    });
  }

  function assignToLead(leadId: string) {
    const list = detail ? [detail] : selectedProgrammes;
    if (!list.length) return;
    start(async () => {
      const res = await assignProgrammesToLeadAction({
        leadId,
        programmes: list.map((p) => ({
          university: p.university,
          program: p.program,
          study_level: p.study_level,
        })),
      });
      if (res.ok) {
        setAssignOpen(false);
        setNotice(res.message);
      } else setError(res.message);
    });
  }

  return (
    <div className="space-y-5 pb-24">
      <header className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-sky-700 dark:text-sky-400">
              Student services
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              Course & Program Finder
            </h1>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Search every programme GG can place a student in.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isStudent ? (
              <Link
                href="/student/interests"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:border-rose-500/40"
              >
                <Heart className="size-3.5 text-rose-500" />
                My Interests
                <span className="rounded-md bg-sky-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {shortlist.size}
                </span>
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setShowShortlistPanel(true);
                  setLevelTab("shortlist");
                  setPage(1);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:border-rose-500/40"
              >
                <Heart className="size-3.5 text-rose-500" />
                My Shortlist
                <span className="rounded-md bg-sky-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {shortlist.size}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (selected.size < 1) {
                  setError(
                    isStudent
                      ? "Select programmes with Compare first."
                      : "Select programmes with Compare / quote first.",
                  );
                  return;
                }
                setCompareOpen(true);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:border-sky-500/40"
            >
              Compare
              <span className="rounded-md bg-[var(--bg-card)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--text-secondary)]">
                {selected.size}
              </span>
            </button>
            {!isStudent ? (
              <button
                type="button"
                onClick={() => openQuote()}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 text-xs font-bold text-white hover:bg-sky-500"
              >
                Quotation ({selected.size})
              </button>
            ) : null}
          </div>
        </div>
        <p className="border-t border-[var(--border)] px-5 py-2.5 text-xs italic text-[var(--text-muted)] sm:px-6">
          “Find the right programme, for a brighter future.” - Global Guidance
        </p>
      </header>

      {notice ? (
        <p
          role="status"
          className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300"
        >
          {notice}
        </p>
      ) : null}
      {error ? (
        <p
          role="alert"
          className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-600"
        >
          {error}
        </p>
      ) : null}

      {showShortlistPanel ? (
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              {isStudent ? "My Interests" : "Shortlisted courses"} (
              {shortlistedProgrammes.length})
            </h2>
            <div className="flex items-center gap-3">
              {isStudent ? (
                <Link
                  href="/student/interests"
                  className="text-xs font-semibold text-sky-700 dark:text-sky-300"
                >
                  Manage all →
                </Link>
              ) : null}
              <button
                type="button"
                className="text-xs text-[var(--text-muted)]"
                onClick={() => setShowShortlistPanel(false)}
              >
                Hide
              </button>
            </div>
          </div>
          {!shortlistedProgrammes.length ? (
            <p className="text-sm text-[var(--text-muted)]">
              {isStudent
                ? "Tap the heart to like a programme. Use Express Interest when you are seriously considering it."
                : "Tap the heart on a programme card to shortlist it. Favourites save to the database."}
            </p>
          ) : (
            <ul className="grid gap-2 sm:grid-cols-2">
              {shortlistedProgrammes.map((p) => (
                <li
                  key={p.id}
                  className="flex items-start justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                      {p.program}
                    </p>
                    <p className="truncate text-[11px] text-[var(--text-muted)]">
                      {p.university} - {p.study_level}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onToggleShortlist(p)}
                    className="shrink-0 rounded-lg p-1.5 text-rose-500 hover:bg-rose-500/10"
                    aria-label="Remove from shortlist"
                  >
                    <Heart className="size-4 fill-current" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      {levelTab !== "universities" ? (
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-sm">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
                <Handshake className="size-3.5 text-emerald-600" aria-hidden />
                GG Direct Partner Universities
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Tap a university to open its related programmes.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setLevelTab("universities");
                setPage(1);
                setUniversities([]);
                setCountries([]);
                setQuery("");
                writeFinderParams(
                  {
                    tab: "universities",
                    uni: null,
                    page: 1,
                    q: "",
                    c: [],
                    detail: null,
                  },
                  "replace",
                );
              }}
              className="text-xs font-semibold text-sky-700 hover:text-sky-600 dark:text-sky-400 dark:hover:text-sky-300"
            >
              View all partner universities →
            </button>
          </div>
          <div className="flex gap-4 overflow-x-auto pb-2">
            {facets.partners.map((u) => {
              const place = partnerPlace(u.city, u.country);
              const intakes = u.intakeLabel === "-" ? "-" : u.intakeLabel.split(" - ").join(" · ");
              return (
                <button
                  key={u.name}
                  type="button"
                  onClick={() => openUniversityPrograms(u.name)}
                  className="flex w-72 shrink-0 flex-col rounded-2xl border border-slate-200 bg-white text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
                >
                  <div className="relative h-36 overflow-hidden rounded-t-2xl">
                    <CampusPhoto src={coverFor(u.name, u.coverUrl)} />
                    <span className="absolute left-3 top-3 z-10 rounded-full bg-emerald-500 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-white shadow-sm">
                      Direct Partner
                    </span>
                  </div>
                  <div className="flex flex-1 flex-col px-4 pb-4">
                    <div className="relative z-10 -mt-10">
                      <LogoPlate name={u.name} logoUrl={logoFor(u.name, u.logoUrl)} website={u.website} />
                    </div>
                    <p className="mt-3 line-clamp-2 min-h-12 text-base font-bold leading-6 text-slate-950">
                      {u.name}
                    </p>
                    <div className="mt-1 flex items-center justify-between gap-2 text-sm text-slate-500">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <CountryFlag country={u.country} />
                        <span className="truncate">{place}</span>
                      </span>
                      <ChevronRight className="size-4 shrink-0" aria-hidden />
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3">
                      <div>
                        <p className="text-sm font-bold text-slate-950">{u.count}</p>
                        <p className="text-xs text-slate-500">Programmes</p>
                      </div>
                      <div>
                        <p className="truncate text-sm font-bold text-slate-950">{intakes}</p>
                        <p className="text-xs text-slate-500">Intakes</p>
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ["all", "All Programmes"],
                [
                  "Undergraduate",
                  `Undergraduate ${facets.levels.find((l) => l[0] === "Undergraduate")?.[1] ?? 0}`,
                ],
                [
                  "Postgraduate",
                  `Postgraduate ${facets.levels.find((l) => l[0] === "Postgraduate")?.[1] ?? 0}`,
                ],
                [
                  "Diploma",
                  `Pathways ${facets.levels.find((l) => l[0] === "Diploma")?.[1] ?? 0}`,
                ],
                [
                  "shortlist",
                  `${isStudent ? "My Interests" : "Shortlist"} ${shortlist.size}`,
                ],
                ["universities", "Universities"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setLevelTab(id);
                  setPage(1);
                  if (id === "shortlist") setShowShortlistPanel(true);
                  writeFinderParams(
                    {
                      tab: id,
                      page: 1,
                      uni: id === "universities" ? null : universities[0] ?? null,
                      detail: null,
                    },
                    "replace",
                  );
                }}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  levelTab === id
                    ? "bg-sky-600 text-white shadow-sm"
                    : "border border-[var(--border)] bg-[var(--bg-card)] text-[var(--text-primary)] hover:border-sky-500/40 hover:bg-[var(--bg-elevated)]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_14rem]">
            <label className="relative block">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                value={query}
                onChange={(e) => {
                  const next = e.target.value;
                  setQuery(next);
                  setPage(1);
                  writeFinderParams({ q: next, page: 1 }, "replace");
                }}
                placeholder={
                  levelTab === "universities"
                    ? "Search universities, cities, or countries…"
                    : "Search programmes, universities, or countries…"
                }
                className="h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-card)] pl-9 pr-3 text-sm text-[var(--text-primary)] shadow-sm outline-none placeholder:text-[var(--text-muted)] focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
              />
            </label>
            <label className="relative block">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2">
                {countries.length === 1 ? (
                  <CountryFlag country={countries[0]} />
                ) : (
                  <span className="inline-flex h-3.5 w-5 items-center justify-center rounded-sm bg-[var(--bg-elevated)] text-[9px] font-bold text-[var(--text-muted)]">
                    All
                  </span>
                )}
              </span>
              <select
                value={countries.length === 1 ? countries[0] : ""}
                onChange={(e) => {
                  const next = e.target.value ? [e.target.value] : [];
                  setCountries(next);
                  setPage(1);
                  writeFinderParams({ c: next, page: 1 }, "replace");
                }}
                className="h-11 w-full appearance-none rounded-xl border border-[var(--border)] bg-[var(--bg-card)] pl-10 pr-3 text-sm text-[var(--text-primary)] shadow-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
                aria-label="Filter by country"
              >
                <option value="">All countries</option>
                {facets.countries.map(([country, count]) => (
                  <option key={country} value={country}>
                    {country} ({count})
                  </option>
                ))}
              </select>
            </label>
          </div>
          {countries.length === 1 ? (
            <p className="inline-flex items-center gap-2 text-xs font-medium text-[var(--text-secondary)]">
              <CountryFlag country={countries[0]} />
              Showing {countries[0]}
            </p>
          ) : null}

          {levelTab === "universities" ? (
            <>
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-3 shadow-sm">
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
                  Destination country
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setCountries([]);
                      setPage(1);
                      writeFinderParams({ c: [], page: 1 }, "replace");
                    }}
                    className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                      countries.length === 0
                        ? "bg-sky-600 text-white shadow-sm"
                        : "border border-[var(--border)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-sky-500/40"
                    }`}
                  >
                    All countries
                  </button>
                  {facets.uniCountries.map(([country, count]) => (
                    <button
                      key={country}
                      type="button"
                      onClick={() => {
                        setCountries([country]);
                        setPage(1);
                        writeFinderParams({ c: [country], page: 1 }, "replace");
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                        countries.length === 1 && countries[0] === country
                          ? "bg-sky-600 text-white shadow-sm"
                          : "border border-[var(--border)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-sky-500/40"
                      }`}
                    >
                      <CountryFlag country={country} />
                      {country}
                      <span className="ml-1 opacity-70">{count}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-7">
                {universitiesByCountry.map((group) => (
                  <section key={group.country}>
                    <div className="mb-3 flex items-center gap-2">
                      <CountryFlag country={group.country} className="h-4 w-6" />
                      <h3 className="text-sm font-bold text-[var(--text-primary)]">
                        {group.country}
                      </h3>
                      <span className="text-xs text-[var(--text-muted)]">
                        {group.unis.length} {group.unis.length === 1 ? "university" : "universities"}
                      </span>
                    </div>
                    <div className="grid items-stretch gap-3 sm:grid-cols-2 xl:grid-cols-3">
                      {group.unis.map((u) => (
                        <article
                          key={u.name}
                          className="group flex h-full flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] shadow-sm transition hover:border-sky-500/50"
                        >
                          <button
                            type="button"
                            onClick={() => openUniversityPrograms(u.name)}
                            className="flex flex-1 flex-col text-left"
                          >
                            <div className="relative h-32 overflow-hidden">
                              <CampusPhoto src={coverFor(u.name, u.coverUrl)} />
                              <div className="absolute bottom-2 left-2">
                                <UniversityMark name={u.name} logoUrl={logoFor(u.name, u.logoUrl)} website={u.website} box="h-10 w-16" />
                              </div>
                            </div>
                            <div className="flex flex-1 flex-col p-4">
                              <p className="line-clamp-2 min-h-10 text-sm font-semibold leading-5 text-[var(--text-primary)]">
                                {u.name}
                              </p>
                              <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
                                <CountryFlag country={u.country} />
                                <span className="truncate">{[u.city, u.country].filter(Boolean).join(", ")}</span>
                              </p>
                              {u.ranking ? (
                                <p className="mt-1 text-[11px] text-[var(--text-muted)]">Ranking {u.ranking}</p>
                              ) : null}
                              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                                <span className="inline-flex rounded-full bg-sky-500/15 px-2 py-0.5 text-[11px] font-semibold text-[var(--text-primary)]">
                                  {u.count} program{u.count === 1 ? "" : "s"}
                                </span>
                                {u.intakeLabel !== "-" ? (
                                  <span className="inline-flex rounded-full bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                                    {u.intakeLabel}
                                  </span>
                                ) : null}
                              </div>
                            </div>
                          </button>
                          <div className="mt-auto flex items-center gap-2 border-t border-[var(--border)] px-4 py-3">
                            {isStudent ? (
                              <button
                                type="button"
                                disabled={pending}
                                aria-pressed={shortlist.has(universityInterestId(u.name))}
                                onClick={() =>
                                  onToggleUniversityFavourite({
                                    name: u.name,
                                    country: u.country,
                                    city: u.city,
                                  })
                                }
                                className="inline-flex size-9 items-center justify-center rounded-xl border border-[var(--border)] text-rose-500 hover:bg-rose-500/10 disabled:opacity-50"
                                aria-label={
                                  shortlist.has(universityInterestId(u.name))
                                    ? "Unlike university"
                                    : "Like university"
                                }
                              >
                                <Heart
                                  className={`size-3.5 ${
                                    shortlist.has(universityInterestId(u.name))
                                      ? "fill-rose-500"
                                      : ""
                                  }`}
                                />
                              </button>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => openUniversityPrograms(u.name)}
                              className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-transparent px-3 text-xs font-semibold text-[var(--text-primary)] hover:border-sky-400/60 hover:bg-white/5"
                            >
                              <Building2 className="size-3.5" />
                              View programs
                            </button>
                            {isStudent ? (
                              <button
                                type="button"
                                disabled={pending}
                                onClick={() => {
                                  start(async () => {
                                    const res = await expressProgrammeInterestAction({
                                      id: universityInterestId(u.name),
                                      university: u.name,
                                      program: "",
                                      study_level: "",
                                      country: u.country,
                                      city: u.city,
                                      scope: "university",
                                    });
                                    if (res.ok) {
                                      setExpressed((prev) =>
                                        new Set(prev).add(universityInterestId(u.name)),
                                      );
                                      setNotice(res.message);
                                    } else setError(res.message);
                                  });
                                }}
                                className="inline-flex h-9 items-center rounded-xl bg-sky-600 px-3 text-xs font-bold text-white hover:bg-sky-500 disabled:opacity-50"
                              >
                                Express
                              </button>
                            ) : null}
                            {officialHref(u.website) ? (
                              <a
                                href={officialHref(u.website) ?? "#"}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex size-9 items-center justify-center rounded-xl border border-[var(--border)] bg-transparent text-[var(--text-primary)] hover:border-sky-400/60 hover:bg-white/5"
                                aria-label={`Open ${u.name} website`}
                              >
                                <ExternalLink className="size-3.5" />
                              </a>
                            ) : null}
                          </div>
                        </article>
                      ))}
                    </div>
                  </section>
                ))}
                {!universitiesByCountry.length ? (
                  <p className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--bg-card)] px-4 py-10 text-center text-sm text-[var(--text-muted)]">
                    No universities match these filters.
                  </p>
                ) : null}
              </div>
            </>
          ) : (
            <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-[var(--text-secondary)]">
              Showing {(pageSafe - 1) * PAGE_SIZE + 1}–
              {Math.min(pageSafe * PAGE_SIZE, filtered.length)} of {filtered.length} programmes
              {universities.length === 1 ? (
                <span className="text-[var(--text-muted)]"> - {universities[0]}</span>
              ) : null}
            </p>
            <div className="flex items-center gap-2 text-xs">
              {universities.length ? (
                <button
                  type="button"
                  onClick={backToUniversities}
                  className="rounded-lg border border-[var(--border)] px-2.5 py-1 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
                >
                  Back to universities
                </button>
              ) : null}
              <button
                type="button"
                disabled={pageSafe <= 1}
                onClick={() => {
                  const next = Math.max(1, pageSafe - 1);
                  setPage(next);
                  writeFinderParams({ page: next }, "replace");
                }}
                className="rounded-lg border border-[var(--border)] px-2.5 py-1 disabled:opacity-40"
              >
                Prev
              </button>
              <span className="text-[var(--text-muted)]">
                Page {pageSafe} / {totalPages}
              </span>
              <button
                type="button"
                disabled={pageSafe >= totalPages}
                onClick={() => {
                  const next = Math.min(totalPages, pageSafe + 1);
                  setPage(next);
                  writeFinderParams({ page: next }, "replace");
                }}
                className="rounded-lg border border-[var(--border)] px-2.5 py-1 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {slice.map((p) => {
              const fav = shortlist.has(p.id);
              const links = programmeOfficialLinks(p);
              const cover = coverFor(
                p.university,
                p.cover_url?.startsWith("https://") ? p.cover_url : null,
              );
              return (
                <article
                  key={p.id}
                  className="flex h-full flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] shadow-sm"
                >
                  <div className="relative h-36 overflow-hidden">
                    <CampusPhoto src={cover} />
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950/70 via-slate-950/10 to-transparent" />
                    <div className="absolute left-3 top-3 flex items-center gap-2 pr-12">
                      <UniversityMark
                        name={p.university}
                        logoUrl={logoFor(p.university, p.logo_url?.startsWith("https://") ? p.logo_url : null)}
                        website={p.university_website || p.website}
                      />
                      <span className="inline-flex min-w-0 rounded-full bg-[var(--bg-card)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] shadow-sm ring-1 ring-[var(--border)]">
                        <span className="truncate">{p.university}</span>
                      </span>
                    </div>
                    <button
                      type="button"
                      aria-label={fav ? "Remove from shortlist" : "Add to shortlist"}
                      aria-pressed={fav}
                      disabled={pending}
                      onClick={() => onToggleShortlist(p)}
                      className="absolute right-3 top-3 rounded-full bg-black/40 p-1.5 text-white hover:bg-black/55 disabled:opacity-60"
                    >
                      <Heart className={`size-4 ${fav ? "fill-rose-400 text-rose-400" : ""}`} />
                    </button>
                    <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-card)] px-2 py-1 text-[11px] font-semibold text-[var(--text-primary)] shadow-sm ring-1 ring-[var(--border)]">
                      <CountryFlag country={p.country} />
                      {p.country}
                    </span>
                  </div>
                  <div className="flex flex-1 flex-col gap-2 p-3.5 text-sm text-[var(--text-secondary)]">
                    <h3 className="line-clamp-2 min-h-12 text-base font-bold leading-snug text-[var(--text-primary)]">
                      {p.program}
                    </h3>
                    <p className="flex items-center gap-2">
                      <BookOpen className="size-3.5 shrink-0 text-sky-600" />
                      {p.study_level} - {p.duration}
                    </p>
                    <p className="flex items-center gap-2">
                      <CountryFlag country={p.country} />
                      <span className="truncate">{[p.city, p.country].filter(Boolean).join(", ")}</span>
                    </p>
                    <p className="flex items-center gap-2">
                      <CalendarDays className="size-3.5 shrink-0 text-sky-600" />
                      <span className="truncate">
                        {p.intake} -{" "}
                        <span className="font-semibold text-[var(--text-primary)]">
                          {formatTuition(p.tuition_amount, p.currency)}
                        </span>
                      </span>
                    </p>
                    {p.ielts ? (
                      <p className="text-xs font-medium text-[var(--text-muted)]">IELTS {p.ielts}</p>
                    ) : null}
                    {p.ranking ? (
                      <p className="text-xs text-[var(--text-muted)]">Ranking {p.ranking}</p>
                    ) : null}
                    <div className="mt-auto flex items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
                      <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--text-secondary)]">
                        <input
                          type="checkbox"
                          checked={selected.has(p.id)}
                          onChange={() => setSelected((s) => toggleSet(s, p.id))}
                          className="size-4 rounded border-[var(--border)]"
                        />
                        {isStudent ? "Compare" : "Compare / quote"}
                      </label>
                      <div className="flex items-center gap-2">
                        {links.universityHref ? (
                          <a
                            href={links.universityHref}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:text-sky-600 dark:text-sky-300"
                          >
                            Official site
                            <ExternalLink className="size-3" />
                          </a>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => openProgrammeDetail(p)}
                          className="text-xs font-semibold text-sky-700 hover:text-sky-600 dark:text-sky-300"
                        >
                          View Details →
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
            </>
          )}
        </div>

        <aside className="h-fit rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-sm xl:sticky xl:top-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              {levelTab === "universities" ? "Directory" : "Filter Programmes"}
            </h2>
            {levelTab !== "universities" ? (
              <button
                type="button"
                onClick={clearFilters}
                className="text-xs font-semibold text-sky-700 hover:text-sky-600 dark:text-sky-400"
              >
                Clear All
              </button>
            ) : null}
          </div>

          {levelTab === "universities" ? (
            <div className="space-y-3">
              <p className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2.5 text-xs leading-5 text-[var(--text-secondary)]">
                <span className="font-semibold text-[var(--text-primary)]">
                  {universityDirectory.length} universities
                </span>
                {" - "}
                {programmes.length} programmes. Open a card to see that university’s courses.
              </p>
              <div className="space-y-1">
                {facets.uniCountries.map(([country, count]) => (
                  <button
                    key={country}
                    type="button"
                    onClick={() => {
                      setCountries(countries.length === 1 && countries[0] === country ? [] : [country]);
                      setPage(1);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-sm ${
                      countries.length === 1 && countries[0] === country
                        ? "bg-sky-600 text-white"
                        : "text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <CountryFlag country={country} />
                      {country}
                    </span>
                    <span className="text-xs opacity-80">{count}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              <FilterGroup title="Destination Country">
                {facets.countries.map(([country, count]) => (
                  <label
                    key={country}
                    className="flex cursor-pointer items-center justify-between gap-2 rounded-lg px-1 py-1.5 text-sm hover:bg-[var(--bg-elevated)]"
                  >
                    <span className="inline-flex items-center gap-2 text-[var(--text-primary)]">
                      <input
                        type="checkbox"
                        checked={countries.includes(country)}
                        onChange={() => toggleFilter(countries, country, setCountries)}
                        className="accent-sky-600"
                      />
                      <span className="inline-flex items-center gap-2">
                        <CountryFlag country={country} />
                        {country}
                      </span>
                    </span>
                    <span className="rounded-md bg-[var(--bg-elevated)] px-1.5 text-[11px] font-medium text-[var(--text-muted)]">
                      {count}
                    </span>
                  </label>
                ))}
              </FilterGroup>

              <FilterGroup title="University">
                {facets.universities.map(([uni, count]) => (
                  <label
                    key={uni}
                    className="flex cursor-pointer items-center justify-between gap-2 rounded-lg px-1 py-1.5 text-sm hover:bg-[var(--bg-elevated)]"
                  >
                    <span className="inline-flex min-w-0 items-center gap-2 text-[var(--text-primary)]">
                      <input
                        type="checkbox"
                        checked={universities.includes(uni)}
                        onChange={() => toggleFilter(universities, uni, setUniversities)}
                        className="accent-sky-600"
                      />
                      <span className="line-clamp-1">{uni}</span>
                    </span>
                    <span className="shrink-0 rounded-md bg-[var(--bg-elevated)] px-1.5 text-[11px] font-medium text-[var(--text-muted)]">
                      {count}
                    </span>
                  </label>
                ))}
              </FilterGroup>

              <FilterGroup title="Study Level">
                {facets.levels.map(([level, count]) => (
                  <label
                    key={level}
                    className="flex cursor-pointer items-center justify-between gap-2 rounded-lg px-1 py-1.5 text-sm hover:bg-[var(--bg-elevated)]"
                  >
                    <span className="inline-flex items-center gap-2 text-[var(--text-primary)]">
                      <input
                        type="checkbox"
                        checked={levels.includes(level)}
                        onChange={() => {
                          setLevels((prev) =>
                            prev.includes(level)
                              ? prev.filter((x) => x !== level)
                              : [...prev, level],
                          );
                          setPage(1);
                        }}
                        className="accent-sky-600"
                      />
                      {level}
                    </span>
                    <span className="rounded-md bg-[var(--bg-elevated)] px-1.5 text-[11px] font-medium text-[var(--text-muted)]">
                      {count}
                    </span>
                  </label>
                ))}
              </FilterGroup>
            </>
          )}
        </aside>
      </div>

      {selected.size > 0 ? (
        <div className="fixed bottom-4 left-1/2 z-[60] flex -translate-x-1/2 flex-wrap items-center gap-2 rounded-2xl border border-[var(--border)] bg-slate-950/95 px-4 py-2.5 shadow-xl backdrop-blur">
          <span className="text-xs font-semibold text-white">{selected.size} selected</span>
          <button
            type="button"
            onClick={() => setCompareOpen(true)}
            className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/15"
          >
            Compare
          </button>
          {!isStudent ? (
            <>
              <button
                type="button"
                onClick={() => openQuote()}
                className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-bold text-white"
              >
                Quotation
              </button>
              <button
                type="button"
                onClick={() => setAssignOpen(true)}
                className="rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-bold text-white"
              >
                Assign to lead
              </button>
            </>
          ) : null}
          <button
            type="button"
            onClick={() => setSelected(new Set())}
            className="rounded-lg px-2 py-1.5 text-xs text-slate-300 hover:text-white"
          >
            Clear
          </button>
        </div>
      ) : null}

      {compareOpen ? (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/75 p-4"
          onClick={() => setCompareOpen(false)}
        >
          <div
            role="dialog"
            aria-modal
            className="max-h-[90vh] w-full max-w-5xl overflow-auto rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <h2 className="text-lg font-bold text-[var(--text-primary)]">Compare programs</h2>
              <button type="button" onClick={() => setCompareOpen(false)}>
                <X className="size-4 text-[var(--text-muted)]" />
              </button>
            </div>
            {!selectedProgrammes.length ? (
              <p className="text-sm text-[var(--text-muted)]">No programmes selected.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[36rem] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[var(--border)]">
                      <th className="px-2 py-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]" />
                      {selectedProgrammes.map((p) => (
                        <th
                          key={p.id}
                          className="px-2 py-2 text-sm font-bold text-[var(--text-primary)]"
                        >
                          {p.program}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {(
                      [
                        ["University", (p: Programme) => p.university],
                        [
                          "Location",
                          (p: Programme) => [p.city, p.country].filter(Boolean).join(", "),
                        ],
                        ["Level", (p: Programme) => p.study_level],
                        ["Field", (p: Programme) => p.field || "-"],
                        ["Duration", (p: Programme) => p.duration || "-"],
                        [
                          "Tuition fee",
                          (p: Programme) => formatTuition(p.tuition_amount, p.currency),
                        ],
                        ["Application fee", () => "-"],
                        ["Intakes", (p: Programme) => p.intake || "-"],
                        ["IELTS", (p: Programme) => p.ielts || "-"],
                        [
                          "Entry requirements",
                          (p: Programme) => p.entry_requirements || "-",
                        ],
                        ["Scholarship", (p: Programme) => p.scholarship || "-"],
                        ["Ranking", (p: Programme) => p.ranking || "-"],
                      ] as const
                    ).map(([label, getter]) => (
                      <tr key={label} className="border-b border-[var(--border)] align-top">
                        <th className="whitespace-nowrap px-2 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                          {label}
                        </th>
                        {selectedProgrammes.map((p) => (
                          <td key={p.id} className="px-2 py-2.5 text-[var(--text-primary)]">
                            {getter(p)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setCompareOpen(false)}
                className="h-10 rounded-xl border border-[var(--border)] px-4 text-sm font-semibold text-[var(--text-secondary)]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {detail ? (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/70 p-4"
          onClick={closeProgrammeDetail}
        >
          <div
            role="dialog"
            aria-modal
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative mb-4 h-32 overflow-hidden rounded-xl">
              <CampusPhoto
                src={coverFor(
                  detail.university,
                  detail.cover_url?.startsWith("https://") ? detail.cover_url : null,
                )}
              />
              <div className="absolute bottom-2 left-2">
                <UniversityMark
                  name={detail.university}
                  logoUrl={logoFor(
                    detail.university,
                    detail.logo_url?.startsWith("https://") ? detail.logo_url : null,
                  )}
                  website={detail.university_website || detail.website}
                  box="h-10 w-16"
                />
              </div>
            </div>
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <h2 className="text-lg font-bold text-[var(--text-primary)]">{detail.program}</h2>
                <p className="mt-1 inline-flex items-center gap-1.5 text-sm text-[var(--text-muted)]">
                  <CountryFlag country={detail.country} />
                  {detail.university} · {[detail.city, detail.country].filter(Boolean).join(", ")}
                </p>
              </div>
              <button
                type="button"
                onClick={closeProgrammeDetail}
                className="rounded-lg p-1.5 text-[var(--text-muted)]"
              >
                <X className="size-4" />
              </button>
            </div>
            <dl className="mt-4 space-y-2 text-sm">
              {[
                ["University", detail.university],
                ["Location", [detail.city, detail.country].filter(Boolean).join(", ") || "-"],
                ["Level", detail.study_level],
                ["Field", detail.field || "-"],
                ["Duration", detail.duration || "-"],
                ["Tuition fee", formatTuition(detail.tuition_amount, detail.currency)],
                ["Intakes", detail.intake || "-"],
                ["IELTS", detail.ielts || "-"],
                ["Entry requirements", detail.entry_requirements || "-"],
                ["Scholarship", detail.scholarship || "-"],
                ["Ranking", detail.ranking || "-"],
                ...(!isStudent
                  ? ([
                      ["Application route (internal)", detail.application_route || "-"],
                      ["Staff notes (internal)", detail.staff_notes || "-"],
                    ] as const)
                  : []),
              ].map(([k, v]) => (
                <div
                  key={k}
                  className="grid grid-cols-[8rem_minmax(0,1fr)] gap-2 border-b border-[var(--border)] py-2"
                >
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                    {k}
                  </dt>
                  <dd className="text-[var(--text-primary)]">{v}</dd>
                </div>
              ))}
            </dl>
            {(() => {
              const links = programmeOfficialLinks(detail);
              if (!links.universityHref && !links.programmeHref) return null;
              return (
                <div className="mt-3 flex flex-wrap gap-2">
                  {links.universityHref ? (
                    <a
                      href={links.universityHref}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:border-sky-400/60"
                    >
                      Official university site
                      <ExternalLink className="size-3.5" />
                    </a>
                  ) : null}
                  {links.programmeHref && !links.same ? (
                    <a
                      href={links.programmeHref}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:border-sky-400/60"
                    >
                      Original programme page
                      <ExternalLink className="size-3.5" />
                    </a>
                  ) : null}
                </div>
              );
            })()}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--text-secondary)]">
                <input
                  type="checkbox"
                  checked={selected.has(detail.id)}
                  onChange={() => setSelected((s) => toggleSet(s, detail.id))}
                  className="size-4 rounded border-[var(--border)]"
                />
                Compare
              </label>
              <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => onToggleShortlist(detail)}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--border)] px-3 text-xs font-semibold text-[var(--text-secondary)]"
              >
                <Heart
                  className={`size-3.5 ${shortlist.has(detail.id) ? "fill-rose-500 text-rose-500" : ""}`}
                />
                {isStudent
                  ? shortlist.has(detail.id)
                    ? "Liked"
                    : "Like"
                  : "Shortlist"}
              </button>
              {isStudent ? (
                <button
                  type="button"
                  disabled={pending || expressed.has(detail.id)}
                  onClick={() => {
                    onExpressInterest(detail);
                  }}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-sky-600 px-3 text-xs font-bold text-white disabled:opacity-60"
                >
                  {expressed.has(detail.id) ? "Interest sent" : "Express Interest"}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => openQuote([detail])}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--border)] px-3 text-xs font-semibold text-[var(--text-secondary)]"
                  >
                    <FileText className="size-3.5" /> Quotation
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelected(new Set([detail.id]));
                      setAssignOpen(true);
                    }}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-violet-600 px-3 text-xs font-bold text-white"
                  >
                    <UserPlus className="size-3.5" /> Assign to lead
                  </button>
                </>
              )}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {quoteOpen ? (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/70 p-4"
          onClick={() => setQuoteOpen(false)}
        >
          <div
            role="dialog"
            aria-modal
            className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-lg font-bold text-[var(--text-primary)]">Programme quotation</h2>
              <button type="button" onClick={() => setQuoteOpen(false)}>
                <X className="size-4 text-[var(--text-muted)]" />
              </button>
            </div>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Opens a printable page for {selectedProgrammes.length} program(s). Staff notes and the
              internal application route are never included.
            </p>
            <label className="mt-4 block">
              <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
                Prepared for (student name)
              </span>
              <input
                value={studentName}
                onChange={(e) => setStudentName(e.target.value)}
                className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 text-sm text-[var(--text-primary)]"
              />
            </label>
            <label className="mt-3 block">
              <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
                Message to the student (optional)
              </span>
              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={3}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
            </label>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setQuoteOpen(false)}
                className="h-10 rounded-xl border border-[var(--border)] px-4 text-sm font-semibold text-[var(--text-secondary)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={pending || !studentName.trim()}
                onClick={saveAndOpenQuote}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-sky-600 px-4 text-sm font-bold text-white disabled:opacity-50"
              >
                <Check className="size-4" />
                {pending ? "Saving…" : "Open quotation"}
              </button>
            </div>
            <p className="mt-2 text-[11px] text-[var(--text-muted)]">Prepared by {preparedByName}</p>
          </div>
        </div>
      ) : null}

      {assignOpen ? (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/70 p-4"
          onClick={() => setAssignOpen(false)}
        >
          <div
            role="dialog"
            aria-modal
            className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between">
              <h2 className="text-lg font-bold text-[var(--text-primary)]">Assign to a lead</h2>
              <button type="button" onClick={() => setAssignOpen(false)}>
                <X className="size-4 text-[var(--text-muted)]" />
              </button>
            </div>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Adds {(detail ? 1 : selected.size) || 1} program(s) to the lead&apos;s Shortlisted
              Courses.
            </p>
            <input
              value={leadQuery}
              onChange={(e) => searchLeads(e.target.value)}
              placeholder="Search lead by name, phone or email"
              className="mt-4 h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 text-sm text-[var(--text-primary)]"
            />
            <p className="mt-1 text-[11px] text-[var(--text-muted)]">Type at least 2 characters.</p>
            <ul className="mt-3 max-h-56 space-y-1 overflow-y-auto">
              {leadHits.map((lead) => (
                <li key={lead.id}>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => assignToLead(lead.id)}
                    className="w-full rounded-xl border border-[var(--border)] px-3 py-2 text-left text-sm hover:bg-[var(--bg-elevated)]"
                  >
                    <span className="font-semibold text-[var(--text-primary)]">
                      {lead.student_name}
                    </span>
                    <span className="mt-0.5 block text-[11px] text-[var(--text-muted)]">
                      {lead.student_email || lead.student_phone || lead.id}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setAssignOpen(false)}
                className="h-10 rounded-xl border border-[var(--border)] px-4 text-sm font-semibold text-[var(--text-secondary)]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function FilterGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mb-4 border-b border-[var(--border)] pb-3 last:mb-0 last:border-0 last:pb-0">
      <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
        {title}
      </p>
      <div className="max-h-52 space-y-0.5 overflow-y-auto pr-1">{children}</div>
    </div>
  );
}
