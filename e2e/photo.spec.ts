import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const errors = new WeakMap<Page, string[]>();
test.beforeEach(async ({ page }) => {
  const list: string[] = [];
  errors.set(page, list);
  page.on('pageerror', (e) => list.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('404')) list.push(m.text()); });
  // 共有メニューの代用品。どう答えるかは window.answer で決める
  await page.addInitScript(() => {
    const w = window as unknown as { shared: File[]; answer: string };
    w.shared = []; w.answer = '';
    Object.assign(navigator, {
      canShare: () => w.answer !== 'none',
      share: async (d: { files: File[] }) => { if (w.answer) throw new DOMException('x', w.answer); w.shared.push(...d.files); },
    });
  });
});
test.afterEach(async ({ page }) => {
  expect(errors.get(page)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
});
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
async function begin(page: Page): Promise<void> {
  await page.goto('/');
  await press(page, 'この猫たちではじめる');
  await expect(page.locator('.when')).toContainText('10匹 / 1部屋');
  await page.waitForTimeout(1200);
}
async function pick(page: Page): Promise<string> {
  await press(page, '統計');
  await page.getByRole('dialog').getByRole('button', { name: /^メス/ }).first().click();
  await page.getByRole('dialog').last().locator('.cat').first().click();
  return (await page.locator('aside h2').textContent())!;
}
const pngSize = (b: Buffer) => [b.readUInt32BE(16), b.readUInt32BE(20)];
/** 撮って保存し、名前と中身を返す。スマホでは共有メニューに渡ったものを見る */
async function shoot(page: Page, phone: boolean, path: string): Promise<{ name: string; size: number[] }> {
  await press(page, '撮る');
  const dialog = page.getByRole('dialog', { name: '撮れた写真' });
  await expect(dialog.locator('img')).toBeVisible();
  let name: string; let data: Buffer;
  if (phone) {
    await press(page, '保存する');
    await expect(dialog).toContainText('選んだアプリに渡しました');
    const f = await page.evaluate(async () => { const x = (window as unknown as { shared: File[] }).shared.pop()!; const b = new Uint8Array(await x.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return [x.name, x.type, btoa(s)]; });
    expect(f[1]).toBe('image/png');
    [name, data] = [f[0], Buffer.from(f[2], 'base64')];
  } else {
    const [d] = await Promise.all([page.waitForEvent('download'), press(page, '保存する')]);
    [name, data] = [d.suggestedFilename(), await readFile((await d.path())!)];
  }
  await test.info().attach(path, { body: data, contentType: 'image/png' });
  await (await import('node:fs/promises')).writeFile(test.info().outputPath(`${path}.png`), data);
  await press(page, '撮り直す');
  return { name, size: pngSize(data) };
}
/** 写真の中に、選んだ印の赤い色がどれだけあるか */
const marks = (page: Page) => page.evaluate(async () => {
  const img = document.querySelector<HTMLImageElement>('dialog img')!;
  const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
  const g = c.getContext('2d')!; g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data;
  let n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i] === 0xc8 && d[i + 1] === 0x55 && d[i + 2] === 0x3d) n++;
  return n;
});

test('猫を縦と横で撮り、部屋全体も撮れる', async ({ page }, info) => {
  const phone = info.project.name === 'phone';
  await begin(page);
  const name = await pick(page);
  await press(page, 'この猫を撮る');
  await expect(page.locator('aside')).toBeHidden();
  await expect(page.locator('.finder')).toBeVisible();
  await page.waitForTimeout(500);
  await page.screenshot({ path: info.outputPath('mode.png') });
  let p = await shoot(page, phone, 'tall');
  expect(p.size).toEqual([1536, 2048]);
  expect(p.name).toMatch(new RegExp(`^nekomamire-${name}-\\d{8}-\\d{6}\\.png$`));
  await press(page, '横');
  await press(page, '寄る');
  await expect(page.getByRole('button', { name: '寄る' })).toBeDisabled();
  await page.waitForTimeout(400);
  expect((await shoot(page, phone, 'close')).size).toEqual([2048, 1536]);
  await press(page, '撮る');
  await expect(page.getByRole('dialog').locator('img')).toBeVisible();
  expect(await marks(page)).toBe(0);
  await page.screenshot({ path: info.outputPath('review.png') });
  await press(page, '撮り直す');
  await press(page, '部屋全体');
  p = await shoot(page, phone, 'room');
  expect(Math.max(...p.size)).toBe(2048);
  const view = (await page.locator('canvas.room').boundingBox())!;
  expect(p.size[0] / p.size[1]).toBeCloseTo(view.width / view.height, 1);
  expect(p.name).toContain('101号室');
  await press(page, 'やめる');
  await expect(page.locator('aside h2')).toHaveText(name);
  await expect(page.getByRole('button', { name: '一時停止' })).toBeVisible();
});

