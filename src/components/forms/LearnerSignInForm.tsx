"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useFormPost } from "./useFormPost";
import { buttonClass, inputClass, labelClass } from "./styles";

export function LearnerSignInForm() {
  const t = useTranslations();
  const router = useRouter();
  const { busy, error, submit } = useFormPost();
  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const res = await submit("/api/auth/learner-sign-in", { username: f.get("username"), password: f.get("password") }, t("common.networkError"));
        if (res.ok) {
          router.replace(typeof res.data.next === "string" ? res.data.next : "/home");
          router.refresh();
        }
      }}
    >
      <label className={labelClass}>
        {t("learnerLogin.username")}
        <input name="username" autoComplete="username" autoCapitalize="none" required className={inputClass} />
      </label>
      <label className={labelClass}>
        {t("learnerLogin.password")}
        <input name="password" type="password" autoComplete="current-password" required className={inputClass} />
      </label>
      {error && <p role="alert" className="text-sm">{error}</p>}
      <button type="submit" disabled={busy} className={buttonClass}>
        {busy ? t("common.working") : t("learnerLogin.submit")}
      </button>
    </form>
  );
}
