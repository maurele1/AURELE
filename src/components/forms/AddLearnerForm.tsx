"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useFormPost } from "./useFormPost";
import { buttonClass, inputClass, labelClass } from "./styles";

export function AddLearnerForm() {
  const t = useTranslations();
  const router = useRouter();
  const { busy, error, submit } = useFormPost();
  const [method, setMethod] = useState<"username" | "email">("username");
  const [link, setLink] = useState<{ link: string; expiresAt: string } | null>(null);

  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const base = { displayName: f.get("displayName"), birthDate: f.get("birthDate"), country: f.get("country"), method };
        const body = method === "username" ? { ...base, username: f.get("username"), password: f.get("password") } : { ...base, email: f.get("email") };
        const res = await submit("/api/parent/learners", body, t("common.networkError"));
        if (!res.ok) return;
        if (method === "email") setLink({ link: String(res.data.link), expiresAt: String(res.data.expiresAt) });
        else {
          router.replace("/parent");
          router.refresh();
        }
      }}
    >
      <label className={labelClass}>
        {t("parent.name")}
        <input name="displayName" required maxLength={80} className={inputClass} />
      </label>
      <label className={labelClass}>
        {t("parent.birthDate")}
        <input name="birthDate" type="date" required className={inputClass} />
      </label>
      <label className={labelClass}>
        {t("parent.country")}
        <select name="country" defaultValue="US" className={inputClass}>
          <option value="US">{t("parent.countryUS")}</option>
        </select>
      </label>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm">{t("parent.method")}</legend>
        <label className="flex items-center gap-2 text-sm">
          <input type="radio" name="method" checked={method === "username"} onChange={() => setMethod("username")} />
          {t("parent.methodUsername")}
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="radio" name="method" checked={method === "email"} onChange={() => setMethod("email")} />
          {t("parent.methodEmail")}
        </label>
      </fieldset>
      {method === "username" ? (
        <>
          <label className={labelClass}>
            {t("parent.username")}
            <input name="username" autoCapitalize="none" required className={inputClass} aria-describedby="username-help" />
            <span id="username-help" className="text-text-muted">{t("parent.usernameHelp")}</span>
          </label>
          <label className={labelClass}>
            {t("parent.password")}
            <input name="password" type="password" autoComplete="new-password" required minLength={12} className={inputClass} />
          </label>
        </>
      ) : (
        <label className={labelClass}>
          {t("parent.email")}
          <input name="email" type="email" required className={inputClass} />
        </label>
      )}
      {error && <p role="alert" className="text-sm">{error}</p>}
      {link && (
        <div className="flex flex-col gap-2 rounded-md border border-border bg-surface-muted p-3 text-sm" data-testid="learner-invitation-link">
          <p>{t("parent.inviteLink", { date: new Date(link.expiresAt).toLocaleDateString("en-US") })}</p>
          <code className="break-all">{link.link}</code>
        </div>
      )}
      <button type="submit" disabled={busy} className={buttonClass}>
        {busy ? t("common.working") : t("parent.submit")}
      </button>
    </form>
  );
}
