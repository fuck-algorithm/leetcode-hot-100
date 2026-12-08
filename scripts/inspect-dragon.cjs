/* Inspect object names/counts of the head model: node scripts/inspect-dragon.cjs */
const fs = require('node:fs');
const ts = require('typescript');
const original = require.extensions['.ts'];
require.extensions['.ts'] = (module, filename) => {
  const source = fs.readFileSync(filename, 'utf8');
  module._compile(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2018, esModuleInterop: true } }).outputText, filename);
};
const THREE = require('three');
const { createChineseDragonModel } = require('../src/components/ProblemList/PathView/trail/chineseDragonModel.ts');
const { createWholeDragonModel } = require('../src/components/ProblemList/PathView/trail/wholeDragonModel.ts');
require.extensions['.ts'] = original;

const head = createChineseDragonModel(false);
const names = new Map();
head.root.traverse(o => {
  const key = o.name || '(unnamed)';
  names.set(key, (names.get(key) || 0) + 1);
});
console.log('--- head ---');
[...names.entries()].sort((a, b) => b[1] - a[1]).slice(0, 45).forEach(([k, v]) => console.log(v, k));

const whole = createWholeDragonModel({
  width: 680,
  paths: ['M 330 120 C 470 260 190 420 330 560', 'M 330 560 C 500 720 210 860 350 1020', 'M 350 1020 C 460 1120 250 1180 330 1260'],
  head: { x: 340, y: 1360, size: 420 },
}, false);
const wnames = new Map();
whole.root.traverse(o => {
  const key = o.name || '(unnamed)';
  wnames.set(key, (wnames.get(key) || 0) + 1);
});
console.log('--- whole ---');
[...wnames.entries()].sort((a, b) => b[1] - a[1]).slice(0, 45).forEach(([k, v]) => console.log(v, k));
