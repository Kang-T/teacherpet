// 티처펫 — 마당 밖 풍경 (저사양 병합·인스턴싱 최적화판)
// 모든 정적 배경(울타리·나무·밭·언덕·앞마당)을 단일 메시/InstancedMesh로 묶어 드로우 콜을 최소화한다.
(function (g) {
  const S = {};

  function fade(THREE, hex, t, skyHex) {
    return new THREE.Color(hex).lerp(new THREE.Color(skyHex), t);
  }

  function buildTreeInstanced(THREE, spots) {
    const B = g.TP_BATCH;
    const parts = [];
    const m4 = new THREE.Matrix4();
    const trunkGeo = new THREE.CylinderGeometry(0.22, 0.30, 2.2, 7);
    parts.push({ geo: trunkGeo, color: 0xA9814F, matrix: new THREE.Matrix4().makeTranslation(0, 1.1, 0) });
    for (const [dy, r, dx, dz] of [[2.6, 1.55, 0, 0], [3.5, 1.15, 0.5, 0.25], [3.3, 1.05, -0.55, -0.3]]) {
      const sph = new THREE.SphereGeometry(r, 9, 6);
      parts.push({ geo: sph, color: 0x6FAF62, matrix: new THREE.Matrix4().makeTranslation(dx, dy, dz) });
    }
    const merged = B.mergeColored(THREE, parts, { roughness: 0.88 });
    for (const p of parts) p.geo.dispose();
    const inst = new THREE.InstancedMesh(merged.geometry, merged.material, spots.length);
    inst.castShadow = false; inst.receiveShadow = false;
    const meta = spots.map(([tx, tz, s]) => ({ tx, tz, s, sway: Math.random() * Math.PI * 2 }));
    const pos = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
    for (let i = 0; i < meta.length; i++) {
      const tr = meta[i];
      pos.set(tr.tx, 0, tr.tz); sc.setScalar(tr.s);
      m4.compose(pos, q, sc); inst.setMatrixAt(i, m4);
    }
    inst.instanceMatrix.needsUpdate = true;
    return { inst, meta };
  }

  function buildFenceMerged(THREE, YARD) {
    const B = g.TP_BATCH;
    const entries = [];
    const x0 = -YARD.w / 2, x1 = YARD.w / 2, z0 = -YARD.d, z1 = 0.6 + 1.4;
    const POST_H = 1.15, STEP = 2.2;
    const postGeo = new THREE.BoxGeometry(0.17, POST_H, 0.17);
    const pushBox = (geo, col, mx) => entries.push({ geo, color: col, matrix: mx });
    const sc = new THREE.Vector3(), q0 = new THREE.Quaternion(), pos = new THREE.Vector3();

    const addPost = (x, z, k) => {
      const f = k || 1;
      sc.set(1, f, 1); pos.set(x, POST_H * f / 2, z);
      pushBox(postGeo, 0xF2E7CE, new THREE.Matrix4().compose(pos, q0, sc));
    };
    for (let x = x0; x <= x1 + 0.01; x += STEP) addPost(x, z0, 1);
    for (let z = z0; z <= z1 + 0.01; z += STEP) { addPost(x0, z, 1); addPost(x1, z, 1); }
    for (let x = x0 + STEP; x <= x1 - STEP + 0.01; x += STEP) addPost(x, z1, 0.62);

    const railGeos = [];
    const addRail = (w, d, x, y, z) => {
      const rg = new THREE.BoxGeometry(w, 0.12, d);
      railGeos.push(rg);
      pushBox(rg, 0xEADCBE, new THREE.Matrix4().makeTranslation(x, y, z));
    };
    const sideLen = z1 - z0;
    for (const y of [0.45, 0.85]) {
      addRail(YARD.w + 0.2, 0.09, 0, y, z0);
      addRail(0.09, sideLen, x0, y, z0 + sideLen / 2);
      addRail(0.09, sideLen, x1, y, z0 + sideLen / 2);
    }
    addRail(YARD.w + 0.2, 0.09, 0, 0.42, z1);

    const mesh = B.mergeColored(THREE, entries, { roughness: 0.85 });
    postGeo.dispose();
    for (const rg of railGeos) rg.dispose();
    const fence = new THREE.Group();
    fence.add(mesh);
    return { fence, z1 };
  }

  function buildFieldsAndHills(THREE) {
    const B = g.TP_BATCH;
    const fEntries = [], fGeos = [];
    const rotX = new THREE.Matrix4().makeRotationX(-Math.PI / 2);
    for (const [fx, fz, w, d, hue, dark] of [
      [-38, -50, 28, 15, 0xA8BE72, 0x93AC63], [38, -54, 32, 15, 0x9DB878, 0x8AA668],
      [0, -62, 36, 13, 0xAEC07C, 0x99AE6C],
    ]) {
      const bg = new THREE.PlaneGeometry(w, d); fGeos.push(bg);
      fEntries.push({ geo: bg, color: fade(THREE, hue, 0.04, 0xBFE0FA), matrix: new THREE.Matrix4().makeTranslation(fx, 0.02, fz).multiply(rotX) });
      const rows = Math.floor(d / 2.8);
      const rg = new THREE.PlaneGeometry(w * 0.9, 1.1); fGeos.push(rg);
      const rCol = fade(THREE, dark, 0.04, 0xBFE0FA);
      for (let i = 0; i < rows; i++) {
        fEntries.push({ geo: rg, color: rCol, matrix: new THREE.Matrix4().makeTranslation(fx, 0.035, fz - d / 2 + 1.5 + i * 2.8).multiply(rotX) });
      }
    }
    const fields = new THREE.Group();
    fields.add(B.mergeColored(THREE, fEntries, { roughness: 0.9 }));
    for (const fg of fGeos) fg.dispose();

    const hEntries = [];
    const domeGeo = new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    for (const [hx, hz, w, h, t] of [
      [-58, -78, 96, 10, 0.1], [26, -84, 120, 13, 0.13], [96, -76, 88, 9, 0.08],
      [-14, -94, 160, 16, 0.18], [-124, -88, 110, 11, 0.15], [130, -92, 116, 13, 0.16],
    ]) {
      const mx = new THREE.Matrix4().compose(new THREE.Vector3(hx, -0.5, hz), new THREE.Quaternion(), new THREE.Vector3(w / 2, h, w / 3.2));
      hEntries.push({ geo: domeGeo, color: fade(THREE, 0x7FA86A, t, 0xBFE0FA), matrix: mx });
    }
    const hills = new THREE.Group();
    hills.add(B.mergeColored(THREE, hEntries, { roughness: 0.95 }));
    domeGeo.dispose();
    return { fields, hills };
  }

  function buildFrontMerged(THREE, z1) {
    const B = g.TP_BATCH;
    const entries = [];
    const pathShape = new THREE.Shape();
    pathShape.moveTo(-1.5, 0); pathShape.lineTo(1.5, 0); pathShape.lineTo(2.6, 26); pathShape.lineTo(-2.6, 26); pathShape.closePath();
    const pathGeo = new THREE.ShapeGeometry(pathShape);
    const pathM = new THREE.Matrix4().makeTranslation(0, 0.014, z1 + 0.2)
      .multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2))
      .multiply(new THREE.Matrix4().makeRotationZ(Math.PI));
    entries.push({ geo: pathGeo, color: 0xC3B393, matrix: pathM });

    const blobGeo = new THREE.SphereGeometry(1, 8, 6);
    for (const [bx, bz, bs] of [
      [-13, 7, 1.25], [-9.5, 15, 1.0], [12.5, 6, 1.15], [9, 14, 1.35],
      [-17, 19, 1.5], [16, 21, 1.4], [-21, 4, 1.1], [20, 3, 1.2],
    ]) {
      for (const [dx, dy, dz, r] of [[0, 0, 0, 1.0], [0.85, -0.15, 0.2, 0.7], [-0.8, -0.2, -0.25, 0.65]]) {
        const mx = new THREE.Matrix4().compose(
          new THREE.Vector3(bx + dx * bs, dy * bs + 0.75 * bs, bz + dz * bs),
          new THREE.Quaternion(),
          new THREE.Vector3(r * bs, r * bs, r * bs)
        );
        entries.push({ geo: blobGeo, color: 0x66A45C, matrix: mx });
      }
    }
    const flGeo = new THREE.SphereGeometry(0.16, 6, 4);
    for (let i = 0; i < 14; i++) {
      const side = i % 2 ? 1 : -1;
      const fz = 3 + Math.random() * 20;
      const fxp = side * (3.2 + fz * 0.13 + Math.random() * 2.2);
      const mx = new THREE.Matrix4().compose(new THREE.Vector3(fxp, 0.16, fz), new THREE.Quaternion(), new THREE.Vector3(1, 0.7, 1));
      entries.push({ geo: flGeo, color: i % 3 ? 0xFFE07A : 0xF6A8C0, matrix: mx });
    }
    const front = new THREE.Group();
    front.add(B.mergeColored(THREE, entries, { roughness: 0.88 }));
    pathGeo.dispose(); blobGeo.dispose(); flGeo.dispose();
    return front;
  }

  function build(THREE, scene, YARD) {
    const hard = (color, extra) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.85, metalness: 0 }, extra || {}));
    const root = new THREE.Group(); scene.add(root);
    const m4 = new THREE.Matrix4();

    // 바닥
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400, 1, 1), hard(0x8FCB6B));
    ground.rotation.x = -Math.PI / 2; ground.position.z = -YARD.d / 2;
    root.add(ground);
    const patchMat = hard(0x9AD478);
    const patch = new THREE.Mesh(new THREE.PlaneGeometry(YARD.w + 2, YARD.d + 2), patchMat);
    patch.rotation.x = -Math.PI / 2; patch.position.set(0, 0.014, -YARD.d / 2 + 0.3);
    root.add(patch);
    const patchEdge = new THREE.Mesh(new THREE.PlaneGeometry(YARD.w + 7, YARD.d + 7), hard(0x8FCB6B));
    patchEdge.rotation.x = -Math.PI / 2; patchEdge.position.set(0, 0.008, -YARD.d / 2 + 0.3);
    root.add(patchEdge);

    // 풀포기 (InstancedMesh 1회)
    const tufts = new THREE.Group(); root.add(tufts);
    const tuftMat = hard(0x7CC05C);
    const tuftGeo = new THREE.ConeGeometry(0.075, 0.58, 4);
    const TUFT_SPOTS = [];
    for (let i = 0; i < 44; i++) {
      const x = -YARD.w / 2 + 1.4 + Math.random() * (YARD.w - 2.8);
      const z = -YARD.d + 1.2 + Math.random() * (YARD.d - 2.0);
      const midness = 1 - Math.min(1, Math.hypot(x / (YARD.w / 2), (z + YARD.d / 2) / (YARD.d / 2)));
      if (Math.random() < midness * 0.7) continue;
      TUFT_SPOTS.push([x, z]);
    }
    const tuftMesh = new THREE.InstancedMesh(tuftGeo, tuftMat, TUFT_SPOTS.length * 3);
    {
      const q = new THREE.Quaternion(), p3 = new THREE.Vector3(), sc3 = new THREE.Vector3();
      const axis = new THREE.Vector3(0, 0, 1);
      let n = 0;
      for (const [x, z] of TUFT_SPOTS) {
        for (let k = 0; k < 3; k++) {
          const a = (k - 1) * 0.5 + (Math.random() - 0.5) * 0.3;
          const h = 0.7 + Math.random() * 0.7;
          q.setFromAxisAngle(axis, a); p3.set(x + (k - 1) * 0.12, 0.2 * h, z + (Math.random() - 0.5) * 0.18); sc3.set(1, h, 1);
          m4.compose(p3, q, sc3); tuftMesh.setMatrixAt(n++, m4);
        }
      }
      tuftMesh.count = n; tuftMesh.instanceMatrix.needsUpdate = true;
    }
    tufts.add(tuftMesh);

    // 꽃 (꽃밭·클로버밭 — 검사에서 flowers.children[0].count 확인)
    const flowers = new THREE.Group(); root.add(flowers); flowers.visible = false;
    const FLOWER_MAX = 340;
    const petalMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.24, 0.24, 0.04, 5), new THREE.MeshStandardMaterial({ roughness: 0.8 }), FLOWER_MAX);
    const coreMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.09, 6, 4), hard(0xF5C542), FLOWER_MAX);
    const stemMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.018, 0.022, 1, 5), hard(0x5E9E45), FLOWER_MAX);
    flowers.add(petalMesh, coreMesh, stemMesh);
    {
      const q = new THREE.Quaternion(), p3 = new THREE.Vector3(), sc3 = new THREE.Vector3();
      for (let i = 0; i < FLOWER_MAX; i++) {
        const edge = i % 3 !== 0;
        let x, z;
        for (let tries = 0; tries < 8; tries++) {
          x = -YARD.w / 2 + 1.0 + Math.random() * (YARD.w - 2.0);
          z = -YARD.d + 1.0 + Math.random() * (YARD.d - 1.6);
          const mid = 1 - Math.min(1, Math.hypot(x / (YARD.w / 2), (z + YARD.d / 2) / (YARD.d / 2)));
          if (!edge || mid < 0.65) break;
        }
        const h = 0.28 + Math.random() * 0.22, s = 0.85 + Math.random() * 0.65;
        p3.set(x, h, z); sc3.set(s, 1, s); m4.compose(p3, q, sc3); petalMesh.setMatrixAt(i, m4);
        p3.set(x, h + 0.025, z); sc3.set(1, 0.6, 1); m4.compose(p3, q, sc3); coreMesh.setMatrixAt(i, m4);
        p3.set(x, h / 2, z); sc3.set(1, h, 1); m4.compose(p3, q, sc3); stemMesh.setMatrixAt(i, m4);
      }
    }
    const bloomCol = new THREE.Color();
    function setBloom(bloom) {
      flowers.visible = !!bloom;
      if (!bloom) return;
      const n = Math.round(FLOWER_MAX * Math.max(0, Math.min(1, bloom.n ?? 1)));
      for (let i = 0; i < FLOWER_MAX; i++) petalMesh.setColorAt(i, bloomCol.set(bloom.colors[i % bloom.colors.length]));
      for (const m of [petalMesh, coreMesh, stemMesh]) { m.count = n; m.instanceMatrix.needsUpdate = true; }
      petalMesh.instanceColor.needsUpdate = true;
    }

    // 울타리 (병합 1회)
    const { fence, z1 } = buildFenceMerged(THREE, YARD);
    root.add(fence);

    // 나무 (InstancedMesh 1회)
    const TREE_SPOTS = [
      [-24, -12, 1.0], [-20, -26, 1.25], [-31, -34, 1.5], [24, -10, 1.1], [21, -24, 1.3],
      [32, -33, 1.45], [-13, -41, 1.2], [9, -43, 1.35], [-35, -20, 1.15], [36, -19, 1.1],
      [-44, -30, 1.3], [45, -28, 1.25],
      [-30, -56, 1.5], [33, -58, 1.55], [-52, -52, 1.4], [54, -50, 1.45], [-2, -66, 1.5],
    ];
    const treesPack = buildTreeInstanced(THREE, TREE_SPOTS);
    const trees = new THREE.Group(); trees.add(treesPack.inst); root.add(trees);

    // 밭 · 언덕 · 앞마당 (각 병합 1회)
    const { fields, hills } = buildFieldsAndHills(THREE);
    root.add(fields, hills);
    const front = buildFrontMerged(THREE, z1);
    root.add(front);

    scene.fog = new THREE.Fog(0xBFE0FA, 70, 330);

    function setGround(near, mid, tuft, bloom) {
      setBloom(bloom || null);
      patchMat.color.set(near);
      patchEdge.material.color.set(mid);
      tufts.visible = tuft !== null && !lowDetail;
      if (tuft !== null) tuftMat.color.set(tuft);
    }
    let haze = 0.12, camD = 120, lowDetail = false;
    function applyFog() {
      scene.fog.near = camD * (1.45 - haze * 0.7);
      scene.fog.far = camD * (1.85 - haze * 0.35);
    }
    function setSkyTone(hex, h) {
      scene.fog.color.set(hex);
      if (typeof h === 'number') haze = Math.max(0, Math.min(1, h));
      applyFog();
    }
    function setCamDist(D) { camD = D; applyFog(); }
    function setLowDetail(on) {
      lowDetail = !!on;
      front.visible = !lowDetail;
      tufts.visible = !lowDetail;
    }
    let windy = 0, t = 0;
    const setWind = (v) => { windy = v; };
    const swayAxis = new THREE.Vector3(0, 0, 1);
    const swayQ = new THREE.Quaternion(), swayP = new THREE.Vector3(), swayS = new THREE.Vector3();
    function tick(dt) {
      t += dt;
      if (lowDetail || windy < 0.02) return;
      const amp = 0.012 + windy * 0.05;
      const meta = treesPack.meta;
      for (let i = 0; i < meta.length; i++) {
        const tr = meta[i];
        swayQ.setFromAxisAngle(swayAxis, Math.sin(t * (0.6 + windy * 1.8) + tr.sway) * amp);
        swayP.set(tr.tx, 0, tr.tz); swayS.setScalar(tr.s);
        m4.compose(swayP, swayQ, swayS);
        treesPack.inst.setMatrixAt(i, m4);
      }
      treesPack.inst.instanceMatrix.needsUpdate = true;
    }

    return { root, parts: { ground, patch, fence, trees, fields, hills, front, flowers, tufts }, setGround, setSkyTone, setCamDist, setWind, setLowDetail, tick };
  }

  S.build = build;
  g.TP_SCENERY = S;
})(typeof window !== 'undefined' ? window : module.exports);
