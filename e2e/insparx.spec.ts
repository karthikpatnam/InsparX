import { expect, test } from '@playwright/test';

async function signInWithEmail(page: import('@playwright/test').Page, email: string, password: string) {
  await page.locator('#signin-email').fill(email);
  await page.locator('#signin-password').fill(password);
  await page.getByRole('button', { name: /^sign in$/i }).click();
}

test('Shift Mode -> Admin simulate rain -> Claim paid -> Wallet credited -> Notification shown', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');

  // 1. Login as worker and Go On Shift
  await signInWithEmail(page, 'demo.worker@insparx.in', 'Demo@1234');
  await expect(page.getByRole('button', { name: /go on shift/i })).toBeVisible();

  // Desktop screenshot (1440px)
  await page.screenshot({ path: 'e2e/screenshots/dashboard-1440.png', fullPage: true });

  await page.getByRole('button', { name: /go on shift/i }).click();
  await expect(page.getByRole('button', { name: /end shift/i })).toBeVisible();

  // Check live triggers
  await expect(page.getByRole('button', { name: /check live triggers now/i })).toBeVisible();
  await page.getByRole('button', { name: /check live triggers now/i }).click();

  // Navigate to Claims and test manual claim flow as well
  await page.getByRole('link', { name: 'Claims' }).first().click();
  await expect(page.getByRole('button', { name: /file manual claim/i })).toBeVisible();

  // Mobile screenshot (390px)
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: 'e2e/screenshots/claims-390.png', fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });

  // 2. Logout and login as Admin to simulate HEAVY_RAIN in Mumbai
  await page.getByRole('button', { name: /logout/i }).click();
  await expect(page.locator('#signin-email')).toBeVisible();
  await signInWithEmail(page, 'admin@insparx.in', 'Admin@1234');

  await page.getByRole('link', { name: 'Admin' }).first().click();
  await expect(page.getByText(/simulate weather event/i)).toBeVisible();

  await page.locator('#sim-city').selectOption('Mumbai');
  await page.locator('#sim-event').selectOption('HEAVY_RAIN');
  await page.getByRole('button', { name: /trigger event & sweep/i }).click();

  await expect(page.getByText(/Heavy Rainfall · Mumbai/i).first()).toBeVisible();

  // Download CSV check
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: /download csv/i }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('insparx-claims.csv');

  // 3. Log back in as worker, pay out the approved zero-touch claim, verify wallet credit & notification
  await page.getByRole('button', { name: /logout/i }).click();
  await expect(page.locator('#signin-email')).toBeVisible();
  await signInWithEmail(page, 'demo.worker@insparx.in', 'Demo@1234');

  await page.getByRole('link', { name: 'Claims' }).first().click();
  const payoutBtn = page.getByRole('button', { name: /instant upi payout/i }).first();
  await expect(payoutBtn).toBeVisible();
  await payoutBtn.click();
  await expect(page.getByText('Settled').first()).toBeVisible();

  // Verify notification bell shows payout/weather alert
  await page.getByRole('button', { name: /notifications/i }).click();
  await expect(page.getByText(/UPI Payout Settled/i).first()).toBeVisible();

  // Verify Wallet credited with PAYOUT_CREDIT
  await page.getByRole('link', { name: 'Wallet' }).first().click();
  await expect(page.getByTestId('wallet-balance')).toBeVisible();
  await expect(page.getByText(/PAYOUT_CREDIT/i).first()).toBeVisible();
});