test('枠はドラッグとキーで動き、猫を押すと合い、Esc で戻る', async ({ page }) => {
  await begin(page);
  await press(page, '写真を撮る');
  await press(page, '縦');
  const box = async () => (await page.locator('.finder').boundingBox())!;
  const view = (await page.locator('.view').boundingBox())!;
  const mid = [view.x + view.width / 2, view.y + view.height / 2];
  await press(page, '寄る');
  const a = await box();
  await page.mouse.move(mid[0], mid[1]);
  await page.mouse.down();
  await page.mouse.move(mid[0] + 30, mid[1] - 10);
  await page.mouse.move(mid[0] + 60, mid[1] - 20);
  await page.mouse.up();
  const b = await box();
  expect(Math.abs(b.x - a.x - 60)).toBeLessThan(2);
  expect(Math.abs(b.y - a.y + 20)).toBeLessThan(2);
  await expect(page.locator('.plate')).toContainText('101号室'); // 部屋は替わらない
  await page.keyboard.press('ArrowLeft');
  expect((await box()).x).toBeLessThan(b.x);
  // はみ出すほど動かしても、部屋の中で止まる
  for (let i = 0; i < 60; i++) await page.keyboard.press('ArrowLeft');
  const c = await box();
  expect(Math.abs(c.x - view.x)).toBeLessThan(2);
  await page.keyboard.press('ArrowRight');
  expect((await box()).x).toBeGreaterThan(c.x + 5);
  // 知らせを押すと、その猫に合う
  await page.locator('.news').click();
  await page.waitForTimeout(900);
  await expect(page.locator('aside')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.locator('.finder')).toBeHidden();
  await expect(page.locator('aside h2')).toBeVisible();
});

test('共有をやめても、使えなくても、写真はなくならない', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', '共有メニューはスマホだけ');
  await begin(page);
  await press(page, '写真を撮る');
  await press(page, '撮る');
  const dialog = page.getByRole('dialog', { name: '撮れた写真' });
  await expect(dialog).toContainText('画像を保存');
  const answer = (v: string) => page.evaluate((x) => { (window as unknown as { answer: string }).answer = x; }, v);
  await answer('AbortError');
  await press(page, '保存する');
  await expect(dialog.locator('img')).toBeVisible();
  await expect(dialog).not.toContainText('ダウンロード');
  await answer('NotAllowedError');
  let [d] = await Promise.all([page.waitForEvent('download'), press(page, '保存する')]);
  expect(d.suggestedFilename()).toMatch(/\.png$/);
  await expect(dialog).toContainText('長押し');
  await press(page, '撮り直す');
  await answer('none');
  await press(page, '撮る');
  await expect(dialog).toContainText('長押し');
  [d] = await Promise.all([page.waitForEvent('download'), press(page, '保存する')]);
  expect(d.suggestedFilename()).toContain('101号室');
});

test('廊下を撮れる', async ({ page }, info) => {
  await begin(page);
  await press(page, '館内図');
  await page.getByRole('dialog').getByRole('button', { name: /廊下/ }).click();
  await press(page, '写真を撮る');
  await expect(page.getByRole('button', { name: '廊下全体' })).toHaveAttribute('aria-pressed', 'true');
  expect((await shoot(page, info.project.name === 'phone', 'hall')).name).toContain('1階の廊下');
});
