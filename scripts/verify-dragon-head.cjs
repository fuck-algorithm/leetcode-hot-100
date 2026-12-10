/* Unified whole-dragon production/online acceptance. No mocked Three.js renderer. */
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
      if (message.type() === 'error' && /<path> attribute d|THREE\./.test(message.text())) errors.push(message.text());
    });
    await page.evaluateOnNewDocument(() => {
      window.__dragonDraws = 0;
      window.__dragonPixels = { hash: 0, nonzero: 0 };
      let queued = false;
      for (const type of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
        if (!type) continue;
        for (const name of ['drawElements', 'drawElementsInstanced']) {
          const original = type.prototype[name];
          if (!original) continue;
          type.prototype[name] = function (...args) {
            const result = original.apply(this, args);
            if (this.canvas.closest('.whole-dragon-3d')) {
              window.__dragonDraws++;
              if (!queued) {
                queued = true;
                const gl = this;
                // Microtasks execute after the entire synchronous renderer.render,
                // before the browser discards the non-preserved drawing buffer.
                queueMicrotask(() => {
                  queued = false;
                  if (gl.isContextLost()) return;
                  const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
                  const pixels = new Uint8Array(w * h * 4);
                  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
                  let hash = 2166136261, nonzero = 0, opaque = 0, saturated = 0, pale = 0, warm = 0, red = 0, jade = 0;
                  for (let i = 0; i < pixels.length; i += 4) {
                    hash = Math.imul(hash ^ pixels[i], 16777619);
                    if (pixels[i + 3]) nonzero++;
                    if (pixels[i + 3] > 245) {
                      opaque++;
                      const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
                      const max = Math.max(r, g, b), min = Math.min(r, g, b);
                      if (max > 30 && (max - min) / max > 0.28) saturated++;
                      if (min > 205 && max - min < 24) pale++;
                      if (r > g * 1.12 && g > b * 1.25 && r > 70) warm++;
                      if (r > g * 1.5 && r > b * 1.3 && r > 50) red++;
                      if (g >= r * 0.92 && g > b * 1.12 && g > 30) jade++;
                    }
                  }
                  window.__dragonPixels = { hash, nonzero, opaque, saturated, pale, warm, red, jade };
                });
              }
            }
            return result;
          };
        }
      }
    });
    await page.setViewport({ width: 1280, height: 900, deviceScaleFactor: 1 });
    // CRA dev server keeps a long-lived /ws (hot-reload) socket and polls, so
    // networkidle2 never fires. Wait for the page's load event instead and let
    // the explicit waitForSelector below cover readiness.
    // GitHub Pages occasionally resets the connection from CI-less machines;
    // retry the navigation a few times before giving up.
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 });
        break;
      } catch (error) {
        if (attempt === 2) throw error;
        await wait(4000);
      }
    }
    await page.waitForSelector('.whole-dragon-3d.is-ready', { timeout: 90000 });
    const centerHead = () => page.$eval('.whole-dragon-head-hit', el => el.scrollIntoView({ block: 'center' }));
    const drawCount = () => page.evaluate(() => window.__dragonDraws);
    const headShot = async file => {
      const element = await page.$('.whole-dragon-head-hit');
      return element.screenshot(file ? { path: path.join(output, file) } : {});
    };
    const centerLocal = y => page.$eval('.whole-dragon-3d', (el, localY) => window.scrollTo(0, el.getBoundingClientRect().top + scrollY + localY - innerHeight / 2), y);
    const assertViewportCanvas = async () => {
      const info = await page.$eval('.whole-dragon-3d', el => {
        const c = el.querySelector('canvas');
        return { canvases: el.querySelectorAll('canvas').length, height: c.height, ratio: Math.min(devicePixelRatio || 1, 1.75), screenHeight: innerHeight, fallback: getComputedStyle(el.querySelector('.whole-dragon-fallback')).visibility, scales: Number(el.dataset.bodyScales) };
      });
      assert.equal(info.canvases, 1, 'Entire dragon shares ONE WebGL canvas');
      assert(info.height <= (info.screenHeight + 161) * info.ratio, 'Render target stays viewport-sized, never full-page');
      assert.equal(info.fallback, 'hidden', 'SVG body and claws must not show during normal 3D rendering');
      assert(info.scales > 4000, 'Whole body contains thousands of geometric scales');
    };

    const colourChecks = {};
    const assertPigmented = async (label, requireJade = true) => {
      const pixels = await page.evaluate(() => window.__dragonPixels);
      console.log('Rendered pigment sample', label, pixels);
      assert(pixels.opaque > 1500, `${label}: actual opaque dragon pixels exist`);
      assert(pixels.saturated / pixels.opaque > 0.7, `${label}: pigmented rendering, not grey/white clay`);
      assert(pixels.pale / pixels.opaque < 0.08, `${label}: highlights must not bleach the model`);
      assert(pixels.warm / pixels.opaque > 0.3, `${label}: recognisable golden scales`);
      assert(pixels.red / pixels.opaque > 0.015, `${label}: vermilion fin or mane visible`);
      if (requireJade) assert(pixels.jade / pixels.opaque > 0.002, `${label}: jade/olive temple pigmentation visible`);
      colourChecks[label] = pixels;
    };

    // Visible body swims as well as the head; hidden/reduced-motion must stop it.
    await centerLocal(50);
    await wait(700);
    await assertViewportCanvas();
    await page.screenshot({ path: path.join(output, 'tail.png') });
    const stable = await drawCount();
    await wait(350);
    assert((await drawCount()) > stable, 'Visible tail/body must animate even with head offscreen');
    const claws = await page.$eval('.whole-dragon-3d', el => JSON.parse(el.dataset.claws));
    assert.equal(claws.length, 4, 'Four actual modeled legs');
    for (let i = 0; i < claws.length; i++) {
      await centerLocal(claws[i].y);
      await wait(450);
      await assertViewportCanvas();
      await page.screenshot({ path: path.join(output, `claw-${i + 1}.png`) });
    }
    await page.$eval('.path-overview-node', el => el.scrollIntoView({ block: 'center' }));
    assert(await page.$eval('.path-overview-node', el => {
      const r = el.getBoundingClientRect();
      const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return el.contains(top);
    }), 'WebGL layer must not intercept learning-node clicks');
    await centerLocal(claws[0].y + 400);
    await wait(400);
    await page.screenshot({ path: path.join(output, 'body.png') });
    await assertPigmented('body', false);
    const bodyFirst = await page.evaluate(() => window.__dragonPixels);
    await wait(900);
    const bodySecond = await page.evaluate(() => window.__dragonPixels);
    assert(bodyFirst.nonzero > 1000 && bodySecond.nonzero > 1000, 'Read actual nonempty WebGL output');
    assert.notEqual(bodyFirst.hash, bodySecond.hash, 'Body-only WebGL pixels change, independent of animated DOM badges');


    await centerHead();
    await wait(1000);
    await assertViewportCanvas();
    await assertPigmented('desktop-head');
    const first = await headShot();
    await wait(500);
    assert(!first.equals(await headShot()), 'Head and whiskers must animate');
    await page.screenshot({ path: path.join(output, 'desktop.png') });
    // No drag: mouse tracking must respond correctly on BOTH axes.
    const attention = () => page.$eval('.whole-dragon-3d', el => JSON.parse(el.dataset.attention));
    await page.mouse.move(1150, 220);
    await wait(1600);
    const right = await attention();
    await page.screenshot({ path: path.join(output, 'tracking-right.png') });
    await page.mouse.move(120, 700);
    await wait(1800);
    const left = await attention();
    await page.screenshot({ path: path.join(output, 'tracking-left.png') });
    assert(right.yaw > left.yaw + 0.3, 'Head follows pointer horizontally without dragging');
    assert(right.eyeX > left.eyeX + 0.04, 'Eyes independently track pointer horizontally');
    assert(right.pitch < left.pitch, 'Head follows pointer vertically');
    assert(right.eyeY > left.eyeY, 'Pupils track the vertical target');
    const hit = await page.$('.whole-dragon-head-hit');
    const rect = await hit.boundingBox();
    await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
    await page.mouse.down();
    await page.mouse.move(rect.x + rect.width * 0.78, rect.y + rect.height / 2, { steps: 16 });
    await page.mouse.up();
    await page.mouse.move(0, 0);
    await wait(1200);
    assert(!first.equals(await headShot('side.png')), 'Attached head can turn without separating from the neck');

    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await wait(1000);
    const staticCount = await drawCount();
    await wait(400);
    assert.equal(await drawCount(), staticCount, 'Reduced motion must not redraw while idle');
    // Element screenshots may scroll the page or resize Chromium's capture surface;
    // either event legitimately redraws the single moving viewport once.
    const staticFirst = await headShot();
    await wait(400);
    const staticSecond = await headShot();
    // Decode PNGs and allow compositor rounding on a few antialiased pixels.
    const changedFraction = await page.evaluate(async images => {
      const pixels = await Promise.all(images.map(src => new Promise(resolve => {
        const image = new Image();
        image.onload = () => {
          const canvas = document.createElement('canvas');
          canvas.width = image.width; canvas.height = image.height;
          const ctx = canvas.getContext('2d'); ctx.drawImage(image, 0, 0);
          resolve(ctx.getImageData(0, 0, image.width, image.height).data);
        };
        image.src = 'data:image/png;base64,' + src;
      })));
      let changed = 0;
      for (let i = 0; i < pixels[0].length; i += 4) {
        if (Math.abs(pixels[0][i] - pixels[1][i]) + Math.abs(pixels[0][i + 1] - pixels[1][i + 1]) + Math.abs(pixels[0][i + 2] - pixels[1][i + 2]) > 45) changed++;
      }
      return changed / (pixels[0].length / 4);
    }, [staticFirst.toString('base64'), staticSecond.toString('base64')]);
    assert(changedFraction < 0.01, 'Reduced-motion head stays visually static');
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
    await wait(300);
    assert((await drawCount()) > staticCount, 'Motion resumes when preference changes');
    await centerLocal(claws[0].y);
    await wait(700);
    const away = await drawCount();
    await wait(400);
    assert((await drawCount()) > away, 'Body keeps swimming when the head is out of view');
    const backgroundTab = await browser.newPage();
    await backgroundTab.bringToFront();
    await wait(700);
    assert(await page.evaluate(() => document.hidden), 'Background page is actually hidden');
    const hiddenDraws = await drawCount();
    await wait(400);
    assert.equal(await drawCount(), hiddenDraws, 'Hidden tab must stop body/head rendering');
    await backgroundTab.close();
    await page.bringToFront();

    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
    await wait(800);
    await centerHead();
    await wait(700);
    await assertViewportCanvas();
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'No mobile horizontal overflow');
    const mobileHead = await page.$('.whole-dragon-head-hit');
    const mobileRect = await mobileHead.boundingBox();
    assert(mobileRect.x >= 0 && mobileRect.x + mobileRect.width <= 390, 'Head fits mobile screen');
    await assertPigmented('mobile-head');
    await page.screenshot({ path: path.join(output, 'mobile.png') });
    const mobileClaws = await page.$eval('.whole-dragon-3d', el => JSON.parse(el.dataset.claws));
    await centerLocal(mobileClaws[2].y);
    await wait(400);
    await page.screenshot({ path: path.join(output, 'mobile-claws.png') });
    await centerHead();
    await wait(400);

    await page.$eval('.whole-dragon-3d canvas', canvas => {
      const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
      window.__dragonContext = gl.getExtension('WEBGL_lose_context');
      window.__dragonContext.loseContext();
    });
    await page.waitForSelector('.whole-dragon-3d:not(.is-ready)');
    assert.equal(await page.$eval('.whole-dragon-fallback', el => getComputedStyle(el).visibility), 'visible');
    await wait(250);
    await page.evaluate(() => window.__dragonContext.restoreContext());
    await page.waitForSelector('.whole-dragon-3d.is-ready', { timeout: 90000 });
    await assertViewportCanvas();
    const fallbackPage = await browser.newPage();
    fallbackPage.on('pageerror', error => errors.push(error.message));
    await fallbackPage.evaluateOnNewDocument(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        if (String(type).includes('webgl')) return null;
        return original.call(this, type, ...args);
      };
    });
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await fallbackPage.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 });
        break;
      } catch (error) {
        if (attempt === 2) throw error;
        await wait(4000);
      }
    }
    await fallbackPage.waitForSelector('.whole-dragon-3d:not(.is-ready) .cn-dragon-head', { timeout: 90000 });
    assert.equal(await fallbackPage.$eval('.whole-dragon-fallback', el => getComputedStyle(el).visibility), 'visible');
    assert.equal(await fallbackPage.$$eval('.whole-dragon-3d canvas', els => els.length), 0);
    assert.deepEqual(errors, [], 'No uncaught page or SVG/Three.js errors');
    console.log('PASS: unified 3D head/body/tail/four claws, one viewport canvas, UI hit-testing, mouse/eye tracking, body swimming, sculpted claws, desktop/mobile, reduced motion, context recovery, SVG fallback.');
    fs.writeFileSync(path.join(output, 'colour-report.json'), JSON.stringify(colourChecks, null, 2));
    console.log('PASS: rendered gold/red/jade pigments and highlight limits verified from WebGL pixels.');
    console.log(`Screenshots: ${output}`);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
