import { expect, test } from "@playwright/test";

for (const path of ["/", "/dashboard", "/workspaces/example", "/workspaces/example/sources/example"]) {
    test("signed-out redirect from " + path, async ({ page }) => {
        await page.goto(path);
        await expect(page).toHaveURL(/auth\/sign-in$/);
        await expect(page.locator('input[name="email"]')).toBeVisible();
    });
}

test("mobile authentication navigation fits the viewport", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 740 });
    await page.goto("/auth/sign-in");
    await page.getByRole("link", { name: "Sign up" }).click();
    await expect(page.locator('input[name="name"]')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    await page.getByRole("link", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/auth\/sign-in$/);
});

test("missing page offers a way back", async ({ page }) => {
    await page.goto("/missing-page");
    await expect(page.getByRole("link", { name: "Return to workspaces" })).toHaveAttribute("href", "/dashboard");
});

test("private API rejects anonymous access", async ({ request }) => {
    expect((await request.get("/api/workspaces")).status()).toBe(401);
});

test("registration validation keeps the form available", async ({ page }) => {
    await page.goto("/auth/sign-up");
    await page.locator('input[name="name"]').fill("   ");
    await page.locator('input[name="email"]').fill("validation@example.invalid");
    await page.locator('input[name="password"]').fill("test-only-password");
    await page.locator('button[type="submit"]').click();
    await expect(page.getByText("Enter your name.")).toBeVisible();
    await expect(page.locator('button[type="submit"]')).toBeEnabled();
});
