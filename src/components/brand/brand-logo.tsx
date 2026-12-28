import Image from "next/image";

const ALT = "Global Guidance Education Consultancy";

/** Full Global Guidance logo. Light theme uses the white-background artwork; dark theme uses the transparent artwork. */
export function BrandLogo({
  className = "",
  sizes = "320px",
  eager = false,
}: {
  className?: string;
  sizes?: string;
  eager?: boolean;
}) {
  const loading = eager ? "eager" : "lazy";
  return (
    <span className={`block ${className}`}>
      <Image
        src="/brand/gg-logo-light.jpg"
        alt={ALT}
        width={1024}
        height={436}
        sizes={sizes}
        loading={loading}
        className="block h-auto w-full mix-blend-multiply dark:hidden"
      />
      <Image
        src="/brand/gg-logo-dark.png"
        alt={ALT}
        width={1024}
        height={436}
        sizes={sizes}
        loading={loading}
        className="hidden h-auto w-full dark:block"
      />
    </span>
  );
}

/** Globe mark from the Global Guidance logo, for compact spaces such as a collapsed sidebar. */
export function BrandMark({ className = "size-11" }: { className?: string }) {
  return (
    <span className={`block shrink-0 ${className}`}>
      <Image
        src="/brand/gg-mark-light.jpg"
        alt={ALT}
        width={248}
        height={248}
        sizes="48px"
        className="block size-full mix-blend-multiply dark:hidden"
      />
      <Image
        src="/brand/gg-mark-dark.png"
        alt={ALT}
        width={248}
        height={248}
        sizes="48px"
        className="hidden size-full dark:block"
      />
    </span>
  );
}
