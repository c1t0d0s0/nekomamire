import { expect, test, type Page } from '@playwright/test';

// 日本語以外のブラウザ。英語でなくても英語で表示する
test.use({ locale: 'fr-FR' });
const kana = /[ぁ-んァ-ヶ一-龠々]/;

/** 見えている文と読み上げ用の文に、日本語が残っていないか */
async function english(page: Page): Promise<void> {
  const texts = await page.evaluate(() => [document.title, document.body.innerText,
    ...[...document.querySelectorAll('[aria-label], [title], [aria-valuetext]')].flatMap((e) => ['aria-label', 'title', 'aria-valuetext'].map((a) => e.getAttribute(a) ?? ''))]);
  expect(texts.filter((t) => kana.test(t))).toEqual([]);
  expect(texts.filter((t) => /undefined|NaN/.test(t))).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
}
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).last().click();

test('日本語以外のブラウザでは、遊ぶ画面がすべて英語になる', async ({ page }, info) => {
  const shot = async (name: string) => { await english(page); await page.screenshot({ path: info.outputPath(`${name}.png`) }); };
  await page.goto('/');
  await expect(page).toHaveTitle('Nekomamire');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await shot('setup');
  await press(page, 'Coat guide');
  await shot('guide');
  await press(page, 'Close');
  await press(page, 'Start with these cats');
  await expect(page.locator('.when')).toContainText('10 cats / 1 room');
  await press(page, 'Menu');
  await shot('menu');
  await press(page, 'Start over');
  await shot('reset');
  await press(page, 'Cancel');

  // 留守にして、6 年後と 20 年後を見る
  const away = async (days: number) => {
    const save = await page.evaluate(() => localStorage.getItem('nekomamire')!);
    await page.goto('/?debug');
    await page.evaluate(([t, n]) => {
      const d = JSON.parse(t as string);
      localStorage.setItem('nekomamire', JSON.stringify({ ...d, paused: false, speed: 365 / 60, at: Date.now() - ((n as number) / (365 / 60)) * 1000 }));
    }, [save, days] as const);
    await page.goto('/');
  };
  await away(365 * 6);
  await expect(page.getByRole('dialog')).toContainText('went by while you were away');
  await shot('welcome');
  await page.locator('.cat').first().click();
  await expect(page.locator('aside')).toContainText('Genotype');
  await shot('cat');
  await page.getByRole('button', { name: 'Add to favorites' }).click();
  await shot('liked');
  await page.getByRole('button', { name: 'Remove favorite' }).click();
  await press(page, 'Menu');
  await press(page, 'Favorite cats');
  await shot('nolikes');
  await press(page, 'Close');
  await page.getByRole('button', { name: 'Add to favorites' }).click();
  await press(page, 'Menu');
  await press(page, 'Favorite cats');
  await shot('likes');
  await press(page, 'Close');
  await page.locator('aside').getByRole('button', { name: 'Take a photo' }).click();
  await shot('camera');
  await press(page, 'Take photo');
  await expect(page.getByRole('dialog', { name: 'Your photo' }).locator('img')).toBeVisible();
  await shot('photo');
  await press(page, 'Retake');
  await press(page, 'Whole room');
  await press(page, 'Cancel');
  await press(page, 'Rename');
  await shot('rename');
  await press(page, 'Cancel');
  await page.locator('aside').getByRole('button', { name: 'Family tree' }).click();
  await shot('tree');
  await press(page, 'Close');
  await press(page, 'Floor map');
  await shot('map');
  await press(page, 'Close');
  await away(365 * 20);
  await expect(page.getByRole('dialog')).toContainText('Nekomamire after 20 years', { timeout: 40_000 });
  await page.getByText('See the numbers').click();
  await page.locator('dialog').first().evaluate((d) => d.scrollTo(0, 0));
  await shot('stats');
  await page.locator('.trends').scrollIntoViewIfNeeded();
  await shot('trends');
  await press(page, 'Close');
  await press(page, 'Menu');
  await press(page, 'Start over');
  await press(page, 'Delete and start over');
  await press(page, 'Favorites');
  await page.locator('.palette button').click();
  await shot('setup-likes');
});

test('デザイン確認画面も英語になる', async ({ page }) => {
  await page.goto('/?debug');
  for (const tab of ['Coats', 'Poses', 'Build', 'Rooms']) {
    await page.locator('.tabs').getByRole('button', { name: tab, exact: true }).click();
    await english(page);
    expect(await page.locator('option').allTextContents().then((t) => t.filter((x) => kana.test(x)))).toEqual([]);
  }
});

test.describe('日本語のブラウザ', () => {
  test.use({ locale: 'ja' });
  test('地域のない ja でも日本語になる', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle('猫まみれ');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
    await expect(page.getByRole('button', { name: 'この猫たちではじめる' })).toBeVisible();
  });
});
