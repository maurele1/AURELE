/**
 * Minimal structured logging. Event names and ids only: never message text,
 * extracted text, images, emails, usernames or passwords (docs/05).
 */
export function logEvent(level: "info" | "warn" | "error", event: string, ids: Record<string, string | number | boolean> = {}): void {
  const line = JSON.stringify({ level, event, ...ids, at: new Date().toISOString() });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.info(line);
}
