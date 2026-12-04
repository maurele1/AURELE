import { getTranslations } from "next-intl/server";
import { PageShell } from "@/components/PageShell";
import { SignInForm } from "@/components/forms/SignInForm";

export default async function SignInPage() {
  const t = await getTranslations("signIn");
  return (
    <PageShell title={t("title")}>
      <p className="text-text-muted">{t("note")}</p>
      <SignInForm />
    </PageShell>
  );
}
