import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageShell } from "@/components/PageShell";
import { SignOutButton } from "@/components/forms/SignOutButton";
import { requirePageAccess } from "@/lib/access/server";
import { loadReadiness } from "@/lib/consent/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

// Per-user and gated: always rendered on request, never prerendered.
export const dynamic = "force-dynamic";

const linkClass = "w-fit rounded-md bg-primary px-4 py-2 font-medium text-primary-contrast";

export default async function LearnerHomePage() {
  const access = await requirePageAccess();
  if (access.role === "parent") redirect("/parent");
  if (access.isAdmin) redirect("/admin/testers");
  const t = await getTranslations("learnerHome");
  const admin = createSupabaseAdminClient();
  const [{ data }, readiness] = await Promise.all([
    admin.from("accounts").select("display_name").eq("id", access.userId).single(),
    loadReadiness(admin, access.userId),
  ]);
  if (readiness === "unavailable") redirect("/unavailable");
  return (
    <PageShell title={t("title", { name: data?.display_name ?? "" })}>
      <p role="status" data-readiness={readiness}>{t(`status_${readiness}`)}</p>
      {readiness === "needs_profile" && <Link href="/setup/profile" className={linkClass}>{t("completeProfile")}</Link>}
      {readiness === "needs_agreement" && <Link href="/setup/agreement" className={linkClass}>{t("readAgreement")}</Link>}
      {readiness === "ready" && (
        <div className="flex flex-wrap gap-4">
          <Link href="/setup/profile" className="underline">{t("editProfile")}</Link>
          <Link href="/setup/agreement" className="underline">{t("viewAgreement")}</Link>
        </div>
      )}
      <SignOutButton />
    </PageShell>
  );
}
