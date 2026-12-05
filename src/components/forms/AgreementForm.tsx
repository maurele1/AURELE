"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useFormPost } from "./useFormPost";
import { buttonClass, inputClass, labelClass } from "./styles";

/** The learner's "I agree" for T3 (adult, with the personal rule) or T1 (teen, with the quiz). */
export function AgreementForm(props: {
  version: string;
  button: string;
  personalRule?: { label: string; hint: string; initial: string };
  quiz?: { question: string; choices: readonly string[] };
}) {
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
        const body: Record<string, unknown> = { version: props.version };
        if (props.personalRule) body.personalRule = String(f.get("personalRule") ?? "").trim() || undefined;
        if (props.quiz) body.quizAnswer = f.get("quizAnswer") ?? undefined;
        const res = await submit("/api/agreement", body, t("common.networkError"));
        if (res.ok) {
          router.replace("/home");
          router.refresh();
        }
      }}
    >
      {props.personalRule && (
        <label className={labelClass}>
          {props.personalRule.label}
          <input name="personalRule" maxLength={200} defaultValue={props.personalRule.initial} className={inputClass} />
          <span className="text-xs text-text-muted">{props.personalRule.hint}</span>
        </label>
      )}
      {props.quiz && (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">{props.quiz.question}</legend>
          {props.quiz.choices.map((c) => (
            <label key={c} className="flex items-start gap-2 text-sm">
              <input type="radio" name="quizAnswer" value={c} required className="mt-1" />
              {c}
            </label>
          ))}
        </fieldset>
      )}
      {error && <p role="alert" className="text-sm">{error}</p>}
      <button type="submit" disabled={busy} className={buttonClass}>
        {busy ? t("common.working") : props.button}
      </button>
    </form>
  );
}
