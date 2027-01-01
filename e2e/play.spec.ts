import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { make } from '../src/genetics/genotype';

const GENE = make({ sex: 'XXY', O: [1, 0], K: [1, 0] });

const errors = new WeakMap<Page, string[]>();
test.beforeEach(async ({ page }) => {
  const list: string[] = [];
  errors.set(page, list);
  page.on('pageerror', (e) => list.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('404')) list.push(m.text()); });
});
test.afterEach(async ({ page }) => {
  expect(errors.get(page)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
});
async function begin(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: 'この猫たちではじめる' }).click();
  await expect(page.locator('.when')).toContainText('10匹 / 1部屋');
}
/** 保存データを書き換えて、days 日ぶん(最速で)留守にしたことにする */
async function away(page: Page, days: number): Promise<void> {
  await page.getByRole('button', { name: '一時停止' }).click();
  const save = await page.evaluate(() => localStorage.getItem('nekomamire')!);
  const d = JSON.parse(save);
  d.paused = false;
  d.speed = 365 / 60;
  d.at = Date.now() - (days / d.speed) * 1000;
  await page.goto('/?debug'); // 書き換えている間に自動保存されないよう、いったん離れる
  await page.evaluate((t) => localStorage.setItem('nekomamire', t), JSON.stringify(d));
  await page.goto('/');
}

test('最初の猫を選んではじめ、続きから再開できる', async ({ page }, info) => {
  await page.goto('/');
  await expect(page.locator('.roster button')).toHaveCount(10);
  await page.screenshot({ path: info.outputPath('setup.png') });
  await page.getByRole('button', { name: '全部はずす' }).click();
  const start = page.getByRole('button', { name: 'この猫たちではじめる' });
  await expect(start).toBeDisabled();
  await page.locator('.palette').getByRole('button', { name: '三毛' }).click();
  await expect(page.locator('.roster')).toContainText('メス 三毛');
  await page.getByRole('button', { name: 'オスを迎える' }).click();
  await expect(page.locator('.palette').getByRole('button', { name: '三毛' })).toHaveCount(0);
  await page.locator('.palette').getByRole('button', { name: '茶トラ' }).click();
  await expect(page.locator('.setup')).toContainText('3組以上がおすすめ');
  await start.click();
  await expect(page.locator('.when')).toContainText('2匹 / 1部屋');
  await page.getByRole('button', { name: '一時停止' }).click();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: info.outputPath('room.png') });
  const day = await page.locator('.when strong').textContent();
  await page.reload();
  await expect(page.locator('.when')).toContainText('2匹');
  await expect(page.locator('.when strong')).toHaveText(day!);
  await expect(page.getByRole('button', { name: '時間を進める' })).toBeVisible();
});

test('速さを、はじめる前と、はじめたあとのメニューで変えられる', async ({ page }, info) => {
  await page.goto('/');
  const range = page.getByLabel('時間の速さ');
  const speed = page.locator('.speed');
  await expect(speed).toContainText('1年 = 10分');
  await range.fill('0');
  await expect(speed).toContainText('1か月 = 1日');
  await speed.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('setup-speed.png') });
  await page.getByRole('button', { name: 'この猫たちではじめる' }).click();
  // 遊んでいる画面にはつまみを出さない
  await expect(page.locator('.play > footer')).toContainText('20年後まで約240日');
  await expect(range).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('play.png') });
  await page.getByRole('button', { name: 'メニュー' }).click();
  await expect(speed).toContainText('1か月 = 1日');
  await range.fill('1');
  await expect(speed).toContainText('1年 = 1分');
  await page.screenshot({ path: info.outputPath('menu.png') });
  await expect(page.locator('.when strong')).not.toHaveText(/^0年0か月/, { timeout: 15_000 });
  // つまみを動かした瞬間に日付が進んでも、変えた速さが残る
  for (let i = 0; i < 8; i++) {
    await range.fill('1');
    await page.waitForTimeout(200); // 最速では 0.16 秒に 1 日進む
    await range.fill('0');
    await expect(speed).toContainText('1か月 = 1日');
  }
  await page.getByRole('dialog').getByRole('button', { name: '閉じる' }).click();
  await page.reload();
  await page.getByRole('button', { name: 'メニュー' }).click();
  await expect(speed).toContainText('1か月 = 1日');
});

