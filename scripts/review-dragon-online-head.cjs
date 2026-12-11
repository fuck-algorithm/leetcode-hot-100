/* Whole-dragon head close-up from the real page: node scripts/review-dragon-online-head.cjs */
const fs = require('node:fs');
const path = require('node:path');
const puppeteer = require('puppeteer');
(async () => {
  const url = process.env.DRAGON_URL || 'http://localhost:3000/leetcode-hot-100/#/path';
  const output = process.env.DRAGON_OUTPUT || '/tmp/online-head';
  fs.mkdirSync(output, { recursive: true });
  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 900, deviceScaleFactor: 2 });
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await page.waitForSelector('.whole-dragon-3d.is-ready', { timeout: 180000 });
    // 整龙容器是整页高（约 7600px），scrollIntoView 在它内部不生效，
    // 直接按 window.scrollTo 滚到龙头中心。
    const target = await page.$eval('.whole-dragon-head-hit', el => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y + scrollY, width: r.width, height: r.height };
    });
    // 整龙容器的画布高度等于可见视口高度，内容滚动由 window 驱动；
    // 直接把 window 滚到"龙头中心对齐屏幕中心"。
    await page.evaluate(y => window.scrollTo(0, y), target.y + target.height / 2 - 450);
    await new Promise(r => setTimeout(r, 1500));
    // screenshot({clip}) 的坐标是"页面绝对坐标"，需要叠加 scrollY，
    // 否则截到的是页面顶部。
    const box = await page.$eval('.whole-dragon-head-hit', el => {
      const r = el.getBoundingClientRect();
      const x = Math.max(0, r.x - 8), y = Math.max(0, r.y - 8);
      return { x, y: y + scrollY, width: Math.min(1280 - x, r.width + 16), height: Math.min(900 - y, r.height + 16), scrollY };
    });
    await page.screenshot({ path: path.join(output, 'head.png'), clip: { x: box.x, y: box.y, width: box.width, height: box.height } });
    // 眼睛区域特写：取头部中间偏上
    await page.screenshot({ path: path.join(output, 'eyes.png'), clip: { x: box.x + box.width * 0.10, y: box.y + box.height * 0.28, width: box.width * 0.80, height: box.height * 0.30 } });
    console.log('PASS:', JSON.stringify(box), '→', output);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
