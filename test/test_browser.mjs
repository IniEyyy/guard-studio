import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { runLua, checkSyntax } from '../src/host.mjs';

const { chromium } = await import(process.argv[2] ? pathToFileURL(path.resolve(process.argv[2])).href : 'playwright');
const url = process.argv[4] || 'http://127.0.0.1:5173';
const artifacts = await fs.mkdtemp(path.join(os.tmpdir(), 'guard-browser-'));
const browser = await chromium.launch({ headless: true, ...(process.argv[3] ? { executablePath: process.argv[3] } : {}) });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
const page = await context.newPage();
const errors = [], requests = [], checks = [];
page.on('pageerror', (error) => errors.push(error.message));
page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
context.on('request', (request) => requests.push({ method: request.method(), url: request.url() }));
const notice = () => page.locator('#notice-text').textContent();
const output = () => page.locator('#output').inputValue();
async function test(name, fn) { await fn(); checks.push(name); console.log(`PASS browser: ${name}`); }
async function generate() {
  await page.locator('#generate').click();
  await page.waitForFunction(() => !document.getElementById('generate').disabled);
  assert.match(await notice(), /Build complete/);
  assert.ok((await output()).length);
}
async function saveDownload(selector, name) {
  const pending = page.waitForEvent('download');
  await page.locator(selector).click();
  const download = await pending;
  const target = path.join(artifacts, name);
  await download.saveAs(target);
  assert.equal(await download.failure(), null);
  return { target, name: download.suggestedFilename(), bytes: await fs.readFile(target) };
}
async function parity(original, generated) {
  const input = path.join(artifacts, 'original.lua');
  await fs.writeFile(input, original);
  assert.equal(checkSyntax(generated).ok, true, checkSyntax(generated).err);
  const a = runLua(input), b = runLua(generated);
  assert.equal(a.ok, true, a.err); assert.equal(b.ok, true, b.err); assert.equal(b.out, a.out);
}
try {
  await page.goto(url);
  await test('English UI and local-only labels', async () => {
    assert.equal(await page.locator('html').getAttribute('lang'), 'en');
    assert.match(await page.locator('.nav-item[data-view="comparison"]').textContent(), /Comparison/);
    assert.match(await page.locator('.local-badge').textContent(), /LOCAL ONLY/);
    assert.equal(await page.locator('#output-badge').textContent(), 'NOT PROCESSED');
    assert.match(await notice(), /Ready\. Example Lua loaded/);
  });
  await test('balanced demo and startup string masking', async () => {
    await generate();
    assert.equal(await page.locator('#stat-strings').textContent(), '2');
    assert.ok(!(await output()).includes('Order total'));
    await page.screenshot({ path: path.join(artifacts, 'desktop.png'), fullPage: true });
  });
  await test('download is real and matches native Lua output', async () => {
    const source = await page.locator('#source').inputValue();
    const result = await saveDownload('#download', 'demo.guard.lua');
    assert.equal(result.name, 'main.guard.lua');
    await parity(Buffer.from(source), result.target);
  });
  await test('clipboard contains displayed source', async () => {
    await page.locator('#copy').click();
    await page.waitForFunction(() => /copied|Clipboard unavailable/.test(document.getElementById('notice-text').textContent));
    assert.match(await notice(), /copied/);
    assert.equal((await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n'), await output());
  });
  await test('fixed seed is reproducible', async () => {
    await page.locator('summary').click();
    await page.locator('#seed').fill('browser-fixed');
    await generate(); const a = await output(); await generate(); assert.equal(await output(), a);
  });
  await test('fast profile leaves strings and invalidates old build', async () => {
    await page.locator('input[value="fast"]').check();
    assert.equal(await output(), '');
    assert.equal(await page.locator('#download').isDisabled(), true);
    await generate(); assert.equal(await page.locator('#stat-strings').textContent(), '0');
    assert.match(await output(), /Order total/);
  });
  await test('custom profile selects protection layers', async () => {
    await page.locator('input[value="custom"]').check();
    assert.equal(await page.locator('#custom-options').isVisible(), true);
    assert.equal(await page.locator('#keep-names-option').isVisible(), false);
    await page.locator('#custom-strings').uncheck();
    await generate();
    assert.equal(await page.locator('#stat-strings').textContent(), '0');
    assert.match(await output(), /Order total/);
    assert.notEqual(await page.locator('#stat-renamed').textContent(), '0');
    await page.locator('#custom-rename').uncheck();
    await generate();
    assert.equal(await page.locator('#stat-renamed').textContent(), '0');
    assert.match(await output(), /local function price/);
    await page.locator('#custom-rename').check();
    await page.locator('#custom-strings').check();
    await generate();
    assert.equal(await page.locator('#stat-strings').textContent(), '2');
    assert.ok(!(await output()).includes('Order total'));
    await page.locator('#custom-numbers').check();
    await page.locator('#custom-globals').check();
    await page.locator('#custom-branches').check();
    await generate();
    assert.notEqual(await page.locator('#stat-constants').textContent(), '0');
    assert.notEqual(await page.locator('#stat-globals').textContent(), '0');
    assert.match(await page.locator('#output-info').textContent(), /1 branches/);
    const layered = await saveDownload('#download', 'custom-layers.guard.lua');
    await parity(Buffer.from(await page.locator('#source').inputValue()), layered.target);
    await page.locator('#custom-numbers').uncheck();
    await page.locator('#custom-globals').uncheck();
    await page.locator('#custom-branches').uncheck();
    await page.locator('input[value="balanced"]').check();
    assert.equal(await page.locator('#custom-options').isVisible(), false);
    assert.equal(await page.locator('#keep-names-option').isVisible(), true);
  });
  await test('selected flatten and compact format preserve behavior', async () => {
    await page.locator('input[value="balanced"]').check();
    await page.locator('#flatten').fill('price');
    await page.locator('#pretty').uncheck();
    await generate(); assert.match(await page.locator('#output-info').textContent(), /1 flattened/);
    const result = await saveDownload('#download', 'flatten.guard.lua');
    await parity(Buffer.from(await page.locator('#source').inputValue()), result.target);
    await page.locator('#flatten').fill(''); await page.locator('#pretty').check();
  });
  await test('keep names option', async () => {
    await page.locator('#keep-names').check(); await generate();
    assert.equal(await page.locator('#stat-renamed').textContent(), '0');
    assert.match(await output(), /local function price/);
    await page.locator('#keep-names').uncheck();
  });
  await test('source edits invalidate stale output', async () => {
    await page.locator('#source').fill('print("changed")');
    assert.equal(await output(), ''); assert.equal(await page.locator('#copy').isDisabled(), true);
  });
  await test('empty, syntax and unsupported Luau inputs fail clearly', async () => {
    for (const source of ['', 'local =', 'local x: number = 1', 'local x <const> = 1']) {
      await page.locator('#source').fill(source); await page.locator('#generate').click();
      await page.waitForFunction(() => !document.getElementById('generate').disabled);
      assert.match(await notice(), /empty|failed/); assert.equal(await output(), '');
    }
  });
  await test('flatten rejects unsupported statements', async () => {
    await page.locator('#source').fill('local function bad() local x = 1 return x end print(bad())');
    await page.locator('#flatten').fill('bad'); await page.locator('#generate').click();
    await page.waitForFunction(() => !document.getElementById('generate').disabled);
    assert.match(await notice(), /failed/); await page.locator('#flatten').fill('');
  });
  await test('UTF-8 upload and native byte parity', async () => {
    const bytes = Buffer.from('print("café \u{1F600}", string.byte("é", 1, 2))\n');
    await page.locator('#file-input').setInputFiles({ name: 'unicode.lua', mimeType: 'text/plain', buffer: bytes });
    await page.waitForFunction(() => !document.getElementById('generate').disabled);
    assert.match(await page.locator('#source-info').textContent(), /UTF-8/);
    await generate(); const result = await saveDownload('#download', 'unicode.guard.lua');
    assert.equal(result.name, 'unicode.guard.lua'); await parity(bytes, result.target);
  });
  await test('binary Latin-1 upload and lossless download', async () => {
    const bytes = Buffer.from('print(string.byte("\x80\xff", 1, 2))\n', 'latin1');
    await page.locator('#file-input').setInputFiles({ name: 'binary.txt', mimeType: 'text/plain', buffer: bytes });
    await page.waitForFunction(() => !document.getElementById('generate').disabled);
    assert.match(await page.locator('#source-info').textContent(), /LATIN-1/);
    await page.locator('input[value="fast"]').check(); await generate();
    const result = await saveDownload('#download', 'binary.guard.lua');
    assert.equal(result.name, 'binary.guard.lua'); await parity(bytes, result.target);
    assert.ok(result.bytes.includes(Buffer.from([128, 255])));
  });
  await test('Latin-1 edits reject characters outside byte range', async () => {
    await page.locator('#source').fill('print("€")'); await page.locator('#generate').click();
    assert.match(await notice(), /Latin-1/); assert.equal(await output(), '');
  });
  await test('extension and 2 MiB file boundary', async () => {
    await page.locator('#file-input').setInputFiles({ name: 'wrong.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('test') });
    assert.match(await notice(), /\.lua or \.txt/);
    await page.locator('#file-input').setInputFiles({ name: 'large.lua', mimeType: 'text/plain', buffer: Buffer.alloc(2 * 1024 * 1024 + 1, 32) });
    assert.match(await notice(), /2 MiB/);
  });
  await test('large worker can be cancelled without losing source', async () => {
    await page.locator('#demo').click();
    const source = 'local blob = "' + 'a'.repeat(1800000) + '" return blob';
    await page.locator('#source').fill(source);
    await page.locator('input[value="balanced"]').check();
    await page.locator('#generate').click(); await page.locator('#cancel').click();
    assert.match(await notice(), /cancelled/);
    assert.equal(await page.locator('#source').inputValue(), source);
    assert.equal(await output(), ''); assert.equal(await page.locator('#generate').isEnabled(), true);
  });
  await test('HTML-like source is text and never executed', async () => {
    await page.locator('#demo').click();
    await page.locator('#source').fill('local x = "<img src=x onerror=window.guardPwned=1>" print(x)');
    await generate();
    assert.equal(await page.evaluate(() => window.guardPwned), undefined);
    assert.equal(await page.locator('#output img').count(), 0);
  });
  await test('Tab editor inserts spaces', async () => {
    await page.locator('#clear').click(); await page.locator('#source').focus();
    await page.keyboard.press('Tab'); assert.equal(await page.locator('#source').inputValue(), '  ');
  });
  await test('comparison navigation and benchmark download', async () => {
    await page.locator('.nav-item[data-view="comparison"]').click();
    assert.equal(await page.locator('#view-comparison').isVisible(), true);
    assert.equal(await page.locator('#comparison-rows tr').count(), 6);
    assert.equal(await page.locator('#comparison-rows').getByText('Not benchmarked', { exact: true }).count(), 3);
    for (const label of await page.locator('#comparison-rows tr td:first-child').allTextContents()) {
      assert.match(label, /^(Fast|Balanced|Custom:|Flatten)/);
    }
    const result = await saveDownload('#benchmark-download', 'benchmark.json');
    assert.equal(JSON.parse(result.bytes).samples, 5);
    await page.locator('.nav-item[data-view="guide"]').click();
    assert.equal(await page.locator('#view-guide').isVisible(), true);
  });
  await test('mobile workspace, comparison and guide have no page overflow', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const view of ['workspace', 'comparison', 'guide']) {
      await page.locator(`.nav-item[data-view="${view}"]`).click();
      const dimensions = await page.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth }));
      assert.ok(dimensions.scroll <= dimensions.width + 1, `${view}: ${JSON.stringify(dimensions)}`);
    }
    await page.locator('.nav-item[data-view="workspace"]').click();
    await page.locator('#demo').click(); await generate();
    await page.screenshot({ path: path.join(artifacts, 'mobile.png'), fullPage: true });
  });
  await test('no source uploads, external requests or console errors', async () => {
    assert.deepEqual(errors, []);
    assert.ok(requests.length > 0);
    assert.deepEqual(requests.filter((r) => r.method !== 'GET' || new URL(r.url).hostname !== '127.0.0.1'), []);
  });
  console.log(JSON.stringify({ passed: checks.length, artifacts, checks, errors, requestCount: requests.length }, null, 2));
} finally { await browser.close(); }
