"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useFormPost } from "./useFormPost";
import { buttonClass, inputClass, labelClass } from "./styles";

interface Option { code: string; label: string }

export function ProfileForm(props: {
  creating: boolean;
  countries: Option[];
  languages: Option[];
  initial: { curriculum: string; level: string; subjects: string; language: string };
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
        const subjects = String(f.get("subjects") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
        const body: Record<string, unknown> = {
          curriculum: f.get("curriculum"),
          level: f.get("level"),
          subjects,
          language: f.get("language"),
        };
        if (props.creating) {
          body.birthDate = f.get("birthDate");
          body.country = f.get("country");
        }
        const res = await submit("/api/profile", body, t("common.networkError"));
        if (res.ok) {
          router.replace("/home");
          router.refresh();
        }
      }}
    >
      {props.creating && (
        <>
          <label className={labelClass}>
            {t("profile.birthDate")}
            <input name="birthDate" type="date" required className={inputClass} />
          </label>
          <label className={labelClass}>
            {t("profile.country")}
            <select name="country" required className={inputClass}>
              {props.countries.map((c) => (
                <option key={c.code} value={c.code}>{c.label}</option>
              ))}
            </select>
          </label>
        </>
      )}
      <label className={labelClass}>
        {t("profile.curriculum")}
        <input name="curriculum" required maxLength={80} defaultValue={props.initial.curriculum} className={inputClass} />
        <span className="text-xs text-text-muted">{t("profile.curriculumHelp")}</span>
      </label>
      <label className={labelClass}>
        {t("profile.level")}
        <input name="level" required maxLength={40} defaultValue={props.initial.level} className={inputClass} />
        <span className="text-xs text-text-muted">{t("profile.levelHelp")}</span>
      </label>
      <label className={labelClass}>
        {t("profile.subjects")}
        <input name="subjects" required defaultValue={props.initial.subjects} className={inputClass} />
        <span className="text-xs text-text-muted">{t("profile.subjectsHelp")}</span>
      </label>
      <label className={labelClass}>
        {t("profile.language")}
        <select name="language" required defaultValue={props.initial.language} className={inputClass}>
          {props.languages.map((l) => (
            <option key={l.code} value={l.code}>{l.label}</option>
          ))}
        </select>
      </label>
      {error && <p role="alert" className="text-sm">{error}</p>}
      <button type="submit" disabled={busy} className={buttonClass}>
        {busy ? t("common.working") : t("profile.submit")}
      </button>
    </form>
  );
}
