"use client";

import { startImpersonation } from "@/app/admin/staff/impersonation-actions";

export function ImpersonationStartForm({ subjectId }: { subjectId: string }) {
  return (
    <form
      action={async (formData) => {
        const result = await startImpersonation(formData);
        if (result?.path) window.location.assign(result.path);
      }}
    >
      <input type="hidden" name="subjectId" value={subjectId} />
      <button
        type="submit"
        className="inline-flex h-9 w-full items-center justify-center rounded-lg bg-sky-800 px-4 text-xs font-bold text-white hover:bg-sky-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700 sm:w-auto"
      >
        Impersonate
      </button>
    </form>
  );
}
