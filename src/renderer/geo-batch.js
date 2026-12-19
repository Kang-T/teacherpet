// 정적 소품·배경 메시들을 버텍스 컬러 단일 메시로 병합해 드로우 콜을 크게 줄인다.
(function (global) {
  function mergeColored(THREE, entries, matOpts) {
    const posChunks = [];
    const normChunks = [];
    const colChunks = [];
    let totalVerts = 0;

    for (const item of entries) {
      const src = item.geo;
      const g = src.index ? src.toNonIndexed() : src.clone();
      if (item.matrix) g.applyMatrix4(item.matrix);
      if (!g.attributes.normal) g.computeVertexNormals();
      const pos = g.attributes.position;
      const norm = g.attributes.normal;
      const n = pos.count;
      const c = item.color instanceof THREE.Color ? item.color : new THREE.Color(item.color);
      const col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        col[i * 3] = c.r;
        col[i * 3 + 1] = c.g;
        col[i * 3 + 2] = c.b;
      }
      posChunks.push(new Float32Array(pos.array));
      normChunks.push(new Float32Array(norm.array));
      colChunks.push(col);
      totalVerts += n;
      g.dispose();
    }

    const merged = new THREE.BufferGeometry();
    const allPos = new Float32Array(totalVerts * 3);
    const allNorm = new Float32Array(totalVerts * 3);
    const allCol = new Float32Array(totalVerts * 3);
    let offset = 0;
    for (let i = 0; i < posChunks.length; i++) {
      allPos.set(posChunks[i], offset);
      allNorm.set(normChunks[i], offset);
      allCol.set(colChunks[i], offset);
      offset += posChunks[i].length;
    }
    merged.setAttribute('position', new THREE.BufferAttribute(allPos, 3));
    merged.setAttribute('normal', new THREE.BufferAttribute(allNorm, 3));
    merged.setAttribute('color', new THREE.BufferAttribute(allCol, 3));

    const mat = new THREE.MeshStandardMaterial(Object.assign({
      vertexColors: true,
      roughness: 0.82,
      metalness: 0,
    }, matOpts || {}));
    return new THREE.Mesh(merged, mat);
  }

  function collapseGroup(THREE, root, keepFn, matOpts) {
    root.updateMatrixWorld(true);
    const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
    const entries = [];
    const removeList = [];
    const keepSet = new Set();

    root.traverse((o) => {
      if (!o.isMesh) return;
      if (keepFn && keepFn(o)) { keepSet.add(o); return; }
      const mat = Array.isArray(o.material) ? o.material[0] : o.material;
      const hasEmissive = mat && mat.emissive && (mat.emissive.r > 0.01 || mat.emissive.g > 0.01 || mat.emissive.b > 0.01) && mat.emissiveIntensity > 0.05;
      if (!mat || mat.transparent || hasEmissive) return;
      const rel = new THREE.Matrix4().multiplyMatrices(invRoot, o.matrixWorld);
      entries.push({ geo: o.geometry, color: mat.color ? mat.color.clone() : new THREE.Color(0xFFFFFF), matrix: rel });
      removeList.push(o);
    });

    if (entries.length < 2) return root;
    const merged = mergeColored(THREE, entries, matOpts);
    merged.castShadow = false;
    merged.receiveShadow = false;
    const usedGeos = new Set();
    const usedMats = new Set();
    for (const m of removeList) {
      if (m.parent) m.parent.remove(m);
      if (m.geometry && !(m.geometry.userData && m.geometry.userData.shared)) usedGeos.add(m.geometry);
      if (m.material && !Array.isArray(m.material) && !(m.material.userData && m.material.userData.shared)) usedMats.add(m.material);
    }
    for (const g of usedGeos) g.dispose();
    for (const mt of usedMats) mt.dispose();
    root.add(merged);
    return root;
  }

  global.TP_BATCH = { mergeColored, collapseGroup };
})(typeof window !== 'undefined' ? window : globalThis);
