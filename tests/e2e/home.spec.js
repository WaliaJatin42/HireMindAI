import { expect, test } from "@playwright/test";

test("home page renders HireMind AI foundation", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "HireMind AI" })).toBeVisible();
});

test("health endpoint returns ok", async ({ request }) => {
  const response = await request.get("/api/health");
  expect(response.ok()).toBeTruthy();
  const body = await response.json();
  expect(body.data.status).toBe("ok");
});
