/** Audience from birth date (docs/05). Mirrors public.audience_for in the database. */
export type Audience = "child_10_12" | "teen_13_17" | "adult";

export function ageOn(birthDate: string, today: Date = new Date()): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const birth = new Date(Date.UTC(y, mo - 1, d));
  if (birth.getUTCFullYear() !== y || birth.getUTCMonth() !== mo - 1 || birth.getUTCDate() !== d) return null;
  const ty = today.getUTCFullYear();
  const tm = today.getUTCMonth() + 1;
  const td = today.getUTCDate();
  let age = ty - y;
  if (tm < mo || (tm === mo && td < d)) age -= 1;
  return age;
}

/** null means rejected: under 10, in the future, or not a real date. */
export function audienceFor(birthDate: string, today: Date = new Date()): Audience | null {
  const age = ageOn(birthDate, today);
  if (age === null || age < 10) return null;
  if (age < 13) return "child_10_12";
  if (age < 18) return "teen_13_17";
  return "adult";
}
