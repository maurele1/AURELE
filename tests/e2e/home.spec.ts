import { expect, test } from "@playwright/test";

test("home page shows the AURÈLE name and the AI disclosure (T6)", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "AURÈLE" })).toBeVisible();
  const disclosure = page.getByTestId("ai-disclosure");
  await expect(disclosure).toHaveText(
    "AURÈLE is an AI tutor. It can make mistakes. Check important facts with your course or teacher.",
  );
  await expect(disclosure).toHaveAttribute("data-text-version", "notice.ai.v0.1");
});

test("page fits the screen without horizontal scrolling", async ({ page }) => {
  await page.goto("/");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test("pages are not indexed by search engines", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
});
