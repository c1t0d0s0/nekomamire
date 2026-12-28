import { existsSync, readFileSync } from 'node:fs';
import type { HtmlTagDescriptor, Plugin } from 'vite';

/** config.js の文字列から、名前のついた文字列を読む(実行はしない)。書かれていないときは undefined */
export function readValue(source: string, name: string): string | undefined {
  const code = source.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  return code.match(new RegExp(`\\b${name}\\b['"]?\\s*[:=]\\s*(['"\`])(.*?)\\1`))?.[2].trim();
}
/** GTM_ID を読む。形が違うときも undefined */
export const gtmId = (source: string): string | undefined => valid(readValue(source, 'GTM_ID'));
const valid = (id = ''): string | undefined => (/^GTM-[A-Z0-9]+$/.test(id) ? id : undefined);

/** 環境変数 GTM_ID(GitHub Actions では vars.GTM_ID)に値があればそれを、なければ config.js を使う */
export const pickId = (env: string | undefined, source: string): string | undefined => (env?.trim() ? valid(env.trim()) : gtmId(source));

/** Google Tag Manager の公式の 2 つのタグ。head のいちばん上と、body の直後に置く */
export const gtmTags = (id: string): HtmlTagDescriptor[] => [
  {
    tag: 'script', injectTo: 'head-prepend',
    children: `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${id}');`,
  },
  {
    tag: 'noscript', injectTo: 'body-prepend',
    children: [{ tag: 'iframe', attrs: { src: `https://www.googletagmanager.com/ns.html?id=${id}`, height: '0', width: '0', style: 'display:none;visibility:hidden' } }],
  },
];

/** 環境変数か config.js に GTM_ID があれば、ページにタグを埋め込む。操作テスト用のビルド(--mode e2e / cloud)には入れない */
export function gtm(file: URL): Plugin {
  let off = false;
  return {
    name: 'gtm',
    configResolved(c) { off = c.mode === 'e2e' || c.mode === 'cloud'; },
    transformIndexHtml() {
      const env = process.env.GTM_ID;
      if (off || (!env?.trim() && !existsSync(file))) return;
      const id = pickId(env, existsSync(file) ? readFileSync(file, 'utf8') : '');
      if (!id) { console.warn('GTM_ID(GTM-…)を読み取れないため、Google Tag Manager のタグは埋め込みません'); return; }
      return gtmTags(id);
    },
  };
}
