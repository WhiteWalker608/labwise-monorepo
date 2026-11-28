import { expect, test } from '@playwright/test';
const backend = `http://localhost:${process.env.LABWISE_TEST_API_PORT ?? '8787'}`;

test('create, edit and explicitly delete a fictional member without a key; fields persist on reload', async ({ page, request }) => {
  const name = 'Kavya Browser Demo'; let created: string | undefined;
  await page.goto('/');
  await page.getByRole('button', { name: 'Manage family' }).click();
  await page.getByRole('button', { name: '+ Add family member' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Full name', { exact: true }).fill(name);
  await dialog.getByLabel('Relationship', { exact: true }).fill('Sister');
  await dialog.getByLabel('Date of birth', { exact: true }).fill('1990-05-12');
  await dialog.getByRole('combobox', { name: 'Sex', exact: true }).selectOption('female');
  await dialog.getByRole('combobox', { name: 'Explanation language', exact: true }).selectOption('english');
  await dialog.getByLabel('Conditions (comma-separated)').fill('Hypothyroidism');
  await dialog.getByLabel('Diet preference').fill('Vegetarian');
  await dialog.getByLabel('Cuisines (comma-separated)').fill('South Indian');
  try {
    await dialog.getByRole('button', { name: 'Save profile', exact: true }).click();
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
    created = (await (await request.get(`${backend}/api/household`)).json()).members.find((person: any) => person.name === name).id;
    await page.reload();
    await page.getByRole('button', { name: `Edit ${name}`, exact: true }).click();
    await expect(dialog.getByLabel('Conditions (comma-separated)')).toHaveValue('Hypothyroidism');
    await expect(dialog.getByRole('combobox', { name: 'Explanation language', exact: true })).toHaveValue('english');
    await dialog.getByLabel('Full name', { exact: true }).fill('Kavya Edited Demo');
    await dialog.getByRole('button', { name: 'Save profile', exact: true }).click();
    await page.getByRole('button', { name: 'Edit Kavya Edited Demo', exact: true }).click();
    await dialog.getByRole('button', { name: 'Delete this demo profile', exact: true }).click();
    await expect(dialog.getByRole('button', { name: 'Delete profile and reports', exact: true })).toBeDisabled();
    await dialog.getByLabel('Type Kavya Edited Demo to confirm').fill('wrong name');
    await expect(dialog.getByRole('button', { name: 'Delete profile and reports', exact: true })).toBeDisabled();
    await dialog.getByLabel('Type Kavya Edited Demo to confirm').fill('Kavya Edited Demo');
    await dialog.getByRole('button', { name: 'Delete profile and reports', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Kavya Edited Demo', exact: true })).toHaveCount(0);
    expect((await request.get(`${backend}/api/members/${created}`)).status()).toBe(404);
  } finally {
    const household = await (await request.get(`${backend}/api/household`)).json();
    for (const member of household.members.filter((person: any) => person.id === created || [name, 'Kavya Edited Demo'].includes(person.name))) {
      await request.delete(`${backend}/api/members/${member.id}`, { data: { revision: member.revision } });
    }
  }
});

test('saving the active member language updates the header immediately, not only after refresh', async ({ page, request }) => {
  const household = await (await request.get(`${backend}/api/household`)).json();
  const original = household.members.find((member: any) => member.id === 'm-rajesh');
  await request.post(`${backend}/api/household/active-member`, { data: { memberId: original.id, revision: household.revision } });
  try {
    await page.goto('/#family/m-rajesh');
    await page.getByRole('dialog').getByRole('combobox', { name: 'Explanation language', exact: true }).selectOption('english');
    await page.getByRole('button', { name: 'Save profile', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByLabel('Language', { exact: true })).toHaveValue('english');
  } finally {
    const current = await (await request.get(`${backend}/api/members/${original.id}`)).json();
    await request.patch(`${backend}/api/members/${original.id}`, { data: { ...original, revision: current.revision } });
  }
});

test('profile conflict keeps the draft, reports the conflict and explicitly reloads rather than overwriting', async ({ page }) => {
  await page.goto('/#family/m-rajesh');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Full name', { exact: true })).toHaveValue('Rajesh Sharma');
  await page.route('**/api/members/m-rajesh', async (route) => {
    if (route.request().method() === 'PATCH') await route.fulfill({ status: 409, json: { error: 'REVISION_CONFLICT', message: 'This profile changed. Reload it before saving.' } });
    else await route.continue();
  });
  await dialog.getByLabel('Full name', { exact: true }).fill('Unsaved Draft');
  await dialog.getByRole('button', { name: 'Save profile', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('This profile changed');
  await expect(dialog.getByLabel('Full name', { exact: true })).toHaveValue('Unsaved Draft');
  await dialog.getByRole('button', { name: 'Reload family (discard draft)', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Rajesh Sharma', exact: true })).toBeVisible();
});
