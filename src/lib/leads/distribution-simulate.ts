import {
  getDistributionStaffName,
  type LeadDistributionData,
} from "@/lib/leads/distribution";

type Ready = Extract<LeadDistributionData, { ok: true }>;

export type DistributionSimulation = {
  ruleName: string | null;
  assignee: string | null;
  message: string;
};

const norm = (value: string) => value.trim().toLowerCase();

/**
 * Read-only "who would get it?" check. Mirrors the SQL engine:
 * first matching rule -> eligible pool members -> capacity -> method.
 * (Approved leave is checked only when a real run happens.)
 */
export function simulateDistribution(
  data: Ready,
  input: { source: string; course: string },
): DistributionSimulation {
  const source = norm(input.source);
  const course = norm(input.course);

  const rule =
    [...data.rules]
      .filter((item) => item.enabled)
      .sort((a, b) => a.sort_order - b.sort_order)
      .find(
        (item) =>
          (!item.match_source || source.includes(norm(item.match_source))) &&
          (!item.match_course || course.includes(norm(item.match_course))),
      ) ?? null;

  const openByStaff = new Map(data.counts.staff.map((item) => [item.staff_id, item.open_leads]));
  const staffById = new Map(data.staff.map((person) => [person.id, person]));

  const candidates = data.pool
    .filter((entry) => {
      const person = staffById.get(entry.staff_id);
      if (!entry.enabled || !person || person.employment_status !== "active") return false;
      if (rule && !rule.target_staff_ids.includes(entry.staff_id)) return false;
      if (entry.courses.length && !entry.courses.some((item) => norm(item) === course)) return false;
      if (entry.sources.length && !entry.sources.some((item) => norm(item) === source)) return false;
      const open = openByStaff.get(entry.staff_id) ?? 0;
      return open < (entry.max_open_leads ?? data.settings.max_open_leads);
    })
    .map((entry) => ({
      entry,
      person: staffById.get(entry.staff_id)!,
      open: openByStaff.get(entry.staff_id) ?? 0,
    }));

  const last = data.settings.last_assigned_staff_id;
  const nameOf = (person: (typeof candidates)[number]["person"]) => getDistributionStaffName(person);

  candidates.sort((a, b) => {
    if (data.settings.assignment_method === "fewest_open" && a.open !== b.open) {
      return a.open - b.open;
    }
    if (data.settings.assignment_method === "round_robin" && last) {
      const aBefore = a.entry.staff_id <= last ? 1 : 0;
      const bBefore = b.entry.staff_id <= last ? 1 : 0;
      if (aBefore !== bBefore) return aBefore - bBefore;
    }
    return nameOf(a.person).localeCompare(nameOf(b.person)) || a.entry.staff_id.localeCompare(b.entry.staff_id);
  });

  const winner = candidates[0];
  if (!winner) {
    return {
      ruleName: rule?.name ?? null,
      assignee: null,
      message: "Nobody in the pool can take this lead right now (check pool, limits and specialities).",
    };
  }
  return {
    ruleName: rule?.name ?? null,
    assignee: nameOf(winner.person),
    message: rule ? `Matched rule "${rule.name}".` : "No rule matched, so the default way of choosing was used.",
  };
}