import { countryFlagUrl } from "@/lib/courses/format";

export function CountryFlag({
  country,
  className = "h-3.5 w-5",
}: {
  country: string;
  className?: string;
}) {
  const src = countryFlagUrl(country);
  if (!src) {
    return (
      <span className={`inline-flex shrink-0 items-center justify-center rounded-sm bg-sky-600/15 text-[9px] font-bold text-sky-800 ${className}`}>
        {country.slice(0, 2).toUpperCase()}
      </span>
    );
  }
  return (
    <img
      src={src}
      alt=""
      width={20}
      height={14}
      loading="lazy"
      decoding="async"
      className={`shrink-0 rounded-sm object-cover ${className}`}
    />
  );
}
