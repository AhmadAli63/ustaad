import { expect, test } from '@playwright/test';

const API = process.env.API_URL ?? 'http://localhost:4000';

/** Canned AI SDK UI-message stream so the tutor test never calls a paid model. */
function tutorStream(chunkId: string, materialId: string) {
  const ev = [
    { type: 'start', messageId: 'm1' },
    { type: 'start-step' },
    { type: 'tool-input-available', toolCallId: 'c1', toolName: 'searchMaterial', input: { query: 'JWT' } },
    { type: 'tool-output-available', toolCallId: 'c1', output: { results: [] } },
    { type: 'finish-step' },
    { type: 'start-step' },
    { type: 'text-start', id: 't1' },
    { type: 'text-delta', id: 't1', delta: 'A JWT has a header, payload and signature [Final 2025 · Q5].' },
    { type: 'text-end', id: 't1' },
    { type: 'finish-step' },
    { type: 'finish', messageMetadata: { citations: [{ chunkId, materialId, sourceLabel: 'Final 2025 · Q5' }] } },
  ];
  return ev.map((e) => `data: ${JSON.stringify(e)}\n\n`).join('') + 'data: [DONE]\n\n';
}

test('signup → verify → onboarding → search → tutor answer', async ({ page, request }) => {
  const email = `smoke.${Date.now()}@example.edu.pk`;

  // signup (dev mode pre-fills the verification code when no email provider is configured)
  await page.goto('/signup');
  await page.getByLabel('Full name').fill('Smoke Student');
  await page.getByLabel('University email').fill(email);
  await page.getByLabel('Password').fill('Password123!');
  await page.getByRole('button', { name: 'Sign up' }).click();
  await expect(page).toHaveURL(/\/verify/);
  await expect(page.getByLabel('Verification code')).toHaveValue(/^\d{6}$/);
  await page.getByRole('button', { name: 'Verify' }).click();

  // onboarding stepper
  await expect(page).toHaveURL(/\/onboarding/);
  await page.getByLabel('University').selectOption({ label: 'Demo University' });
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByLabel('Department').selectOption({ label: 'Department of Computer Science' });
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByLabel('Degree').selectOption({ label: 'BS Software Engineering (BSE)' });
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByLabel('Semester').selectOption('5');
  await page.getByLabel('Section').fill('FA24-BSE-C');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('checkbox', { name: /Web Technologies/ }).check();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('button', { name: 'Finish' }).click();

  await expect(page).toHaveURL(/\/dashboard/);
  await page.getByRole('link', { name: /Web Technologies/ }).click();

  // search
  await page.getByRole('tab', { name: /Search/ }).click();
  await page.getByRole('textbox', { name: 'Search' }).fill('JWT authentication');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  const firstHit = page.locator('li', { hasText: 'Final 2025 · Q5' }).first();
  await expect(firstHit).toBeVisible();

  // tutor (mocked stream, real thread creation + citation lookup)
  const search = await request.get(`${API}/api/search`, { params: { q: 'JSON Web Tokens header payload signature' }, headers: { cookie: (await page.context().cookies()).map((c) => `${c.name}=${c.value}`).join('; ') } });
  const hit = (await search.json()).results.find((r: { sourceLabel: string }) => r.sourceLabel === 'Final 2025 · Q5');
  await page.route('**/api/tutor/threads/*/chat', (route) =>
    route.fulfill({
      status: 200,
      headers: { 'content-type': 'text/event-stream', 'x-vercel-ai-ui-message-stream': 'v1', 'access-control-allow-origin': 'http://localhost:3000', 'access-control-allow-credentials': 'true' },
      body: tutorStream(hit.chunkId, hit.materialId),
    }),
  );
  await page.getByRole('tab', { name: /Tutor/ }).click();
  await page.getByRole('button', { name: 'Start a chat' }).click();
  await page.getByLabel('Message').fill('Explain JWT');
  await page.keyboard.press('Enter');
  await expect(page.getByText('A JWT has a header, payload and signature')).toBeVisible();
  await page.getByRole('button', { name: 'Final 2025 · Q5' }).first().click();
  await expect(page.getByRole('dialog')).toContainText('JSON Web Tokens');
});
