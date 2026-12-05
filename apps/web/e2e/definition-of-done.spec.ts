import { expect, test } from "@playwright/test";

/**
 * Definition of done, end to end against the running stack (web → API → PostgreSQL/Redis/BullMQ → analytics):
 * open Nexus IQ, access a workspace, load data, inspect an opponent, analyse match statistics,
 * create a valid Fearless draft, consult the AI coach, and generate a scouting report.
 */
test.describe.configure({ mode: "serial" });

test("analyst journey: workspace → data → opponent → match → macro → fearless draft → AI coach → report", async ({ page }) => {
  test.setTimeout(240_000);
  const email = `e2e.${Date.now()}@nexus.test`;

  // 1. Register → workspace
  await page.goto("/register");
  await page.getByLabel("Your name").fill("E2E Analyst");
  await page.getByLabel("Organization / team").fill(`E2E Org ${Date.now()}`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password (12+ characters)").fill("correct horse battery staple");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/workspaces$/);
  await page.getByRole("link", { name: /Main/ }).click();
  await expect(page.getByRole("heading", { name: "Main" })).toBeVisible();
  await expect(page.getByText("No match data yet")).toBeVisible();

  // 2. Load the demo dataset through the real ingestion pipeline (BullMQ worker + Python normalisation)
  await page.getByRole("link", { name: "Data", exact: true }).click();
  await expect(page.getByTestId("provider-grid")).toContainText(/not configured/i);
  await page.getByRole("button", { name: "Load demo dataset" }).click();
  await expect(page.getByText("Completed", { exact: true }).first()).toBeVisible({ timeout: 60_000 });
  await page.getByRole("link", { name: "Overview", exact: true }).click();
  await expect(page.getByText("142", { exact: true })).toBeVisible();
  await expect(page.getByTestId("demo-badge").first()).toBeVisible();

  // 3. Inspect an opponent
  await page.getByRole("link", { name: "Opponents", exact: true }).click();
  const firstTeam = page.locator("table tbody tr").first().getByRole("link");
  // Link text is "<short name chip>\n<team name>\n<DEMO DATA>"; the name is the line that is not the chip or badge.
  const lines = (await firstTeam.innerText()).split("\n").map((l) => l.trim()).filter(Boolean);
  const teamName = lines.find((l) => l !== "DEMO DATA" && l.length > 4) ?? lines[0]!;
  await firstTeam.click();
  await expect(page.getByRole("heading", { name: teamName })).toBeVisible();
  await expect(page.getByText("Win rate", { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/n=\d+/).first()).toBeVisible();
  await page.getByRole("tab", { name: "Draft" }).click();
  await expect(page.getByText("Champion usage")).toBeVisible();
  await page.getByRole("tab", { name: "Players" }).click();
  await expect(page.getByText(/games in window/).first()).toBeVisible();

  // 4. Analyse a match
  await page.getByRole("tab", { name: "Matches" }).click();
  await page.locator("table tbody tr").first().getByRole("link").click();
  await expect(page.getByText("Gold difference", { exact: true })).toBeVisible();
  await expect(page.getByText("Event timeline")).toBeVisible();
  await expect(page.getByText(/Provenance: nexus-demo/)).toBeVisible();

  // 5. Macro analytics with a comparison
  await page.getByRole("link", { name: "Macro analytics" }).click();
  await expect(page.getByText("Gold difference curve")).toBeVisible();
  await page.getByRole("combobox", { name: "Comparison team" }).click();
  await page.getByRole("option").nth(1).click();
  await expect(page.getByText("Head-to-head comparison")).toBeVisible();
  await expect(page.getByText("Direct meetings")).toBeVisible();

  // 6. Fearless draft: full legal game 1, lock carries into game 2
  await page.getByRole("link", { name: "Draft studio" }).click();
  await page.getByLabel("Team A (us) name").fill("Nexus Blue");
  await page.getByLabel("Team B (opponent) name").fill("Rival Red");
  await page.getByRole("button", { name: /^Start$/ }).click();
  const grid = page.getByRole("list", { name: "Champions" });
  const picked: string[] = [];
  for (let i = 0; i < 20; i++) {
    // Unavailable tiles stay focusable (aria-disabled) so they can explain why; pick the first available one.
    const tile = grid.locator('button[aria-disabled="false"]').first();
    picked.push((await tile.getAttribute("aria-label")) ?? "");
    await tile.click();
  }
  await expect(page.getByText(/Winner:/)).toBeVisible();
  await page.getByRole("button", { name: "Nexus Blue" }).click();
  await page.getByRole("button", { name: /Start game 2/ }).click();
  // Draft steps 7 (first pick) belong to picks; any champion picked in game 1 must now be fearless-locked.
  const firstPick = picked[6]!.split(" — ")[0]!;
  await expect(grid.getByRole("button", { name: new RegExp(`^${firstPick} — .*(fearless|locked)`, "i") })).toBeVisible();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("dialog").getByLabel("Name", { exact: true }).fill("E2E fearless plan");
  await page.getByRole("dialog").getByRole("button", { name: /^Save/ }).click();
  await expect(page.getByText("E2E fearless plan").first()).toBeVisible();

  // 7. AI coach: this environment has no ANTHROPIC_API_KEY, so the honest unavailable state must show (no fake answers)
  await page.getByRole("link", { name: "AI coach" }).click();
  await expect(page.getByText("AI coach unavailable on this server")).toBeVisible();
  await expect(page.getByText(/ANTHROPIC_API_KEY/).first()).toBeVisible();

  // 8. Scouting report
  await page.getByRole("link", { name: "Reports", exact: true }).click();
  await page.getByRole("button", { name: "Generate report" }).first().click();
  await page.getByRole("combobox", { name: "Team" }).click();
  await page.getByRole("option", { name: teamName }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Generate" }).click();
  await expect(page.getByRole("button", { name: /Print \/ Save as PDF/ })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(teamName).first()).toBeVisible();
  await expect(page.getByText(/source matches/i).first()).toBeVisible();
});

test("unauthenticated users are sent to sign in", async ({ page }) => {
  await page.goto("/workspaces");
  await expect(page).toHaveURL(/\/login/);
});
