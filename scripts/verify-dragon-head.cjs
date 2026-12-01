/* Run against npm start: DRAGON_URL=http://localhost:3000/leetcode-hot-100/#/path node scripts/verify-dragon-head.cjs */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const puppeteer = require('puppeteer');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const url = process.env.DRAGON_URL || 'http://localhost:3000/leetcode-hot-100/#/path';
const output = path.resolve(process.env.DRAGON_OUTPUT || 'artifacts/dragon-head');

(async () => {
  fs.mkdirSync(output, { recursive: true });
  const browser = await puppeteer.launch({ headless: true, args: [
    '--no-sandbox', '--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
  ] });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error' && message.text().includes('<path> attribute d')) {
        errors.push(message.text());
      }
    });
    // Count actual head draw calls, not just requestAnimationFrame callbacks.
    await page.evaluateOnNewDocument(() => {
      window.__headDraws = 0;
      for (const type of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
        if (!type) continue;
        const original = type.prototype.drawElements;
        type.prototype.drawElements = function (...args) {
          if (this.canvas.closest('.animated-cn-dragon')) window.__headDraws++;
          return original.apply(this, args);
        };
      }
    });
    await page.setViewport({ width: 1280, height: 900, deviceScaleFactor: 1 });
    await page.goto(url, { waitUntil: 'networkidle2', timeout: 120000 });
    await page.waitForSelector('.animated-cn-dragon.is-ready', { timeout: 90000 });
    const centerHead = () => page.$eval('.dragon-head3d-wrapper', el => el.scrollIntoView({ block: 'center' }));
    const head = await page.$('.animated-cn-dragon');
    await centerHead();
    await wait(800);
    const first = await head.screenshot();
    await wait(600);
    const second = await head.screenshot();
    assert(!first.equals(second), 'Visible head must animate');
    await page.screenshot({ path: path.join(output, 'desktop.png') });

    await page.evaluate(() => window.scrollTo(0, 0));
    await wait(500);
    const before = await page.evaluate(() => window.__headDraws);
    await wait(400);
    assert.equal(await page.evaluate(() => window.__headDraws), before, 'Offscreen head must stop rendering');

    await centerHead();
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    // Allow the last GPU/compositor frame to settle before comparing screenshots.
    await wait(1000);
    const staticFirst = await head.screenshot();
    const drawCount = await page.evaluate(() => window.__headDraws);
    await wait(500);
    assert(staticFirst.equals(await head.screenshot()), 'Reduced-motion pose must remain static');
    assert.equal(await page.evaluate(() => window.__headDraws), drawCount, 'Reduced motion must not redraw');
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
    await wait(300);
    assert((await page.evaluate(() => window.__headDraws)) > drawCount, 'Motion preference changes must resume rendering');

    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
    await wait(600);
    await centerHead();
    await wait(500);
    const rect = await head.boundingBox();
    assert(rect.x >= 0 && rect.x + rect.width <= 390, 'Mobile head must fit the viewport');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'No mobile horizontal overflow');
    await page.screenshot({ path: path.join(output, 'mobile.png') });

    // Real WebGL context loss, SVG fallback, and automatic recovery.
    await page.$eval('.animated-cn-dragon canvas', canvas => {
      const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
      window.__headContext = gl.getExtension('WEBGL_lose_context');
      window.__headContext.loseContext();
    });
    await page.waitForSelector('.animated-cn-dragon:not(.is-ready)');
    assert.equal(await page.$eval('.animated-cn-dragon-fallback', el => getComputedStyle(el).visibility), 'visible');
    await wait(250);
    await page.evaluate(() => window.__headContext.restoreContext());
    await page.waitForSelector('.animated-cn-dragon.is-ready', { timeout: 90000 });
    await wait(300);
    assert.equal(await page.$$eval('.animated-cn-dragon canvas', els => els.length), 1, 'Context recovery must not duplicate canvases');

    const fallbackPage = await browser.newPage();
    await fallbackPage.evaluateOnNewDocument(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        if (String(type).includes('webgl')) return null;
        return original.call(this, type, ...args);
      };
    });
    await fallbackPage.goto(url, { waitUntil: 'networkidle2', timeout: 120000 });
    await fallbackPage.waitForSelector('.animated-cn-dragon:not(.is-ready) .cn-dragon-head');
    assert.equal(await fallbackPage.$eval('.animated-cn-dragon-fallback', el => getComputedStyle(el).visibility), 'visible');
    assert.equal(await fallbackPage.$$eval('.animated-cn-dragon canvas', els => els.length), 0);
    assert.deepEqual(errors, [], 'No uncaught browser errors');
    console.log('PASS: desktop/mobile rendering, moving whiskers, offscreen pause, reduced motion, context recovery, WebGL fallback.');
    console.log(`Screenshots: ${output}`);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
