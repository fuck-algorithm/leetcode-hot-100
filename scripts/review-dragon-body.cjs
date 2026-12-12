/* Independent render of the whole body/tail/legs in the production orthographic frame.
 * node scripts/review-dragon-body.cjs [outDir]
 * Optional DRAGON_HIDE=a,b,c hides named objects to isolate visual elements. */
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
model.root.updateMatrixWorld(true);
model.root.traverse(obj => {
  if (obj instanceof THREE.Mesh && obj.geometry.type !== 'BufferGeometry') obj.geometry = new THREE.BufferGeometry().copy(obj.geometry);
});
const serialized = model.root.toJSON();
require.extensions['.ts'] = original;
(async () => {
  const output = process.env.DRAGON_OUTPUT || 'artifacts/dragon-head';
  fs.mkdirSync(output, { recursive: true });
  const hide = (process.env.DRAGON_HIDE || '').split(',').filter(Boolean);
  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.setViewport({ width: 680, height: 760 });
    await page.setContent('<html><body style="margin:0;background:#fff"></body></html>');
    await page.addScriptTag({ path: path.join(path.dirname(require.resolve('three')), 'three.js') });
    await page.evaluate(({ data, hide }) => {
      const THREE = window.THREE;
      const renderer = new THREE.WebGLRenderer({ antialias: true });
      renderer.setSize(680, 760);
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
      // 与生产环境（dragonLighting.ts buildEnvironment）同一套暖色摄影棚环境：
      // 天空暖白、地平线琥珀、地面深褐，再加主光/轮廓光/冷补三个光斑。
      const env = new THREE.Scene();
      {
        const R = 40;
        const sky = new THREE.Mesh(
          new THREE.SphereGeometry(R, 32, 16),
          new THREE.MeshBasicMaterial({ side: THREE.BackSide, vertexColors: true })
        );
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
          m.position.set(x, y, z);
          env.add(m);
        };
        glow(0xfff0c8, -14, 24, 18, 6);
        glow(0xff8a3a, 16, 6, -20, 7);
        glow(0x9fc0ff, 20, -6, 12, 8);
      }
      const pmrem = new THREE.PMREMGenerator(renderer);
      scene.environment = pmrem.fromScene(env, 0.03).texture;
      const root = new THREE.ObjectLoader().parse(data);
      for (const name of hide) { const o = root.getObjectByName(name); if (o) o.visible = false; }
      scene.add(root);
      const camera = new THREE.OrthographicCamera(0, 680, 0, -760, 0.1, 5000);
      camera.position.z = 2000;
      window.__view = (cy) => { camera.top = -(cy - 380); camera.bottom = -(cy + 380); camera.updateProjectionMatrix(); renderer.render(scene, camera); };
      window.__loaded = true;
    }, { data: serialized, hide });
    const legYs = model.legs.map(leg => -leg.position.y);
    for (const [name, cy] of [['tail', 150], ['middle', 520], ['lower', 900], ['legs', 700],
      ['legs-front', Math.round(legYs[0])], ['legs-back', Math.round(legYs[2])]]) {
      await page.evaluate(cy => window.__view(cy), cy);
      await page.screenshot({ path: path.join(output, `body-study-${name}.png`) });
    }
    if (errors.length) throw new Error(errors.join('\n'));
    console.log(`PASS: body turntable rendered to ${output}`);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
