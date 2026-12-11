/* Render the eye piece-by-piece to find stray geometry: node scripts/review-dragon-eye-parts.cjs */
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
const q = eye.getWorldQuaternion(new THREE.Quaternion());
const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
const right = new THREE.Vector3().crossVectors(up, forward).normalize();
// 列出 eye 子树里的可渲染对象
const parts = [];
eye.traverse(o => { if (o.isMesh) parts.push(o.name); });
const serialized = model.root.toJSON();
require.extensions['.ts'] = original;
(async () => {
  const output = process.env.DRAGON_OUTPUT || '/tmp/eye-parts';
  fs.mkdirSync(output, { recursive: true });
  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 800, height: 800 });
    await page.setContent('<html><body style="margin:0;background:#f5f3ec"></body></html>');
    await page.addScriptTag({ path: path.join(path.dirname(require.resolve('three')), 'three.js') });
    await page.evaluate(({ data, world, forward, up, right, parts }) => {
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
      const root = new THREE.ObjectLoader().parse(data);
      scene.add(root);
      const target = new THREE.Vector3(world.x, world.y, world.z);
      const F = new THREE.Vector3(forward.x, forward.y, forward.z).normalize();
      const U = new THREE.Vector3(up.x, up.y, up.z).normalize();
      const R = new THREE.Vector3(right.x, right.y, right.z).normalize();
      const camera = new THREE.PerspectiveCamera(24, 1, 0.05, 2000);
      camera.position.copy(target).addScaledVector(F, 1.0);
      camera.up.copy(U);
      camera.lookAt(target);
      window.__parts = parts;
      window.__setVisible = names => {
        root.traverse(o => {
          if (!o.isMesh || !o.name) return;
          o.visible = names === null || names.includes(o.name);
        });
        renderer.render(scene, camera);
      };
      window.__render = () => renderer.render(scene, camera);
      window.__render();
    }, { data: serialized, world, forward, up, right, parts });
    await page.screenshot({ path: path.join(output, 'parts-all.png') });
    // 逐组渲染：只留指定部件
    const groups = [
      ['globe', ['eye-globe']],
      ['iris', ['eye-globe', 'eye-iris', 'vertical-pupil']],
      ['lid', ['eye-globe', 'eyelid-patch']],
      ['lidonly', ['eyelid-patch']],
      ['skullonly', ['sculpted-skull']],
      ['full', ['eye-globe', 'eye-iris', 'vertical-pupil', 'corneal-shell', 'eyelid-patch', 'tear-film-upper', 'tear-film-lower', 'orbital-ring', 'tear-bone', 'upper-lash', 'lower-lash', 'eye-catchlight', 'eye-catchlight-soft', 'eye-catchlight-fill', 'tear-duct']],
    ];
    for (const [name, names] of groups) {
      await page.evaluate(names => window.__setVisible(names), names);
      await page.screenshot({ path: path.join(output, `parts-${name}.png`) });
    }
    console.log('PASS: eye parts rendered to', output);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
