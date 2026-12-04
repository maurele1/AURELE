import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { latestEmailLink, PASSWORD, sql, USERS } from "./db";

test.describe.configure({ mode: "serial" });

const GENERIC = "Username or password is incorrect.";
const NO_ACCESS = "AURÈLE is in private testing. This account does not have access.";
const TEEN_BIRTH = new Date(Date.now() - 15.5 * 365.25 * 24 * 3600 * 1000).toISOString().slice(0, 10);
const CHILD_BIRTH = new Date(Date.now() - 11.5 * 365.25 * 24 * 3600 * 1000).toISOString().slice(0, 10);

const learnerSignIn = (r: APIRequestContext, username: string, password = PASSWORD) =>
  r.post("/api/auth/learner-sign-in", { data: { username, password } });
const emailSignIn = (r: APIRequestContext, email: string, password = PASSWORD) => r.post("/api/auth/sign-in", { data: { email, password } });

async function setTeenSwitch(on: boolean) {
  await sql("update public.feature_switches set enabled = $1 where key = 'audience.teen_13_17'", [on]);
}

test.beforeEach(async () => {
  await sql("delete from public.rate_limits");
});
test.afterEach(async () => {
  await setTeenSwitch(false);
  await sql("delete from public.rate_limits");
});

test("parent-managed username: normalized, checked, and the teen is still kept out by private testing", async ({ request }) => {
  for (const typed of ["synth_teen", "  SYNTH_Teen ", "ＳＹＮＴＨ＿ＴＥＥＮ"]) {
    const res = await learnerSignIn(request, typed);
    expect(res.status(), typed).toBe(403);
    expect((await res.json()).message).toBe(NO_ACCESS);
  }
  // No session is left behind.
  expect((await request.get("/api/me")).status()).toBe(401);
});

test("every learner sign-in failure gives the same generic message", async ({ request }) => {
  const cases = [
    ["synth_teen", "wrong-password"],
    ["no_such_user", PASSWORD],
    ["!!", PASSWORD],
    ["", ""],
  ];
  for (const [u, p] of cases) {
    const res = await learnerSignIn(request, u, p);
    expect(res.status(), u).toBe(401);
    expect(await res.json(), u).toEqual({ error: "wrong_credentials", message: GENERIC });
  }
});

test("a paused learner gets the same generic message", async ({ request }) => {
  await sql("update public.learner_profiles set status = 'paused' where learner_id = $1", [USERS.teen.id]);
  try {
    const res = await learnerSignIn(request, "synth_teen");
    expect(res.status()).toBe(401);
    expect((await res.json()).message).toBe(GENERIC);
  } finally {
    await sql("update public.learner_profiles set status = 'active' where learner_id = $1", [USERS.teen.id]);
  }
});

test("rate limit: after 5 failures even the right password is refused, with the same message", async ({ request }) => {
  for (let i = 0; i < 5; i++) expect((await learnerSignIn(request, "synth_teen", "wrong-password")).status()).toBe(401);
  const res = await learnerSignIn(request, "synth_teen");
  expect(res.status()).toBe(401);
  expect((await res.json()).message).toBe(GENERIC);
  // Email sign-in is limited the same way.
  await sql("delete from public.rate_limits");
  for (let i = 0; i < 5; i++) expect((await emailSignIn(request, USERS.tester.email, "wrong-password")).status()).toBe(401);
  expect((await emailSignIn(request, USERS.tester.email)).status()).toBe(401);
  // Lockouts are stored as hashes, never the username or email.
  const keys = await sql<{ key: string }>("select key from public.rate_limits");
  expect(keys.length).toBeGreaterThan(0);
  for (const { key } of keys) expect(key).not.toMatch(/synth_teen|synthetic|aurele/);
});

async function signInAsParent(page: Page, email: string = USERS.parent.email) {
  const res = await emailSignIn(page.request, email);
  expect(res.status()).toBe(200);
  expect((await res.json()).next).toBe("/parent");
}

