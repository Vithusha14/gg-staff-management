import { z } from "zod";
import { agreementSource, endLiveView, getMonitoringStatus, monitoringJson, withMonitoredUser } from "@/lib/monitoring/server";

const input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("accept"), version: z.number().int().positive(), agreement: z.string().max(8000) }),
  z.object({ action: z.literal("withdraw") }),
]);

export async function POST(request: Request) {
  return withMonitoredUser(request, async (db, profile) => {
    const parsed = input.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return monitoringJson({ error: "Invalid request." }, 400);
    const choice = parsed.data;
    const close = () => db.from("staff_monitoring_consents").update({ withdrawn_at: new Date().toISOString() }).eq("user_id", profile.id).is("withdrawn_at", null);

    if (choice.action === "withdraw") {
      const { error } = await close();
      if (error) return monitoringJson({ error: "Your agreement could not be withdrawn. Try again." }, 500);
      await endLiveView(db, profile.id);
      return monitoringJson(await getMonitoringStatus(db, profile));
    }

    const current = await getMonitoringStatus(db, profile);
    if (current.state === "off") return monitoringJson(current);
    const { settings } = current;
    const text = agreementSource(settings);
    if (choice.version !== settings.version || choice.agreement !== text) {
      return monitoringJson({ error: "The agreement was updated. Please read the new version.", status: current }, 409);
    }
    if (current.state === "agreed") return monitoringJson(current);
    const closed = await close();
    if (closed.error) return monitoringJson({ error: "Your agreement could not be saved. Try again." }, 500);
    const { error } = await db.from("staff_monitoring_consents").insert({ user_id: profile.id, agreement_version: settings.version, agreement_text: text });
    if (error) {
      const after = error.code === "23505" ? await getMonitoringStatus(db, profile) : null;
      if (after?.state === "agreed") return monitoringJson(after);
      return monitoringJson({ error: "Your agreement could not be saved. Try again." }, 500);
    }
    return monitoringJson(await getMonitoringStatus(db, profile));
  });
}
