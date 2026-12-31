export function formatTuition(amount: number | null, currency: string) {
  if (amount == null) return "-";
  if (amount === 0) return `${currency} 0 / year (public)`;
  return `${currency} ${amount.toLocaleString("en-US")} / year`;
}

const INITIAL_SKIP = new Set([
  "of",
  "the",
  "and",
  "for",
  "at",
  "in",
  "university",
  "college",
  "universitat",
  "universität",
]);

export function universityInitials(name: string) {
  const paren = name.match(/\(([A-Za-z]{2,5})\)/);
  if (paren) return paren[1].toUpperCase();
  const raw = name.replace(/\(.*?\)/g, "").trim().split(/\s+/).filter(Boolean);
  if (raw[0] && /^[A-Z]{2,4}$/.test(raw[0])) return raw[0];
  const parts = raw.filter((word) => !INITIAL_SKIP.has(word.toLowerCase()));
  const use = parts.length ? parts : raw;
  if (!use.length) return "GG";
  if (use.length === 1) return use[0].slice(0, 2).toUpperCase();
  return use
    .slice(0, 3)
    .map((word) => word[0])
    .join("")
    .toUpperCase();
}

const INTAKE_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export function summarizeIntakes(values: Iterable<string>) {
  const found = new Set<string>();
  for (const value of values) {
    for (const month of INTAKE_MONTHS) {
      if (new RegExp(`\\b${month}\\b`, "i").test(value)) found.add(month);
    }
  }
  const label = INTAKE_MONTHS.filter((month) => found.has(month)).join(" - ");
  return label || "-";
}

export const COUNTRY_CODES: Record<string, string> = {
  "United Kingdom": "GB",
  Australia: "AU",
  Canada: "CA",
  Ireland: "IE",
  "New Zealand": "NZ",
  Malaysia: "MY",
  Netherlands: "NL",
  France: "FR",
  Germany: "DE",
  Malta: "MT",
  Singapore: "SG",
  "South Korea": "KR",
  Italy: "IT",
  Spain: "ES",
  Sweden: "SE",
  "Europe (Other)": "EU",
};

export function countryCode(country: string) {
  return COUNTRY_CODES[country] ?? country.slice(0, 2).toUpperCase();
}

const COUNTRY_SEARCH_ALIASES: Record<string, string> = {
  "United Kingdom": "uk gb britain england scotland wales",
  Australia: "au aus",
  Canada: "ca can",
  Ireland: "ie eire",
  "New Zealand": "nz",
  Malaysia: "my",
  Netherlands: "nl holland",
  France: "fr",
  Germany: "de deutschland",
  Malta: "mt",
  Singapore: "sg",
  "South Korea": "kr korea",
  Italy: "it",
  Spain: "es",
  Sweden: "se",
  "United States": "usa us america",
};

export function countrySearchText(country: string) {
  return [country, countryCode(country), COUNTRY_SEARCH_ALIASES[country] ?? ""]
    .join(" ")
    .trim();
}

export function countryFlagUrl(country: string, width: 24 | 40 = 24) {
  const code = countryCode(country).toLowerCase();
  if (!/^[a-z]{2}$/.test(code)) return null;
  const height = width === 40 ? 30 : 18;
  return `https://flagcdn.com/${width}x${height}/${code}.png`;
}

export function officialHref(value: string | null | undefined) {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed.replace(/^\/+/, "")}`;
}

export function universityFaviconUrl(website: string | null | undefined) {
  const href = officialHref(website);
  if (!href) return null;
  try {
    const host = new URL(href).hostname.replace(/^www\./, "");
    if (!host) return null;
    return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=128`;
  } catch {
    return null;
  }
}

export const COUNTRY_FLAGS: Record<string, string> = {
  "United Kingdom": "🇬🇧",
  Australia: "🇦🇺",
  Canada: "🇨🇦",
  Ireland: "🇮🇪",
  "New Zealand": "🇳🇿",
  Malaysia: "🇲🇾",
  Netherlands: "🇳🇱",
  France: "🇫🇷",
  Germany: "🇩🇪",
  Malta: "🇲🇹",
  Singapore: "🇸🇬",
  "South Korea": "🇰🇷",
  Italy: "🇮🇹",
  Spain: "🇪🇸",
  Sweden: "🇸🇪",
};
