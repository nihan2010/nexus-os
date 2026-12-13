import { test, expect } from '@playwright/test';

test.describe('NEXUS OS Core Flows', () => {
  test('enters local dev workspace, creates memory, and navigates modules', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('NEXUS OS')).toBeVisible();

    await page.getByRole('button', { name: /Enter Local Dev Workspace/i }).click();
    await expect(page.getByText(/Financial Overview/i)).toBeVisible();

    // Navigate to Memory Vault and create a memory
    await page.getByRole('link', { name: 'Memory Vault' }).click();
    await page.getByRole('button', { name: /New Memory/i }).click();
    await page.getByPlaceholder('ESP32 Pinout Notes').fill('Playwright Test Memory');
    await page.getByRole('button', { name: /Save Memory/i }).click();
    await expect(page.getByText('Playwright Test Memory')).toBeVisible();

    // Reload and verify IndexedDB persistence
    await page.reload();
    await expect(page.getByText('Playwright Test Memory')).toBeVisible();
  });
});