test('留守の間も時間が進み、部屋や猫を見て回れる', async ({ page }, info) => {
  await begin(page);
  await away(page, 365 * 9);
  await expect(page.getByRole('dialog')).toContainText('留守の間に');
  await expect(page.locator('.when strong')).toHaveText(/^9年/);
  await page.screenshot({ path: info.outputPath('back.png') });
  await page.getByRole('dialog').getByRole('button', { name: '閉じる' }).click();
  await page.getByRole('button', { name: '一時停止' }).click();
  await page.getByRole('button', { name: '館内図' }).click();
  await page.screenshot({ path: info.outputPath('map.png') });
  await page.getByRole('dialog').getByRole('button', { name: /^102号/ }).click();
  await expect(page.locator('.plate')).toContainText('102号室');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: info.outputPath('room.png') });
  await page.getByRole('button', { name: '前の部屋へ' }).click();
  await expect(page.locator('.plate')).toContainText('101号室');
  // 長いお知らせでも横にはみ出さない
  await page.locator('.news').evaluate((e) => { e.textContent = 'お知らせの長い文'.repeat(12); });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  await page.locator('.room').press('ArrowRight');
  await expect(page.locator('.plate')).toContainText('102号室');
  // 猫のいる場所を探して押す
  const box = (await page.locator('.room').boundingBox())!;
  const aside = page.locator('aside');
  for (let i = 0; i < 60 && !(await aside.isVisible()); i++) {
    await page.mouse.click(box.x + box.width * (0.1 + ((i * 0.37) % 0.7)), box.y + box.height * (0.6 + ((i * 0.23) % 0.35)));
  }
  await expect(aside).toContainText('遺伝子型');
  await expect(aside).toContainText('目の色');
  await expect(aside).toContainText('肉球');
  await page.screenshot({ path: info.outputPath('panel.png') });
  await aside.getByRole('button', { name: '追いかける' }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: info.outputPath('panel.png') });
  await aside.getByRole('button', { name: '家系図' }).click();
  await expect(page.getByRole('dialog', { name: '家系図' })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: '閉じる' }).click();
  await page.getByRole('button', { name: '館内図' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /^1階/ }).click();
  await expect(page.locator('.plate')).toContainText('1階の廊下');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: info.outputPath('corridor.png') });
});

test('猫の名前を変え、元にも戻せる', async ({ page }, info) => {
  await begin(page);
  await page.getByRole('button', { name: '一時停止' }).click();
  await page.getByRole('button', { name: '統計' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /^オス/ }).first().click();
  await page.getByRole('dialog').last().locator('.cat').first().click();
  const name = page.locator('aside h2');
  const own = (await name.textContent())!;
  const input = page.getByLabel('新しい名前');
  const open = () => page.locator('aside').getByRole('button', { name: '名前を変える' }).click();
  await open();
  await expect(input).toBeFocused();
  await expect(input).toHaveValue(own);
  await page.screenshot({ path: info.outputPath('rename.png') });
  await input.fill('  小太郎 ');
  await input.press('Enter');
  await expect(name).toHaveText('小太郎');
  // やめると変わらない
  await open();
  await input.fill('別の名前');
  await page.getByRole('dialog').getByRole('button', { name: 'やめる' }).click();
  await expect(name).toHaveText('小太郎');
  // 長い名前でもはみ出さず、開き直しても残る
  const long = 'WMWMWMWMWMWMWMWMWMWM';
  await open();
  await input.fill(long);
  await page.getByRole('button', { name: '変える', exact: true }).click();
  await expect(name).toHaveText(long);
  expect(await page.locator('aside').evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: info.outputPath('long.png') });
  await page.reload();
  await page.getByRole('button', { name: '統計' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /^オス/ }).first().click();
  await page.getByRole('dialog').last().getByRole('button', { name: long }).click();
  await page.locator('aside').getByRole('button', { name: '家系図' }).click();
  await expect(page.locator('.kin.self b')).toHaveText(long);
  expect(await page.locator('.kin.self').evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: info.outputPath('tree.png') });
  await page.getByRole('dialog').getByRole('button', { name: '閉じる' }).click();
  await open();
  await page.getByRole('button', { name: `元の「${own}」に戻す` }).click();
  await expect(name).toHaveText(own);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('nekomamire')!).world)).not.toContain('names');
});

