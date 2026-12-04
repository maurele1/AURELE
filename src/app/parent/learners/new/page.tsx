import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PageShell } from "@/components/PageShell";
import { AddLearnerForm } from "@/components/forms/AddLearnerForm";
import { requirePageAccess } from "@/lib/access/server";

// Per-user and gated: always rendered on request, never prerendered.
export const dynamic = "force-dynamic";

export default async function AddLearnerPage() {
  await requirePageAccess({ role: "parent" });
  const t = await getTranslations("parent");
  return (
    <PageShell title={t("addTitle")}>
      <AddLearnerForm />
      <Link href="/parent" className="underline">{t("back")}</Link>
    </PageShell>
  );
}
