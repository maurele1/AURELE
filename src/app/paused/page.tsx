import { getTranslations } from "next-intl/server";
import { PageShell } from "@/components/PageShell";
import { PAUSED_NOTICE } from "@/lib/texts/fixed-texts";

export default async function PausedPage() {
  const t = await getTranslations("paused");
  return (
    <PageShell title={t("title")}>
      <p role="status" data-text-version={PAUSED_NOTICE.versionId}>
        {PAUSED_NOTICE.text}
      </p>
    </PageShell>
  );
}
