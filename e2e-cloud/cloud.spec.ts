import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

const opened: BrowserContext[] = [];
const errors: string[] = [];
test.beforeEach(() => { errors.length = 0; });
test.afterEach(async () => {
  for (const c of opened.splice(0)) {
    for (const p of c.pages()) expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(p.viewportSize()!.width);
    await c.close();
  }
  expect(errors).toEqual([]);
});
/** 別の端末(記録もログインも分かれたブラウザ)を開く */
async function device(browser: Browser, user: string): Promise<Page> {
  const { viewport, isMobile, hasTouch, deviceScaleFactor, baseURL } = test.info().project.use;
  const context = await browser.newContext({ locale: 'ja-JP', viewport, isMobile, hasTouch, deviceScaleFactor, baseURL: baseURL ?? 'http://localhost:4174' });
  opened.push(context);
  await context.addInitScript((u) => { (window as { testUser?: string }).testUser = u; }, user);
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  // 圏外や先着順の確認では、ブラウザが通信の失敗をそのまま書き出す
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await page.goto('/');
  return page;
}
const user = () => `u${Date.now()}${Math.random().toString(36).slice(2, 8)}`;
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
const login = (page: Page) => press(page, 'Googleでログイン');
/** 30 秒待つ代わりに、画面に戻ったときと同じ確認をさせる */
const wake = (page: Page) => page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });
const save = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('nekomamire') ?? 'null'));
const meta = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('nekomamire-sync') ?? 'null'));
const sent = (page: Page) => expect.poll(async () => { const m = await meta(page); return Boolean(m) && m.next === null && m.rev > 0; }).toBe(true);
/** 最初の 10 匹の毛色・模様・誕生日 */
const founders = async (page: Page) => (JSON.parse((await save(page)).world).cats as string).match(/.{26}/g)!.slice(0, 10).map((c) => c.slice(0, 13)).join(' ');
async function begin(page: Page): Promise<void> {
  await press(page, 'この猫たちではじめる');
  await expect(page.locator('.when')).toContainText('10匹 / 1部屋');
}
/** メニューで速さを変える */
async function setSpeed(page: Page, value: string): Promise<void> {
  await press(page, 'メニュー');
  await page.getByLabel('時間の速さ').fill(value);
  await press(page, '閉じる');
}
/** メニューで今の速さを確かめる */
async function seeSpeed(page: Page, text: string): Promise<void> {
  await press(page, 'メニュー');
  await expect(page.locator('.speed')).toContainText(text);
  await press(page, '閉じる');
}
async function reset(page: Page): Promise<void> {
  await press(page, 'メニュー');
  await press(page, '最初からやり直す');
  await expect(page.getByRole('dialog')).toContainText('すべての端末');
  await press(page, '消してやり直す');
  await expect(page.locator('.setup')).toBeVisible();
}

test('別の端末でも同じ猫たちを見て、速さの変更・停止・やり直しができる', async ({ browser }, info) => {
  const me = user();
  const a = await device(browser, me);
  await expect(a.getByRole('button', { name: 'Googleでログイン' })).toBeVisible();
  await a.screenshot({ path: info.outputPath('setup.png') });
  await login(a);
  await expect(a.getByRole('button', { name: 'ログアウト' })).toBeVisible();
  await begin(a);
  await setSpeed(a, '1');
  await sent(a);

  const b = await device(browser, me);
  await login(b);
  await expect(b.locator('.when')).toContainText('10匹 / 1部屋');
  await seeSpeed(b, '1年 = 1分');
  await a.waitForTimeout(12_000); // 最速で 2 か月以上
  // b で止めると、a も同じ日の同じ猫たちで止まる
  await press(b, '一時停止');
  await sent(b);
  await wake(a);
  await expect(a.getByRole('button', { name: '時間を進める' })).toBeVisible();
  await expect(a.locator('.news')).toContainText('ほかの端末の操作に合わせました');
  await expect(a.locator('.when strong')).toHaveText((await b.locator('.when strong').textContent())!);
  expect((await save(a)).world).toBe((await save(b)).world);
  expect(JSON.parse((await save(a)).world).day).toBeGreaterThan(50);
  // a で動かし、速さを変えると、b にも届く
  await press(a, '時間を進める');
  await setSpeed(a, '0');
  await sent(a);
  await wake(b);
  await expect(b.getByRole('button', { name: '一時停止' })).toBeVisible();
  await expect(b.locator('.play > footer')).toContainText(/約2\d\d(\.\d)?日/);
  await seeSpeed(b, '1か月 = 1日');
  await press(b, 'メニュー');
  await expect(b.getByRole('dialog')).toContainText('保存済み');
  await b.screenshot({ path: info.outputPath('menu.png') });
  await press(b, '閉じる');
  // b で付けた名前は、a にも届く
  await press(b, '統計');
  await b.getByRole('dialog').getByRole('button', { name: /^オス/ }).first().click();
  await b.getByRole('dialog').last().locator('.cat').first().click();
  await press(b, '名前を変える');
  await b.getByLabel('新しい名前').fill('小太郎');
  await b.getByLabel('新しい名前').press('Enter');
  await expect(b.locator('aside h2')).toHaveText('小太郎');
  await sent(b);
  await wake(a);
  await expect.poll(async () => JSON.stringify(JSON.parse((await save(a)).world).names ?? {})).toContain('小太郎');
  await press(b, '閉じる');
  // b でやり直すと、a も最初の画面に戻る
  await reset(b);
  await sent(b);
  await wake(a);
  await expect(a.locator('.setup')).toContainText('最初の画面に戻りました');
  await a.screenshot({ path: info.outputPath('reset.png') });
  await begin(b);
  await sent(b);
  await wake(a);
  await expect(a.locator('.when')).toContainText('10匹 / 1部屋');
});

