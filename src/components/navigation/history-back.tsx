"use client";

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";

const NAV_MARK = "gg-nav";

/** Call before client navigations you want Back to reverse. */
export function markAppNavigation() {
  try {
    const depth = Number(sessionStorage.getItem(NAV_MARK) || "0");
    sessionStorage.setItem(NAV_MARK, String(depth + 1));
  } catch {
    /* ignore */
  }
}

function canUseHistoryBack(fallbackHref: string) {
  if (typeof window === "undefined") return false;
  try {
    const depth = Number(sessionStorage.getItem(NAV_MARK) || "0");
    if (depth > 0) return true;
  } catch {
    /* ignore */
  }
  // Same-origin referrer that is not the fallback itself
  try {
    if (document.referrer) {
      const ref = new URL(document.referrer);
      if (
        ref.origin === window.location.origin &&
        ref.pathname + ref.search !== fallbackHref &&
        ref.pathname + ref.search !== window.location.pathname + window.location.search
      ) {
        return true;
      }
    }
  } catch {
    /* ignore */
  }
  return false;
}

function consumeNavMark() {
  try {
    const depth = Number(sessionStorage.getItem(NAV_MARK) || "0");
    if (depth > 0) sessionStorage.setItem(NAV_MARK, String(depth - 1));
  } catch {
    /* ignore */
  }
}

export function useSmartBack(fallbackHref: string) {
  const router = useRouter();
  return () => {
    if (canUseHistoryBack(fallbackHref)) {
      consumeNavMark();
      router.back();
      return;
    }
    router.push(fallbackHref);
  };
}

type BackButtonProps = {
  fallbackHref: string;
  className?: string;
  children: ReactNode;
  "aria-label"?: string;
};

/** Prefer browser history; only jump to fallback when there is no in-app prior page. */
export function HistoryBackButton({
  fallbackHref,
  className,
  children,
  "aria-label": ariaLabel,
}: BackButtonProps) {
  const goBack = useSmartBack(fallbackHref);
  return (
    <button
      type="button"
      onClick={goBack}
      className={className}
      aria-label={ariaLabel}
    >
      {children}
    </button>
  );
}

type BackLinkProps = {
  href: string;
  className?: string;
  children: ReactNode;
  /** When true, click uses history.back when possible instead of always going to href. */
  preferHistory?: boolean;
};

export function HistoryAwareLink({
  href,
  className,
  children,
  preferHistory = true,
}: BackLinkProps) {
  const router = useRouter();
  if (!preferHistory) {
    return (
      <a
        href={href}
        className={className}
        onClick={() => markAppNavigation()}
      >
        {children}
      </a>
    );
  }
  return (
    <button
      type="button"
      className={className}
      onClick={() => {
        if (canUseHistoryBack(href)) {
          consumeNavMark();
          router.back();
          return;
        }
        markAppNavigation();
        router.push(href);
      }}
    >
      {children}
    </button>
  );
}
