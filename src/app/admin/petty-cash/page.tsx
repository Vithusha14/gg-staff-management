import { PettyCashCenter } from "@/components/petty-cash/petty-cash-center";
import { requireRole } from "@/lib/auth/server";

export default async function AdminPettyCashPage() {
  await requireRole("admin");
  return <PettyCashCenter role="admin" />;
}
