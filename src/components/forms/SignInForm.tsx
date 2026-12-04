"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { postJson } from "./postJson";
import { buttonClass, inputClass, labelClass } from "./styles";

export function SignInForm() {
  const router = useRouter();
  const t = useTranslations();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    const res = await postJson("/api/auth/sign-in", { email: form.get("email"), password: form.get("password") });
    if (res.ok) {
      router.replace(typeof res.data.next === "string" ? res.data.next : "/home");
      router.refresh();
      return;
    }
    setError(res.message ?? t("common.networkError"));
    setBusy(false);
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <label className={labelClass}>
        {t("signIn.email")}
        <input name="email" type="email" autoComplete="email" required className={inputClass} />
      </label>
      <label className={labelClass}>
        {t("signIn.password")}
        <input name="password" type="password" autoComplete="current-password" required className={inputClass} />
      </label>
      {error && (
        <p role="alert" className="text-sm text-text">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy} className={buttonClass}>
        {busy ? t("common.working") : t("signIn.submit")}
      </button>
    </form>
  );
}
