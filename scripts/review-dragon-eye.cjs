/* Close-up turntable of a single eye: node scripts/review-dragon-eye.cjs */
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const puppeteer = require('puppeteer');
const original = require.extensions['.ts'];
require.extensions['.ts'] = (module, filename) => {
  const source = fs.readFileSync(filename, 'utf8');
  module._compile(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2018, esModuleInterop: true } }).outputText, filename);
};
const { createChineseDragonModel } = require('../src/components/ProblemList/PathView/trail/chineseDragonModel.ts');
const THREE = require('three');
const model = createChineseDragonModel(false);
model.root.traverse(obj => {
  if (obj instanceof THREE.Mesh && obj.geometry.type !== 'BufferGeometry') {
    obj.geometry = new THREE.BufferGeometry().copy(obj.geometry);
  }
});
model.root.updateMatrixWorld(true);
const eye = model.root.getObjectByName('eye');
const world = eye.getWorldPosition(new THREE.Vector3());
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
    await page.setViewport({ width: 800, height: 800 });
    await page.setContent('<html><body style="margin:0;background:#f5f3ec"></body></html>');
    await page.addScriptTag({ path: path.join(path.dirname(require.resolve('three')), 'three.js') });
    await page.evaluate(({ data, world }) => {
      const THREE = window.THREE;
      const renderer = new THREE.WebGLRenderer({ antialias: true });
      renderer.setSize(800, 800);
      renderer.setClearColor('#f5f3ec');
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      document.body.appendChild(renderer.domElement);
      const scene = new THREE.Scene();
      scene.add(new THREE.HemisphereLight(0xffeedd, 0x665544, 1.4));
      const key = new THREE.DirectionalLight(0xffe4b5, 3.1); key.position.set(-90, 160, 240); scene.add(key);
      const fill = new THREE.DirectionalLight(0xb7d4ff, 1.2); fill.position.set(220, -40, 120); scene.add(fill);
      const env = new THREE.Scene();
      {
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
      }
      const pmrem = new THREE.PMREMGenerator(renderer);
      scene.environment = pmrem.fromScene(env, 0.03).texture;
      const head = new THREE.ObjectLoader().parse(data); scene.add(head);
      const target = new THREE.Vector3(world.x, world.y, world.z);
      const camera = new THREE.PerspectiveCamera(24, 1, 0.05, 2000);
      window.__eyeView = (ax, ay, dist) => {
        camera.position.set(target.x + Math.sin(ax) * dist * Math.cos(ay), target.y + Math.sin(ay) * dist, target.z + Math.cos(ax) * dist * Math.cos(ay));
        camera.lookAt(target);
        renderer.render(scene, camera);
      };
    }, { data: serialized, world });
    for (const [name, ax, ay, dist] of [
      ['front', 0.52, 0.06, 0.95],
      ['three-quarter', 0.9, 0.14, 1.0],
      ['profile', 1.32, 0.1, 1.0],
    ]) {
      await page.evaluate((ax, ay, d) => window.__eyeView(ax, ay, d), ax, ay, dist);
      await page.screenshot({ path: path.join(output, `eye-study-${name}.png`) });
    }
    if (errors.length) throw new Error(errors.join('\n'));
    console.log(`PASS: eye close-ups rendered to ${output}`);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
