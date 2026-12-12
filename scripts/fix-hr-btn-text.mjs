import fs from "fs";

const files = [
  "src/app/hr/dashboard/page.tsx",
  "src/app/hr/daily-operations/page.tsx",
  "src/app/hr/leave/page.tsx",
  "src/app/hr/leave/leave-tabs.tsx",
  "src/app/hr/policies/policies-view.tsx",
  "src/app/hr/payslips/page.tsx",
];

for (const f of files) {
  let c = fs.readFileSync(f, "utf8");
  const before = c;
  c = c.replaceAll(
    "bg-sky-500 px-4 py-2 text-sm font-semibold text-[var(--text-primary)]",
    "bg-sky-500 px-4 py-2 text-sm font-semibold text-white",
  );
  c = c.replaceAll(
    "bg-sky-500 py-2.5 text-center text-sm font-semibold text-[var(--text-primary)]",
    "bg-sky-500 py-2.5 text-center text-sm font-semibold text-white",
  );
  c = c.replaceAll(
    "bg-sky-500 px-4 py-2 font-medium text-[var(--text-primary)]",
    "bg-sky-500 px-4 py-2 font-medium text-white",
  );
  c = c.replaceAll(
    "bg-sky-500 px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)]",
    "bg-sky-500 px-3 py-1.5 text-xs font-semibold text-white",
  );
  c = c.replaceAll(
    "bg-sky-500 px-4 py-2 text-sm font-semibold text-[var(--text-primary)] transition-colors hover:bg-sky-600",
    "bg-sky-500 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-sky-600",
  );
  c = c.replaceAll(
    "from-violet-500 to-blue-500 text-sm font-semibold text-[var(--text-primary)]",
    "from-violet-500 to-blue-500 text-sm font-semibold text-white",
  );
  c = c.replaceAll(
    '? "border-sky-400 bg-sky-500 text-[var(--text-primary)]"',
    '? "border-sky-400 bg-sky-500 text-white"',
  );
  c = c.replaceAll(
    "inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-[var(--text-primary)]",
    "inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-white",
  );
  if (c !== before) {
    fs.writeFileSync(f, c);
    console.log("updated", f);
  } else {
    console.log("no change", f);
  }
}
