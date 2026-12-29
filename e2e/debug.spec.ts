import { expect, test, type Page } from '@playwright/test';

/** 見えている canvas のうち、何も描かれていないものの数 */
const blanks = (page: Page) => page.locator('main canvas').evaluateAll((list) => (list as HTMLCanvasElement[]).filter((c) => {
  const b = c.getBoundingClientRect();
  if (b.bottom < 0 || b.top > innerHeight) return false;
  const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
  return !d.some((v, i) => i % 4 === 3 && v > 200);
}).length);

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('favicon')) errors.push(m.text()); });
  (page as Page & { errors?: string[] }).errors = errors;
  await page.goto('/?debug');
});
test.afterEach(async ({ page }) => {
  expect((page as Page & { errors?: string[] }).errors).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
});

for (const name of ['白斑なし', '白少なめ', '白多め']) {
  test(`すべての毛色を表示する(${name})`, async ({ page }, info) => {
    await page.getByRole('button', { name, exact: true }).click();
    const titles = page.locator('.sheet h2');
    expect(await titles.count()).toBe(7);
    for (let k = 0; k < 7; k++) {
      await titles.nth(k).evaluate((e) => e.scrollIntoView({ block: 'start' }));
      await expect.poll(() => blanks(page)).toBe(0);
    }
    await page.getByRole('button', { name: '一時停止' }).click();
    await page.screenshot({ path: info.outputPath('coats.png') });
  });
}
test('毛色を拡大し、仕草一覧へ渡せる', async ({ page }) => {
  await page.locator('button.card').first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: '模様を引き直す' }).click();
  await page.getByRole('button', { name: 'この毛色で仕草を見る' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.locator('.poses')).toBeVisible();
});

test('すべての仕草を表示し、止めてコマ送りできる', async ({ page }, info) => {
  await page.getByRole('button', { name: '仕草一覧' }).click();
  const cards = page.locator('.poses .card');
  expect(await cards.count()).toBe(27);
  for (let i = 0; i < 27; i++) {
    await cards.nth(i).scrollIntoViewIfNeeded();
    await expect.poll(() => blanks(page)).toBe(0);
  }
  await page.getByRole('button', { name: '一時停止' }).click();
  const shot = () => cards.nth(26).locator('canvas').evaluate((c) => {
    const { data } = (c as HTMLCanvasElement).getContext('2d')!.getImageData(0, 0, (c as HTMLCanvasElement).width, (c as HTMLCanvasElement).height);
    return data.reduce((a, v) => (Math.imul(a, 31) + v) | 0, 7);
  });
  await page.waitForTimeout(100);
  const before = await shot();
  await page.waitForTimeout(150);
  expect(await shot()).toBe(before);
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'コマ送り' }).click();
  await expect.poll(shot).not.toBe(before);
  await page.screenshot({ path: info.outputPath('poses.png'), fullPage: true });
});

test('遺伝子型から毛色名が変わる', async ({ page }, info) => {
  await page.getByRole('button', { name: '組み立て' }).click();
  await expect(page.locator('#coat-name')).toHaveText('縞三毛(白少なめ)');
  await page.getByLabel('KIT(白)').selectOption({ label: 'w/W' });
  await expect(page.locator('#coat-name')).toHaveText('白');
  await page.getByLabel('KIT(白)').selectOption({ label: 'w/w' });
  await page.getByLabel('性別').selectOption({ label: 'オス' });
  await page.getByLabel('O(オレンジ)').selectOption({ label: 'O/Y' });
  await expect(page.locator('#coat-name')).toHaveText('茶トラ');
  for (const age of ['子猫', '高齢猫', '成猫']) {
    await page.getByLabel('年齢').selectOption({ label: age });
    await expect.poll(() => blanks(page)).toBe(0);
  }
  await page.screenshot({ path: info.outputPath('build.png') });
});

test('靴下やブチの柄を選んで確認できる', async ({ page }, info) => {
  const pick = page.getByLabel('白の入り方');
  await pick.selectOption({ label: '多め: ブチ' });
  await expect(page.getByRole('button', { name: '白多め', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => blanks(page)).toBe(0);
  await page.screenshot({ path: info.outputPath('patched.png') });
  await pick.selectOption({ label: '少なめ: 靴下' });
  await expect(page.getByRole('button', { name: '白少なめ', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => blanks(page)).toBe(0);
  await page.screenshot({ path: info.outputPath('socks.png') });
  // 組み立てでは、柄を変えると絵が変わる
  await page.getByRole('button', { name: '一時停止' }).click();
  await page.getByRole('button', { name: '組み立て' }).click();
  const shot = () => page.locator('.stage canvas').evaluate((c) => (c as HTMLCanvasElement).toDataURL());
  await expect.poll(() => blanks(page)).toBe(0);
  const socks = await shot();
  await pick.selectOption({ label: '少なめ: 足とお腹が白い' });
  await expect.poll(shot).not.toBe(socks);
});

test('目の色、オッドアイ、肌の濃さを変えると絵が変わる', async ({ page }, info) => {
  // 動きを減らす設定では時刻 0 で止まったまま始まるので、まばたきの瞬間に当たらない
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await page.getByRole('button', { name: '組み立て' }).click();
  await expect.poll(() => blanks(page)).toBe(0);
  const shot = () => page.locator('.stage canvas').evaluate((c) => (c as HTMLCanvasElement).toDataURL());
  for (const [label, option] of [['目1(濃さ)', 'P/P'], ['目の色', 'オッドアイ'], ['肌(濃さ)', 'S/S']]) {
    const before = await shot();
    await page.getByLabel(label).selectOption({ label: option });
    await expect.poll(shot).not.toBe(before);
  }
  await page.screenshot({ path: info.outputPath('eyes.png') });
});

test('部屋を季節と画面の形ごとに確認できる', async ({ page }, info) => {
  await page.getByRole('button', { name: '部屋一覧' }).click();
  const rooms = page.locator('.rooms canvas');
  await expect(rooms).toHaveCount(8);
  const all = () => rooms.evaluateAll((list) => (list as HTMLCanvasElement[]).map((c) => c.toDataURL('image/jpeg', 0.3)));
  const spring = await all();
  expect(new Set(spring).size).toBe(8);
  await page.screenshot({ path: info.outputPath('rooms.png') });
  await page.getByLabel('季節').selectOption({ label: '冬' });
  const winter = await all();
  // 窓のある 6 部屋は季節で変わり、廊下は変わらない
  expect(winter.map((v, i) => v !== spring[i])).toEqual([true, true, true, true, true, true, false, false]);
  // 家具に乗せた猫を消すと、6 部屋の絵が変わる
  await page.getByLabel(/^猫/).selectOption({ label: 'なし' });
  const empty = await all();
  expect(empty.map((v, i) => v !== winter[i])).toEqual([true, true, true, true, true, true, false, false]);
  for (const label of ['PC', 'スマホ縦']) {
    await page.getByLabel('画面').selectOption({ label });
    expect(await rooms.first().evaluate((c) => (c as HTMLCanvasElement).width > (c as HTMLCanvasElement).height)).toBe(label === 'PC');
  }
});
