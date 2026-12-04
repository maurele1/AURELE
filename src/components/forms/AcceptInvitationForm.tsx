"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { postJson } from "./postJson";
import { buttonClass, inputClass, labelClass } from "./styles";

export function AcceptInvitationForm({ token, email }: { token: string; email: string }) {
  const router = useRouter();
  const t = useTranslations();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    const res = await postJson("/api/invitations/accept", {
      token,
      displayName: form.get("displayName"),
      password: form.get("password"),
    });
    if (res.ok) {
      router.replace("/home");
      router.refresh();
      return;
    }
    setError(res.message ?? t("common.networkError"));
    setBusy(false);
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <label className={labelClass}>
        {t("invite.email")}
        <input value={email} readOnly className={`${inputClass} bg-surface-muted`} />
      </label>
      <label className={labelClass}>
        {t("invite.displayName")}
        <input name="displayName" autoComplete="name" required maxLength={80} className={inputClass} />
      </label>
      <label className={labelClass}>
        {t("invite.password")}
        <input name="password" type="password" autoComplete="new-password" required minLength={12} className={inputClass} />
      </label>
      <p className="text-sm text-text-muted">{t("invite.adultsOnly")}</p>
      {error && (
        <p role="alert" className="text-sm text-text">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy} className={buttonClass}>
        {busy ? t("common.working") : t("invite.submit")}
      </button>
    </form>
  );
}
