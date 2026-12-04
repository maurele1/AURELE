import { getTranslations } from "next-intl/server";
import { PageShell } from "@/components/PageShell";
import { AcceptInvitationForm } from "@/components/forms/AcceptInvitationForm";
import { findOpenInvitation } from "@/lib/access/invitations";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { switchState } from "@/lib/switches/server";

// Per-user and gated: always rendered on request, never prerendered.
export const dynamic = "force-dynamic";

export const metadata = { referrer: "no-referrer" as const };

export default async function InvitePage({ params }: PageProps<"/invite/[token]">) {
  const { token } = await params;
  const t = await getTranslations();

  if ((await switchState("access.private_testing")) === "unavailable") {
    return (
      <PageShell title={t("deny.unavailableTitle")}>
        <p>{t("deny.unavailable")}</p>
      </PageShell>
    );
  }

  const invitation = await findOpenInvitation(createSupabaseAdminClient(), token);
  if (invitation === "lookup_failed") {
    return (
      <PageShell title={t("deny.unavailableTitle")}>
        <p>{t("deny.unavailable")}</p>
      </PageShell>
    );
  }
  if (!invitation) {
    return (
      <PageShell title={t("invite.title")}>
        <p role="alert">{t("invite.invalid")}</p>
      </PageShell>
    );
  }
  return (
    <PageShell title={t("invite.title")}>
      <p className="text-text-muted">{t("invite.intro")}</p>
      <AcceptInvitationForm token={token} email={invitation.email} />
    </PageShell>
  );
}
