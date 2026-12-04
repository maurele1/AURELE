import { getTranslations } from "next-intl/server";
import { PageShell } from "@/components/PageShell";
import { SignOutButton } from "@/components/forms/SignOutButton";
import { requirePageAccess } from "@/lib/access/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

// Per-user and gated: always rendered on request, never prerendered.
export const dynamic = "force-dynamic";

export default async function LearnerHomePage() {
  const access = await requirePageAccess();
  const t = await getTranslations("learnerHome");
  const { data } = await createSupabaseAdminClient().from("accounts").select("display_name").eq("id", access.userId).single();
  return (
    <PageShell title={t("title", { name: data?.display_name ?? "" })}>
      <p>{t("body")}</p>
      <SignOutButton />
    </PageShell>
  );
}
