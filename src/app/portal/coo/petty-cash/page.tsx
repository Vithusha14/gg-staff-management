import type { Metadata } from "next";
import { PettyCashCenter } from "@/components/petty-cash/petty-cash-center";
import { requirePosition } from "@/lib/positions/access";

export const instant = false;

export const metadata: Metadata = { title: "COO Petty Cash | Global Guidance" };

export default async function CooPettyCashPage() {
  const profile = await requirePosition(["coo"]);
  const role = profile.role === "staff" ? "staff" : profile.role === "admin" ? "admin" : "hr_manager";
  return <PettyCashCenter role={role} />;
}
