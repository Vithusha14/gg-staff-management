import Link from "next/link";
import { Mail } from "lucide-react";

export function OpenEmailLink({ href }: { href: string }) {
  return (
    <Link href={href} className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white">
      <Mail className="size-4" aria-hidden /> Open Email
    </Link>
  );
}
