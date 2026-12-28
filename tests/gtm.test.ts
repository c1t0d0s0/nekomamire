import { expect, test } from 'vitest';
import { gtmId, pickId } from '../gtm';

test('config.js から GTM_ID を読み取る', () => {
  for (const s of ["const GTM_ID = 'GTM-ABC123';", 'export const GTM_ID="GTM-ABC123"', "window.GTM_ID = 'GTM-ABC123';", "window.config = { 'GTM_ID': `GTM-ABC123` };"]) expect(gtmId(s), s).toBe('GTM-ABC123');
});
test('読み取れないときは、タグを埋め込まない', () => {
  for (const s of ['', "const GTM_ID = '';", "// const GTM_ID = 'GTM-ABC123';", "/* GTM_ID = 'GTM-ABC123' */", "const OTHER_GTM_ID = 'GTM-ABC123';", "const GTM_ID = 'GTM-A</script>';"]) expect(gtmId(s), s).toBeUndefined();
});
test('環境変数に値があれば、config.js より優先する', () => {
  const file = "const GTM_ID = 'GTM-FILE1';";
  expect(pickId('GTM-ENV1', file)).toBe('GTM-ENV1');
  expect(pickId('GTM-ENV1', '')).toBe('GTM-ENV1');
  for (const empty of [undefined, '', ' ']) expect(pickId(empty, file)).toBe('GTM-FILE1');
  expect(pickId('', '')).toBeUndefined();
  expect(pickId('違う値', '')).toBeUndefined();
});
