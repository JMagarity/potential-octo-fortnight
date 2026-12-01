import { expect, test } from "@playwright/test";
import path from "node:path";

const OUT = path.resolve(__dirname, "../../.superpowers/sdd/2026-11-30-core-point-breakdown");

test("username → league list → defaults to latest completed week", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("See where every fantasy point came from.")).toBeVisible();
  await page.getByLabel("Sleeper username").fill("joey");
  await page.getByRole("button", { name: "Review my team" }).click();
  await expect(page).toHaveURL(/\/u\/joey$/);
  await expect(page.getByRole("link", { name: /Sunday Scaries/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Office League/ })).toBeVisible();
  await page.getByRole("link", { name: /Sunday Scaries/ }).click();
  await expect(page).toHaveURL(/\/u\/joey\/L1\/11$/);
  await expect(page.getByRole("heading", { name: /Week 11/ })).toBeVisible();
});

test("team page lists starters then bench with verdict chips and source bars", async ({ page }) => {
  await page.goto("/u/joey/L1/11");
  const rows = page.getByTestId("player-row");
  await expect(rows).toHaveCount(9);
  await expect(rows.nth(0)).toContainText("Jalen Hurts");
  await expect(rows.nth(0)).toContainText("9.9");
  await expect(rows.nth(0).getByTestId("verdict")).toHaveText("TD-dependent");
  await expect(rows.nth(0).getByTestId("source-bar")).toBeVisible();
  await expect(rows.nth(1).getByTestId("verdict")).toHaveText("Big-play driven");
  // starters come before the bench divider
  const bench = page.getByRole("heading", { name: "Bench" });
  const benchY = (await bench.boundingBox())!.y;
  expect((await rows.nth(6).boundingBox())!.y).toBeLessThan(benchY);
  expect((await rows.nth(7).boundingBox())!.y).toBeGreaterThan(benchY);
  await expect(page.getByText("Breakdown still processing for this game")).toBeVisible();
  await expect(page.getByText("Breakdown not available yet").first()).toBeVisible();
  await page.screenshot({ path: path.join(OUT, "team.png"), fullPage: true });
});

test("player page shows play list with EPA and adjustment row when non-zero", async ({ page }) => {
  await page.goto("/u/joey/L1/11/4663");
  await expect(page.getByRole("heading", { name: "A.J. Brown" })).toBeVisible();
  await expect(page.getByText("Q4 · 15-yd TD catch · +8.5")).toBeVisible();
  await expect(page.getByText("Q2 · 33-yd catch · +4.3")).toBeVisible();
  await expect(page.getByText("Other / adjustments")).toBeVisible();
  await expect(page.getByTestId("adjustment-row")).toContainText("+2.0");
  await expect(page.getByText(/EPA/).first()).toBeVisible();
  await page.screenshot({ path: path.join(OUT, "player.png"), fullPage: true });
});

test("no adjustment row when adjustment rounds to zero", async ({ page }) => {
  await page.goto("/u/joey/L1/11/6904");
  await expect(page.getByText("Q3 · 1-yd rush TD from the 1 · +6.1")).toBeVisible();
  await expect(page.getByText("Q4 · Interception · −2.0")).toBeVisible();
  await expect(page.getByText("Other / adjustments")).toHaveCount(0);
});

test("unknown username shows a clear message", async ({ page }) => {
  await page.goto("/u/ghost");
  await expect(page.getByText("We couldn't find that Sleeper user")).toBeVisible();
  await page.goto("/u/ghost/L1/11");
  await expect(page.getByText("We couldn't find that Sleeper user")).toBeVisible();
});

test("unknown league shows a league-specific message", async ({ page }) => {
  await page.goto("/u/joey/typo/11");
  await expect(page.getByText("We couldn't find that league for this user.")).toBeVisible();
  await page.goto("/u/joey/typo/11/4663");
  await expect(page.getByText("We couldn't find that league for this user.")).toBeVisible();
});

test("bad week or malformed escapes do not crash", async ({ page }) => {
  const bad = await page.goto("/u/joey/L1/abc/4663");
  expect(bad?.status()).toBe(404);
  const malformed = await page.goto("/u/%E0%A4%A");
  expect(malformed?.status()).toBeLessThan(500);
});

test("Sleeper down shows a retry message", async ({ page }) => {
  await page.goto("/u/stormy");
  await expect(page.getByText("Sleeper isn't responding — try again in a minute")).toBeVisible();
  await page.goto("/u/stormy/L1/11");
  await expect(page.getByText("Sleeper isn't responding — try again in a minute")).toBeVisible();
});

test("no horizontal scroll at 390px", async ({ page }) => {
  for (const url of ["/", "/u/joey", "/u/joey/L1/11", "/u/joey/L1/11/4663"]) {
    await page.goto(url);
    const [sw, cw] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
    expect(sw, url).toBeLessThanOrEqual(cw);
  }
});
