import { AI_DISCLOSURE } from "@/lib/texts/fixed-texts";

/** Fixed text T6, shown on every learner screen (docs/05, docs/12). */
export function AiDisclosure() {
  return (
    <p
      className="text-sm text-text-muted"
      data-text-version={AI_DISCLOSURE.versionId}
      data-testid="ai-disclosure"
    >
      {AI_DISCLOSURE.text}
    </p>
  );
}
