/* Fast skull-form turntable: renders ONLY the SDF skull, no scales/details. */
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
const { dragonSkullField } = require('../src/components/ProblemList/PathView/trail/chineseDragonModel.ts');
const { sculptSurface } = require('../src/components/ProblemList/PathView/trail/dragonSculpt.ts');
require.extensions['.ts'] = original;
const res = Number(process.env.RES || 96);
const geometry = sculptSurface(dragonSkullField, new THREE.Vector3(-1.2, -0.5, -1.1), new THREE.Vector3(1.2, 1.8, 2.16), res);
const serialized = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: '#e8d9c0' })).toJSON();
console.log('tris', geometry.index.count / 3);
(async () => {
  const output = process.env.DRAGON_OUTPUT || 'artifacts/dragon-head';
  fs.mkdirSync(output, { recursive: true });
  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 700, height: 700 });
    await page.setContent('<html><body style="margin:0;background:#f5f3ec"></body></html>');
    await page.addScriptTag({ path: path.join(path.dirname(require.resolve('three')), 'three.js') });
    await page.evaluate(data => {
      const THREE = window.THREE;
      const renderer = new THREE.WebGLRenderer({ antialias: true });
      renderer.setSize(700, 700);
      renderer.setClearColor('#f5f3ec');
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      document.body.appendChild(renderer.domElement);
      const scene = new THREE.Scene();
      scene.add(new THREE.HemisphereLight(0xffeedd, 0x665544, 1.4));
      const key = new THREE.DirectionalLight(0xffe4b5, 3.1); key.position.set(-90, 160, 240); scene.add(key);
      const fill = new THREE.DirectionalLight(0xb7d4ff, 1.2); fill.position.set(220, -40, 120); scene.add(fill);
      const head = new THREE.ObjectLoader().parse(data); scene.add(head);
      const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 2000);
      const target = new THREE.Vector3(0, 0.78, 0.5);
      window.__headView = (ax, ay, dist = 6.6) => {
        camera.position.set(target.x + Math.sin(ax) * dist * Math.cos(ay), target.y + Math.sin(ay) * dist, target.z + Math.cos(ax) * dist * Math.cos(ay));
        camera.lookAt(target);
        renderer.render(scene, camera);
      };
    }, serialized);
    for (const [name, ax, ay, dist] of [
      ['front', 0, 0.02, 6.0], ['three-quarter', 0.7, 0.10, 6.2],
      ['side', 1.50, 0.05, 6.2], ['top', 0, 0.80, 6.2], ['low', 0.25, -0.48, 6.2],
    ]) {
      await page.evaluate((ax, ay, dist) => window.__headView(ax, ay, dist), ax, ay, dist);
      await page.screenshot({ path: path.join(output, `form-${name}.png`) });
    }
    console.log(`PASS: skull form turntable → ${output}/form-*.png`);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
