/* Zoomed page-level close-up of the head: node scripts/review-dragon-closeup.cjs */
const puppeteer = require('puppeteer');
(async () => {
  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 900, deviceScaleFactor: 2 });
    await page.goto('http://localhost:3000/leetcode-hot-100/#/path', { waitUntil: 'domcontentloaded', timeout: 120000 });
    await page.waitForSelector('.whole-dragon-3d.is-ready', { timeout: 180000 });
    await page.$eval('.whole-dragon-head-hit', el => el.scrollIntoView({ block: 'center' }));
    await new Promise(r => setTimeout(r, 1500));
    const box = await page.$eval('.whole-dragon-head-hit', el => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    });
    await page.screenshot({ path: '/tmp/head-closeup.png', clip: box });
    console.log('PASS: /tmp/head-closeup.png', JSON.stringify(box));
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
