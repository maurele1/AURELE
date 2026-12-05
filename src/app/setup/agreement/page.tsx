import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { FixedDocumentView } from "@/components/FixedDocumentView";
import { PageShell } from "@/components/PageShell";
import { AgreementForm } from "@/components/forms/AgreementForm";
import { requirePageAccess } from "@/lib/access/server";
import { loadReadiness } from "@/lib/consent/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { ADULT_TERMS, TEEN_AGREEMENT } from "@/lib/texts/fixed-texts";

// Per-user and gated: always rendered on request, never prerendered.
export const dynamic = "force-dynamic";

export default async function AgreementPage() {
  const access = await requirePageAccess({ role: "learner" });
  const admin = createSupabaseAdminClient();
  const readiness = await loadReadiness(admin, access.userId);
  if (readiness === "unavailable") redirect("/unavailable");
  if (readiness === "needs_profile") redirect("/setup/profile");
  if (readiness === "not_allowed") redirect("/no-access");
  const t = await getTranslations("agreement");

  const { data } = await admin.from("learner_profiles").select("audience, personal_ai_rule").eq("learner_id", access.userId).single();
  const adult = data?.audience === "adult";
  if (!adult && readiness === "needs_parent_permission") {
    return (
      <PageShell title={t("title")}>
        <p role="status">{t("waitingForParent")}</p>
      </PageShell>
    );
  }
  return (
    <PageShell title={t("title")}>
      {readiness === "ready" && <p role="status">{t("alreadyAgreed")}</p>}
      {adult ? (
        <>
          <FixedDocumentView doc={ADULT_TERMS} />
          <AgreementForm
            version={ADULT_TERMS.versionId}
            button={ADULT_TERMS.button}
            personalRule={{ ...ADULT_TERMS.personalRule, initial: (data?.personal_ai_rule as string | null) ?? "" }}
          />
          <p className="text-sm text-text-muted">{t("fullTermsPending")}</p>
        </>
      ) : (
        <>
          <FixedDocumentView doc={TEEN_AGREEMENT} />
          <AgreementForm
            version={TEEN_AGREEMENT.versionId}
            button={TEEN_AGREEMENT.button}
            quiz={{
              question: TEEN_AGREEMENT.quiz.question,
              choices: [TEEN_AGREEMENT.quiz.proposedWrongChoices[0], TEEN_AGREEMENT.quiz.correct, TEEN_AGREEMENT.quiz.proposedWrongChoices[1]],
            }}
          />
        </>
      )}
    </PageShell>
  );
}
