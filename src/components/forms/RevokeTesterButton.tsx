"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { postJson } from "./postJson";
import { inputClass } from "./styles";

export function RevokeTesterButton({ accountId }: { accountId: string }) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  if (!open) {
    return (
      <button type="button" className="rounded-md border border-border px-2 py-1 text-sm" onClick={() => setOpen(true)}>
        {t("admin.revoke")}
      </button>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <label className="flex flex-col gap-1 text-sm">
        {t("admin.revokeReason")}
        <input value={reason} onChange={(e) => setReason(e.target.value)} className={inputClass} />
      </label>
      {error && <p role="alert" className="text-sm">{error}</p>}
      <button
        type="button"
        disabled={!reason.trim()}
        className="w-fit rounded-md border border-border px-2 py-1 text-sm disabled:opacity-60"
        onClick={async () => {
          const res = await postJson(`/api/admin/testers/${accountId}/revoke`, { reason });
          if (res.ok) window.location.reload();
          else setError(res.message ?? t("common.networkError"));
        }}
      >
        {t("admin.revokeConfirm")}
      </button>
    </div>
  );
}
