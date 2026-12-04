"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { postJson } from "./postJson";
import { buttonClass, inputClass, labelClass } from "./styles";

export function InviteTesterForm() {
  const t = useTranslations();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ link: string; expiresAt: string } | null>(null);
  const [copied, setCopied] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formEl = e.currentTarget;
    const form = new FormData(formEl);
    setBusy(true);
    setError(null);
    setCopied(false);
    const res = await postJson("/api/admin/invitations", { email: form.get("email"), role: form.get("role") });
    setBusy(false);
    if (res.ok) {
      setCreated({ link: String(res.data.link), expiresAt: String(res.data.expiresAt) });
      formEl.reset();
    } else {
      setError(res.message ?? t("common.networkError"));
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <form onSubmit={onSubmit} className="flex flex-col gap-3 sm:flex-row sm:items-end" noValidate>
        <label className={`${labelClass} flex-1`}>
          {t("admin.inviteEmail")}
          <input name="email" type="email" required className={inputClass} />
        </label>
        <label className={labelClass}>
          {t("admin.inviteRole")}
          <select name="role" defaultValue="learner" className={inputClass}>
            <option value="learner">{t("admin.roleLearner")}</option>
            <option value="parent">{t("admin.roleParent")}</option>
          </select>
        </label>
        <button type="submit" disabled={busy} className={buttonClass}>
          {busy ? t("common.working") : t("admin.inviteSubmit")}
        </button>
      </form>
      {error && (
        <p role="alert" className="text-sm">
          {error}
        </p>
      )}
      {created && (
        <div className="flex flex-col gap-2 rounded-md border border-border bg-surface-muted p-3 text-sm" data-testid="invitation-link">
          <p>{t("admin.inviteLinkLabel", { date: new Date(created.expiresAt).toLocaleDateString("en-US") })}</p>
          <code className="break-all">{created.link}</code>
          <button
            type="button"
            className="w-fit rounded-md border border-border px-3 py-1"
            onClick={async () => {
              await navigator.clipboard?.writeText(created.link).catch(() => undefined);
              setCopied(true);
            }}
          >
            {copied ? t("admin.copied") : t("admin.copy")}
          </button>
        </div>
      )}
    </div>
  );
}
