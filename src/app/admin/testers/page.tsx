import { getTranslations } from "next-intl/server";
import { PageShell } from "@/components/PageShell";
import { InviteTesterForm } from "@/components/forms/InviteTesterForm";
import { RevokeTesterButton } from "@/components/forms/RevokeTesterButton";
import { SignOutButton } from "@/components/forms/SignOutButton";
import { requirePageAccess } from "@/lib/access/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

// Per-user and gated: always rendered on request, never prerendered.
export const dynamic = "force-dynamic";

const date = (iso: string) => new Date(iso).toLocaleDateString("en-US");

function invitationStatus(inv: { used_at: string | null; expires_at: string }): "statusUsed" | "statusExpired" | "statusOpen" {
  if (inv.used_at) return "statusUsed";
  return new Date(inv.expires_at).getTime() <= Date.now() ? "statusExpired" : "statusOpen";
}

export default async function AdminTestersPage() {
  await requirePageAccess({ admin: true });
  const t = await getTranslations("admin");
  const admin = createSupabaseAdminClient();
  const [invitations, testers] = await Promise.all([
    admin.from("tester_invitations").select("id, email, expires_at, used_at, created_at").order("created_at", { ascending: false }).limit(100),
    admin.from("approved_testers").select("account_id, approved_at, revoked_at, accounts!approved_testers_account_id_fkey(display_name, role)").order("approved_at", { ascending: false }),
  ]);

  return (
    <PageShell title={t("testersTitle")}>
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t("inviteTitle")}</h2>
        <InviteTesterForm />
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">{t("invitationsTitle")}</h2>
        {!invitations.data?.length ? (
          <p className="text-text-muted">{t("none")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr>
                  <th className="py-1 pr-3">{t("colEmail")}</th>
                  <th className="py-1 pr-3">{t("colStatus")}</th>
                  <th className="py-1">{t("colExpires")}</th>
                </tr>
              </thead>
              <tbody>
                {invitations.data.map((inv) => (
                  <tr key={inv.id} className="border-t border-border">
                    <td className="py-1 pr-3 break-all">{inv.email}</td>
                    <td className="py-1 pr-3">
                      {t(invitationStatus(inv))}
                    </td>
                    <td className="py-1">{date(inv.expires_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">{t("testersListTitle")}</h2>
        {!testers.data?.length ? (
          <p className="text-text-muted">{t("none")}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {testers.data.map((row) => {
              const acc = (Array.isArray(row.accounts) ? row.accounts[0] : row.accounts) as { display_name: string; role: string } | null;
              return (
                <li key={row.account_id} className="flex flex-col gap-1 border-t border-border py-2 sm:flex-row sm:items-center sm:justify-between">
                  <span>
                    {acc?.display_name} · {row.revoked_at ? t("statusRevoked") : t("statusActive")} · {t("colSince")} {date(row.approved_at)}
                  </span>
                  {!row.revoked_at && acc?.role !== "platform_admin" && <RevokeTesterButton accountId={row.account_id} />}
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <SignOutButton />
    </PageShell>
  );
}
