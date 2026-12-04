import { getTranslations } from "next-intl/server";
import { PageShell } from "@/components/PageShell";
import { LearnerSignInForm } from "@/components/forms/LearnerSignInForm";

export default async function LearnerLoginPage() {
  const t = await getTranslations("learnerLogin");
  return (
    <PageShell title={t("title")}>
      <p className="text-text-muted">{t("note")}</p>
      <LearnerSignInForm />
    </PageShell>
  );
}
