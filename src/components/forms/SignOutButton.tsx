"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

export function SignOutButton() {
  const router = useRouter();
  const t = useTranslations("common");
  return (
    <button
      type="button"
      className="w-fit rounded-md border border-border px-3 py-1 text-sm"
      onClick={async () => {
        await fetch("/api/auth/sign-out", { method: "POST" }).catch(() => undefined);
        router.replace("/sign-in");
        router.refresh();
      }}
    >
      {t("signOut")}
    </button>
  );
}
