/**
 * Paths reachable without passing the private-testing gate. Each of them
 * still enforces private testing itself (sign-in refuses non-testers; an
 * invitation must be valid, unused and unexpired). Everything else is gated.
 */
const PUBLIC_EXACT = new Set([
  "/",
  "/sign-in",
  "/unavailable",
  "/no-access",
  "/paused",
  "/learner-login",
  "/auth/callback",
  "/api/auth/learner-sign-in",
  "/api/auth/magic-link",
  "/api/learner-invitations/accept",
  "/api/auth/sign-in",
  "/api/auth/sign-out",
  "/api/invitations/accept",
  "/robots.txt",
]);

const PUBLIC_PREFIXES = ["/invite/", "/learner-invite/"];

export function isPublicPath(pathname: string): boolean {
  if (PUBLIC_EXACT.has(pathname)) return true;
  return PUBLIC_PREFIXES.some((p) => pathname.startsWith(p) && pathname.length > p.length && !pathname.slice(p.length).includes("/"));
}

export const ADMIN_STATUS_PATH = "/admin/status";

export function isApiPath(pathname: string): boolean {
  return pathname === "/api" || pathname.startsWith("/api/");
}

export function isAdminPath(pathname: string): boolean {
  return pathname === "/admin" || pathname.startsWith("/admin/") || pathname.startsWith("/api/admin/");
}

export function isParentPath(pathname: string): boolean {
  return pathname === "/parent" || pathname.startsWith("/parent/") || pathname.startsWith("/api/parent/");
}
