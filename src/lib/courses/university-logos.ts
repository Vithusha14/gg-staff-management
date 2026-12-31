import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Programme } from "@/lib/courses/types";
import { normalizeUniversityName, universityNamesMatch } from "@/lib/courses/university-name";
import { createClient } from "@/lib/supabase/server";

const USER_AGENT =
  "GlobalGuidanceCourseFinder/1.0 (https://github.com/Vithusha14/gg-staff-management; university logo lookup)";
const STOP = new Set([
  "university",
  "college",
  "institute",
  "school",
  "of",
  "the",
  "and",
  "for",
  "at",
  "de",
  "la",
  "royal",
]);
const LOOKUPS_PER_REQUEST = 4;

type WikiEntity = { title: string; qid: string; redirected: boolean };
type UniSeed = {
  name: string;
  country: string;
  city: string;
  website: string;
};

function normalize(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function distinctive(value: string) {
  return normalize(value)
    .split(" ")
    .filter((token) => token && token.length > 1 && !STOP.has(token));
}

function titlesMatch(wanted: string, pageTitle: string) {
  const wantedNorm = normalize(wanted.replace(/\(.*?\)/g, " "));
  const titleNorm = normalize(pageTitle.replace(/\(.*?\)/g, " "));
  if (!wantedNorm || !titleNorm) return false;
  if (wantedNorm === titleNorm) return true;
  const wantedTokens = distinctive(wanted);
  const titleTokens = distinctive(pageTitle);
  if (!wantedTokens.length || !titleTokens.length) return false;
  return (
    wantedTokens.every((token) => titleNorm.includes(token)) &&
    titleTokens.every((token) => wantedNorm.includes(token))
  );
}

function sharesDistinctiveToken(wanted: string, pageTitle: string) {
  const titleNorm = normalize(pageTitle);
  return distinctive(wanted).some((token) => titleNorm.includes(token));
}

export function displayableLogoUrl(value: string | null | undefined) {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function cleanWikimediaUrl(value: string) {
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:") return null;
    if (
      parsed.hostname !== "upload.wikimedia.org" &&
      parsed.hostname !== "thumb.wikimedia.org"
    ) {
      return null;
    }
    parsed.search = "";
    return parsed.toString();
  } catch {
    return null;
  }
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function getJson(url: string): Promise<Record<string, unknown> | null> {
  const response = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    cache: "no-store",
  });
  if (response.status === 429) {
    const error = new Error("429");
    (error as Error & { code?: number }).code = 429;
    throw error;
  }
  if (!response.ok) return null;
  return (await response.json()) as Record<string, unknown>;
}

function firstPage(json: Record<string, unknown> | null) {
  const query = json?.query as { pages?: Record<string, Record<string, unknown>>; redirects?: Array<{ from?: string }> } | undefined;
  const page = Object.values(query?.pages ?? {})[0];
  if (!page || page.missing != null || Number(page.pageid) < 0) return null;
  const props = (page.pageprops ?? {}) as Record<string, unknown>;
  if (Object.prototype.hasOwnProperty.call(props, "disambiguation")) return null;
  if (typeof props.wikibase_item !== "string" || typeof page.title !== "string") return null;
  return { title: page.title, qid: props.wikibase_item, redirectedFrom: query?.redirects ?? [] };
}

async function lookupTitle(title: string): Promise<WikiEntity | null> {
  await sleep(200);
  const json = await getJson(
    `https://en.wikipedia.org/w/api.php?action=query&format=json&redirects=1&titles=${encodeURIComponent(title)}&prop=pageprops&ppprop=wikibase_item|disambiguation`,
  );
  const page = firstPage(json);
  if (!page) return null;
  const redirected = page.redirectedFrom.some(
    (item) => normalize(String(item.from ?? "")) === normalize(title),
  );
  return { title: page.title, qid: page.qid, redirected };
}

function campusParentName(name: string, city: string) {
  const cityNorm = normalize(city);
  const nameNorm = normalize(name);
  if (!cityNorm || !nameNorm.endsWith(` ${cityNorm}`)) return null;
  const parent = name.replace(new RegExp(`\\s+${city.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`, "i"), "").trim();
  if (parent.length < 8 || !distinctive(parent).length) return null;
  return parent;
}

