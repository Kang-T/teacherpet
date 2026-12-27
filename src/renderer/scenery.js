// 티처펫 v2.5 — 512px 손그림 수채 지면 + 디오라마 받침 + 다층 둥근 나무 + 구역별 울타리.
// 기존 scenery.parts 계약 및 setGround('grass'|'dirt'|'flowers'|'clover') 호환 유지.
(function (g) {
  const SKY_DEFAULT = 0xBFE0FA;
  function fade(THREE, hex, t, skyHex) {
    return new THREE.Color(hex).lerp(new THREE.Color(skyHex === undefined ? SKY_DEFAULT : skyHex), t).getHex();
  }

  // 다층 둥근 수채화 나무 (InstancedMesh 2회 + 부드러운 바닥 그림자 포함)
  function buildTreeInstanced(THREE, spots) {
    const B = g.TP_BATCH;
    const tmpGeos = [];
    const entries = [];
    const trunkGeo = new THREE.CylinderGeometry(0.42, 0.68, 2.5, 9); tmpGeos.push(trunkGeo);
    entries.push({ geo: trunkGeo, color: 0x996942, matrix: new THREE.Matrix4().makeTranslation(0, 1.25, 0) });

    // 7-puff 유기적 수관 (윗쪽은 밝은 연두, 아래쪽은 깊은 초록 음영!)
    const puffGeo = new THREE.SphereGeometry(1, 10, 8); tmpGeos.push(puffGeo);
    const puffs = [
      [0.0, 3.65, 0.0, 1.55, 1.32, 1.55, 0x62A84D],
      [-1.08, 3.10, 0.42, 1.08, 0.94, 1.05, 0x529642],
      [1.06, 3.08, -0.32, 1.10, 0.96, 1.08, 0x599F47],
      [-0.42, 3.02, -0.98, 1.02, 0.88, 1.00, 0x4E8E3F],
      [0.45, 3.02, 0.96, 1.05, 0.90, 1.02, 0x69AF52],
      [0.10, 4.52, 0.08, 1.12, 0.94, 1.10, 0x7BC25C],
      [-0.42, 4.18, 0.35, 0.86, 0.72, 0.86, 0x86CD64],
    ];
    for (const [x, y, z, sx, sy, sz, col] of puffs) {
      const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(sx, sy, sz));
      entries.push({ geo: puffGeo, color: col, matrix: m });
    }
    const mergedMesh = B.mergeColored(THREE, entries, {}); const mergedGeo = mergedMesh.geometry;
    for (const tg of tmpGeos) tg.dispose();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.84, metalness: 0 });
    const inst = new THREE.InstancedMesh(mergedGeo, mat, spots.length);
    const shadowTex = (g.TP_TEX && g.TP_TEX.shadowSoft) ? g.TP_TEX.shadowSoft(THREE) : null;
    const shGeo = new THREE.PlaneGeometry(5.6, 4.8); shGeo.rotateX(-Math.PI / 2);
    const shMat = new THREE.MeshBasicMaterial({ map: shadowTex || null, color: shadowTex ? 0xFFFFFF : 0x24421A, transparent: true, opacity: shadowTex ? 0.36 : 0.18, depthWrite: false });
    const shInst = new THREE.InstancedMesh(shGeo, shMat, spots.length);

    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3();
    const meta = [];
    spots.forEach(([x, z, s], i) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), (i * 1.9) % Math.PI);
      pos.set(x, 0, z); scl.set(s, s, s);
      m4.compose(pos, q, scl);
      inst.setMatrixAt(i, m4);
      pos.set(x - 0.35 * s, 0.022, z - 0.25 * s); q.identity();
      m4.compose(pos, q, scl);
      shInst.setMatrixAt(i, m4);
      meta.push({ x, z, s, phase: Math.random() * Math.PI * 2 });
    });
    inst.instanceMatrix.needsUpdate = true;
    shInst.instanceMatrix.needsUpdate = true;
    const grp = new THREE.Group();
    grp.add(inst, shInst);
    return { inst: grp, meta };
  }

  // 울타리 — 둥근 기둥 + 가로 레일 (구역별 색감 전환 지원!)
  function buildFenceMerged(THREE, YARD) {
    const B = g.TP_BATCH;
    const x0 = -YARD.w / 2 - 0.5, x1 = YARD.w / 2 + 0.5, z0 = -YARD.d - 0.5, z1 = 1.0;
    const tmpGeos = [], entries = [];
    const postGeo = new THREE.BoxGeometry(0.24, 1.48, 0.24); tmpGeos.push(postGeo);
    const capGeo = new THREE.ConeGeometry(0.18, 0.18, 4); tmpGeos.push(capGeo);
    const railXGeo = new THREE.BoxGeometry(1, 0.13, 0.10); tmpGeos.push(railXGeo);
    const railZGeo = new THREE.BoxGeometry(0.10, 0.13, 1); tmpGeos.push(railZGeo);
    const white = 0xFFFFFF;
    const q45 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 4);

    function addSpan(ax, az, bx, bz) {
      const len = Math.hypot(bx - ax, bz - az), n = Math.max(2, Math.round(len / 3.0));
      for (let i = 0; i <= n; i++) {
        const px = ax + (bx - ax) * i / n, pz = az + (bz - az) * i / n;
        entries.push({ geo: postGeo, color: white, matrix: new THREE.Matrix4().makeTranslation(px, 0.74, pz) });
        entries.push({ geo: capGeo, color: white, matrix: new THREE.Matrix4().compose(new THREE.Vector3(px, 1.56, pz), q45, new THREE.Vector3(1, 1, 1)) });
      }
      const alongX = Math.abs(bx - ax) > Math.abs(bz - az);
      const rg = alongX ? railXGeo : railZGeo;
      const sc = alongX ? new THREE.Vector3(len, 1, 1) : new THREE.Vector3(1, 1, len);
      for (const y of [0.46, 1.02]) {
        entries.push({ geo: rg, color: white, matrix: new THREE.Matrix4().compose(new THREE.Vector3((ax + bx) / 2, y, (az + bz) / 2), new THREE.Quaternion(), sc) });
      }
    }
    addSpan(x0, z0, x1, z0);
    addSpan(x0, z0, x0, z1);
    addSpan(x1, z0, x1, z1);
    addSpan(x0, z1, -3.2, z1);
    addSpan(3.2, z1, x1, z1);

    const fenceMat = new THREE.MeshStandardMaterial({ color: 0xF7F1E2, roughness: 0.80, metalness: 0 });
    const mesh = B.mergeColored(THREE, entries, {});
    mesh.material = fenceMat;
    const fence = new THREE.Group();
    fence.add(mesh);
    for (const tg of tmpGeos) tg.dispose();
    return { fence, fenceMat, z1 };
  }

  function buildFieldsAndHills(THREE) {
    const B = g.TP_BATCH;
    const tmpGeos = [], fieldEntries = [], hillEntries = [];
    const discGeo = new THREE.CircleGeometry(1, 14); tmpGeos.push(discGeo);
    const rx = new THREE.Matrix4().makeRotationX(-Math.PI / 2);
    for (const [x, z, r, col] of [[-52, -70, 26, 0x99CF6C], [48, -68, 28, 0x8DC662], [6, -90, 34, 0xA4D678], [-82, -45, 22, 0x8AC260], [84, -42, 24, 0x97CD69]]) {
      const m = new THREE.Matrix4().makeTranslation(x, 0.005, z).multiply(rx).multiply(new THREE.Matrix4().makeScale(r, r * 0.72, 1));
      fieldEntries.push({ geo: discGeo, color: col, matrix: m });
    }
    const moundGeo = new THREE.SphereGeometry(1, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2); tmpGeos.push(moundGeo);
    for (const [x, z, s, sy, col] of [[-60, -145, 58, 20, 0x7EBB5E], [12, -165, 76, 26, 0x8AC56B], [86, -142, 54, 18, 0x79B65A], [-125, -120, 48, 17, 0x86C068], [138, -122, 52, 19, 0x80BA61]]) {
      hillEntries.push({ geo: moundGeo, color: fade(THREE, col, 0.25), matrix: new THREE.Matrix4().compose(new THREE.Vector3(x, -1, z), new THREE.Quaternion(), new THREE.Vector3(s, sy, s * 0.65)) });
    }
    const fields = new THREE.Group(); fields.add(B.mergeColored(THREE, fieldEntries, { roughness: 0.92 }));
    const hills = new THREE.Group(); hills.add(B.mergeColored(THREE, hillEntries, { roughness: 0.96, fog: false }));
    for (const tg of tmpGeos) tg.dispose();
    return { fields, hills };
  }

  // 앞쪽 둥근 관목 + 아기자기한 들꽃 (각진 8각 징검돌·네모 흙판 완전 제거!)
  function buildFrontMerged(THREE, z1) {
    const B = g.TP_BATCH;
    const entries = [], tmpGeos = [];
    const blobGeo = new THREE.SphereGeometry(1, 10, 7); tmpGeos.push(blobGeo);
    const shrubs = [
      [-14.5, 4.5, 1.25], [-10.5, 13, 1.0], [13.5, 4.8, 1.2], [10.0, 12.5, 1.3],
      [-17.2, -4.5, 1.15], [17.2, -5.0, 1.2], [-17.5, -24.0, 1.35], [17.5, -24.5, 1.3],
    ];
    for (const [bx, bz, bs] of shrubs) {
      for (const [dx, dy, dz, r, col] of [
        [0, 0, 0, 1.0, 0x5BA04D],
        [0.78, -0.14, 0.24, 0.72, 0x6DB55A],
        [-0.74, -0.18, -0.20, 0.66, 0x529244],
        [0.12, 0.42, 0.08, 0.58, 0x7BC363],
      ]) {
        entries.push({ geo: blobGeo, color: col, matrix: new THREE.Matrix4().compose(new THREE.Vector3(bx + dx * bs, dy * bs + 0.65 * bs, bz + dz * bs), new THREE.Quaternion(), new THREE.Vector3(r * bs, r * bs * 0.85, r * bs)) });
      }
    }
    const flGeo = new THREE.SphereGeometry(0.18, 6, 4); tmpGeos.push(flGeo);
    const flCore = new THREE.SphereGeometry(0.085, 5, 3); tmpGeos.push(flCore);
    for (let i = 0; i < 28; i++) {
      const side = i % 2 ? 1 : -1;
      const fz = z1 + 1.0 + (i * 0.85) % 16;
      const fxp = side * (3.8 + (i * 1.3) % 11);
      entries.push({ geo: flGeo, color: i % 3 === 0 ? 0xF8B4C8 : i % 3 === 1 ? 0xFFFDF5 : 0xFFE37E, matrix: new THREE.Matrix4().compose(new THREE.Vector3(fxp, 0.14, fz), new THREE.Quaternion(), new THREE.Vector3(1.15, 0.5, 1.15)) });
      entries.push({ geo: flCore, color: 0xF4B942, matrix: new THREE.Matrix4().makeTranslation(fxp, 0.22, fz) });
    }
    // 울타리 안쪽 모서리 데이지·부드러운 조약돌 (기존 front 메시 병합 → 드로우콜 +0!)
    const stoneGeo = new THREE.SphereGeometry(0.32, 7, 5); tmpGeos.push(stoneGeo);
    const cornerSpots = [
      [-14.2, -1.2], [-12.8, -0.8], [13.5, -1.4], [14.6, -2.6],
      [-14.4, -27.2], [-12.0, -28.0], [12.4, -27.8], [14.5, -26.4],
      [-5.2, -0.9], [5.4, -1.0],
    ];
    cornerSpots.forEach(([cx, cz], idx) => {
      entries.push({ geo: flGeo, color: idx % 2 ? 0xFFFDF5 : 0xFFE37E, matrix: new THREE.Matrix4().compose(new THREE.Vector3(cx, 0.12, cz), new THREE.Quaternion(), new THREE.Vector3(1.05, 0.45, 1.05)) });
      entries.push({ geo: flCore, color: 0xF4B942, matrix: new THREE.Matrix4().makeTranslation(cx, 0.19, cz) });
      if (idx % 2 === 0) {
        entries.push({ geo: stoneGeo, color: idx % 4 === 0 ? 0xB5AFA2 : 0x9F988A, matrix: new THREE.Matrix4().compose(new THREE.Vector3(cx + 0.65, 0.08, cz - 0.35), new THREE.Quaternion(), new THREE.Vector3(1.2, 0.38, 0.9)) });
      }
    });
    const front = new THREE.Group();
    front.add(B.mergeColored(THREE, entries, { roughness: 0.86 }));
    for (const tg of tmpGeos) tg.dispose();
    return front;
  }

  function build(THREE, scene, YARD) {
    const texGrassFar = g.TP_TEX ? g.TP_TEX.grass(THREE, 90) : null;
    const yardTex = {
      coop: g.TP_TEX ? g.TP_TEX.yardGround(THREE, 'coop') : null,
      pig: g.TP_TEX ? g.TP_TEX.yardGround(THREE, 'pig') : null,
      garden: g.TP_TEX ? g.TP_TEX.yardGround(THREE, 'garden') : null,
    };
    const hard = (color, extra) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.86, metalness: 0 }, extra || {}));
    const root = new THREE.Group(); scene.add(root);
    const m4 = new THREE.Matrix4();

    // 원경 초원 바닥
    if (!scene.fog) scene.fog = new THREE.Fog(SKY_DEFAULT, 80, 220);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400, 1, 1), hard(0x88C864, { map: texGrassFar }));
    ground.rotation.x = -Math.PI / 2; ground.position.z = -YARD.d / 2;
    root.add(ground);

    // 512px 구역별 손그림 수채 마당 바닥
    const patchMat = hard(0xFFFFFF, { map: yardTex.coop || texGrassFar });
    const patch = new THREE.Mesh(new THREE.PlaneGeometry(YARD.w + 2.2, YARD.d + 2.4), patchMat);
    patch.rotation.x = -Math.PI / 2; patch.position.set(0, 0.015, -YARD.d / 2 + 0.35);
    root.add(patch);

    // 아기자기한 디오라마 가장자리 흙 테두리(평면에서 둥근 섬 느낌)
    const rim = new THREE.Mesh(new THREE.BoxGeometry(YARD.w + 2.6, 0.36, YARD.d + 2.8), hard(0xA68158));
    rim.position.set(0, -0.17, -YARD.d / 2 + 0.35);
    root.add(rim);

    // 부드러운 클로버·잔디 덤불 (뾰족한 원뿔 뿔 제거!)
    const tufts = new THREE.Group(); root.add(tufts);
    const tuftMat = hard(0x64AE4A);
    const tuftGeo = new THREE.SphereGeometry(0.16, 6, 4);
    tuftGeo.scale(1.15, 0.55, 1.15);
    const TUFT_SPOTS = [];
    for (let i = 0; i < 42; i++) {
      const x = -YARD.w / 2 + 1.4 + Math.random() * (YARD.w - 2.8);
      const z = -YARD.d + 1.4 + Math.random() * (YARD.d - 2.4);
      const midness = 1 - Math.min(1, Math.hypot(x / (YARD.w / 2), (z + YARD.d / 2) / (YARD.d / 2)));
      if (Math.random() < midness * 0.78) continue;
      TUFT_SPOTS.push([x, z]);
    }
    const tuftMesh = new THREE.InstancedMesh(tuftGeo, tuftMat, TUFT_SPOTS.length * 3);
    {
      const q = new THREE.Quaternion(), p3 = new THREE.Vector3(), sc3 = new THREE.Vector3();
      let n = 0;
      for (const [x, z] of TUFT_SPOTS) {
        for (let k = 0; k < 3; k++) {
          const s = 0.7 + Math.random() * 0.65;
          p3.set(x + (k - 1) * 0.19, 0.05 * s, z + (Math.random() - 0.5) * 0.22);
          sc3.set(s, s, s);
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
        const h = 0.26 + Math.random() * 0.20, s = 0.85 + Math.random() * 0.65;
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

    const { fence, fenceMat, z1 } = buildFenceMerged(THREE, YARD);
    root.add(fence);
    const { fields, hills } = buildFieldsAndHills(THREE);
    root.add(fields, hills);

    const treesObj = buildTreeInstanced(THREE, [
      [-23, -18, 1.32], [-27, -34, 1.55], [24, -19, 1.30], [28, -36, 1.62],
      [-8, -42, 1.44], [11, -40, 1.35], [-40, -10, 1.72], [42, -9, 1.68],
      [-21, 5, 1.15], [22, 6, 1.22],
    ]);
    const trees = treesObj.inst;
    root.add(trees);
    const front = buildFrontMerged(THREE, z1);
    root.add(front);

    // 뭉게구름
    const clouds = new THREE.Group();
    const clMat = new THREE.MeshBasicMaterial({ color: 0xFFFFFF, transparent: true, opacity: 0.65, fog: false });
    const clPuff = new THREE.SphereGeometry(1, 8, 6);
    for (const [cx, cy, cz, s] of [[-46, 36, -110, 7.5], [12, 42, -128, 9.2], [62, 34, -104, 6.8], [-12, 31, -92, 5.2]]) {
      const cg = new THREE.Group();
      for (const [dx, dy, r] of [[0, 0, 1.0], [-0.9, -0.18, 0.72], [0.95, -0.14, 0.78]]) {
        const m = new THREE.Mesh(clPuff, clMat);
        m.position.set(dx * s, dy * s, 0); m.scale.set(r * s, r * s * 0.62, r * s * 0.55);
        cg.add(m);
      }
      cg.position.set(cx, cy, cz);
      clouds.add(cg);
    }
    root.add(clouds);

    let skyHex = SKY_DEFAULT, camD = 60, wind = 0.2, lowDetail = false;
    let curZone = 'coop';
    let customGround = false;

    function setZone(zone) {
      curZone = (zone === 'pig' || zone === 'garden') ? zone : 'coop';
      if (!customGround && yardTex[curZone]) {
        patchMat.map = yardTex[curZone];
        patchMat.color.setHex(0xFFFFFF);
        patchMat.needsUpdate = true;
      }
      fenceMat.color.setHex(curZone === 'pig' ? 0xA87649 : curZone === 'garden' ? 0xF6F0E2 : 0xF8F4EA);
    }
    function setGround(near, mid, tuft, bloom) {
      setBloom(bloom || null);
      const isDefaultGrass = (() => {
        if (near === undefined || near === null) return true;
        if (bloom) return true;
        const c = new THREE.Color(near);
        return c.g > c.r * 1.05 && c.g > c.b * 1.15;
      })();
      customGround = !isDefaultGrass;
      if (!customGround && yardTex[curZone]) {
        patchMat.map = yardTex[curZone];
        patchMat.color.setHex(0xFFFFFF);
        patchMat.needsUpdate = true;
      } else {
        if (near !== undefined && near !== null) patchMat.color.set(near);
        patchMat.map = texGrassFar;
        patchMat.needsUpdate = true;
      }
      if (mid !== undefined && mid !== null) ground.material.color.set(mid);
      else ground.material.color.setHex(0x88C864);
      tufts.visible = tuft !== null && !lowDetail;
      if (tuft !== undefined && tuft !== null) tuftMat.color.set(tuft);
      else tuftMat.color.setHex(0x64AE4A);
    }
    function applyFog() {
      if (scene.fog) { scene.fog.color.setHex(skyHex); scene.fog.near = Math.max(40, camD * 1.15); scene.fog.far = Math.max(120, camD * 3.1); }
    }
    function setSkyTone(hex, h) {
      skyHex = hex;
      if (h !== undefined) clouds.visible = h > 6 && h < 19;
      applyFog();
    }
    function setCamDist(D) { camD = D; applyFog(); }
    function setLowDetail(on) {
      lowDetail = !!on;
      tufts.visible = !lowDetail;
      clouds.visible = !lowDetail;
    }
    let t = 0;
    function tick(dt) {
      t += dt;
      if (!lowDetail && clouds.visible) clouds.position.x = Math.sin(t * 0.015) * (4 + wind * 8);
    }

    setZone('coop');
    return { root, parts: { ground, patch, fence, trees, fields, hills, front, flowers, tufts }, setGround, setZone, setSkyTone, setCamDist, setWind: (w) => { wind = w; }, setLowDetail, tick };
  }

  g.TP_SCENERY = { build };
})(typeof window !== 'undefined' ? window : globalThis);
