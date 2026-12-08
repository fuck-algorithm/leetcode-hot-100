const puppeteer = require('puppeteer');
const path = require('path');
(async () => {
  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });
  await page.goto('http://localhost:3000/leetcode-hot-100/#/path', { waitUntil: 'networkidle2', timeout: 120000 });
  await page.waitForSelector('.whole-dragon-3d.is-ready', { timeout: 90000 });
  const claws = await page.$eval('.whole-dragon-3d', el => JSON.parse(el.dataset.claws));
  // body centre
  await page.$eval('.whole-dragon-3d', el => window.scrollTo(0, el.getBoundingClientRect().top + scrollY + 2000));
  await new Promise(r => setTimeout(r, 800));
  await page.screenshot({ path: '/tmp/new-body.png' });
  for (let i = 0; i < claws.length; i++) {
    await page.$eval('.whole-dragon-3d', (el, y) => window.scrollTo(0, el.getBoundingClientRect().top + scrollY + y - innerHeight/2), claws[i].y);
    await new Promise(r => setTimeout(r, 500));
    await page.screenshot({ path: `/tmp/new-claw-${i+1}.png` });
  }
  await page.$eval('.whole-dragon-head-hit', el => el.scrollIntoView({ block: 'center' }));
  await new Promise(r => setTimeout(r, 900));
  await page.screenshot({ path: '/tmp/new-head.png' });
  await browser.close();
})();