async function findEntity(name: string, city = ""): Promise<WikiEntity | null> {
  const exact = await lookupTitle(name);
  if (exact && (exact.redirected || titlesMatch(name, exact.title))) return exact;

  const bare = name.replace(/\(.*?\)/g, " ").replace(/\s+/g, " ").trim();
  if (bare && bare !== name) {
    const bareHit = await lookupTitle(bare);
    if (bareHit && (bareHit.redirected || titlesMatch(bare, bareHit.title))) return bareHit;
  }

  const acronym = name.match(/\(([A-Za-z]{2,8})\)/)?.[1];
  if (acronym) {
    const acronymHit = await lookupTitle(acronym);
    if (
      acronymHit &&
      acronymHit.redirected &&
      sharesDistinctiveToken(bare || name, acronymHit.title)
    ) {
      return acronymHit;
    }
  }

  const parentName = campusParentName(name, city);
  if (parentName) {
    const parentHit = await lookupTitle(parentName);
    if (parentHit && (parentHit.redirected || titlesMatch(parentName, parentHit.title))) return parentHit;
  }

  await sleep(200);
  const found = await getJson(
    `https://en.wikipedia.org/w/api.php?action=query&format=json&redirects=1&generator=search&gsrsearch=${encodeURIComponent(bare || name)}&gsrlimit=5&gsrnamespace=0&prop=pageprops&ppprop=wikibase_item|disambiguation`,
  );
  const query = found?.query as { pages?: Record<string, Record<string, unknown>> } | undefined;
  const pages = Object.values(query?.pages ?? {})
    .filter((page) => {
      const props = (page.pageprops ?? {}) as Record<string, unknown>;
      return (
        typeof page.title === "string" &&
        typeof props.wikibase_item === "string" &&
        !Object.prototype.hasOwnProperty.call(props, "disambiguation")
      );
    })
    .sort((a, b) => Number(a.index ?? 99) - Number(b.index ?? 99));
  const page = pages.find((item) => titlesMatch(bare || name, String(item.title)));
  if (!page) return null;
  const props = page.pageprops as Record<string, unknown>;
  return { title: String(page.title), qid: String(props.wikibase_item), redirected: false };
}

const MARK_FILE = /logo|wordmark|logotype|seal|emblem|coat[_ ]of[_ ]arms|icon/i;

function claimFile(claims: Record<string, unknown> | undefined, property: string) {
  const list = claims?.[property] as Array<{ mainsnak?: { datavalue?: { value?: unknown } } }> | undefined;
  const file = list?.[0]?.mainsnak?.datavalue?.value;
  return typeof file === "string" && file ? file : null;
}

async function commonsThumb(file: string, width: number) {
  await sleep(150);
  const info = await getJson(
    `https://commons.wikimedia.org/w/api.php?action=query&format=json&titles=${encodeURIComponent(`File:${file}`)}&prop=imageinfo&iiprop=url|mime&iiurlwidth=${width}`,
  );
  const pages = (info?.query as { pages?: Record<string, { imageinfo?: Array<{ thumburl?: string; url?: string }> }> } | undefined)
    ?.pages;
  const image = Object.values(pages ?? {})[0]?.imageinfo?.[0];
  return cleanWikimediaUrl(image?.thumburl || image?.url || "");
}

async function wikipediaCover(title: string) {
  await sleep(150);
  const json = await getJson(
    `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`,
  );
  const original = (json?.originalimage as { source?: string } | undefined)?.source;
  const thumb = (json?.thumbnail as { source?: string } | undefined)?.source;
  return cleanWikimediaUrl(original || thumb || "");
}

