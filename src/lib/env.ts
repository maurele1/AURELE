import { z } from "zod";

// Environment variables are validated with Zod the first time they are read.
// Public values (NEXT_PUBLIC_*) may reach the browser; server values never do.
// Variables that later steps need are optional until the step that uses them
// makes them required.

const nonEmpty = z.string().trim().min(1);

export const publicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: nonEmpty,
  NEXT_PUBLIC_APP_NAME: nonEmpty.default("AURÈLE"),
  NEXT_PUBLIC_DEFAULT_LANGUAGE: z.literal("en").default("en"),
  /** Public address of the app, used in invitation links. Optional: falls back to the request's origin. */
  NEXT_PUBLIC_SITE_URL: z.url().optional(),
});

export const serverEnvSchema = publicEnvSchema.extend({
  SUPABASE_SERVICE_ROLE_KEY: nonEmpty,
  ANTHROPIC_API_KEY: nonEmpty.optional(),
  MODEL_TUTOR: nonEmpty.optional(),
  MODEL_CLASSIFY_GRADE: nonEmpty.optional(),
  MODEL_SOLVE: nonEmpty.optional(),
  MODEL_GUARD: nonEmpty.optional(),
  MODEL_EXTRACT: nonEmpty.optional(),
  EMAIL_API_KEY: nonEmpty.optional(),
  EMAIL_FROM: nonEmpty.optional(),
  SENTRY_DSN: z.url().optional(),
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;
export type ServerEnv = z.infer<typeof serverEnvSchema>;

type Source = Record<string, string | undefined>;

/** Turns blank strings into undefined so optional variables left empty pass. */
function clean(source: Source): Source {
  return Object.fromEntries(
    Object.entries(source).map(([k, v]) => [k, v === undefined || v.trim() === "" ? undefined : v]),
  );
}

function format(error: z.ZodError): string {
  // Names only: never print values, which may be secrets.
  const names = [...new Set(error.issues.map((i) => i.path.join(".")))];
  return `Invalid or missing environment variables: ${names.join(", ")}. See .env.example.`;
}

export function parsePublicEnv(source: Source): PublicEnv {
  const result = publicEnvSchema.safeParse(clean(source));
  if (!result.success) throw new Error(format(result.error));
  return result.data;
}

export function parseServerEnv(source: Source): ServerEnv {
  const result = serverEnvSchema.safeParse(clean(source));
  if (!result.success) throw new Error(format(result.error));
  return result.data;
}

/**
 * Public values must be read with literal property names so Next.js can inline
 * them into the browser bundle.
 */
export function getPublicEnv(): PublicEnv {
  return parsePublicEnv({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    NEXT_PUBLIC_APP_NAME: process.env.NEXT_PUBLIC_APP_NAME,
    NEXT_PUBLIC_DEFAULT_LANGUAGE: process.env.NEXT_PUBLIC_DEFAULT_LANGUAGE,
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  });
}
