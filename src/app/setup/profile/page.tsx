import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageShell } from "@/components/PageShell";
import { ProfileForm } from "@/components/forms/ProfileForm";
import { requirePageAccess } from "@/lib/access/server";
import { openOptions } from "@/lib/consent/options";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { PRIVACY_NOTICE } from "@/lib/texts/fixed-texts";

// Per-user and gated: always rendered on request, never prerendered.
export const dynamic = "force-dynamic";

export default async function ProfileSetupPage() {
  const access = await requirePageAccess({ role: "learner" });
  const admin = createSupabaseAdminClient();
  const [profile, options] = await Promise.all([
    admin.from("learner_profiles").select("curriculum, level, subjects, language").eq("learner_id", access.userId).maybeSingle(),
    openOptions(admin),
  ]);
  if (profile.error || !options) redirect("/unavailable");
  const t = await getTranslations("profile");
  const p = profile.data;
  return (
    <PageShell title={t("title")}>
      <p>{t("intro")}</p>
      <p role="note" data-version={PRIVACY_NOTICE.versionId} className="rounded-md border border-border bg-surface p-3 text-sm">
        {PRIVACY_NOTICE.text}
      </p>
      <ProfileForm
        creating={!p}
        countries={options.countries}
        languages={options.languages}
        initial={{
          curriculum: p?.curriculum ?? "",
          level: p?.level ?? "",
          subjects: ((p?.subjects as string[] | undefined) ?? []).join(", "),
          language: p?.language ?? "en",
        }}
      />
    </PageShell>
  );
}
