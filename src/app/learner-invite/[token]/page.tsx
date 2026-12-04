import { getTranslations } from "next-intl/server";
import { PageShell } from "@/components/PageShell";
import { LearnerInviteForm } from "@/components/forms/LearnerInviteForm";
import { hashToken, TOKEN_PATTERN } from "@/lib/access/tokens";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { switchState } from "@/lib/switches/server";

// Per-user and gated: always rendered on request, never prerendered.
export const dynamic = "force-dynamic";
export const metadata = { referrer: "no-referrer" as const };

async function openInvitationEmail(token: string): Promise<string | null> {
  if (!TOKEN_PATTERN.test(token)) return null;
  const { data } = await createSupabaseAdminClient()
    .from("learner_invitations")
    .select("email, used_at, expires_at")
    .eq("token_hash", hashToken(token))
    .maybeSingle();
  return data && !data.used_at && new Date(data.expires_at).getTime() > Date.now() ? data.email : null;
}

export default async function LearnerInvitePage({ params }: PageProps<"/learner-invite/[token]">) {
  const { token } = await params;
  const t = await getTranslations();
  if ((await switchState("access.private_testing")) === "unavailable") {
    return (
      <PageShell title={t("deny.unavailableTitle")}>
        <p>{t("deny.unavailable")}</p>
      </PageShell>
    );
  }
  const email = await openInvitationEmail(token);
  if (!email) {
    return (
      <PageShell title={t("learnerInvite.title")}>
        <p role="alert">{t("learnerInvite.invalid")}</p>
      </PageShell>
    );
  }
  return (
    <PageShell title={t("learnerInvite.title")}>
      <p className="text-text-muted">{t("learnerInvite.intro", { email })}</p>
      <LearnerInviteForm token={token} />
    </PageShell>
  );
}
