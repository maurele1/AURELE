"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useFormPost } from "./useFormPost";
import { buttonClass, inputClass, labelClass } from "./styles";

export function MagicLinkForm() {
  const t = useTranslations();
  const { busy, error, submit } = useFormPost();
  const [sent, setSent] = useState<string | null>(null);
  return (
    <form
      className="flex flex-col gap-3"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const res = await submit("/api/auth/magic-link", { email: f.get("magicEmail") }, t("common.networkError"));
        if (res.ok) setSent(String(res.data.message));
      }}
    >
      <label className={labelClass}>
        {t("signIn.email")}
        <input name="magicEmail" type="email" autoComplete="email" required className={inputClass} />
      </label>
      {error && <p role="alert" className="text-sm">{error}</p>}
      {sent && <p role="status" className="text-sm">{sent}</p>}
      <button type="submit" disabled={busy} className={buttonClass}>
        {busy ? t("common.working") : t("signIn.magicSubmit")}
      </button>
    </form>
  );
}
