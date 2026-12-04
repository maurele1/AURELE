import { getTranslations } from "next-intl/server";
import { PageShell } from "@/components/PageShell";
import { requirePageAccess } from "@/lib/access/server";
import { switchState } from "@/lib/switches/server";

// Per-user and gated: always rendered on request, never prerendered.
export const dynamic = "force-dynamic";

/** Reachable by the admin even when settings cannot load, so problems can be diagnosed. */
export default async function AdminStatusPage() {
  await requirePageAccess({ admin: true, adminStatusView: true });
  const t = await getTranslations("admin");
  const state = await switchState("access.private_testing");
  const label = state === "on" ? t("stateOn") : state === "off" ? t("stateOff") : t("stateUnavailable");
  return (
    <PageShell title={t("statusTitle")}>
      <p role="status">{state === "unavailable" ? t("settingsUnavailable") : t("settingsLoaded")}</p>
      <p>{t("privateTesting", { state: label })}</p>
    </PageShell>
  );
}
