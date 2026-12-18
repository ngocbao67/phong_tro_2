import { test, expect } from '@playwright/test';
import jwt from 'jsonwebtoken';
for (const useLocks of [true, false]) {
  test(`two tabs refresh expired access with Web Locks ${useLocks ? 'enabled' : 'unavailable'}`, async ({ context, page }) => {
    if (!useLocks) await context.addInitScript(() => { Object.defineProperty(navigator, 'locks', { configurable: true, value: undefined }); });
    await page.goto('/ai-search');
    await expect(page.locator('main textarea')).toBeVisible();
    const session = await page.evaluate(async () => { const { api } = await import(String('/src/services/api.ts')); return api.login('user@example.com', 'User@123'); });
    const other = await context.newPage(); await other.goto('/ai-search');
    await expect(other.locator('main textarea')).toBeVisible();
    const claims = jwt.decode(session.token) as any;
    const token = jwt.sign({ id: claims.id, sid: claims.sid, token_use: 'access' }, 'browser-test-secret', { expiresIn: -1, issuer: 'phongtro-api', audience: 'phongtro-web' });
    for (const tab of [page, other]) await tab.evaluate(async data => { const auth = await import(String('/src/services/auth.ts')); auth.acceptAuth(data); }, { user: session.user, token });
    const statuses = await Promise.all([page, other].map(tab => tab.evaluate(async () => { const { authFetch } = await import(String('/src/services/auth.ts')); return (await authFetch('/api/favorites')).status; })));
    expect(statuses).toEqual([200, 200]);
    expect((await context.cookies()).find(cookie => cookie.name === 'phongtro_refresh')?.httpOnly).toBeTruthy();
  });
}
test('bootstrap outage offers retry without switching a signed-in conversation to guest', async ({ page }) => {
  await page.goto('/ai-search'); await expect(page.locator('main textarea')).toBeVisible();
  await page.evaluate(async () => { const { api } = await import(String('/src/services/api.ts')); await api.login('user@example.com', 'User@123'); });
  await page.locator('main textarea').fill('Bản nháp riêng tư');
  await page.route('**/api/auth/refresh', route => route.fulfill({ status: 503, json: { error: 'outage' } }));
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('Chưa thể kết nối');
  await expect(page.locator('main textarea')).toHaveCount(0);
  await expect(page.getByTitle('Trò chuyện với trợ lý tìm phòng Thái Nguyên')).toHaveCount(0);
  await page.unroute('**/api/auth/refresh');
  await page.getByRole('button', { name: 'Thử lại', exact: true }).click();
  await expect(page.locator('main textarea')).toHaveValue('Bản nháp riêng tư');
});

test('retry after a bootstrap outage clears the banner when no login session remains', async ({ page }) => {
  await page.route('**/api/auth/refresh', route => route.fulfill({ status: 503, json: { error: 'outage' } }));
  await page.goto('/ai-search');
  await expect(page.getByRole('alert')).toContainText('Chưa thể kết nối');
  await page.unroute('**/api/auth/refresh');
  await page.getByRole('button', { name: 'Thử lại', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.locator('main textarea')).toBeVisible();
});
