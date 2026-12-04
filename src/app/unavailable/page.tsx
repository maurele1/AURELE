import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PageShell } from "@/components/PageShell";

export default async function UnavailablePage() {
  const t = await getTranslations("deny");
  return (
    <PageShell title={t("unavailableTitle")}>
      <p role="status">{t("unavailable")}</p>
      <Link href="/" className="underline">{t("backHome")}</Link>
    </PageShell>
  );
}