test('お気に入りの一覧から、猫がいる部屋へ移れる', async ({ page }, info) => {
  await begin(page);
  await away(page, 365 * 9);
  await page.getByRole('dialog').getByRole('button', { name: '閉じる' }).click();
  await page.getByRole('button', { name: '一時停止' }).click();
  // 101号室から離れた部屋の猫と、一緒に暮らしていない猫を入れておく
  const title = page.locator('.plate h1');
  await page.getByRole('button', { name: '館内図' }).click();
  await page.locator('.building .floor').first().getByRole('button').last().click();
  await expect(title).not.toContainText('101');
  await page.locator('.news').click();
  const aside = page.locator('aside');
  await aside.getByRole('button', { name: 'お気に入りに入れる' }).click();
  const who = (await aside.getByRole('heading').first().textContent())!;
  await page.evaluate((g) => {
    const d = JSON.parse(localStorage.getItem('nekomamire-favorites')!);
    d.cats.push([g, 7, 1, 1, 0, 'みけお']);
    localStorage.setItem('nekomamire-favorites', JSON.stringify(d));
  }, GENE);
  await aside.getByRole('button', { name: '閉じる' }).click();
  await page.getByRole('button', { name: '館内図' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /^101/ }).click();
  await expect(title).toContainText('101');
  await page.getByRole('button', { name: 'メニュー' }).click();
  await page.getByRole('button', { name: 'お気に入りの猫' }).click();
  const list = page.getByRole('dialog');
  await expect(list.locator('.like', { hasText: 'みけお' })).toContainText('いまは暮らしていません');
  await expect(list.locator('.like', { hasText: 'みけお' }).locator('.at')).toBeHidden();
  const at = list.locator('.like', { hasText: who }).locator('.at');
  await expect(at).toHaveText(/^\d+(号室 .+|階の廊下)$/);
  await page.screenshot({ path: info.outputPath('where.png') });
  const text = (await at.textContent())!;
  await at.click();
  await expect(list).toBeHidden();
  await expect(aside).toContainText(who);
  await expect(title).toHaveText(text);
});
test('お気に入りに入れた猫を、やり直したあとに迎えられる', async ({ page }, info) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'お気に入り', exact: true }).click();
  await expect(page.locator('.choose')).toContainText('まだいません');
  await begin(page);
  await page.getByRole('button', { name: '一時停止' }).click();
  await page.getByRole('button', { name: '統計' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /^メス/ }).first().click();
  await page.getByRole('dialog').last().locator('.cat').first().click();
  const aside = page.locator('aside');
  await aside.getByRole('button', { name: 'お気に入りに入れる' }).click();
  await expect(aside.getByRole('button', { name: 'お気に入りから外す' })).toBeVisible();
  // 入れたあとに変えた名前も、写しに届く
  await aside.getByRole('button', { name: '名前を変える' }).click();
  await page.getByLabel('新しい名前').fill('小太郎');
  await page.getByLabel('新しい名前').press('Enter');
  await page.screenshot({ path: info.outputPath('panel.png') });
  const text = async (part: string) => (await aside.locator(part).first().textContent()) ?? '';
  const looks = async () => `${await text('dd')} ${await text('.genes')}`;
  const before = await looks();
  if (info.project.name === 'phone') await aside.getByRole('button', { name: '閉じる' }).click();
  await page.getByRole('button', { name: 'メニュー' }).click();
  await page.getByRole('button', { name: 'お気に入りの猫' }).click();
  await page.getByRole('button', { name: '小太郎を外す' }).click();
  await page.getByRole('button', { name: '小太郎を戻す' }).click();
  await page.screenshot({ path: info.outputPath('list.png') });
  await page.getByRole('dialog').getByRole('button', { name: '閉じる' }).click();
  await page.getByRole('button', { name: 'メニュー' }).click();
  await page.getByRole('button', { name: '最初からやり直す' }).click();
  await expect(page.getByRole('dialog')).toContainText('お気に入りの猫は消えません');
  await page.getByRole('button', { name: '消してやり直す' }).click();

  await page.getByRole('button', { name: '全部はずす' }).click();
  await page.getByRole('button', { name: 'オスを迎える' }).click();
  await page.locator('.palette button').first().click();
  await page.getByRole('button', { name: 'お気に入り', exact: true }).click();
  const card = page.locator('.palette button');
  await expect(card).toContainText('小太郎');
  // もう一度押すとはずれ、2 匹にはならない
  await card.click();
  await expect(card).toHaveAttribute('aria-pressed', 'true');
  await card.click();
  await expect(page.locator('.roster button')).toHaveCount(1);
  await card.click();
  await expect(page.locator('.roster')).toContainText('小太郎');
  await page.screenshot({ path: info.outputPath('setup.png') });
  await page.getByRole('button', { name: 'この猫たちではじめる' }).click();
  await page.getByRole('button', { name: '一時停止' }).click();
  await page.getByRole('button', { name: '統計' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /^メス/ }).first().click();
  await page.getByRole('dialog').last().getByRole('button', { name: '小太郎' }).click();
  await expect(aside.locator('.who')).toContainText('メス 1歳');
  await expect(aside.getByRole('button', { name: 'お気に入りから外す' })).toBeVisible();
  expect(await looks()).toBe(before);
});

