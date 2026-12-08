/* Independent turntable of one leg at production scale, in a body-sized frame. */
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const puppeteer = require('puppeteer');
const original = require.extensions['.ts'];
require.extensions['.ts'] = (module, filename) => {
  const source = fs.readFileSync(filename, 'utf8');
  module._compile(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2018, esModuleInterop: true } }).outputText, filename);
};
const { createDragonLimb } = require('../src/components/ProblemList/PathView/trail/dragonClawModel.ts');
const THREE = require('three');
const limb = createDragonLimb(false);
limb.scale.setScalar(1.12);
limb.traverse(obj => { if (obj instanceof THREE.Mesh && obj.geometry.type !== 'BufferGeometry') obj.geometry = new THREE.BufferGeometry().copy(obj.geometry); });
limb.updateMatrixWorld(true);
const serialized = limb.toJSON();
require.extensions['.ts'] = original;
(async () => {
  const output = process.env.DRAGON_OUTPUT || 'artifacts/dragon-head';
  fs.mkdirSync(output, { recursive: true });
  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 760, height: 760 });
    await page.setContent('<html><body style="margin:0;background:#f5f3ec"></body></html>');
    await page.addScriptTag({ path: path.join(path.dirname(require.resolve('three')), 'three.js') });
    await page.evaluate(data => {
      const THREE = window.THREE;
      const renderer = new THREE.WebGLRenderer({ antialias: true });
      renderer.setSize(760, 760);
      renderer.setClearColor('#f5f3ec');
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      document.body.appendChild(renderer.domElement);
      const scene = new THREE.Scene();
      scene.add(new THREE.HemisphereLight(0xffeedd, 0x665544, 1.4));
      const key = new THREE.DirectionalLight(0xffe4b5, 3.1); key.position.set(-90, 160, 240); scene.add(key);
      const fill = new THREE.DirectionalLight(0xb7d4ff, 1.2); fill.position.set(220, -40, 120); scene.add(fill);
      // A body-scale cylinder passing through the shoulder, like the real route path.
      const body = new THREE.Mesh(new THREE.CylinderGeometry(13, 14, 260, 24, 1, true), new THREE.MeshStandardMaterial({ color: '#c58a33', roughness: 0.5 }));
      body.position.set(-10, 40, -18); body.rotation.z = 0.22; scene.add(body);
      const limb = new THREE.ObjectLoader().parse(data); scene.add(limb);
      const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 1000);
      window.__legView = (ax, ay, dist) => {
        camera.position.set(Math.sin(ax) * dist * Math.cos(ay), -20 + Math.sin(ay) * dist, Math.cos(ax) * dist * Math.cos(ay));
        camera.lookAt(28, -22, 4);
        renderer.render(scene, camera);
      };
    }, serialized);
    for (const [name, ax, ay, dist] of [
      ['dorsal', -0.5, 0.55, 190],
      ['side', -1.25, 0.1, 190],
      ['front', -0.35, -0.15, 175],
      ['pad', 0.5, -0.5, 190],
    ]) {
      await page.evaluate((ax, ay, d) => window.__legView(ax, ay, d), ax, ay, dist);
      await page.screenshot({ path: path.join(output, `leg-study-${name}.png`) });
    }
    console.log(`PASS: leg turntable rendered to ${output}`);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
