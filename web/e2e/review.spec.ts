import { expect, test } from "@playwright/test";
import path from "node:path";

const OUT = path.resolve(__dirname, "../../.superpowers/sdd/2026-12-01-efficiency-review");

test("username → league list → defaults to the newest loaded week", async ({ page }) => {
  // Fixture: Sleeper says week 13, the pipeline has loaded through week 11.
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

test("team page lists starters then bench with source bars", async ({ page }) => {
  await page.goto("/u/joey/L1/11");
  await expect(page.getByText("69.36", { exact: true })).toBeVisible(); // Sleeper's team score
  const rows = page.getByTestId("player-row");
  await expect(rows).toHaveCount(10);
  await expect(rows.nth(0)).toContainText("Jalen Hurts");
  await expect(rows.nth(0)).toContainText("9.86");
  await expect(rows.nth(0).getByTestId("source-bar")).toBeVisible();
  // points, EPA and per-opportunity vs the position average on each breakdown row
  await expect(rows.nth(0).getByTestId("efficiency")).toHaveText("EPA\u00a0−2.1 · 2.47\u00a0pts/opp (4) · QB\u00a0avg\u00a00.52");
  await expect(rows.nth(2).getByTestId("efficiency")).toHaveText("EPA\u00a0+3.7 · 3.36\u00a0pts/opp (5) · WR\u00a0avg\u00a01.80");
  // an ok row with nothing to divide by shows em dashes, not blanks
  await expect(rows.filter({ hasText: "Will Shipley" }).getByTestId("efficiency")).toHaveText("EPA\u00a0— · —\u00a0pts/opp (0) · RB\u00a0avg\u00a00.88");
  // processing and no-breakdown rows show nothing extra
  await expect(rows.filter({ hasText: "DK Metcalf" }).getByTestId("efficiency")).toHaveCount(0);
  await expect(rows.filter({ hasText: "Jake Elliott" }).getByTestId("efficiency")).toHaveCount(0);
  await expect(page.getByTestId("efficiency")).toHaveCount(6);
  // starters come before the bench divider
  const bench = page.getByRole("heading", { name: "Bench" });
  const benchY = (await bench.boundingBox())!.y;
  expect((await rows.nth(6).boundingBox())!.y).toBeLessThan(benchY);
  expect((await rows.nth(7).boundingBox())!.y).toBeGreaterThan(benchY);
  await expect(page.getByText("Breakdown still processing for this game")).toBeVisible();
  await expect(page.getByText("Breakdown not available yet").first()).toBeVisible();
  // raw ff_playerids kicker position "PK" and an IDP linebacker are not stuck "processing"
  const kicker = rows.filter({ hasText: "Jake Elliott" });
  await expect(kicker).toContainText("PK");
  await expect(kicker).toContainText("Breakdown not available yet");
  const lb = rows.filter({ hasText: "Zack Baun" });
  await expect(lb).toContainText("LB");
  await expect(lb).toContainText("11.5");
  await expect(lb).toContainText("Breakdown not available yet");
  await expect(page.getByText("Breakdown still processing for this game")).toHaveCount(1);
  await page.screenshot({ path: path.join(OUT, "team.png"), fullPage: true });
});

test("player page shows play list with EPA and adjustment row when non-zero", async ({ page }) => {
  await page.goto("/u/joey/L1/11/4663");
  await expect(page.getByRole("heading", { name: "A.J. Brown" })).toBeVisible();
  await expect(page.getByText("Q4 · 15-yd TD catch · +8.5 pts · +2.1 EPA")).toBeVisible();
  await expect(page.getByText("Q2 · 33-yd catch · +4.3 pts · +1.1 EPA")).toBeVisible();
  await expect(page.getByText("Other / adjustments")).toBeVisible();
  await expect(page.getByTestId("adjustment-row")).toContainText("+2.0");
  await expect(page.getByTestId("adjustment-row")).toContainText("Stat corrections or scoring settings we don't break down yet.");
  // the incomplete target is not a scoring play
  await expect(page.getByText("Incomplete target")).toHaveCount(0);
  await page.screenshot({ path: path.join(OUT, "player.png"), fullPage: true });
});

test("QB rows show 2 decimals and add up to Sleeper's total with no adjustment", async ({ page }) => {
  await page.goto("/u/joey/L1/11/6904");
  await expect(page.getByText("Q1 · 4-yd TD pass from the 4 · +4.16 pts · +1.9 EPA")).toBeVisible();
  await expect(page.getByText("Q2 · 40-yd pass · +1.6 pts · +1.1 EPA")).toBeVisible();
  await expect(page.getByText("Q3 · 1-yd rush TD from the 1 · +6.1 pts · +0.6 EPA")).toBeVisible();
  await expect(page.getByText("Q4 · Interception · −2.0 pts · −4.2 EPA")).toBeVisible();
  await expect(page.getByText("Other / adjustments")).toHaveCount(0);
  await expect(page.getByText("Sleeper total")).toBeVisible();
  await expect(page.locator("li", { hasText: "Sleeper total" })).toContainText("9.86");
  // legend sums to the total: TDs +10.0, Yards +1.86, Other −2.0
  const legend = page.getByTestId("source-bar");
  await expect(legend).toContainText("TDs +10.0");
  await expect(legend).toContainText("Yards +1.86");
  await expect(legend).toContainText("Other −2.0");
  await page.screenshot({ path: path.join(OUT, "player-qb.png"), fullPage: true });
});

test("0-yard carries count as touches but aren't listed as scoring plays", async ({ page }) => {
  await page.goto("/u/joey/L1/11/4866");
  await expect(page.locator("div", { hasText: /^Touches/ }).locator("dd")).toHaveText("5");
  await expect(page.getByText(/0-yd rush/)).toHaveCount(0);
});

test("past week uses that week's matchup lineup, not today's roster", async ({ page }) => {
  await page.goto("/u/joey/L1/10");
  await expect(page.getByText("25.58", { exact: true })).toBeVisible();
  const rows = page.getByTestId("player-row");
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(0)).toContainText("Jalen Hurts");
  await expect(rows.nth(1)).toContainText("Jahan Dotson"); // started week 10, bench in week 11
  await expect(rows.nth(1)).toContainText("10.1");
  await expect(rows.nth(3)).toContainText("Old Guy"); // since dropped
  const benchY = (await page.getByRole("heading", { name: "Bench" }).boundingBox())!.y;
  expect((await rows.nth(1).boundingBox())!.y).toBeLessThan(benchY);
  expect((await rows.nth(3).boundingBox())!.y).toBeGreaterThan(benchY);
  await expect(page.getByText("A.J. Brown")).toHaveCount(0); // acquired after week 10
});

test("week with no matchup shows a clear state", async ({ page }) => {
  await page.goto("/u/joey/L1/12");
  await expect(page.getByText("No matchup for this week.")).toBeVisible();
  await page.goto("/u/joey/L1/12/4663");
  await expect(page.getByText("No matchup for this week.")).toBeVisible();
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
  for (const url of ["/", "/u/joey", "/u/joey/L1/11", "/u/joey/L1/11/4663", "/u/joey/L1/11/6904", "/u/joey/L1/10", "/u/joey/L1/12"]) {
    await page.goto(url);
    const [sw, cw] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
    expect(sw, url).toBeLessThanOrEqual(cw);
  }
});

test("player page compares points and EPA, and points per opportunity to the position average", async ({ page }) => {
  await page.goto("/u/joey/L1/11/4663");
  const tile = (label: string) => page.locator("dl > div", { has: page.getByText(label, { exact: true }) }).locator("dd");
  await expect(tile("Fantasy points")).toHaveText("18.8");
  await expect(tile("Value created (EPA)")).toHaveText("+3.7");
  await expect(tile("Play points / opp")).toHaveText("3.36");
  // the rate's inputs are shown (play-level points, not Sleeper's total) and the adjustment is called out
  await expect(page.locator("dl > div", { has: page.getByText("Play points / opp", { exact: true }) }).getByTestId("tile-note")).toHaveText([
    "16.8\u00a0pts on 5\u00a0opp",
    "Excludes bonuses and adjustments",
  ]);
  await expect(tile("WR avg")).toHaveText("1.80");
  await expect(tile("Opportunities")).toHaveText("5");
  // a player with no opportunities shows —
  await page.goto("/u/joey/L1/11/7000");
  await expect(page.getByText("Breakdown")).toHaveCount(0);
  await expect(tile("Play points / opp")).toHaveText("—");
  await expect(tile("Value created (EPA)")).toHaveText("—");
});

test("low-value plays are muted via data-low-value, with no label", async ({ page }) => {
  await page.goto("/u/joey/L1/11/6904");
  const low = page.locator('li[data-low-value="true"]');
  await expect(low).toHaveCount(1);
  await expect(low).toContainText("1-yd rush TD from the 1");
  await page.goto("/u/joey/L1/11/4663");
  await expect(page.locator('li[data-low-value="true"]')).toHaveCount(0);
});

test("no verdict labels anywhere", async ({ page }) => {
  for (const url of ["/u/joey/L1/11", "/u/joey/L1/11/4663", "/u/joey/L1/11/6904", "/u/joey/L1/11/4866", "/u/joey/L1/10"]) {
    await page.goto(url);
    for (const label of ["TD-dependent", "Big-play driven", "Volume, no luck", "Efficient", "Quiet day"]) {
      await expect(page.getByText(label), `${url} ${label}`).toHaveCount(0);
    }
  }
});
