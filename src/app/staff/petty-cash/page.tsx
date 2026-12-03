import { PettyCashCenter } from "@/components/petty-cash/petty-cash-center";
import { requireRole } from "@/lib/auth/server";

export default async function StaffPettyCashPage() {
  await requireRole("staff");
  return <PettyCashCenter role="staff" />;
}
