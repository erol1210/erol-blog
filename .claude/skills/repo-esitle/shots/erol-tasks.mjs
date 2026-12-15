// Screenshots of ERØL Tasks: the real app with the invented data of its own seed script.
//
//   1. In a separate copy of the ERØL Tasks repo (never in the working one), with its virtual
//      environment active:  python seed.py, then python app.py
//      Environment: SECRET_KEY=<anything>, DATABASE_URL=sqlite:///<new file>, DEMO_MODE=true,
//      MAIL_SUPPRESS_SEND=true, SESSION_COOKIE_SECURE=false
//   2. From this repo:  node .claude/skills/repo-esitle/shots/erol-tasks.mjs http://127.0.0.1:5000 src/assets/work
import path from 'node:path';
import { openPage, sleep } from './browser.mjs';

const [base, out] = process.argv.slice(2);
if (!base || !out) {
  console.error('Usage: erol-tasks.mjs <app address> <output folder>');
  process.exit(2);
}

const page = await openPage({ lang: 'tr-TR' });
try {
  await page.goto(`${base}/login`);
  // The demo button signs in with the first seeded manager account.
  await page.click('[data-demo-login]');
  await sleep(500);
  if (await page.evaluate(`location.pathname === '/login'`)) await page.click('form button[type=submit]');
  await page.waitForText('Görevlerim');

  for (const [file, url] of [
    ['todo-1.png', '/?gorunum=liste'],
    ['todo-2.png', '/?gorunum=pano'],
    ['todo-3.png', '/ozet'],
    ['todo-4.png', '/?gorunum=takvim'],
  ]) {
    await page.goto(base + url);
    await page.shot(path.join(out, file));
  }
  if (page.errors.length) throw new Error(`Errors in the page:\n${page.errors.join('\n')}`);
} finally {
  await page.close();
}
