import type { ReactNode } from "react";
import { BrandLogo } from "@/components/brand/brand-logo";
import { ThemeToggle } from "@/components/dashboard/theme-toggle";

const HIGHLIGHTS = [
  { value: "500+", label: "Students Placed" },
  { value: "120+", label: "Partner Universities" },
  { value: "12", label: "Countries" },
];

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

      <div className="absolute right-4 top-4 z-10 sm:right-6 sm:top-6">
        <ThemeToggle />
      </div>

      <div className="relative mx-auto grid min-h-screen w-full max-w-7xl items-center gap-10 px-4 pb-8 pt-16 sm:px-8 lg:grid-cols-[minmax(0,1fr)_440px] lg:gap-12 lg:px-12 lg:py-12 xl:grid-cols-[minmax(0,1fr)_460px] xl:gap-16">
        <section className="mx-auto w-full max-w-xl lg:mx-0 lg:max-w-2xl">
          <BrandLogo
            className="w-full max-w-[280px] sm:max-w-[360px] lg:max-w-[380px] xl:max-w-[420px]"
            sizes="(min-width: 1280px) 420px, (min-width: 640px) 380px, 280px"
            eager
          />

          <h1 className="mt-8 text-3xl font-bold leading-tight tracking-tight text-[var(--text-primary)] sm:mt-10 sm:text-4xl xl:text-[2.5rem]">
            Your gateway to{" "}
            <span className="whitespace-nowrap text-[#0b7fb0] dark:text-[#3aa6dc]">global education</span>{" "}
            excellence.
          </h1>
          <p className="mt-4 max-w-xl text-base leading-7 text-[var(--text-secondary)] sm:mt-5 sm:text-lg sm:leading-8">
            Welcome back to the Global Guidance Command Portal - a unified workspace for our
            admissions, business development, counselling and operations teams to deliver
            world-class service to every student.
          </p>

          <dl className="mt-6 grid max-w-xl grid-cols-3 gap-2 sm:mt-8 sm:gap-4">
            {HIGHLIGHTS.map((item) => (
              <div
                key={item.label}
                className="flex flex-col-reverse justify-end gap-1 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] px-3 py-3 shadow-sm sm:px-4 sm:py-4 dark:border-white/15 dark:bg-white/[0.06]"
              >
                <dt className="text-[11px] leading-4 text-[var(--text-secondary)] sm:text-sm sm:leading-5">
                  {item.label}
                </dt>
                <dd className="text-xl font-bold text-[#0b7fb0] sm:text-3xl dark:text-[#4fb0e3]">
                  {item.value}
                </dd>
              </div>
            ))}
          </dl>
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
