"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useFormPost } from "./useFormPost";
import { buttonClass, inputClass, labelClass } from "./styles";

export function LearnerInviteForm({ token }: { token: string }) {
  const t = useTranslations();
  const { busy, error, submit } = useFormPost();
  const [done, setDone] = useState<string | null>(null);
  if (done) return <p role="status">{done}</p>;
  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const res = await submit("/api/learner-invitations/accept", { token, password: f.get("password") }, t("common.networkError"));
        if (res.ok) setDone(String(res.data.message));
      }}
    >
      <label className={labelClass}>
        {t("learnerInvite.password")}
        <input name="password" type="password" autoComplete="new-password" required minLength={12} className={inputClass} />
      </label>
      {error && <p role="alert" className="text-sm">{error}</p>}
      <button type="submit" disabled={busy} className={buttonClass}>
        {busy ? t("common.working") : t("learnerInvite.submit")}
      </button>
    </form>
  );
}
