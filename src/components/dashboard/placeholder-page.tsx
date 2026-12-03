import { ArrowUpRight, Construction } from "lucide-react";

type PlaceholderPageProps = {
  title: string;
  description: string;
};

export function PlaceholderPage({
  title,
  description,
}: PlaceholderPageProps) {
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-100 bg-gradient-to-r from-[#0b1830] to-[#123b62] px-6 py-7 text-white sm:px-8">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-sky-300">
          Portal module
        </p>
        <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
          {title}
        </h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-300">
          {description}
        </p>
      </div>
      <div className="flex flex-col gap-5 p-6 sm:flex-row sm:items-center sm:p-8">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-100">
          <Construction aria-hidden="true" className="size-5" />
        </span>
        <div>
          <p className="font-semibold text-slate-900">Not implemented yet</p>
          <p className="mt-1 text-sm leading-6 text-slate-600">
            This page is a navigation placeholder only. It does not display
            sample records or claim to perform unfinished workflows.
          </p>
        </div>
        <ArrowUpRight
          aria-hidden="true"
          className="ml-auto hidden size-5 shrink-0 text-slate-300 sm:block"
        />
      </div>
    </section>
  );
}
