"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useFormPost } from "./useFormPost";
import { buttonClass } from "./styles";

/** Parent: give (T4 button) or withdraw permission for a linked teen. */
export function PermissionForm(props: { learnerId: string; version: string; given: boolean; giveLabel: string }) {
  const t = useTranslations();
  const router = useRouter();
  const { busy, error, submit } = useFormPost();
  const url = `/api/parent/learners/${props.learnerId}/permission`;
  return (
    <div className="flex flex-col gap-3">
      {error && <p role="alert" className="text-sm">{error}</p>}
      {props.given ? (
        <button
          type="button"
          disabled={busy}
          className="w-fit rounded-md border border-border px-4 py-2 font-medium disabled:opacity-60"
          onClick={async () => {
            const res = await submit(url, { action: "withdraw" }, t("common.networkError"));
            if (res.ok) router.refresh();
          }}
        >
          {busy ? t("common.working") : t("permission.withdraw")}
        </button>
      ) : (
        <button
          type="button"
          disabled={busy}
          className={`w-fit ${buttonClass}`}
          onClick={async () => {
            const res = await submit(url, { action: "give", version: props.version }, t("common.networkError"));
            if (res.ok) router.refresh();
          }}
        >
          {busy ? t("common.working") : props.giveLabel}
        </button>
      )}
    </div>
  );
}
