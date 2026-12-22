import { expect, test } from '@playwright/test';

test.describe('Twiggy Genie E2E Browser Journeys', () => {
  test('Landing -> Register -> Genie Chat + Tool Traces -> Checkout Preview -> Place Order -> Live Tracking -> Discover -> Profile', async ({
    page,
  }) => {
    const email = `e2e_${Date.now()}@twiggy.test`;

    // 1. Landing Page
    await page.goto('/');
    await expect(page.getByText('Your AI. Your Cravings. One Conversation.')).toBeVisible();
    await page.getByRole('link', { name: /Start Ordering with Genie/i }).click();

    // 2. Register with veg + peanut allergen
    await expect(page).toHaveURL(/\/auth/);
    await page.getByPlaceholder('Aarav Sharma').fill('Priya Nair');
    await page.getByPlaceholder('you@example.com').fill(email);
    await page.getByPlaceholder('Minimum 8 characters').fill('StrongPass123!');
    await page.getByRole('button', { name: 'peanut', exact: true }).click();
    await page.getByRole('button', { name: /Create account & launch Genie/i }).click();

    await expect(page).toHaveURL(/\/app/);
    await expect(page.getByText(/What are you craving, Priya/i)).toBeVisible();

    // 3. Genie Chat with tool traces + live cart sync
    const chatInput = page.getByPlaceholder(/Ask Genie/i);
    await chatInput.fill('order something spicy under 300 that arrives in 30 minutes');
    await page.getByRole('button', { name: 'Send' }).click();

    await expect(page.getByText('search_restaurants').first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByText('preview_order').first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByText('Checkout Preview Ready')).toBeVisible({ timeout: 15000 });

    // 4. Explicit Place Order button in Live Cart
    await page.getByRole('button', { name: /Confirm & Place Order/i }).click();
    await expect(page.getByText('Order Confirmed')).toBeVisible({ timeout: 10000 });

    // 5. Order Tracking & Deterministic Simulator Advance
    await page.getByRole('link', { name: /Track Live Order/i }).click();
    await expect(page).toHaveURL(/\/orders/);
    await expect(page.getByText('PLACED').first()).toBeVisible();

    await page.getByRole('button', { name: /Simulate Next Stage/i }).click();
    await expect(page.getByText('ACCEPTED').first()).toBeVisible({ timeout: 10000 });

    // 6. Discover Menus & Guardrail Visibility
    await page.getByRole('link', { name: 'Genie', exact: true }).click();
    await page.getByRole('button', { name: /Discover Menus/i }).click();
    await expect(page.getByText('Chaat Hub 1')).toBeVisible({ timeout: 10000 });
    await page.getByText('Chaat Hub 1').click();
    await expect(page.getByText('Blocked by Profile').first()).toBeVisible({ timeout: 10000 });

    // 7. Profile & MCP Config
    await page.getByRole('link', { name: 'Profile' }).click();
    await expect(page).toHaveURL(/\/profile/);
    await expect(page.getByText('mcp-config.json')).toBeVisible();
  });
});
