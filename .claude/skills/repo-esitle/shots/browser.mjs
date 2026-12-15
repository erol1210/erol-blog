// A small headless Chrome driver for the screenshot scripts in this folder. No packages needed.
// Needs Node 22+ and Chrome (set CHROME_PATH if it is not in the default place).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const CHROME =
  process.env.CHROME_PATH ??
  {
    win32: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  }[process.platform] ??
  'google-chrome';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function until(what, fn, ms = 15000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = await fn();
    if (v) return v;
    await sleep(100);
  }
  throw new Error(`Timed out: ${what}`);
}

/** Opens one page. `lang` decides how the page formats numbers and dates. */
export async function openPage({ width = 1440, height = 900, scale = 1, lang = 'en-US' } = {}) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'shots-'));
  const chrome = spawn(
    CHROME,
    ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `--lang=${lang}`,
      '--no-first-run', '--hide-scrollbars', 'about:blank'],
    { stdio: 'ignore' },
  );
  const portFile = path.join(profile, 'DevToolsActivePort');
  const port = await until('Chrome did not start', () =>
    fs.existsSync(portFile) && fs.readFileSync(portFile, 'utf8').split('\n')[0]);
  const [target] = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).filter((t) => t.type === 'page');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((ok, fail) => {
    ws.onopen = ok;
    ws.onerror = fail;
  });

  let id = 0;
  const waiting = new Map();
  const errors = [];
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) {
      const { ok, fail } = waiting.get(m.id);
      waiting.delete(m.id);
      m.error ? fail(new Error(m.error.message)) : ok(m.result);
    } else if (m.method === 'Runtime.exceptionThrown') {
      errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    }
  };
  const send = (method, params = {}) =>
    new Promise((ok, fail) => {
      waiting.set(++id, { ok, fail });
      ws.send(JSON.stringify({ id, method, params }));
    });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('DOM.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });
  await send('Emulation.setLocaleOverride', { locale: lang });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });

  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  const byText = (selector, text) =>
    `[...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => e.textContent.includes(${JSON.stringify(text)}))`;

  return {
    errors,
    evaluate,
    async goto(url) {
      await send('Page.navigate', { url });
      await until(`${url} did not load`, () => evaluate('document.readyState === "complete"'));
    },
    waitForText: (text) =>
      until(`"${text}" never appeared`, () => evaluate(`document.body.innerText.includes(${JSON.stringify(text)})`)),
    async click(selector, text = '') {
      await until(`nothing to click: ${selector} ${text}`, () => evaluate(`!!${byText(selector, text)}`));
      await evaluate(`${byText(selector, text)}.click()`);
    },
    async type(selector, text, value) {
      // The input next to a label that contains `text`.
      await evaluate(`(() => { const i = ${byText(selector, text)}.querySelector('input'); i.focus(); i.select(); })()`);
      await send('Input.insertText', { text: value });
    },
    async chooseFiles(selector, files) {
      const { root } = await send('DOM.getDocument');
      const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector });
      await send('DOM.setFileInputFiles', { nodeId, files });
    },
    /** Scrolls so that the card with this heading starts `offset` px below the top of the window. */
    scrollTo: (selector, text, offset = 24) =>
      evaluate(`window.scrollTo(0, ${byText(selector, text)}.getBoundingClientRect().top + scrollY - ${offset})`),
    scrollTop: () => evaluate('window.scrollTo(0, 0)'),
    async shot(file) {
      await evaluate('document.activeElement?.blur()');
      await sleep(500); // charts and fonts settle
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(file, Buffer.from(data, 'base64'));
      console.log(`wrote ${file}`);
    },
    async close() {
      await send('Browser.close').catch(() => {});
      await until('Chrome did not stop', () => chrome.exitCode !== null).catch(() => chrome.kill());
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    },
  };
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };

/**
 * Serves a built single-page app under `base`, on this computer only, and answers every other path
 * from `api(method, path, body)`: return a value to send it as JSON, or undefined for a 404.
 */
export async function serveApp({ dist, base, api }) {
  const unknown = [];
  const server = http.createServer(async (req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    if (pathname.startsWith(base)) {
      const file = path.join(dist, pathname.slice(base.length));
      const found = fs.existsSync(file) && fs.statSync(file).isFile() ? file : path.join(dist, 'index.html');
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(found)] ?? 'application/octet-stream' });
      return fs.createReadStream(found).pipe(res);
    }
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const answer = api(req.method, pathname, Buffer.concat(chunks).toString('utf8'));
    if (answer === undefined) unknown.push(`${req.method} ${pathname}`);
    res.writeHead(answer === undefined ? 404 : 200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(answer ?? { detail: 'Not in the fixture' }));
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return {
    url: `http://127.0.0.1:${server.address().port}${base}`,
    unknown,
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}
