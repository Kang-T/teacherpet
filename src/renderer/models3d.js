// 티처펫 — CSP(connect-src 'none') 무손상 GLB 인메모리 로더.
// build-web.js 가 src/renderer/models/*.glb 를 Base64(window.__TP_MODELS)로 구워 넣으면
// fetch/XHR 없이 GLTFLoader.parse() 로 메모리에서 바로 파싱해 캐시한다.
(function (global) {
  const THREE = global.THREE;
  const cache = new Map();     // modelName -> Map(partName -> { geo, mat })
  const failed = [];
  const listeners = [];
  let ready = false;
  let started = false;

  const DOUBLE_SIDED = new Set([
    'egg_bottom', 'egg_top', 'egg_pip',
    'chick_lid_top_L', 'chick_lid_top_R', 'chick_lid_bot_L', 'chick_lid_bot_R',
  ]);

  function b64ToArrayBuffer(b64) {
    const bin = global.atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }

  function toStandardMat(srcMat, partName, hasVcol) {
    const color = srcMat && srcMat.color ? srcMat.color.clone() : new THREE.Color(0xFFFFFF);
    if (hasVcol) color.setHex(0xFFFFFF);
    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness: srcMat && typeof srcMat.roughness === 'number' ? srcMat.roughness : 0.78,
      metalness: 0,
      vertexColors: !!hasVcol,
      side: DOUBLE_SIDED.has(partName) ? THREE.DoubleSide : THREE.FrontSide,
    });
    mat.userData.base = mat.color.clone();
    return mat;
  }

  function collectParts(root) {
    const parts = new Map();
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (!o.isMesh || !o.geometry) return;
      const name = o.name || (o.parent && o.parent.name) || '';
      if (!name) return;
      const geo = o.geometry;
      geo.userData.shared = true;
      const srcMat = Array.isArray(o.material) ? o.material[0] : o.material;
      const mat = toStandardMat(srcMat, name, !!geo.attributes.color);
      parts.set(name, { geo, mat });
    });
    return parts;
  }

  function parseOne(loader, key, b64) {
    return new Promise((resolve) => {
      try {
        const buf = b64ToArrayBuffer(b64);
        loader.parse(
          buf,
          '',
          (gltf) => {
            cache.set(key, collectParts(gltf.scene));
            resolve(true);
          },
          (err) => {
            failed.push(`${key}: ${err && err.message ? err.message : String(err)}`);
            resolve(false);
          }
        );
      } catch (err) {
        failed.push(`${key}: ${err && err.message ? err.message : String(err)}`);
        resolve(false);
      }
    });
  }

  function finish() {
    ready = true;
    while (listeners.length) {
      const fn = listeners.shift();
      try { fn(api); } catch (err) { console.error('[TP_MODELS] listener error:', err); }
    }
  }

  function init() {
    if (started) return;
    started = true;
    const raw = global.__TP_MODELS;
    if (!raw || !THREE || !THREE.GLTFLoader) {
      finish();
      return;
    }
    const keys = Object.keys(raw);
    if (!keys.length) {
      finish();
      return;
    }
    const loader = new THREE.GLTFLoader();
    Promise.all(keys.map((k) => parseOne(loader, k, raw[k]))).then(finish);
  }

  function has(modelName) {
    return cache.has(modelName);
  }

  function getPart(modelName, partName, opts) {
    const parts = cache.get(modelName);
    if (!parts) return null;
    const entry = parts.get(partName);
    if (!entry) return null;
    const mat = entry.mat.clone();
    mat.userData.base = entry.mat.userData.base.clone();
    if (opts) { Object.assign(mat, opts); if (opts.map) mat.needsUpdate = true; }
    const mesh = new THREE.Mesh(entry.geo, mat);
    mesh.name = partName;
    return mesh;
  }

  function onReady(fn) {
    if (ready) fn(api);
    else listeners.push(fn);
  }

  function status() {
    return { ready, loaded: Array.from(cache.keys()), failed: failed.slice() };
  }

  const api = { has, getPart, onReady, status, init };
  global.TP_MODELS = api;
  init();
})(typeof window !== 'undefined' ? window : globalThis);
