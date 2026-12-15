// Draws the share image (1200×630) of every published post into public/og/<lang>/<slug>.png.
// The title, the drawing, the fonts and the colours all come from the built page itself.
//
//   npm run build
//   node .claude/skills/yeni-yazi/og.mjs [slug]
//   npm run build        (so the pages link to new images)
import fs from 'node:fs';
import path from 'node:path';
import { openPage, serveApp } from '../repo-esitle/shots/browser.mjs';

const only = process.argv[2];
const LANGS = { en: 'posts', de: 'de/posts', tr: 'tr/posts' };

const CSS = `
  body { display: block; width: 1200px; height: 630px; min-height: 0; overflow: hidden; border-bottom: 14px solid var(--pen); }
  .card { display: grid; grid-template-columns: 600px 1fr; gap: 56px; align-items: center; height: 616px; padding: 0 72px 0 80px; }
  .card h1 { margin: 0; font: 800 60px/1.06 var(--f-display); letter-spacing: -0.03em; text-wrap: balance; overflow-wrap: break-word; }
  .card p { margin: 34px 0 0; font: 400 21px/1.4 var(--f-mono); color: var(--graphite); }
  .card p b { font: 800 30px/1 var(--f-display); letter-spacing: -0.04em; color: var(--ink); margin-right: 18px; }
  .card p i { font-style: normal; color: var(--pen); }
  .card svg * { animation: none !important; }
`;

/** Runs in the page: replaces everything with the card and shrinks a long title until it fits. */
function card(css) {
  document.documentElement.dataset.theme = 'light';
  const title = document.querySelector('article h1').textContent;
  const date = document.querySelector('article time').textContent;
  const svg = document.querySelector('article .fp--post');
  document.head.append(Object.assign(document.createElement('style'), { textContent: css }));
  const box = Object.assign(document.createElement('div'), { className: 'card' });
  const text = document.createElement('div');
  const h1 = Object.assign(document.createElement('h1'), { textContent: title });
  const line = document.createElement('p');
  line.innerHTML = '<b>ER<i>Ø</i>L</b>';
  line.append(date);
  text.append(h1, line);
  box.append(text, svg);
  document.body.replaceChildren(box);
  return document.fonts.ready.then(() => {
    let size = 60;
    while ((h1.offsetHeight > 400 || h1.scrollWidth > h1.clientWidth) && size > 30) h1.style.fontSize = `${--size}px`;
    return `${size}px`;
  });
}

const app = await serveApp({ dist: path.resolve('dist'), base: '/erol-blog/', api: () => undefined });
const page = await openPage({ width: 1200, height: 630 });
let count = 0;
try {
  for (const [lang, dir] of Object.entries(LANGS)) {
    for (const slug of fs.readdirSync(path.join('dist', dir))) {
      if (only && slug !== only) continue;
      await page.goto(`${app.url}${dir}/${slug}/index.html`);
      const size = await page.evaluate(`(${card})(${JSON.stringify(CSS)})`);
      fs.mkdirSync(`public/og/${lang}`, { recursive: true });
      await page.shot(`public/og/${lang}/${slug}.png`);
      console.log(`  title at ${size}`);
      count++;
    }
  }
} finally {
  await page.close();
  app.close();
}
if (!count) {
  console.error(only ? `No built post named "${only}". A draft is not in the build.` : 'No built posts in dist/.');
  process.exit(1);
}
