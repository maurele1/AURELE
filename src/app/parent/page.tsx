import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PageShell } from "@/components/PageShell";
import { SignOutButton } from "@/components/forms/SignOutButton";
import { requirePageAccess } from "@/lib/access/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { PARENT_PERMISSION } from "@/lib/texts/fixed-texts";

// Per-user and gated: always rendered on request, never prerendered.
export const dynamic = "force-dynamic";

export default async function ParentHomePage() {
  const access = await requirePageAccess({ role: "parent" });
  const t = await getTranslations("parent");
  const admin = createSupabaseAdminClient();
  const links = await admin.from("parent_links").select("learner_id").eq("parent_id", access.userId);
  const ids = (links.data ?? []).map((l) => l.learner_id as string);
  const [accounts, profiles, permissions] = ids.length
    ? await Promise.all([
        admin.from("accounts").select("id, display_name, login_kind").in("id", ids),
        admin.from("learner_profiles").select("learner_id, audience").in("learner_id", ids),
        admin.from("consents").select("learner_id, text_version").eq("kind", "parent_permission").is("withdrawn_at", null).in("learner_id", ids),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }];
  const audienceOf = new Map((profiles.data ?? []).map((p) => [p.learner_id, p.audience as string]));
  const permitted = new Set(
    (permissions.data ?? []).filter((c) => c.text_version === PARENT_PERMISSION.versionId).map((c) => c.learner_id as string),
  );

  return (
    <PageShell title={t("title")}>
      {!accounts.data?.length ? (
        <p className="text-text-muted">{t("none")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {accounts.data.map((a) => (
            <li key={a.id} className="flex flex-col gap-1 border-t border-border py-2 sm:flex-row sm:items-center sm:justify-between">
              <span>
                {a.display_name} · {audienceOf.get(a.id) ? t(`audience_${audienceOf.get(a.id)}` as "audience_adult") : ""} ·{" "}
                {a.login_kind === "parent_managed" ? t("loginUsername") : t("loginEmail")}
              </span>
              <span className="flex flex-wrap gap-4">
                {audienceOf.get(a.id) === "teen_13_17" && (
                  <Link href={`/parent/learners/${a.id}/permission`} className="underline">
                    {permitted.has(a.id) ? t("permissionGiven") : t("permissionNotGiven")}
                  </Link>
                )}
                {a.login_kind === "parent_managed" && (
                  <Link href={`/parent/learners/${a.id}/password`} className="underline">
                    {t("resetPassword")}
                  </Link>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      <Link href="/parent/learners/new" className="w-fit rounded-md bg-primary px-4 py-2 font-medium text-primary-contrast">
        {t("add")}
      </Link>
      <SignOutButton />
    </PageShell>
  );
}
