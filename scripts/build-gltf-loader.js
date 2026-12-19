// three r170 GLTFLoader.js(ESM)를 전역 window.THREE.GLTFLoader IIFE 번들로 변환한다.
// CSP(script-src 'self') 환경에서 번들러 없이 Three.js 전역 객체 위에 붙이기 위함이다.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'node_modules', 'three', 'examples', 'jsm', 'loaders', 'GLTFLoader.js');
const BGU = path.join(ROOT, 'node_modules', 'three', 'examples', 'jsm', 'utils', 'BufferGeometryUtils.js');
const OUT = path.join(ROOT, 'src', 'renderer', 'vendor', 'gltf-loader.global.js');

const gltf = fs.readFileSync(SRC, 'utf8');
const importMatch = gltf.match(/import\s*\{([\s\S]*?)\}\s*from\s*['"]three['"];/);
if (!importMatch) throw new Error('GLTFLoader.js에서 three import 블록을 찾지 못했습니다.');

const names = importMatch[1]
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
for (const extra of ['TrianglesDrawMode', 'TriangleFanDrawMode', 'TriangleStripDrawMode']) {
  if (!names.includes(extra)) names.push(extra);
}

const bgu = fs.readFileSync(BGU, 'utf8');
const fnStart = bgu.indexOf('function toTrianglesDrawMode');
const fnEnd = bgu.indexOf('\n}\n', fnStart);
if (fnStart < 0 || fnEnd < 0) throw new Error('BufferGeometryUtils.js에서 toTrianglesDrawMode를 찾지 못했습니다.');
const toTriCode = bgu.slice(fnStart, fnEnd + 3);

const body = gltf
  .replace(/import\s*\{[\s\S]*?\}\s*from\s*['"]three['"];\s*/, '')
  .replace(/import\s*\{\s*toTrianglesDrawMode\s*\}\s*from\s*['"]\.\.\/utils\/BufferGeometryUtils\.js['"];\s*/, '')
  .replace(/export\s*\{\s*GLTFLoader\s*\};\s*$/, '');

const out = `/* Auto-generated from three/examples/jsm/loaders/GLTFLoader.js (r170). */\n`
  + `(function (global) {\n`
  + `  const THREE = global.THREE;\n`
  + `  if (!THREE) throw new Error('THREE must be loaded before gltf-loader.global.js');\n`
  + `  const {\n    ${names.join(',\n    ')}\n  } = THREE;\n\n`
  + `${toTriCode}\n`
  + `${body}\n`
  + `  THREE.GLTFLoader = GLTFLoader;\n`
  + `})(typeof window !== 'undefined' ? window : globalThis);\n`;

new Function(out);
fs.writeFileSync(OUT, out, 'utf8');
const kb = (fs.statSync(OUT).size / 1024).toFixed(1);
console.log(`gltf-loader.global.js 생성 완료 — ${kb} KB (imports: ${names.length})`);
