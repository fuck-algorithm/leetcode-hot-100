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
    // Freeze creature time (not camera interaction) by keeping the initial pose
    // comparison for reduced motion below; drag here checks visible parallax.
    const bounds = await head.boundingBox();
    await page.mouse.move(bounds.x + bounds.width * 0.5, bounds.y + bounds.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(bounds.x + bounds.width * 0.78, bounds.y + bounds.height * 0.5, { steps: 16 });
    await page.mouse.up();
    await page.mouse.move(0, 0);
    await wait(1500);
    const sideView = await head.screenshot({ path: path.join(output, 'side.png') });
    assert(!sideView.equals(first), 'Dragging must reveal a different volumetric view');
    // Return to a front-facing pose for the remaining rendering checks.
    await page.mouse.move(bounds.x + bounds.width * 0.5, bounds.y + bounds.height * 0.5);
    await page.mouse.move(0, 0);
    await wait(1000);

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
    const staticSecond = await head.screenshot();
    // Compare decoded pixels: PNG bytes and subpixel compositor edges are not
    // guaranteed identical across Chromium screenshots of the same static canvas.
    const changedFraction = await page.evaluate(async (images) => {
      const pixels = await Promise.all(images.map(src => new Promise(resolve => {
        const image = new Image();
        image.onload = () => {
          const canvas = document.createElement('canvas');
          canvas.width = image.width;
          canvas.height = image.height;
          const context = canvas.getContext('2d');
          context.drawImage(image, 0, 0);
          resolve(context.getImageData(0, 0, image.width, image.height).data);
        };
        image.src = 'data:image/png;base64,' + src;
      })));
      let changed = 0;
      for (let i = 0; i < pixels[0].length; i += 4) {
        if (Math.abs(pixels[0][i] - pixels[1][i]) + Math.abs(pixels[0][i + 1] - pixels[1][i + 1]) + Math.abs(pixels[0][i + 2] - pixels[1][i + 2]) > 45) changed++;
      }
      return changed / (pixels[0].length / 4);
    }, [staticFirst.toString('base64'), staticSecond.toString('base64')]);
    assert(changedFraction < 0.01, 'Reduced-motion pose must remain visually static');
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
    console.log('PASS: desktop/mobile rendering, draggable volumetric side view, moving whiskers, offscreen pause, reduced motion, context recovery, WebGL fallback.');
    console.log(`Screenshots: ${output}`);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
