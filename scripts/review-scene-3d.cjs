/* 3D-scene feasibility probe: renders a 3D "path node" platform next to the dragon body,
 * at the production orthographic scale, so we can judge whether the whole overview
 * scene could be replaced by 3D geometry.
 * node scripts/review-scene-3d.cjs [outDir] */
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
const { dragonPalette } = require('../src/components/ProblemList/PathView/trail/dragonPalette.ts');

const width = 680;
const HEAD = { x: 340, y: 700, size: 300 };
const model = createWholeDragonModel({
  width,
  paths: ['M 330 90 C 470 210 190 340 330 470', 'M 330 470 C 500 600 210 700 340 760'],
  head: HEAD,
}, false, { terrain: true });

/** A "path node" rebuilt as real geometry: stone disc + progress ring + a floating label plane. */
function buildNode(label, progress, x, y, radius) {
  const group = new THREE.Group();
  group.role = 'node';
  group.position.set(x, -y, 12);
  group.userData.label = label;
  group.userData.progress = progress;
  group.userData.radius = radius;
  const p = dragonPalette(false);
  // 平台：一枚扁圆的玉/石基座，带一圈倒角
  const disc = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius * 1.06, radius * 0.34, 56, 3),
    new THREE.MeshPhysicalMaterial({ color: '#eef3e4', roughness: 0.62, metalness: 0.02, clearcoat: 0.18, clearcoatRoughness: 0.5, envMapIntensity: 0.35 }),
  );
  disc.rotation.x = Math.PI / 2;
  group.add(disc);
  // 进度环：贴在上表面的圆环，未完成段暗、已完成段亮
  const ringRadius = radius * 0.78;
  const segments = 48;
  for (let i = 0; i < segments; i++) {
    const from = i / segments, to = (i + 0.86) / segments;
    const done = to <= progress;
    const geo = new THREE.RingGeometry(ringRadius, ringRadius * 1.1, 3, 1, from * Math.PI * 2, (to - from) * Math.PI * 2);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      color: done ? new THREE.Color(p.highlight) : new THREE.Color('#c9cfc6'),
      transparent: true, opacity: done ? 0.98 : 0.55,
    }));
    mesh.position.z = radius * 0.175;
    group.add(mesh);
  }
  return group;
}
model.root.add(buildNode('哈希表', 0.666, 330, 300, 56));
model.root.add(buildNode('双指针', 1, 330, 560, 56));

model.root.updateMatrixWorld(true);
model.root.traverse(obj => {
  if (obj instanceof THREE.Mesh && obj.geometry.type !== 'BufferGeometry' && obj.geometry.type !== 'BufferGeometry') {
    obj.geometry = new THREE.BufferGeometry().copy(obj.geometry);
  }
});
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
    await page.setViewport({ width: 680, height: 820 });
    await page.setContent('<html><body style="margin:0;background:#f7f6f1"></body></html>');
    await page.addScriptTag({ path: path.join(path.dirname(require.resolve('three')), 'three.js') });
    await page.evaluate(data => {
      const THREE = window.THREE;
      const renderer = new THREE.WebGLRenderer({ antialias: true });
      renderer.setSize(680, 820);
      renderer.setClearColor('#f7f6f1');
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
      }
      const pmrem = new THREE.PMREMGenerator(renderer);
      scene.environment = pmrem.fromScene(env, 0.03).texture;
      const rootGroup = new THREE.ObjectLoader().parse(data);
      // 标签必须用 canvas 纹理 sprite —— 也就是说"文字"仍是 2D 贴图，
      // 不是真正的 3D 建模。这一步在页面里做（node 环境没有 document）。
      rootGroup.traverse(obj => {
        if (!obj.userData || !obj.userData.label) return;
        const radius = obj.userData.radius;
        const canvasEl = document.createElement('canvas');
        canvasEl.width = 256; canvasEl.height = 64;
        const ctx = canvasEl.getContext('2d');
        ctx.fillStyle = 'rgba(255,251,236,0.94)';
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(6, 8, 244, 48, 24); else ctx.rect(6, 8, 244, 48);
        ctx.fill();
        ctx.fillStyle = '#5a4a2a';
        ctx.font = '600 30px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(obj.userData.label, 128, 34);
        const texture = new THREE.CanvasTexture(canvasEl);
        texture.colorSpace = THREE.SRGBColorSpace;
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
        sprite.scale.set(radius * 4.4, radius * 1.1, 1);
        sprite.position.set(0, -radius * 1.62, 14);
        obj.add(sprite);
      });
      scene.add(rootGroup);
      const camera = new THREE.OrthographicCamera(0, 680, 0, -820, 0.1, 5000);
      camera.position.z = 2000;
      renderer.render(scene, camera);
      window.__sceneReady = true;
    }, serialized);
    await page.screenshot({ path: path.join(output, 'scene-3d-probe.png') });
    if (errors.length) throw new Error(errors.join('\n'));
    console.log(`PASS: 3D scene probe rendered to ${path.join(output, 'scene-3d-probe.png')}`);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
