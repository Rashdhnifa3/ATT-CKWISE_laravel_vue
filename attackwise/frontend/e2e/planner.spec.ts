import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createPlan, mockApi, saveScore } from './fixtures';

test.describe('in English', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      if (!sessionStorage.getItem('e2e-lang-set')) {
        localStorage.setItem('attackwise-language', 'en');
        sessionStorage.setItem('e2e-lang-set', '1');
      }
    });
    await mockApi(page);
  });

  test('matrix shows Enterprise tactics and hides deprecated techniques', async ({ page }) => {
    await createPlan(page);
    await expect(page.locator('.matrix-version')).toHaveText('Enterprise Matrix v20');
    await expect(page.locator('.tactic-column')).toHaveCount(2);
    await expect(page.locator('.tactic-heading h2')).toHaveText(['Initial Access', 'Execution']);
    await expect(page.locator('.technique-card', { hasText: 'T1059' })).toBeVisible();
    await expect(page.getByText('T1999')).toHaveCount(0);
  });

  test('full plan: scores, ATT&CK + D3FEND defenses and all three risk formulas', async ({ page }) => {
    await createPlan(page);
    await page.locator('.technique-card', { hasText: 'T1566' }).locator('.technique-select').click();
    await saveScore(page, 8);
    await expect(page.locator('.selected-pill')).toHaveText('1 Selected');

    await page.locator('.floating-bottom button.primary').click();
    await page.locator('.attack-list button', { hasText: 'T1566' }).click();
    const training = page.locator('article.mitigation', { hasText: 'M1017' });
    await expect(training).toContainText('MITRE ATT&CK · Direct mapping');
    const ntf = page.locator('article.mitigation', { hasText: 'Network Traffic Filtering' });
    await expect(ntf.locator('.source-badge')).toHaveText('MITRE D3FEND');
    await expect(ntf).toContainText('Defense filters · attack produces · Inbound Internet Mail Traffic');
    await expect(page.locator('article.mitigation', { hasText: 'M1038' })).toHaveCount(0);

    await training.locator('.choose-defense').click();
    await saveScore(page, 6);
    await ntf.locator('.choose-defense').click();
    await saveScore(page, 4);
    await expect(page.locator('.attack-list button', { hasText: 'T1566' }).locator('.status')).toHaveText('Defense selected');

    await page.locator('.reference-nav button').nth(2).click();
    const formula = page.locator('.formula-toolbar select');
    // strongest: 8 − max(6, 4) = 2 → index 20
    await expect(page.locator('.gauge strong')).toHaveText('20');
    await expect(page.locator('td.combined-defense')).toHaveText('6');
    await expect(page.locator('td.formula-result')).toHaveText('2');
    // average: 8 − 5 = 3 → index 30
    await formula.selectOption('average');
    await expect(page.locator('.gauge strong')).toHaveText('30');
    await expect(page.locator('td.formula-result')).toHaveText('3');
    // sum: 8 − 10 = −2 → shown as −2, index uses max(0, −2) = 0
    await formula.selectOption('sum');
    await expect(page.locator('td.formula-result')).toHaveText('-2');
    await expect(page.locator('.gauge strong')).toHaveText('0');
    await expect(page.locator('.gauge-counts strong.success')).toHaveText('1');
  });

  test('missing scores leave the report Not Rated', async ({ page }) => {
    await createPlan(page);
    await page.locator('.technique-card', { hasText: 'T1059' }).locator('.technique-select').click();
    await page.locator('.score-drawer').getByRole('button', { name: 'Skip for now' }).click();
    await page.locator('.reference-nav button').nth(2).click();
    await expect(page.locator('.gauge strong')).toHaveText('—');
    await expect(page.locator('td.formula-result')).toHaveText('Not Rated');
    await expect(page.locator('.gauge-counts strong.warning')).toHaveText('1');
  });

  test('sub-techniques can be selected on their own', async ({ page }) => {
    await createPlan(page);
    const card = page.locator('.technique-card', { hasText: 'T1566' });
    await card.getByRole('button', { name: /1 sub-techniques/ }).click();
    await card.locator('.child-select', { hasText: 'T1566.001' }).click();
    await saveScore(page, 5);
    await expect(page.locator('.selected-pill')).toHaveText('1 Selected');
    await expect(card.locator('.child-select[aria-pressed=true]')).toHaveCount(1);
    await expect(card.locator('.technique-select')).toHaveAttribute('aria-pressed', 'false');
  });

  test('search filters techniques across tactics', async ({ page }) => {
    await createPlan(page);
    await page.locator('.header-search input').fill('scripting');
    await expect(page.locator('.technique-card')).toHaveCount(1);
    await expect(page.locator('.technique-card')).toContainText('T1059');
    await expect(page.locator('.filter-empty')).toHaveText('No matching techniques');
  });

  test('custom defenses can be added, edited and deleted', async ({ page }) => {
    await createPlan(page);
    await page.locator('.technique-card', { hasText: 'T1566' }).locator('.technique-select').click();
    await saveScore(page, 9);
    await page.locator('.floating-bottom button.primary').click();

    await page.getByRole('button', { name: 'Add defense' }).click();
    await page.fill('#custom-name', 'Mail sandbox');
    await page.fill('#custom-score', '7');
    await page.locator('.custom-editor button[type=submit]').click();
    const custom = page.locator('article.mitigation.custom');
    await expect(custom).toContainText('Mail sandbox');
    await expect(custom.locator('.defense-score')).toContainText('7/10');

    await custom.getByRole('button', { name: 'Edit' }).click();
    await page.fill('#custom-name', 'Mail detonation sandbox');
    await page.locator('.custom-editor button[type=submit]').click();
    await expect(custom).toContainText('Mail detonation sandbox');

    await page.locator('.reference-nav button').nth(2).click();
    await expect(page.locator('td.formula-result')).toHaveText('2'); // 9 − 7

    await page.locator('.reference-nav button').nth(1).click();
    await custom.getByRole('button', { name: /Remove/ }).click();
    await custom.getByRole('button', { name: 'Confirm delete' }).click();
    await expect(page.locator('article.mitigation.custom')).toHaveCount(0);
  });

  test('plans autosave and resume after reload', async ({ page }) => {
    await createPlan(page, 'Autosaved plan');
    await page.locator('.technique-card', { hasText: 'T1566' }).locator('.technique-select').click();
    await saveScore(page, 7);
    await expect(page.locator('.draft-status')).toHaveText('Autosaved in this browser');

    await page.reload();
    const saved = page.locator('.saved-plan-open', { hasText: 'Autosaved plan' });
    await expect(saved).toBeVisible();
    await saved.click();
    const card = page.locator('.technique-card', { hasText: 'T1566' });
    await expect(card).toHaveClass(/selected/);
    await expect(card.locator('.score-link')).toContainText('7/10');
  });

  test('saved plans can be deleted after confirmation', async ({ page }) => {
    await createPlan(page, 'Plan to delete');
    await page.locator('.wise-brand').click();
    const row = page.locator('.wise-saved-plans li', { hasText: 'Plan to delete' });
    await row.getByRole('button', { name: /Delete plan/ }).click();
    await row.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(page.locator('.wise-saved-plans')).toHaveCount(0);
  });

  test('plan JSON round-trips through export and import', async ({ page, browser }) => {
    await createPlan(page, 'Round trip');
    await page.locator('.technique-card', { hasText: 'T1566' }).locator('.technique-select').click();
    await saveScore(page, 8);
    await page.locator('.reference-nav button').nth(2).click();
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download plan JSON' }).click()]);
    const file = await download.path();
    const layer = JSON.parse(await readFile(file!, 'utf8'));
    expect(layer).toMatchObject({ name: 'Round trip', domain: 'enterprise-attack', versions: { attack: '20', layer: '4.5' } });
    expect(layer.attackwise.selectedTechniques).toEqual(['T1566^initial-access']);
    expect(layer.attackwise.planning.attackScores).toEqual({ T1566: 8 });

    // A fresh browser: nothing saved, the file is the only source.
    const fresh = await browser.newContext();
    const other = await fresh.newPage();
    await other.addInitScript(() => localStorage.setItem('attackwise-language', 'en'));
    await mockApi(other);
    await other.goto('/');
    await other.locator('#uploader').setInputFiles(file!);
    await expect(other.locator('.gauge strong')).toHaveText('80'); // no defense: 8 − 0 = 8 → 80
    await expect(other.locator('.workspace-tools span')).toHaveText('Round trip');
    await fresh.close();
  });

  test('plans saved by the previous Angular version open, with a version note', async ({ page }) => {
    // Shape written by the Angular app's ViewModel.serialize (extra Navigator fields included).
    const angularLayer = {
      name: 'Legacy plan',
      versions: { attack: '19', navigator: '5.3.2', layer: '4.5' },
      domain: 'enterprise-attack',
      description: '',
      filters: { platforms: ['Windows'] },
      sorting: 0,
      layout: { layout: 'side' },
      hideDisabled: false,
      techniques: [],
      gradient: { colors: ['#ff6666ff', '#ffe766ff'], minValue: 0, maxValue: 100 },
      legendItems: [],
      metadata: [],
      links: [],
      attackwise: {
        planId: 'plan-legacy-1',
        view: 'defensive',
        selectedTechniques: ['T1566^initial-access', 'T9876^execution'],
        planning: { attackScores: { T1566: 6 }, defenseScores: {}, selectedDefenses: [], customDefenses: [], defenseStatus: {}, ratings: {}, defenseSelections: {}, standaloneDefenses: [], manualDefenseMappings: {}, riskFormula: 'strongest', finalized: false },
      },
    };
    await page.goto('/');
    await page.locator('#uploader').setInputFiles({ name: 'legacy.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(angularLayer)) });
    await expect(page.locator('.attack-list button', { hasText: 'T1566' })).toBeVisible();
    await expect(page.locator('.wise-banner')).toHaveText('"Legacy plan" was made with ATT&CK v19 and opened with v20. 1 selection(s) no longer exist in this release.');
  });

  test('non-Enterprise plans are rejected', async ({ page }) => {
    await page.goto('/');
    const mobile = { name: 'Mobile plan', domain: 'mobile-attack', versions: { attack: '18', layer: '4.5' }, techniques: [] };
    await page.locator('#uploader').setInputFiles({ name: 'mobile.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(mobile)) });
    await expect(page.locator('.wise-error')).toHaveText('Only Enterprise ATT&CK plans are supported in this workspace.');
    await expect(page.locator('.workspace-tools')).toHaveCount(0);
  });

  test('plan names are validated', async ({ page }) => {
    await page.goto('/');
    await page.locator('.wise-create button[type=submit]').click();
    await expect(page.locator('.wise-error')).toHaveText('Enter a plan name between 1 and 100 characters.');
  });
});

test('D3FEND falls back to the bundled copy when the API is unavailable', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('attackwise-language', 'en'));
  await mockApi(page, { d3fendStatus: 503 });
  const bundled = page.waitForResponse((r) => r.url().endsWith('/d3fend/attack-d3fend.json') && r.ok());
  await createPlan(page);
  await page.locator('.technique-card', { hasText: 'T1566' }).locator('.technique-select').click();
  await saveScore(page, 5);
  await page.locator('.floating-bottom button.primary').click();
  await bundled;
  await page.locator('.attack-list button', { hasText: 'T1566' }).click();
  await expect(page.locator('article.mitigation', { hasText: 'Network Traffic Filtering' }).locator('.source-badge')).toHaveText('MITRE D3FEND');
  await expect(page.locator('.d3fend-empty')).toHaveCount(0);
});

test('Arabic is the default and the language toggle switches direction', async ({ page }) => {
  await mockApi(page);
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('.wise-create h2')).toHaveText('إنشاء خطة تهديد جديدة');
  await page.getByRole('button', { name: 'Language' }).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('.wise-create h2')).toHaveText('Create New Threat Plan');
});