test('子を残せない猫だけでは、はじめられない', async ({ page }) => {
  // オスの三毛(XXY)
  await page.addInitScript((g) => localStorage.setItem('nekomamire-favorites', JSON.stringify({ app: 'nekomamire-favorites', version: 1, cats: [[g, 7, 1, 1, 0, 'みけお'], ['x'], [g, -1, 1, 1, 0]] })), GENE);
  await page.goto('/');
  await page.getByRole('button', { name: '全部はずす' }).click();
  await page.locator('.palette button').first().click();
  await page.getByRole('button', { name: 'お気に入り', exact: true }).click();
  await expect(page.locator('.palette button')).toHaveCount(1);
  await page.locator('.palette button').click();
  const start = page.getByRole('button', { name: 'この猫たちではじめる' });
  await expect(page.locator('.chosen')).toContainText('みけおは生まれつき子を残せない');
  await expect(start).toBeDisabled();
  await page.getByRole('button', { name: 'オスを迎える' }).click();
  await page.locator('.palette button').first().click();
  await expect(start).toBeEnabled();
});

test('20年後に統計を表示する', async ({ page }, info) => {
  await begin(page);
  await away(page, 365 * 25);
  const dialog = page.getByRole('dialog', { name: '20年後の猫まみれ' });
  await expect(dialog).toBeVisible();
  const total = Number((await dialog.locator('.lead b').textContent())!.replace('匹', ''));
  for (const axis of ['coat', 'sex', 'age']) {
    const n = await dialog.locator(`[data-axis=${axis}] .row b`).allTextContents();
    expect(n.reduce((a, t) => a + parseInt(t), 0)).toBe(total);
  }
  await page.screenshot({ path: info.outputPath('stats.png') });
  await dialog.evaluate((d) => d.scrollTo(0, d.scrollHeight * 0.45));
  await page.waitForTimeout(200);
  await page.screenshot({ path: info.outputPath('stats2.png') });
  await dialog.locator('[data-axis=coat] .row').first().click();
  await expect(page.getByRole('dialog').last()).toContainText('匹)');
  await page.getByRole('dialog').last().locator('.cat').first().click();
  await expect(page.locator('aside')).toContainText('両親');
  await expect(page.getByRole('button', { name: '20年たちました' })).toBeDisabled();
  await page.reload();
  await expect(page.locator('.when strong')).toHaveText('20年0か月目');
});