test("a parent cannot add a teen while the teen audience is off, nor a child ever", async ({ page }) => {
  await signInAsParent(page);
  const body = { method: "username", displayName: "Synthetic Kid", birthDate: TEEN_BIRTH, country: "US", username: "kid_math", password: "a-long-test-password" };
  const off = await page.request.post("/api/parent/learners", { data: body });
  expect(off.status()).toBe(403);
  expect((await off.json()).message).toBe("Adding a learner of this age is not open yet.");
  await setTeenSwitch(true);
  const child = await page.request.post("/api/parent/learners", { data: { ...body, birthDate: CHILD_BIRTH } });
  expect(child.status()).toBe(403);
  const adult = await page.request.post("/api/parent/learners", { data: { ...body, birthDate: "1990-01-01" } });
  expect(adult.status()).toBe(400);
});

test("a parent adds a teen with a username; rules apply; the teen's login works but private testing keeps them out", async ({ page, request }) => {
  await setTeenSwitch(true);
  await signInAsParent(page);
  const base = { method: "username", displayName: "Synthetic Kid", birthDate: TEEN_BIRTH, country: "US", password: "a-long-test-password" };
  const expectMsg = async (username: string, status: number, message: string) => {
    const res = await page.request.post("/api/parent/learners", { data: { ...base, username } });
    expect(res.status(), username).toBe(status);
    expect((await res.json()).message, username).toBe(message);
  };
  await expectMsg("ab", 400, "Usernames have 4 to 20 characters: letters a–z, digits and underscores, starting with a letter.");
  await expectMsg("admin_kid", 400, "Please choose a different username.");
  await expectMsg("synthetic_kid", 400, "Please don't use the learner's name in the username.");
  await expectMsg("SYNTH_TEEN", 409, "This username is taken. Please choose another.");

  const ok = await page.request.post("/api/parent/learners", { data: { ...base, username: "  Kid_Math " } });
  expect(ok.status()).toBe(200);
  const created = await ok.json();
  // Only an id comes back: never the internal address or the username mapping.
  expect(Object.keys(created).sort()).toEqual(["learnerId", "ok"]);
  expect(JSON.stringify(created)).not.toContain("learners.aurele.invalid");

  const teen = await learnerSignIn(request, "kid_math", "a-long-test-password");
  expect(teen.status()).toBe(403);
  expect((await teen.json()).message).toBe(NO_ACCESS);

  await page.goto("/parent");
  await expect(page.getByRole("main")).toContainText("Synthetic Kid · Teen (13–17) · Signs in with a username");
  await sql("delete from auth.users where id = $1", [created.learnerId]);
});

test("only the linked parent who manages the login can reset the teen's password", async ({ page, browser, request }) => {
  await signInAsParent(page);
  const res = await page.request.post(`/api/parent/learners/${USERS.teen.id}/password`, { data: { password: "a-brand-new-password" } });
  expect(res.status()).toBe(200);
  expect((await learnerSignIn(request, "synth_teen", "a-brand-new-password")).status()).toBe(403); // credentials OK, gate says no
  expect((await learnerSignIn(request, "synth_teen")).status()).toBe(401); // old password gone

  const otherCtx = await browser.newContext();
  const other = await otherCtx.newPage();
  await signInAsParent(other, USERS.otherParent.email);
  const denied = await other.request.post(`/api/parent/learners/${USERS.teen.id}/password`, { data: { password: "attacker-password-1" } });
  expect(denied.status()).toBe(403);
  await other.goto(`/parent/learners/${USERS.teen.id}/password`);
  await expect(other).toHaveURL(/\/no-access$/);
  expect((await learnerSignIn(request, "synth_teen", "attacker-password-1")).status()).toBe(401);
  await otherCtx.close();

  // Testers and the admin are not parents: refused outright.
  const testerCtx = await browser.newContext();
  const tester = await testerCtx.newPage();
  expect((await emailSignIn(tester.request, USERS.tester.email)).status()).toBe(200);
  expect((await tester.request.post(`/api/parent/learners/${USERS.teen.id}/password`, { data: { password: "attacker-password-1" } })).status()).toBe(403);
  await testerCtx.close();

  // Restore the seed password through the parent flow.
  expect((await page.request.post(`/api/parent/learners/${USERS.teen.id}/password`, { data: { password: PASSWORD + "-x" } })).status()).toBe(200);
  await sql("update auth.users set encrypted_password = extensions.crypt($1, extensions.gen_salt('bf')) where id = $2", [PASSWORD, USERS.teen.id]);
});

