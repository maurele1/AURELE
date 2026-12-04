import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { accountSnapshot, breakSwitches, PASSWORD, restoreSwitches, sql, USERS } from "./db";

test.describe.configure({ mode: "serial" });

const UNAVAILABLE = "AURÈLE is unavailable right now. Please try again in a moment.";
const NO_ACCESS = "AURÈLE is in private testing. This account does not have access.";

async function signInApi(request: APIRequestContext, email: string, password = PASSWORD) {
  return request.post("/api/auth/sign-in", { data: { email, password } });
}

async function signInUi(page: Page, email: string) {
  await page.goto("/sign-in");
  await page.locator("input[name=email]").fill(email);
  await page.locator("input[name=password]").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
}

const GATED_PAGES = ["/home", "/admin/testers", "/admin/status"];
const GATED_APIS: { method: "get" | "post"; path: string; data?: unknown }[] = [
  { method: "get", path: "/api/me" },
  { method: "post", path: "/api/admin/invitations", data: { email: "x@synthetic.aurele.invalid" } },
  { method: "post", path: `/api/admin/testers/${USERS.tester.id}/revoke`, data: { reason: "x" } },
];

test.afterEach(async () => {
  await restoreSwitches();
  await sql("update public.feature_switches set enabled = false where key = 'audience.teen_13_17'");
  await sql("update public.approved_testers set revoked_at = null where account_id = $1", [USERS.tester.id]);
});

test("anonymous visitors are refused on every gated page and API route", async ({ page, request }) => {
  for (const path of GATED_PAGES) {
    await page.goto(path);
    await expect(page, path).toHaveURL(/\/sign-in$/);
  }
  for (const r of GATED_APIS) {
    const res = await request[r.method](r.path, { data: r.data });
    expect(res.status(), r.path).toBe(401);
  }
});

test("a non-tester cannot sign in, even with the teen audience switch on", async ({ page }) => {
  await sql("update public.feature_switches set enabled = true where key = 'audience.teen_13_17'");
  // (Parents are approved testers since step 1.4, so only the non-tester is checked here.)
  for (const u of [USERS.nonTester]) {
    await signInUi(page, u.email);
    await expect(page.getByRole("main").getByRole("alert")).toHaveText(NO_ACCESS);
    const me = await page.request.get("/api/me");
    expect(me.status()).toBe(401);
  }
});

test("a revoked tester's live session is refused on every gated page and API route", async ({ page }) => {
  expect((await signInApi(page.request, USERS.tester.email)).status()).toBe(200);
  expect((await page.request.get("/api/me")).status()).toBe(200);
  await sql("update public.feature_switches set enabled = true where key = 'audience.teen_13_17'");
  await sql("update public.approved_testers set revoked_at = now() where account_id = $1", [USERS.tester.id]);
  for (const path of GATED_PAGES) {
    await page.goto(path);
    await expect(page, path).toHaveURL(/\/no-access$/);
  }
  for (const r of GATED_APIS) {
    const res = await page.request[r.method](r.path, { data: r.data });
    expect(res.status(), r.path).toBe(403);
  }
});

test("approved testers get in; only the admin reaches admin pages", async ({ page }) => {
  await signInUi(page, USERS.tester.email);
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Welcome, Synthetic Adult Tester");
  await page.goto("/admin/testers");
  await expect(page).toHaveURL(/\/no-access$/);
});

test("settings unavailable: gated actions are denied with a neutral message", async ({ page, browser }) => {
  expect((await signInApi(page.request, USERS.tester.email)).status()).toBe(200);
  await breakSwitches();

  const me = await page.request.get("/api/me");
  expect(me.status()).toBe(503);
  expect((await me.json()).message).toBe(UNAVAILABLE);
  await page.goto("/home");
  await expect(page).toHaveURL(/\/unavailable$/);
  await expect(page.getByRole("main").getByRole("status")).toHaveText(UNAVAILABLE);

  // The admin can still see the status view to diagnose the problem.
  const adminCtx = await browser.newContext();
  const adminPage = await adminCtx.newPage();
  await restoreSwitches();
  expect((await signInApi(adminPage.request, USERS.admin.email)).status()).toBe(200);
  await breakSwitches();
  await adminPage.goto("/admin/status");
  await expect(adminPage.getByRole("main").getByRole("status")).toContainText("Settings: unavailable");
  await adminPage.goto("/admin/testers");
  await expect(adminPage).toHaveURL(/\/unavailable$/);
  await adminCtx.close();
});

test("private-testing lookup failure: an unapproved user stays blocked and nothing changes", async ({ browser }) => {
  const before = await accountSnapshot();
  await breakSwitches();

  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  // Sign-in, sign-up and learner APIs are all refused; never treated as "private testing off".
  const signIn = await signInApi(page.request, USERS.nonTester.email);
  expect(signIn.status()).toBe(503);
  expect((await signIn.json()).message).toBe(UNAVAILABLE);
  const accept = await page.request.post("/api/invitations/accept", {
    data: { token: "A".repeat(43), displayName: "X", password: "a-long-test-password" },
  });
  expect(accept.status()).toBe(503);
  expect((await page.request.get("/api/me")).status()).not.toBe(200);
  await page.goto("/invite/" + "A".repeat(43));
  await expect(page.getByText(UNAVAILABLE)).toBeVisible();
  await ctx.close();

  await restoreSwitches();
  // No account was paused, modified or deleted by the failure.
  expect(await accountSnapshot()).toEqual(before);
  expect((await sql("select count(*)::int as n from public.audit_log where action like '%pause%'"))[0]).toEqual({ n: 0 });
});

test("invitation flow: admin invites, invitee creates an account and is let in, link works once", async ({ browser }) => {
  const email = `invitee.${Date.now()}@synthetic.aurele.invalid`;
  const adminCtx = await browser.newContext();
  const admin = await adminCtx.newPage();
  await signInUi(admin, USERS.admin.email);
  await expect(admin).toHaveURL(/\/admin\/testers$/);
  await admin.getByLabel("Tester's email").fill(email);
  await admin.getByRole("button", { name: "Create invitation" }).click();
  const link = (await admin.getByTestId("invitation-link").locator("code").textContent())!.trim();
  expect(link).toMatch(/\/invite\/[A-Za-z0-9_-]{43}$/);

  const inviteeCtx = await browser.newContext();
  const invitee = await inviteeCtx.newPage();
  await invitee.goto(link);
  await expect(invitee.getByLabel("Email")).toHaveValue(email);
  await invitee.getByLabel("Your name").fill("Synthetic Invitee");
  await invitee.getByLabel(/Password/).fill("a-long-test-password");
  await invitee.getByRole("button", { name: "Create my account" }).click();
  await expect(invitee).toHaveURL(/\/home$/);
  await expect(invitee.getByRole("heading", { level: 1 })).toHaveText("Welcome, Synthetic Invitee");

  const reuseCtx = await browser.newContext();
  const reuse = await reuseCtx.newPage();
  await reuse.goto(link);
  await expect(reuse.getByRole("main").getByRole("alert")).toHaveText("This invitation link is not valid or has expired. Ask for a new one.");

  // Clean up the synthetic invitee.
  await sql("delete from auth.users where email = $1", [email]);
  await Promise.all([adminCtx.close(), inviteeCtx.close(), reuseCtx.close()]);
});