test('家系図をツリーでたどれる', async ({ page }, info) => {
  await begin(page);
  await away(page, 365 * 25);
  const stats = page.getByRole('dialog', { name: '20年後の猫まみれ' });
  await stats.locator('section', { has: page.getByRole('heading', { name: '家系図' }) }).locator('.cat').first().click();
  const tree = page.getByRole('dialog', { name: '家系図' });
  const self = tree.locator('.kin.self');
  const drawn = async () => {
    await expect(tree.locator('.kin .face:empty')).toHaveCount(0, { timeout: 15_000 });
    // 絵が本当に描かれている
    expect(await self.locator('canvas').evaluate((c: HTMLCanvasElement) => c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data.some((v) => v > 0))).toBe(true);
  };
  await expect(self).toBeInViewport({ ratio: 1 });
  await drawn();
  await page.screenshot({ path: info.outputPath('tree-founder.png') });
  await tree.getByRole('button', { name: '閉じる' }).click();

  await stats.getByRole('button', { name: '最後に生まれた猫からたどる' }).click();
  await expect(self).toBeInViewport({ ratio: 1 });
  await expect(tree.getByRole('button', { name: '子孫をすべて開く' })).toBeDisabled();
  await drawn();
  await page.screenshot({ path: info.outputPath('tree-last.png') });
  // 先祖へのぼっていくと、その猫が中心になる
  for (let i = 0; i < 3; i++) {
    const before = await tree.locator('.focus').textContent();
    const parent = await self.evaluate((e) => {
      const y = e.getBoundingClientRect().top;
      const above = [...document.querySelectorAll('.kin')].filter((k) => k.getBoundingClientRect().bottom < y);
      const near = above.sort((a, b) => b.getBoundingClientRect().top - a.getBoundingClientRect().top)[0] as HTMLElement | undefined;
      near?.click();
      return Boolean(near);
    });
    if (!parent) break;
    await expect(tree.locator('.focus')).not.toHaveText(before!);
    await expect(self).toBeInViewport({ ratio: 1 });
  }
  await drawn();
  await page.screenshot({ path: info.outputPath('tree-middle.png') });
  const twig = tree.locator('.twig[aria-expanded=true]').last();
  const label = await twig.getAttribute('aria-label');
  const same = tree.getByRole('button', { name: label!, exact: true });
  await twig.evaluate((e: HTMLElement) => e.click());
  await expect(same).toHaveAttribute('aria-expanded', 'false');
  await tree.getByRole('button', { name: '子孫をすべて開く' }).click();
  await tree.getByRole('button', { name: '縮小' }).click();
  await tree.getByRole('button', { name: '縮小' }).click();
  await drawn();
  await page.screenshot({ path: info.outputPath('tree-all.png') });
  // 横に動かすと、続きの猫が描かれる
  const forest = tree.locator('.forest');
  await forest.evaluate((e) => e.scrollTo(0, 0));
  await expect(tree.locator('.kin').first()).toBeVisible();
  await expect(tree.locator('.kin .face:empty')).toHaveCount(0, { timeout: 15_000 });
  await tree.getByRole('button', { name: 'この猫を見る' }).click();
  await expect(page.locator('aside')).toContainText('遺伝子型');
});