test("a parent invites a teen by email; the teen sets a password; the link is single use; the teen is kept out", async ({ page, browser }) => {
  await setTeenSwitch(true);
  await signInAsParent(page);
  const email = `teen.${Date.now()}@synthetic.aurele.invalid`;
  await page.goto("/parent/learners/new");
  await page.getByLabel("Learner's name").fill("Synthetic Teen Two");
  await page.getByLabel("Birth date").fill(TEEN_BIRTH);
  await page.getByLabel("Their own email address").check();
  await page.getByLabel("Their email").fill(email);
  await page.getByRole("button", { name: "Add learner" }).click();
  const link = (await page.getByTestId("learner-invitation-link").locator("code").textContent())!.trim();

  const teenCtx = await browser.newContext();
  const teen = await teenCtx.newPage();
  await teen.goto(link);
  await expect(teen.getByRole("main")).toContainText(email);
  await teen.getByLabel(/Password/).fill("a-long-teen-password");
  await teen.getByRole("button", { name: "Create my account" }).click();
  await expect(teen.getByRole("main").getByRole("status")).toHaveText("Your account is ready. AURÈLE is in private testing, so you can't use it yet.");
  const signIn = await emailSignIn(teen.request, email, "a-long-teen-password");
  expect(signIn.status()).toBe(403);
  await teen.goto(link);
  await expect(teen.getByRole("main").getByRole("alert")).toHaveText("This invitation link is not valid or has expired. Ask your parent for a new one.");
  await teenCtx.close();

  await page.goto("/parent");
  await expect(page.getByRole("main")).toContainText("Synthetic Teen Two · Teen (13–17) · Signs in with their own email");
  await sql("delete from auth.users where email = $1", [email]);
});

test("magic link: a tester signs in from the email; a non-tester's link leads nowhere", async ({ page, browser }) => {
  const since = new Date();
  await page.goto("/sign-in");
  await page.locator("input[name=magicEmail]").fill(USERS.tester.email);
  await page.getByRole("button", { name: "Email me a link" }).click();
  await expect(page.getByRole("main").getByRole("status")).toContainText("If this email can sign in to AURÈLE");
  await page.goto(await latestEmailLink(USERS.tester.email, since));
  await expect(page).toHaveURL(/\/home$/);

  const ctx = await browser.newContext();
  const other = await ctx.newPage();
  const res = await other.request.post("/api/auth/magic-link", { data: { email: USERS.nonTester.email } });
  expect((await res.json()).message).toContain("If this email can sign in to AURÈLE");
  // A separate context: a second request in the same browser replaces the link's PKCE verifier cookie.
  const unknownCtx = await browser.newContext();
  const unknown = await unknownCtx.request.post("/api/auth/magic-link", { data: { email: "nobody@synthetic.aurele.invalid" } });
  expect(await unknown.json()).toEqual(await res.json());
  await unknownCtx.close();
  await other.goto(await latestEmailLink(USERS.nonTester.email, since));
  await expect(other).toHaveURL(/\/no-access$/);
  expect((await other.request.get("/api/me")).status()).toBe(401);
  await ctx.close();
});

test("an admin can invite a parent tester, who lands on the parent area; roles stay in their areas", async ({ page, browser }) => {
  expect((await emailSignIn(page.request, USERS.admin.email)).status()).toBe(200);
  const email = `parent.${Date.now()}@synthetic.aurele.invalid`;
  const inv = await page.request.post("/api/admin/invitations", { data: { email, role: "parent" } });
  const { link } = await inv.json();
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  const token = link.split("/").pop();
  const accepted = await p.request.post("/api/invitations/accept", { data: { token, displayName: "Synthetic New Parent", password: "a-long-test-password" } });
  expect(accepted.status()).toBe(200);
  await p.goto("/parent");
  await expect(p.getByRole("heading", { level: 1 })).toHaveText("Your learners");
  await p.goto("/admin/testers");
  await expect(p).toHaveURL(/\/no-access$/);
  await ctx.close();

  const testerCtx = await browser.newContext();
  const tester = await testerCtx.newPage();
  expect((await emailSignIn(tester.request, USERS.tester.email)).status()).toBe(200);
  await tester.goto("/parent");
  await expect(tester).toHaveURL(/\/no-access$/);
  await testerCtx.close();
  await sql("delete from auth.users where email = $1", [email]);
});
