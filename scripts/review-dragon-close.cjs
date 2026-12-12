/* Zoomed inspection of body scales/plates/fins: node scripts/review-dragon-close.cjs */
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const puppeteer = require('puppeteer');
const original = require.extensions['.ts'];
require.extensions['.ts'] = (module, filename) => {
  const source = fs.readFileSync(filename, 'utf8');
  module._compile(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2018, esModuleInterop: true } }).outputText, filename);
};
const THREE = require('three');
const { createWholeDragonModel } = require('../src/components/ProblemList/PathView/trail/wholeDragonModel.ts');
const width = 680;
const model = createWholeDragonModel({
  width,
  paths: ['M 330 120 C 470 260 190 420 330 560', 'M 330 560 C 500 720 210 860 350 1020', 'M 350 1020 C 460 1120 250 1180 330 1260'],
  head: { x: 340, y: 1360, size: 420 },
}, !!process.env.DRAGON_COMPLETED);
model.root.traverse(obj => {
  if (obj instanceof THREE.Mesh && obj.geometry && obj.geometry.type !== 'BufferGeometry') {
    obj.geometry = new THREE.BufferGeometry().copy(obj.geometry);
  }
});
model.root.updateMatrixWorld(true);
const serialized = model.root.toJSON();
require.extensions['.ts'] = original;
(async () => {
  const output = process.env.DRAGON_OUTPUT || 'artifacts/dragon-head';
  fs.mkdirSync(output, { recursive: true });
  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.setViewport({ width: 680, height: 680 });
    await page.setContent('<html><body style="margin:0;background:#fff"></body></html>');
    await page.evaluate((hide, yaw) => { window.__hide = hide; window.__yaw = yaw; }, (process.env.DRAGON_HIDE || '').split(',').filter(Boolean), Number(process.env.DRAGON_YAW || 0));
    await page.addScriptTag({ path: path.join(path.dirname(require.resolve('three')), 'three.js') });
    await page.evaluate(({ data }) => {
      const THREE = window.THREE;
      const renderer = new THREE.WebGLRenderer({ antialias: true });
      renderer.setSize(680, 680);
      renderer.setPixelRatio(2);
      renderer.setClearColor('#ffffff');
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.0;
      document.body.appendChild(renderer.domElement);
      const scene = new THREE.Scene();
      scene.add(new THREE.HemisphereLight(0xe9eff7, 0x513326, 1.0));
      const key = new THREE.DirectionalLight(0xffecd4, 2.7); key.position.set(-600, 900, 1200); scene.add(key);
      const fill = new THREE.DirectionalLight(0xb8d1e7, 0.62); fill.position.set(650, -200, 650); scene.add(fill);
      const rim = new THREE.DirectionalLight(0xffad65, 1.25); rim.position.set(400, 500, -600); scene.add(rim);
      const env = new THREE.Scene();
      const R = 40;
      const sky = new THREE.Mesh(new THREE.SphereGeometry(R, 32, 16), new THREE.MeshBasicMaterial({ side: THREE.BackSide, vertexColors: true }));
      const pos = sky.geometry.getAttribute('position');
      const top = new THREE.Color('#fff3d8'), horizon = new THREE.Color('#c98a3c'), bottom = new THREE.Color('#241608');
      const colors = [];
      for (let i = 0; i < pos.count; i++) {
        const t = THREE.MathUtils.clamp((pos.getY(i) / R + 1) / 2, 0, 1);
        const c = t > 0.5 ? horizon.clone().lerp(top, (t - 0.5) * 2) : bottom.clone().lerp(horizon, t * 2);
        colors.push(c.r, c.g, c.b);
      }
      sky.geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      env.add(sky);
      const glow = (color, x, y, z, r) => {
        const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 8), new THREE.MeshBasicMaterial({ color }));
        m.position.set(x, y, z); env.add(m);
      };
      glow(0xfff0c8, -14, 24, 18, 6); glow(0xff8a3a, 16, 6, -20, 7); glow(0x9fc0ff, 20, -6, 12, 8);
      const pmrem = new THREE.PMREMGenerator(renderer);
      scene.environment = pmrem.fromScene(env, 0.03).texture;
      const root = new THREE.ObjectLoader().parse(data);
      for (const name of (window.__hide || [])) { const o = root.getObjectByName(name); if (o) o.visible = false; }
      scene.add(root);
      const camera = new THREE.OrthographicCamera(0, 680, 0, -680, 0.1, 5000);
      camera.position.z = 2000;
      // 默认保持生产正交正面视角；DRAGON_YAW 给一个绕 Y 轴的转台，
      // 让审阅能看见身体的横截面（否则永远只看到一条正面带子）。
      const yaw = Number(window.__yaw || 0);
      const rootGroup = new THREE.Group();
      rootGroup.add(root);
      root.position.set(-340, 0, 0);
      rootGroup.rotation.y = yaw;
      rootGroup.position.set(340, 0, 0);
      scene.add(rootGroup);
      window.__view = (cx, cy, half) => {
        camera.left = cx - half; camera.right = cx + half;
        camera.top = -(cy - half); camera.bottom = -(cy + half);
        camera.updateProjectionMatrix(); renderer.render(scene, camera);
      };
      window.__loaded = true;
    }, { data: serialized });

    // hidden objects are resolved before __view; rebuild is not needed because
    // we set __hide then re-render each shot.
    const shots = [['scale-a', 320, 470, 90], ['scale-b', 350, 560, 70], ['scale-c', 300, 640, 90], ['leg-close', 300, 700, 80]];
    for (const [name, cx, cy, half] of shots) {
      await page.evaluate((cx, cy, half) => window.__view(cx, cy, half), cx, cy, half);
      await page.screenshot({ path: path.join(output, `close-${name}.png`) });
    }
    if (errors.length) throw new Error(errors.join('\n'));
    console.log(`PASS: close-ups rendered to ${output}`);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