test('書き出し、やり直し、読み込みができる', async ({ page }, info) => {
  await begin(page);
  await away(page, 365 * 4);
  await page.getByRole('dialog').getByRole('button', { name: '閉じる' }).click();
  await page.getByRole('button', { name: '一時停止' }).click();
  const count = await page.locator('.when span').textContent();
  await page.getByRole('button', { name: 'メニュー' }).click();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'ファイルに書き出す' }).click()]);
  const path = info.outputPath('save.json');
  await file.saveAs(path);
  await page.getByRole('button', { name: 'メニュー' }).click();
  await page.getByRole('button', { name: '毛色図鑑' }).click();
  await expect(page.getByRole('dialog', { name: '毛色図鑑' })).toContainText('三毛とサビ');
  await expect(page.getByRole('dialog', { name: '毛色図鑑' })).toContainText('ブチ');
  await page.locator('article h2', { hasText: '目の色' }).evaluate((e) => e.scrollIntoView({ block: 'start' }));
  await page.screenshot({ path: info.outputPath('guide.png') });
  await page.getByRole('dialog').getByRole('button', { name: '閉じる' }).click();
  await page.getByRole('button', { name: 'メニュー' }).click();
  await page.getByRole('button', { name: '最初からやり直す' }).click();
  await page.getByRole('button', { name: '消してやり直す' }).click();
  await expect(page.locator('.setup')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('nekomamire'))).toBeNull();
  await page.locator('input[type=file]').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{') });
  await expect(page.getByRole('dialog')).toContainText('読み込めませんでした');
  await page.getByRole('dialog').getByRole('button', { name: '閉じる' }).click();
  await page.locator('input[type=file]').setInputFiles({ name: 's.json', mimeType: 'application/json', buffer: await readFile(path) });
  await expect(page.locator('.when span')).toHaveText(count!);
  await page.reload();
  await expect(page.locator('.when span')).toHaveText(count!);
});

test('壊れた記録は消さずに知らせ、保存できないときも知らせる', async ({ page }) => {
  await page.addInitScript(() => { if (!sessionStorage.getItem('x')) { localStorage.setItem('nekomamire', 'こわれた'); sessionStorage.setItem('x', '1'); } });
  await page.goto('/');
  await expect(page.locator('.banner')).toContainText('前回の続きを読み込めませんでした');
  expect(await page.evaluate(() => localStorage.getItem('nekomamire'))).toBe('こわれた');
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('full'); }; });
  await page.getByRole('button', { name: 'この猫たちではじめる' }).click();
  await expect(page.locator('.banner')).toContainText('保存できません');
});

test('別のタブで開いたら、前のタブは止まる', async ({ page, context }) => {
  await begin(page);
  const other = await context.newPage();
  await other.goto('/');
  await expect(other.locator('.when')).toContainText('10匹');
  await expect(page.locator('.banner')).toContainText('別のタブ');
  await expect(other.locator('.banner')).toBeHidden();
});

test('目と肌の遺伝子がなかった頃の記録も続きから遊べる', async ({ page }) => {
  await begin(page);
  await page.getByRole('button', { name: '一時停止' }).click();
  const save = JSON.parse(await page.evaluate(() => localStorage.getItem('nekomamire')!));
  const world = JSON.parse(save.world);
  save.world = JSON.stringify({ ...world, version: 1, cats: world.cats.replace(/(.{26})/g, (c: string) => c.slice(2)) });
  await page.goto('/?debug');
  await page.evaluate((t) => localStorage.setItem('nekomamire', t), JSON.stringify(save));
  await page.goto('/');
  await expect(page.locator('.when')).toContainText('10匹 / 1部屋');
  await page.getByRole('button', { name: '時間を進める' }).click();
  await expect.poll(async () => JSON.parse(JSON.parse(await page.evaluate(() => localStorage.getItem('nekomamire')!)).world).version, { timeout: 30_000 }).toBe(2);
});

test('画面下のボタンの文字は、狭い画面でも折り返さない', async ({ page }) => {
  await begin(page);
  const lines = () => page.locator('.play > footer button').evaluateAll((all) => all.map((b) => { const r = document.createRange(); r.selectNodeContents(b); return new Set([...r.getClientRects()].map((q) => Math.round(q.top))).size; }));
  const { height } = page.viewportSize()!;
  for (const name of ['一時停止', '時間を進める']) {
    for (const width of [320, 360, 390]) {
      await page.setViewportSize({ width, height });
      await expect(page.getByRole('button', { name, exact: true })).toBeVisible();
      expect(await lines(), `${name} ${width}`).toEqual([1, 1]);
      expect((await page.locator('.play > footer .left').boundingBox())!.width, `${name} ${width}`).toBeGreaterThan(60); // 横の説明が縦書きのようにならない
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
    await page.getByRole('button', { name, exact: true }).click();
  }
});