async function websiteCover(website: string) {
  const href = website.trim()
    ? website.trim().startsWith("http")
      ? website.trim()
      : `https://${website.trim()}`
    : "";
  if (!href.startsWith("https://") && !href.startsWith("http://")) return null;
  try {
    const response = await fetch(href, {
      headers: { "User-Agent": USER_AGENT, Accept: "text/html" },
      redirect: "follow",
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return null;
    const html = (await response.text()).slice(0, 180000);
    const raw =
      html.match(/property=["']og:image["'][^>]*content=["']([^"']+)["']/i)?.[1] ||
      html.match(/content=["']([^"']+)["'][^>]*property=["']og:image["']/i)?.[1] ||
      "";
    if (!raw) return null;
    const absolute = new URL(raw, response.url);
    if (absolute.protocol !== "https:") return null;
    return absolute.toString();
  } catch {
    return null;
  }
}

function findUniversityRow<T extends { name?: string | null }>(
  rows: Map<string, T>,
  name: string,
) {
  const exact = rows.get(name.trim().toLowerCase());
  if (exact) return exact;
  for (const row of rows.values()) {
    if (universityNamesMatch(String(row.name ?? ""), name)) return row;
  }
  const wanted = normalizeUniversityName(name);
  for (const row of rows.values()) {
    if (normalizeUniversityName(String(row.name ?? "")) === wanted) return row;
  }
  return undefined;
}

async function resolveImages(name: string, city: string, website = "") {
  const entity = await findEntity(name, city);
  let logo: string | null = null;
  let cover: string | null = null;
  if (entity) {
    await sleep(150);
    const json = await getJson(
      `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${encodeURIComponent(entity.qid)}&props=claims&format=json`,
    );
    const entities = json?.entities as Record<string, { claims?: Record<string, unknown> }> | undefined;
    const claims = entities?.[entity.qid]?.claims;
    const logoFile = claimFile(claims, "P154");
    const coverFile = claimFile(claims, "P18");
    logo =
      logoFile && !/campus|building|aerial|photograph/i.test(logoFile)
        ? await commonsThumb(logoFile, 320)
        : null;
    cover = coverFile && !MARK_FILE.test(coverFile) ? await commonsThumb(coverFile, 800) : null;
    if (!cover) cover = await wikipediaCover(entity.title);
  }
  if (!cover) cover = await wikipediaCover(name.replace(/\(.*?\)/g, " ").trim() || name);
  if (!cover) cover = await websiteCover(website);
  return { logo, cover };
}

function seedsFrom(programmes: Programme[]) {
  const unis = new Map<string, UniSeed & { count: number }>();
  for (const programme of programmes) {
    const name = programme.university.trim();
    if (!name) continue;
    const key = name.toLowerCase();
    const existing = unis.get(key);
    if (!existing) {
      unis.set(key, {
        name,
        country: programme.country,
        city: programme.city,
        website: programme.website,
        count: 1,
      });
    } else {
      existing.count += 1;
    }
  }
  return [...unis.values()].sort((a, b) => b.count - a.count);
}

/** name key -> https logo or campus photo, or "" when none was found. */
const memoryLogos = new Map<string, string>();
const memoryCovers = new Map<string, string>();

function knownLogo(value: string | null | undefined) {
  if (value == null) return null;
  return displayableLogoUrl(value) ?? "";
}

async function rememberLogo(
  clients: SupabaseClient[],
  id: string | null,
  uni: UniSeed,
  logoUrl: string,
  replaceMiss = false,
) {
  const row = {
    name: uni.name,
    country: uni.country || null,
    city: uni.city || null,
    website: uni.website || null,
    logo_url: logoUrl,
  };
  for (const supabase of clients) {
    if (id) {
      const pending = await supabase
        .from("universities")
        .update({ logo_url: logoUrl })
        .eq("id", id)
        .is("logo_url", null)
        .select("id");
      if (!pending.error && pending.data?.length) return;
      if (replaceMiss) {
        const replaced = await supabase
          .from("universities")
          .update({ logo_url: logoUrl })
          .eq("id", id)
          .eq("logo_url", "")
          .select("id");
        if (!replaced.error && replaced.data?.length) return;
      }
      continue;
    }
    const { error } = await supabase.from("universities").insert(row);
    if (!error) return;
    if (error.code !== "23505") continue;
    const { error: updateError } = await supabase
      .from("universities")
      .update({ logo_url: logoUrl })
      .eq("name", uni.name)
      .is("logo_url", null);
    if (!updateError) return;
  }
}

async function rememberCover(
  clients: SupabaseClient[],
  id: string | null,
  uni: UniSeed,
  coverUrl: string,
) {
  for (const supabase of clients) {
    if (id) {
      const pending = await supabase
        .from("universities")
        .update({ cover_url: coverUrl })
        .eq("id", id)
        .is("cover_url", null)
        .select("id");
      if (!pending.error && pending.data?.length) return;
      if (coverUrl) {
        const replaced = await supabase
          .from("universities")
          .update({ cover_url: coverUrl })
          .eq("id", id)
          .eq("cover_url", "")
          .select("id");
        if (!replaced.error && replaced.data?.length) return;
      }
      if (!pending.error || pending.error.code === "42703" || /cover_url/i.test(pending.error.message)) return;
      continue;
    }
    const { error } = await supabase.from("universities").insert({
      name: uni.name,
      country: uni.country || null,
      city: uni.city || null,
      website: uni.website || null,
      cover_url: coverUrl,
    });
    if (!error || error.code === "23505" || error.code === "42703" || /cover_url/i.test(error.message)) return;
  }
}

async function rememberMiss(clients: SupabaseClient[], id: string | null, uni: UniSeed) {
  const row = {
    name: uni.name,
    country: uni.country || null,
    city: uni.city || null,
    website: uni.website || null,
    logo_url: "",
  };
  for (const supabase of clients) {
    if (id) {
      const { error } = await supabase
        .from("universities")
        .update({ logo_url: "" })
        .eq("id", id)
        .is("logo_url", null);
      if (!error) return;
      continue;
    }
    const { error } = await supabase.from("universities").insert(row);
    if (!error || error.code === "23505") return;
  }
}

/**
 * Reads logos already stored on universities.logo_url. An empty string means the
 * university was checked and has no official logo, so it is not looked up again.
 */
export async function attachStoredUniversityLogos(programmes: Programme[]): Promise<Programme[]> {
  const seeds = seedsFrom(programmes);
  if (!seeds.length) return programmes;

  try {
    const supabase = await createClient();
    const selected = await supabase.from("universities").select("id, name, logo_url, cover_url").limit(1000);
    const data = selected.error && /cover_url/i.test(selected.error.message)
      ? (await supabase.from("universities").select("id, name, logo_url").limit(1000)).data
      : selected.data;
    if (!data) return programmes;

    const rows = new Map(
      data.map((row) => [String(row.name ?? "").trim().toLowerCase(), row as { name?: string | null; logo_url?: string | null; cover_url?: string | null }]),
    );
    const logos = new Map<string, string>();
    const covers = new Map<string, string>();

    for (const uni of seeds) {
      const key = uni.name.toLowerCase();
      const row = findUniversityRow(rows, uni.name);
      const known = (row ? knownLogo(row.logo_url) : null) ?? memoryLogos.get(key) ?? null;
      const cover = (row ? knownLogo(row.cover_url) : null) ?? memoryCovers.get(key) ?? null;
      if (known != null) logos.set(key, known);
      if (cover != null) covers.set(key, cover);
    }

    return programmes.map((programme) => {
      const key = programme.university.trim().toLowerCase();
      return {
        ...programme,
        logo_url: logos.get(key) ?? null,
        cover_url: covers.get(key) ?? null,
      };
    });
  } catch {
    return programmes;
  }
}

/**
 * Looks up official logos for universities that have never been checked and
 * stores the result on universities.logo_url. Called after the page is visible.
 */
export async function ensureUniversityLogos(seeds: UniSeed[]): Promise<{
  logos: Record<string, string>;
  covers: Record<string, string>;
}> {
  const unique = new Map<string, UniSeed>();
  for (const seed of seeds) {
    const name = seed.name.trim();
    if (name.length < 2) continue;
    const key = name.toLowerCase();
    if (!unique.has(key)) unique.set(key, { ...seed, name });
  }

  const supabase = await createClient();
  // Logo caching is best-effort and uses only the caller's RLS permissions.
  const clients: SupabaseClient[] = [supabase];

  const selected = await supabase.from("universities").select("id, name, logo_url, cover_url").limit(1000);
  const data = selected.error && /cover_url/i.test(selected.error.message)
    ? (await supabase.from("universities").select("id, name, logo_url").limit(1000)).data
    : selected.data;
  const rows = new Map(
    (data ?? []).map((row) => [String(row.name ?? "").trim().toLowerCase(), row as { id?: string; name?: string | null; logo_url?: string | null; cover_url?: string | null }]),
  );
  const logos: Record<string, string> = {};
  const covers: Record<string, string> = {};
  const pending: Array<UniSeed & { id: string | null; logo: string | null; cover: string | null }> = [];

  for (const [key, uni] of unique) {
    const row = findUniversityRow(rows, uni.name);
    const logo = (row ? knownLogo(row.logo_url) : null) ?? memoryLogos.get(key) ?? null;
    const cover = (row ? knownLogo(row.cover_url) : null) ?? memoryCovers.get(key) ?? null;
    if (logo != null) logos[key] = logo;
    if (cover != null) covers[key] = cover;
    const campusRetry = logo === "" && campusParentName(uni.name, uni.city) != null;
    if (pending.length >= LOOKUPS_PER_REQUEST) continue;
    if (logo != null && !campusRetry && cover) continue;
    pending.push({ ...uni, id: row?.id ?? null, logo, cover });
  }

  for (const uni of pending) {
    const key = uni.name.toLowerCase();
    try {
      const images = await resolveImages(uni.name, uni.city, uni.website);
      const logoValue = uni.logo && uni.logo !== "" ? uni.logo : images.logo ?? uni.logo ?? "";
      const coverValue = uni.cover && uni.cover !== "" ? uni.cover : images.cover ?? uni.cover ?? "";
      if (uni.logo == null || uni.logo === "") {
        memoryLogos.set(key, logoValue);
        if (logoValue) await rememberLogo(clients, uni.id, uni, logoValue, uni.logo === "");
        else if (uni.logo == null) await rememberMiss(clients, uni.id, uni);
        logos[key] = logoValue;
      }
      if (!uni.cover) {
        memoryCovers.set(key, coverValue);
        if (uni.id || coverValue) await rememberCover(clients, uni.id, uni, coverValue);
        covers[key] = coverValue;
      }
    } catch (error) {
      if ((error as { code?: number }).code === 429) break;
    }
  }

  return { logos, covers };
}
