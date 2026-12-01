/* Independent real-model turntable: node scripts/review-dragon-claw.cjs */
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
const limb = createDragonLimb(false);
// TubeGeometry.toJSON stores its constructor parameters, not the edited taper.
// Serialize the actual vertex buffers so this review matches production exactly.
const THREE = require('three');
limb.traverse(obj => {
  if (obj instanceof THREE.Mesh && obj.geometry.type !== 'BufferGeometry') {
    obj.geometry = new THREE.BufferGeometry().copy(obj.geometry);
  }
});
limb.updateMatrixWorld(true);
const serialized = limb.toJSON();
require.extensions['.ts'] = original;
(async () => {
  const output = process.env.DRAGON_OUTPUT || 'artifacts/dragon-head';
  fs.mkdirSync(output, { recursive: true });
  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.setViewport({ width: 760, height: 760 });
    await page.setContent('<html><body style="margin:0;background:#f5f3ec"></body></html>');
    await page.addScriptTag({ path: path.join(path.dirname(require.resolve('three')), 'three.js') });
    await page.evaluate(data => {
      const THREE = window.THREE;
      const renderer = new THREE.WebGLRenderer({ antialias: true });
      renderer.setSize(760, 760);
      renderer.setClearColor('#f5f3ec');
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.1;
      document.body.appendChild(renderer.domElement);
      const scene = new THREE.Scene();
      scene.add(new THREE.HemisphereLight(0xffeedd, 0x665544, 1.4));
      const key = new THREE.DirectionalLight(0xffe4b5, 3.1); key.position.set(-50, 100, 180); scene.add(key);
      const fill = new THREE.DirectionalLight(0xb7d4ff, 1.2); fill.position.set(150, -30, 50); scene.add(fill);
      const limb = new THREE.ObjectLoader().parse(data); scene.add(limb);
      const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 1000);
      window.__clawView = (angle) => {
        camera.position.set(40 + Math.sin(angle) * 245, -16 + Math.sin(angle * 0.4) * 25, Math.cos(angle) * 245);
        camera.lookAt(39, -21, 0);
        renderer.render(scene, camera);
      };
    }, serialized);
    for (const [name, angle] of [['dorsal', 0.18], ['side', 1.15], ['pads', 2.5]]) {
      await page.evaluate(angle => window.__clawView(angle), angle);
      await page.screenshot({ path: path.join(output, `claw-study-${name}.png`) });
    }
    if (errors.length) throw new Error(errors.join('\n'));
    console.log(`PASS: independent sculpted claw dorsal/side/pad views rendered to ${output}`);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
