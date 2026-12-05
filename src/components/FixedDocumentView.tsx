import { fillLearnerName, type FixedDocument } from "@/lib/texts/fixed-texts";

/** Shows an agreement or permission text from docs/12 word for word, with its version id. */
export function FixedDocumentView({ doc, learnerName }: { doc: FixedDocument; learnerName?: string }) {
  const fill = (s: string) => (learnerName === undefined ? s : fillLearnerName(s, learnerName));
  return (
    <section aria-labelledby={`doc-${doc.ref}`} data-version={doc.versionId} className="flex flex-col gap-3 rounded-md border border-border bg-surface p-4">
      <h2 id={`doc-${doc.ref}`} className="text-lg font-semibold">{fill(doc.title)}</h2>
      {doc.paragraphs.map((p) => (
        <p key={p}>{fill(p)}</p>
      ))}
      <ul className="flex list-disc flex-col gap-2 pl-5">
        {doc.bullets.map((b) => (
          <li key={b}>{fill(b)}</li>
        ))}
      </ul>
      <p className="text-xs text-text-muted">Version {doc.versionId}</p>
    </section>
  );
}
