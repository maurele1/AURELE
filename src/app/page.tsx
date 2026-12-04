import Link from "next/link";
import { getTranslations } from "next-intl/server";

export default async function HomePage() {
  const t = await getTranslations();
  return (
    <main className="mx-auto flex w-full max-w-[720px] flex-1 flex-col justify-center gap-4 px-4 py-12">
      <p className="w-fit rounded-full border border-border bg-surface-muted px-3 py-1 text-sm text-text-muted">
        {t("home.prototypeBadge")}
      </p>
      <h1 className="text-3xl font-semibold text-text sm:text-4xl">{t("app.name")}</h1>
      <p className="text-lg text-text">{t("app.tagline")}</p>
      <p className="text-text-muted">{t("home.comingSoon")}</p>
      <Link href="/sign-in" className="w-fit rounded-md bg-primary px-4 py-2 font-medium text-primary-contrast">
        {t("home.signIn")}
      </Link>
    </main>
  );
}
