import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { FixedDocumentView } from "@/components/FixedDocumentView";
import { PageShell } from "@/components/PageShell";
import { PermissionForm } from "@/components/forms/PermissionForm";
import { requirePageAccess } from "@/lib/access/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { PARENT_PERMISSION } from "@/lib/texts/fixed-texts";

// Per-user and gated: always rendered on request, never prerendered.
export const dynamic = "force-dynamic";

export default async function ParentPermissionPage({ params }: PageProps<"/parent/learners/[learnerId]/permission">) {
  const access = await requirePageAccess({ role: "parent" });
  const { learnerId } = await params;
  const admin = createSupabaseAdminClient();
  // Only a learner linked to this signed-in parent.
  const link = await admin.from("parent_links").select("learner_id").eq("parent_id", access.userId).eq("learner_id", learnerId).maybeSingle();
  if (link.error) redirect("/unavailable");
  if (!link.data) redirect("/no-access");

  const [account, profile, consent] = await Promise.all([
    admin.from("accounts").select("display_name").eq("id", learnerId).single(),
    admin.from("learner_profiles").select("audience").eq("learner_id", learnerId).single(),
    admin.from("consents").select("text_version, given_at").eq("learner_id", learnerId).eq("kind", "parent_permission").is("withdrawn_at", null).maybeSingle(),
  ]);
  if (account.error || profile.error || consent.error) redirect("/unavailable");
  const t = await getTranslations("permission");
  const name = account.data.display_name as string;
  const given = consent.data?.text_version === PARENT_PERMISSION.versionId;

  return (
    <PageShell title={t("title", { name })}>
      {profile.data.audience === "child_10_12" ? (
        <p role="status">{t("childLocked")}</p>
      ) : (
        <>
          <p role="status" className="font-medium">{given ? t("statusGiven") : t("statusNotGiven")}</p>
          <FixedDocumentView doc={PARENT_PERMISSION} learnerName={name} />
          <PermissionForm learnerId={learnerId} version={PARENT_PERMISSION.versionId} given={given} giveLabel={PARENT_PERMISSION.button} />
          <p className="text-sm text-text-muted">{t("linksPending")}</p>
        </>
      )}
      <Link href="/parent" className="underline">{t("back")}</Link>
    </PageShell>
  );
}
