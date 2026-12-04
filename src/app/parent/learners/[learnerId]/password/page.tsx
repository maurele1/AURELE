import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageShell } from "@/components/PageShell";
import { ResetLearnerPasswordForm } from "@/components/forms/ResetLearnerPasswordForm";
import { requirePageAccess } from "@/lib/access/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

// Per-user and gated: always rendered on request, never prerendered.
export const dynamic = "force-dynamic";

export default async function ResetLearnerPasswordPage({ params }: PageProps<"/parent/learners/[learnerId]/password">) {
  const access = await requirePageAccess({ role: "parent" });
  const { learnerId } = await params;
  const admin = createSupabaseAdminClient();
  // Only a learner whose login this parent manages, and who is linked to them.
  const owned = await admin.rpc("parent_managed_login_for", { p_parent_id: access.userId, p_learner_id: learnerId });
  if (owned.error) redirect("/no-access");
  const { data } = await admin.from("accounts").select("display_name").eq("id", learnerId).single();
  const t = await getTranslations("parent");
  return (
    <PageShell title={t("resetTitle", { name: data?.display_name ?? "" })}>
      <ResetLearnerPasswordForm learnerId={learnerId} />
      <Link href="/parent" className="underline">{t("back")}</Link>
    </PageShell>
  );
}
