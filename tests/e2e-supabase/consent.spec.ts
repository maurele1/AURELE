import { expect, test, type APIRequestContext } from "@playwright/test";
import { PASSWORD, sql, USERS } from "./db";

// Step 1.5: profile, parent permission (T4) and agreements (T1, T3), with synthetic accounts only.
test.describe.configure({ mode: "serial" });

const emailSignIn = (r: APIRequestContext, email: string, password = PASSWORD) => r.post("/api/auth/sign-in", { data: { email, password } });
const ready = async (r: APIRequestContext) => (await (await r.get("/api/tutoring/ready")).json()).readiness as string;

async function resetConsents() {
  await sql("delete from public.consents where learner_id = any($1::uuid[])", [[USERS.tester.id, USERS.teen.id]]);
  await sql("update public.learner_profiles set personal_ai_rule = null where learner_id = $1", [USERS.tester.id]);
}
test.beforeEach(resetConsents);
test.afterAll(resetConsents);

test("a new adult tester completes the profile, then the adult terms, before tutoring is ready", async ({ page, browser }) => {
  // Invite a fresh synthetic adult tester through the admin.
  const adminCtx = await browser.newContext();
  expect((await emailSignIn(adminCtx.request, USERS.admin.email)).status()).toBe(200);
  const email = `adult.${Date.now()}@synthetic.aurele.invalid`;
  const { link } = await (await adminCtx.request.post("/api/admin/invitations", { data: { email, role: "learner" } })).json();
  await adminCtx.close();
  const token = link.split("/").pop();
  expect((await page.request.post("/api/invitations/accept", { data: { token, displayName: "Synthetic Adult Two", password: "a-long-test-password" } })).status()).toBe(200);

  await page.goto("/home");
  await expect(page.getByRole("main").getByRole("status")).toHaveText("First, tell AURÈLE a little about your studies.");
  expect(await ready(page.request)).toBe("needs_profile");
  await page.getByRole("link", { name: "Complete my profile" }).click();
  await expect(page.getByRole("note")).toHaveText(
    "For your privacy, please remove unnecessary personal details, addresses, phone numbers, and images of other people before continuing.",
  );

  // A birth date under 18 is refused and nothing is stored.
  const teenDate = new Date(Date.now() - 16 * 365.25 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  await page.getByLabel("Birth date").fill(teenDate);
  await page.getByLabel("Curriculum or school system").fill("US college");
  await page.getByLabel("Level").fill("first year");
  await page.getByLabel("Subjects").fill("math, physics");
  await page.getByRole("button", { name: "Save my profile" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("The private test is for adults (18 and over) only.");
  const [acc] = await sql<{ id: string }>("select id from auth.users where email = $1", [email]);
  expect(await sql("select 1 from public.learner_profiles where learner_id = $1", [acc.id])).toHaveLength(0);

  await page.getByLabel("Birth date").fill("1994-03-10");
  await page.getByRole("button", { name: "Save my profile" }).click();
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByRole("main").getByRole("status")).toHaveText("Next, read the agreement and accept it.");
  expect(await ready(page.request)).toBe("needs_agreement");

  await page.getByRole("link", { name: "Read the agreement" }).click();
  await expect(page.getByRole("heading", { name: "How AURÈLE works with you" })).toBeVisible();
  await expect(page.locator("[data-version='agreement.adult.v0.1']")).toContainText("AURÈLE never writes graded work for you to submit.");
  await page.getByLabel("Your personal AI-use rule").fill("I try every problem before asking.");
  await page.getByRole("button", { name: "I agree" }).click();
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByRole("main").getByRole("status")).toHaveText("You're all set. Tutoring arrives in a later build step.");
  expect(await ready(page.request)).toBe("ready");

  const rows = await sql("select kind, text_version, given_by from public.consents where learner_id = $1 and withdrawn_at is null", [acc.id]);
  expect(rows).toEqual([{ kind: "adult_terms", text_version: "agreement.adult.v0.1", given_by: acc.id }]);
  await sql("delete from auth.users where email = $1", [email]);
});

test("the agreement must be the current version; a learner cannot use the parent route", async ({ page }) => {
  expect((await emailSignIn(page.request, USERS.tester.email)).status()).toBe(200);
  expect(await ready(page.request)).toBe("needs_agreement");
  const old = await page.request.post("/api/agreement", { data: { version: "agreement.adult.v0.0" } });
  expect(old.status()).toBe(409);
  const teenText = await page.request.post("/api/agreement", { data: { version: "agreement.teen.v0.1" } });
  expect(teenText.status()).toBe(409);
  const asParent = await page.request.post(`/api/parent/learners/${USERS.teen.id}/permission`, { data: { action: "give", version: "consent.parent_permission.v0.1" } });
  expect(asParent.status()).toBe(403);
  expect(await sql("select 1 from public.consents where learner_id = any($1::uuid[])", [[USERS.tester.id, USERS.teen.id]])).toHaveLength(0);
  expect(await ready(page.request)).toBe("needs_agreement");
});

test("the linked parent gives and withdraws permission for a synthetic teen, with the T4 text", async ({ page, browser }) => {
  expect((await emailSignIn(page.request, USERS.parent.email)).status()).toBe(200);
  await page.goto("/parent");
  await page.getByRole("link", { name: "Permission: not given" }).click();
  await expect(page.getByRole("heading", { name: "Permission for Synthetic Teen to use AURÈLE" })).toBeVisible();
  await expect(page.locator("[data-version='consent.parent_permission.v0.1']")).toContainText(
    "I am the parent or legal guardian of Synthetic Teen. I give permission for Synthetic Teen to use AURÈLE, an AI tutor, for learning.",
  );
  await page.getByRole("button", { name: "I give permission" }).click();
  await expect(page.getByRole("main").getByRole("status")).toHaveText("Permission: given");
  const given = await sql("select given_by, text_version, method from public.consents where learner_id = $1 and kind = 'parent_permission' and withdrawn_at is null", [USERS.teen.id]);
  expect(given).toEqual([{ given_by: USERS.parent.id, text_version: "consent.parent_permission.v0.1", method: "parent_account" }]);

  // Permission alone does not let the teen tutor: the teen's own agreement is still missing,
  // and private testing keeps every minor out.
  const teenCtx = await browser.newContext();
  const teenLogin = await teenCtx.request.post("/api/auth/learner-sign-in", { data: { username: USERS.teen.username, password: PASSWORD } });
  expect(teenLogin.status()).toBe(403);
  await teenCtx.close();

  await page.getByRole("button", { name: "Withdraw permission" }).click();
  await expect(page.getByRole("main").getByRole("status")).toHaveText("Permission: not given");
  expect(await sql("select 1 from public.consents where learner_id = $1 and withdrawn_at is null", [USERS.teen.id])).toHaveLength(0);
});

test("an unlinked parent cannot give permission or open the page; a child is refused", async ({ page }) => {
  expect((await emailSignIn(page.request, USERS.otherParent.email)).status()).toBe(200);
  const r = await page.request.post(`/api/parent/learners/${USERS.teen.id}/permission`, { data: { action: "give", version: "consent.parent_permission.v0.1" } });
  expect(r.status()).toBe(403);
  await page.goto(`/parent/learners/${USERS.teen.id}/permission`);
  await expect(page).toHaveURL(/\/no-access$/);

  const parentCtx = page.context();
  await parentCtx.clearCookies();
  expect((await emailSignIn(page.request, USERS.parent.email)).status()).toBe(200);
  const child = await page.request.post("/api/parent/learners/5e000000-0000-4000-8000-000000000005/permission", { data: { action: "give", version: "consent.parent_permission.v0.1" } });
  expect(child.status()).toBe(403);
  expect((await child.json()).error).toBe("vpc_required");
  const stale = await page.request.post(`/api/parent/learners/${USERS.teen.id}/permission`, { data: { action: "give", version: "consent.parent_permission.v0.0" } });
  expect(stale.status()).toBe(409);
  expect(await sql("select 1 from public.consents where learner_id = any($1::uuid[])", [[USERS.teen.id, "5e000000-0000-4000-8000-000000000005"]])).toHaveLength(0);
});