test('長い歴史でも、猫の数と家系が一致する', async ({ browser }) => {
  const me = user();
  const a = await device(browser, me);
  await begin(a);
  await press(a, '一時停止');
  const d = await save(a);
  await a.goto('/?debug');
  await a.evaluate((t) => localStorage.setItem('nekomamire', t), JSON.stringify({ ...d, paused: false, speed: 365 / 60, at: Date.now() - 15 * 60_000 }));
  await a.goto('/');
  await expect(a.getByRole('dialog')).toContainText('留守の間に', { timeout: 30_000 });
  await press(a, '閉じる');
  await press(a, 'メニュー');
  await login(a);
  await press(a, '閉じる');
  await sent(a);
  const b = await device(browser, me);
  await login(b);
  await expect(b.locator('.when strong')).toHaveText(/^15年/);
  await wake(b);
  await press(b, '一時停止');
  await sent(b);
  await wake(a);
  await expect(a.getByRole('button', { name: '時間を進める' })).toBeVisible();
  const [x, y] = [await save(a), await save(b)];
  expect(x.world).toBe(y.world);
  expect(JSON.parse(x.world).cats.length / 26).toBeGreaterThan(20);
  await expect(a.locator('.when span')).toHaveText((await b.locator('.when span').textContent())!);
});

test('圏外で操作が食い違ったら、どちらを残すか選べる', async ({ browser }, info) => {
  const me = user();
  const a = await device(browser, me);
  await login(a);
  await begin(a);
  await sent(a);
  const b = await device(browser, me);
  await login(b);
  await expect(b.locator('.when')).toContainText('10匹');
  await b.context().setOffline(true);
  await press(b, '一時停止');
  await press(b, 'メニュー');
  await expect(b.getByRole('dialog')).toContainText('つながっていません');
  await press(b, '閉じる');
  await setSpeed(a, '0');
  await sent(a);
  await b.context().setOffline(false);
  const ask = b.getByRole('dialog', { name: 'どちらの猫たちを残しますか?' });
  await expect(ask).toContainText('止まっています');
  await expect(ask).toContainText('1か月 = 1日');
  await b.keyboard.press('Escape');
  await b.keyboard.press('Escape');
  await expect(ask).toBeVisible();
  await b.screenshot({ path: info.outputPath('choose.png') });
  await press(b, 'この端末を残す');
  await sent(b);
  await wake(a);
  await expect(a.getByRole('button', { name: '時間を進める' })).toBeVisible();
});

