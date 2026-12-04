import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PageShell } from "@/components/PageShell";
import { MagicLinkForm } from "@/components/forms/MagicLinkForm";
import { SignInForm } from "@/components/forms/SignInForm";

export default async function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  const t = await getTranslations("signIn");
  const { link } = await searchParams;
  return (
    <PageShell title={t("title")}>
      <p className="text-text-muted">{t("note")}</p>
      {link === "expired" && <p role="alert">{t("linkExpired")}</p>}
      <SignInForm />
      <section className="flex flex-col gap-3 border-t border-border pt-6">
        <h2 className="text-lg font-semibold">{t("magicTitle")}</h2>
        <MagicLinkForm />
      </section>
      <Link href="/learner-login" className="underline">
        {t("learnerLink")}
      </Link>
    </PageShell>
  );
}
