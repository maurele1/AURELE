import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PageShell } from "@/components/PageShell";

export default async function NoAccessPage() {
  const t = await getTranslations("deny");
  return (
    <PageShell title={t("noAccessTitle")}>
      <p role="status">{t("noAccess")}</p>
      <Link href="/" className="underline">{t("backHome")}</Link>
    </PageShell>
  );
}
