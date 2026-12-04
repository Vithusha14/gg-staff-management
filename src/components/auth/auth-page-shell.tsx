import type { ReactNode } from "react";
import { Globe2, ShieldCheck } from "lucide-react";

type AuthPageShellProps = {
  title: string;
  description: string;
  children: ReactNode;
  footer?: ReactNode;
};

export function AuthPageShell({
  title,
  description,
  children,
  footer,
}: AuthPageShellProps) {
  return (
    <main className="auth-shell relative min-h-screen overflow-hidden text-white">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_12%_12%,rgba(37,148,195,0.28),transparent_35%),radial-gradient(ellipse_at_95%_95%,rgba(39,135,190,0.3),transparent_33%)]"
      />

      <div className="relative mx-auto grid min-h-screen w-full max-w-7xl items-center gap-8 px-4 py-8 sm:px-8 lg:grid-cols-[minmax(0,1fr)_460px] lg:gap-16 lg:px-12 lg:py-12">
        <section className="mx-auto w-full max-w-xl lg:mx-0">
          <div className="inline-flex items-center gap-4 rounded-2xl bg-white px-5 py-4 text-slate-800 shadow-xl shadow-black/10 sm:px-7 sm:py-5">
            <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sky-600">
              <Globe2 aria-hidden="true" className="size-8" />
            </span>
            <span>
              <span className="block text-lg font-extrabold tracking-wide text-sky-700 sm:text-xl">
                GLOBAL GUIDANCE
              </span>
              <span className="block text-xs font-medium tracking-[0.08em] text-slate-500 sm:text-sm">
                Command Portal · Colombo, LK
              </span>
            </span>
          </div>

          <h1 className="mt-8 max-w-xl text-3xl font-bold leading-tight tracking-tight sm:mt-10 sm:text-4xl lg:text-5xl">
            Your team&apos;s work,
            <span className="text-sky-400"> moving forward.</span>
          </h1>
          <p className="mt-5 max-w-lg text-base leading-7 text-slate-300 sm:text-lg">
            Sign in to your secure Global Guidance workspace for staff, HR, and
            administration.
          </p>

          <div className="mt-8 hidden items-center gap-3 text-sm text-slate-300 sm:flex">
            <ShieldCheck aria-hidden="true" className="size-5 text-sky-400" />
            <span>Authorized team members only</span>
          </div>
        </section>

        <section
          aria-labelledby="auth-heading"
          className="mx-auto w-full max-w-xl rounded-3xl border border-white/60 bg-white p-6 text-slate-900 shadow-2xl shadow-black/20 sm:p-9 lg:max-w-none lg:p-10"
        >
          <div className="mb-8 text-center">
            <h2
              id="auth-heading"
              className="text-2xl font-bold tracking-tight text-slate-800 sm:text-3xl"
            >
              {title}
            </h2>
            <p className="mt-2 text-sm text-slate-500 sm:text-base">
              {description}
            </p>
          </div>

          {children}

          {footer ? (
            <div className="mt-7 border-t border-slate-100 pt-5 text-center text-xs leading-5 text-slate-500">
              {footer}
            </div>
          ) : null}
        </section>
      </div>
    </main>
  );
}
