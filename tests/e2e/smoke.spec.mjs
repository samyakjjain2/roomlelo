import { test, expect } from '@playwright/test';

const API_URL = (process.env.E2E_API_URL || '').replace(/\/+$/, '');

test('homepage renders RoomLelo hero with zero uncaught page errors', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  const res = await page.goto('/', { waitUntil: 'domcontentloaded' });
  expect(res?.status()).toBe(200);
  await expect(page.getByText('RoomLelo').first()).toBeVisible();
  await expect(page.getByRole('button', { name: /Find Homes/i })).toBeVisible();
  expect(pageErrors).toEqual([]);
});

test('explore page renders heading cleanly with zero page errors', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  const res = await page.goto('/explore', { waitUntil: 'domcontentloaded' });
  expect(res?.status()).toBe(200);
  await expect(page.getByRole('heading').first()).toBeVisible();
  expect(pageErrors).toEqual([]);
});

test('unknown listing slug shows branded 404 recovery page', async ({ page }) => {
  const res = await page.goto('/listings/does-not-exist-smoke-check', {
    waitUntil: 'domcontentloaded',
  });
  expect(res?.status()).toBe(404);
  await expect(page.getByText(/couldn't find that page/i)).toBeVisible();
  await expect(page.getByRole('link', { name: /Explore Indore Homes/i })).toBeVisible();
});

test('HRA receipt generator disables print until required fields are filled', async ({ page }) => {
  await page.goto('/tools/hra-receipt', { waitUntil: 'domcontentloaded' });
  const printBtn = page.getByRole('button', { name: /Fill required fields to print/i });
  await expect(printBtn).toBeDisabled();

  await page.getByLabel('Tenant Full Name').fill('Aarav Sharma');
  await page.getByLabel('Monthly Rent (₹)').fill('12000');
  await page.getByLabel('Rented Property Address').fill('14 Vijay Nagar, Indore, MP');
  await page.getByLabel('Landlord Full Name').fill('Rajesh Verma');
  await page.getByLabel(/Landlord PAN/i).fill('ABCDE1234F');

  await expect(page.getByRole('button', { name: /Download \/ Print/i })).toBeEnabled();
});

test('rent estimator allows private room rents below 8000', async ({ page }) => {
  await page.goto('/tools/rent-estimator', { waitUntil: 'domcontentloaded' });
  const slider = page.getByLabel(/Quoted \/ Current Rent/i);
  await expect(slider).toHaveAttribute('min', '3000');
});

test('login page renders cleanly and blocks open redirect via /\\evil.com', async ({ page }) => {
  const res = await page.goto('/login?next=/\\evil.com', { waitUntil: 'domcontentloaded' });
  expect(res?.status()).toBe(200);
  await expect(page.getByText(/Sign in to RoomLelo/i)).toBeVisible();
  expect(page.url()).not.toContain('https://evil.com');
});

test('legacy old-palasia route permanently redirects to palasia', async ({ request }) => {
  const res = await request.get('/rooms-in/old-palasia', { maxRedirects: 0 });
  expect([301, 308]).toContain(res.status());
  expect(res.headers()['location']).toContain('/rooms-in/palasia');
});

test('API health and structured 404 X-Request-Id (when E2E_API_URL is set)', async ({ request }) => {
  test.skip(!API_URL, 'Set E2E_API_URL to run live API smoke assertions');
  const health = await request.get(`${API_URL}/api/v1/health`);
  expect(health.status()).toBe(200);
  const body = await health.json();
  expect(body.service).toBe('roomlelo-api');

  const missing = await request.get(`${API_URL}/api/v1/listings/does-not-exist-smoke-check`);
  expect(missing.status()).toBe(404);
  expect(missing.headers()['x-request-id']).toBeTruthy();
});