test('両方に別の猫たちがいるときは選び、ログアウトすると端末から消える', async ({ browser }) => {
  const me = user();
  const a = await device(browser, me);
  await login(a);
  await begin(a);
  await sent(a);
  const b = await device(browser, me);
  await begin(b);
  const own = await founders(b);
  await press(b, 'メニュー');
  await login(b);
  const ask = b.getByRole('dialog', { name: 'どちらの猫たちを残しますか?' });
  await expect(ask).toBeVisible();
  await press(b, 'ログインをやめる');
  await expect(b.getByRole('button', { name: 'Googleでログイン' })).toBeVisible();
  await expect(ask).toHaveCount(0);
  expect(await founders(b)).toBe(own);
  await login(b);
  await press(b, 'クラウドを残す');
  await expect.poll(() => founders(b)).toBe(await founders(a));
  await sent(b);
  // 開き直しても、ログインしたまま続きから
  await b.reload();
  await expect(b.locator('.when')).toContainText('10匹');
  await press(b, 'メニュー');
  await press(b, 'ログアウト');
  await expect(b.locator('.setup')).toBeVisible();
  expect([await save(b), await meta(b)]).toEqual([null, null]);
  await wake(a);
  await expect(a.locator('.when')).toContainText('10匹');
  await login(b);
  await expect(b.locator('.when')).toContainText('10匹');
});

test('同じブラウザの別のタブとは、取り合いにならない', async ({ browser }) => {
  const me = user();
  const a = await device(browser, me);
  await login(a);
  await begin(a);
  await sent(a);
  const other = await a.context().newPage();
  await other.goto('/');
  await expect(other.locator('.when')).toContainText('10匹');
  await expect(a.locator('.banner')).toContainText('別のタブ');
  await press(other, '一時停止');
  await sent(other);
  await other.waitForTimeout(1000);
  await expect(other.locator('.banner')).toBeHidden();
  await press(a, 'こちらで続ける');
  await expect(a.getByRole('button', { name: '時間を進める' })).toBeVisible();
});

/** 統計から、n 番目のメス猫の欄を開く */
async function pick(page: Page, n: number): Promise<string> {
  await press(page, '統計');
  await page.getByRole('dialog').getByRole('button', { name: /^メス/ }).first().click();
  await page.getByRole('dialog').last().locator('.cat').nth(n).click();
  return (await page.locator('aside h2').textContent())!;
}
const liked = (page: Page) => page.evaluate(() => (JSON.parse(localStorage.getItem('nekomamire-favorites') ?? '{"cats":[]}').cats as unknown[][]).filter((c) => !c[4]).length);
const likesSent = (page: Page) => expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('nekomamire-favorites-sync') ?? 'null')?.clean === localStorage.getItem('nekomamire-favorites'))).toBe(true);

test('お気に入りは別の端末にも届き、両方で足しても消えず、やり直しても残る', async ({ browser }, info) => {
  const me = user();
  const a = await device(browser, me);
  await begin(a);
  await pick(a, 0);
  await press(a, '☆ お気に入りに入れる'); // ログインする前に入れたもの
  await press(a, 'メニュー');
  await login(a);
  await likesSent(a);
  await a.getByRole('dialog').getByRole('button', { name: '閉じる' }).click();
  await sent(a);
  const b = await device(browser, me);
  await login(b);
  await expect.poll(() => liked(b)).toBe(1);
  // 圏外の間に、それぞれで別の猫を入れる
  await b.context().setOffline(true);
  await pick(b, 1);
  await press(b, '☆ お気に入りに入れる');
  await pick(a, 2);
  await press(a, '☆ お気に入りに入れる');
  await likesSent(a);
  await b.context().setOffline(false);
  await expect.poll(() => liked(b)).toBe(3);
  await likesSent(b);
  await wake(a);
  await expect.poll(() => liked(a)).toBe(3);
  // 外したことも届く
  await press(a, '★ お気に入りから外す');
  await likesSent(a);
  await wake(b);
  await expect.poll(() => liked(b)).toBe(2);
  await b.locator('aside').getByRole('button', { name: '閉じる' }).click();
  await reset(b);
  await press(b, 'お気に入り');
  await expect(b.locator('.palette button')).toHaveCount(2);
  await b.screenshot({ path: info.outputPath('likes.png') });
  // ログアウトするとこの端末からは消え、ログインし直すと戻る
  await press(b, 'ログアウト');
  await expect(b.getByRole('button', { name: 'Googleでログイン' })).toBeVisible();
  expect(await liked(b)).toBe(0);
  await login(b);
  await expect.poll(() => liked(b)).toBe(2);
  // 別の人には見えない
  await press(b, 'ログアウト');
  await b.evaluate((u) => { (window as { testUser?: string }).testUser = u; }, user());
  await login(b);
  await expect.poll(() => b.evaluate(() => localStorage.getItem('nekomamire-favorites-sync') !== null)).toBe(true); // クラウドと合わせ終えた
  expect(await liked(b)).toBe(0);
});
