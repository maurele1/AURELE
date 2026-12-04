"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useFormPost } from "./useFormPost";
import { buttonClass, inputClass, labelClass } from "./styles";

export function ResetLearnerPasswordForm({ learnerId }: { learnerId: string }) {
  const t = useTranslations();
  const { busy, error, submit } = useFormPost();
  const [done, setDone] = useState(false);
  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const f = new FormData(form);
        const res = await submit(`/api/parent/learners/${learnerId}/password`, { password: f.get("password") }, t("common.networkError"));
        if (res.ok) {
          setDone(true);
          form.reset();
        }
      }}
    >
      <label className={labelClass}>
        {t("parent.password")}
        <input name="password" type="password" autoComplete="new-password" required minLength={12} className={inputClass} />
      </label>
      {error && <p role="alert" className="text-sm">{error}</p>}
      {done && <p role="status" className="text-sm">{t("parent.resetDone")}</p>}
      <button type="submit" disabled={busy} className={buttonClass}>
        {busy ? t("common.working") : t("parent.resetSubmit")}
      </button>
    </form>
  );
}
