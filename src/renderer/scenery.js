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
    const trunkMeshMerged = B.mergeColored(THREE, [{ geo: trunkGeo, color: 0x996942, matrix: new THREE.Matrix4().makeTranslation(0, 1.25, 0) }], {});
    const trunkMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 });
    const trunkInst = new THREE.InstancedMesh(trunkMeshMerged.geometry, trunkMat, spots.length);

    // 7-puff 유기적 수관 — 기둥과 분리해 가을 단풍 틴트가 기둥을 오염시키지 않게 함!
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
      trunkInst.setMatrixAt(i, m4);
      pos.set(x - 0.35 * s, 0.022, z - 0.25 * s); q.identity();
      m4.compose(pos, q, scl);
      shInst.setMatrixAt(i, m4);
      meta.push({ x, z, s, phase: Math.random() * Math.PI * 2 });
    });
    inst.instanceMatrix.needsUpdate = true;
    trunkInst.instanceMatrix.needsUpdate = true;
    shInst.instanceMatrix.needsUpdate = true;
    const grp = new THREE.Group();
    grp.add(trunkInst, inst, shInst);
    return { inst: grp, meta, mat };
  }

  // 울타리 — 둥근 기둥 + 가로 레일 (구역별 색감 전환 지원!)
  function buildFenceMerged(THREE, YARD) {
    const B = g.TP_BATCH;
    const x0 = -YARD.w / 2 - 0.5, x1 = YARD.w / 2 + 0.5, z0 = -YARD.d - 0.5, z1 = 1.0;
    const tmpGeos = [], entries = [];
    const postGeo = new THREE.BoxGeometry(0.28, 1.50, 0.28); tmpGeos.push(postGeo);
    const capGeo = new THREE.ConeGeometry(0.18, 0.18, 4); tmpGeos.push(capGeo);
    const railXGeo = new THREE.BoxGeometry(1, 0.15, 0.13); tmpGeos.push(railXGeo);
    const railZGeo = new THREE.BoxGeometry(0.13, 0.15, 1); tmpGeos.push(railZGeo);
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
    for (const [x, z, r, col] of [[-42, -37, 13, 0x99CF6C], [40, -37, 13, 0x8DC662], [4, -39, 14, 0xA2D476], [-62, -33, 14, 0x8AC260], [64, -33, 14, 0x97CD69]]) {
      const m = new THREE.Matrix4().makeTranslation(x, 0.005, z).multiply(rx).multiply(new THREE.Matrix4().makeScale(r, r * 0.72, 1));
      fieldEntries.push({ geo: discGeo, color: col, matrix: m });
    }
    const moundGeo = new THREE.SphereGeometry(1, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2); tmpGeos.push(moundGeo);
    for (const [x, z, s, sy, col, ft] of [
      [-48, -46, 25, 2.8, 0x78BD56, 0.08], [-15, -47, 26, 3.2, 0x88CF64, 0.08], [19, -46, 25, 3.0, 0x75BA54, 0.08],
      [50, -46, 24, 2.7, 0x83C961, 0.08], [-32, -52, 30, 3.7, 0x6DB056, 0.28], [4, -53, 32, 3.9, 0x74B85E, 0.30],
      [38, -52, 29, 3.6, 0x6EB258, 0.28], [-74, -45, 24, 2.6, 0x76B856, 0.14], [76, -45, 24, 2.7, 0x7DBE5B, 0.14],
    ]) {
      hillEntries.push({ geo: moundGeo, color: fade(THREE, col, ft), matrix: new THREE.Matrix4().compose(new THREE.Vector3(x, -0.8, z), new THREE.Quaternion(), new THREE.Vector3(s, sy, s * 0.32)) });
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
    const flGeo = new THREE.SphereGeometry(0.10, 5, 4); tmpGeos.push(flGeo);
    const flCore = new THREE.SphereGeometry(0.072, 5, 3); tmpGeos.push(flCore);
    const flLeaf = new THREE.SphereGeometry(0.11, 5, 3); tmpGeos.push(flLeaf);
    const addDaisy = (fxp, fz, pCol, sc) => {
      entries.push({ geo: flLeaf, color: 0x589C44, matrix: new THREE.Matrix4().compose(new THREE.Vector3(fxp, 0.06 * sc, fz), new THREE.Quaternion(), new THREE.Vector3(1.5 * sc, 0.45 * sc, 1.5 * sc)) });
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 + fxp * 0.3;
        entries.push({ geo: flGeo, color: pCol, matrix: new THREE.Matrix4().compose(new THREE.Vector3(fxp + Math.cos(a) * 0.15 * sc, 0.14 * sc, fz + Math.sin(a) * 0.15 * sc), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -a), new THREE.Vector3(1.25 * sc, 0.42 * sc, 0.75 * sc)) });
      }
      entries.push({ geo: flCore, color: 0xF4B942, matrix: new THREE.Matrix4().compose(new THREE.Vector3(fxp, 0.18 * sc, fz), new THREE.Quaternion(), new THREE.Vector3(sc, 0.65 * sc, sc)) });
    };
    for (let i = 0; i < 24; i++) {
      const side = i % 2 ? 1 : -1;
      const fz = z1 + 1.1 + (i * 0.85) % 15;
      const fxp = side * (3.8 + (i * 1.3) % 11);
      addDaisy(fxp, fz, i % 3 === 0 ? 0xF7B0C6 : i % 3 === 1 ? 0xFFFDF5 : 0xFFE37E, 0.92 + (i % 3) * 0.14);
    }
    // 울타리 안쪽 모서리 데이지·부드러운 조약돌 (기존 front 메시 병합 → 드로우콜 +0!)
    const stoneGeo = new THREE.SphereGeometry(0.32, 7, 5); tmpGeos.push(stoneGeo);
    const cornerSpots = [
      [-14.2, -1.2], [-12.8, -0.8], [13.5, -1.4], [14.6, -2.6],
      [-14.8, -27.6], [14.8, -27.4],
      [-5.2, -0.9], [5.4, -1.0],
    ];
    cornerSpots.forEach(([cx, cz], idx) => {
      addDaisy(cx, cz, idx % 2 ? 0xFFFDF5 : 0xFFE37E, 0.95);
      if (idx % 2 === 0) {
        entries.push({ geo: stoneGeo, color: idx % 4 === 0 ? 0xB5AFA2 : 0x9F988A, matrix: new THREE.Matrix4().compose(new THREE.Vector3(cx + 0.65, 0.08, cz - 0.35), new THREE.Quaternion(), new THREE.Vector3(1.2, 0.38, 0.9)) });
      }
    });
    const front = new THREE.Group();
    front.add(B.mergeColored(THREE, entries, { roughness: 0.86 }));
    for (const tg of tmpGeos) tg.dispose();
    return front;
  }

  
  // v3 공용 랜드마크: 오래된 팽나무 + 솔바람 종탑 (mergeColored 단일 메시 + 흔들리는 종 = 최대 +2 드로우콜)
  function buildLandmark(THREE) {
    const B = g.TP_BATCH;
    const tmpGeos = [];
    const entries = [];
    const box = (w, h, d) => { const geo = new THREE.BoxGeometry(w, h, d); tmpGeos.push(geo); return geo; };
    const cyl = (rt, rb, h, seg) => { const geo = new THREE.CylinderGeometry(rt, rb, h, seg); tmpGeos.push(geo); return geo; };
    const sph = (r, w, h) => { const geo = new THREE.SphereGeometry(r, w, h); tmpGeos.push(geo); return geo; };
    const push = (geo, col, ...a) => {
      const [x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1] = a;
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz));
      entries.push({ geo, color: col, matrix: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz)) });
    };

    const stoneA = 0xB8B1A2, stoneB = 0x9C9486;
    const wood = 0xA87649, woodD = 0x7A5130, roofA = 0xC47448, roofB = 0x9E5734;
    const bx = 0.0, bz = 0.0;
    // 석축 기단 2단
    push(box(2.7, 0.34, 2.3), stoneB, bx, 0.17, bz);
    push(box(2.3, 0.28, 1.9), stoneA, bx, 0.48, bz);
    // 4기둥 + 난간 + 상단 들보
    const postGeo = box(0.24, 3.05, 0.24);
    for (const [px, pz] of [[-0.86, -0.66], [0.86, -0.66], [-0.86, 0.66], [0.86, 0.66]]) {
      push(postGeo, woodD, bx + px, 2.12, bz + pz);
    }
    push(box(2.0, 0.14, 0.14), wood, bx, 1.15, bz - 0.66);
    push(box(0.14, 0.14, 1.5), wood, bx - 0.86, 1.15, bz);
    push(box(0.14, 0.14, 1.5), wood, bx + 0.86, 1.15, bz);
    push(box(2.15, 0.22, 0.28), woodD, bx, 3.45, bz);
    push(box(2.18, 0.20, 1.72), woodD, bx, 3.64, bz);
    // 박공 기와지붕 (따뜻한 점토색)
    const rPlane = box(2.58, 0.18, 1.46);
    push(rPlane, roofA, bx, 4.10, bz + 0.56, 0.52, 0, 0);
    push(rPlane, roofB, bx, 4.10, bz - 0.56, -0.52, 0, 0);
    push(box(2.68, 0.20, 0.28), roofB, bx, 4.50, bz);
    // 종탑 옆 오래된 팽나무 (굵은 둥치 — 수관은 계절 색조 전환용 별도 메시 없이 일체형)
    const tx = -2.8, tz = -0.7;
    push(cyl(0.46, 0.82, 3.3, 9), 0x8A5D3B, tx, 1.65, tz);
    push(cyl(0.18, 0.36, 1.5, 6), 0x7A5130, tx + 0.72, 2.65, tz + 0.2, 0, 0, -0.65);

    const staticMesh = B.mergeColored(THREE, entries, { roughness: 0.84, metalness: 0 });
    for (const tg of tmpGeos) tg.dispose();

    // 계절 틴트가 자연스럽게 걸리는 팽나무 풍성한 잎 (기존 trees 머티리얼과 색조 공유 → 별도 드로우콜 최소)
    const leafGeos = [];
    const lEntries = [];
    const puff = sph(1, 9, 7); leafGeos.push(puff);
    for (const [dx, dy, dz, sx, sy, sz, col] of [
      [0.0, 4.3, 0.0, 1.95, 1.52, 1.85, 0x5CA44A],
      [-1.35, 3.8, 0.45, 1.32, 1.08, 1.25, 0x4E9240],
      [1.32, 3.8, -0.25, 1.28, 1.04, 1.20, 0x569C46],
      [-0.45, 5.15, 0.15, 1.35, 1.08, 1.30, 0x78C05A],
      [0.55, 4.95, 0.40, 1.12, 0.92, 1.10, 0x83C962],
    ]) {
      lEntries.push({ geo: puff, color: col, matrix: new THREE.Matrix4().compose(new THREE.Vector3(tx + dx, dy, tz + dz), new THREE.Quaternion(), new THREE.Vector3(sx, sy, sz)) });
    }
    const canopyMesh = B.mergeColored(THREE, lEntries, { roughness: 0.86, metalness: 0 });
    for (const tg of leafGeos) tg.dispose();

    // 수업 종 — 잔잔하게 흔들리는 황동 종 (1 드로우콜)
    const bellPivot = new THREE.Group();
    bellPivot.position.set(bx, 3.36, bz);
    const bellGeo = new THREE.CylinderGeometry(0.18, 0.44, 0.72, 10);
    const bellMat = new THREE.MeshStandardMaterial({ color: 0xE6BA52, roughness: 0.34, metalness: 0.55 });
    const bell = new THREE.Mesh(bellGeo, bellMat);
    bell.position.y = -0.42;
    bellPivot.add(bell);

    const grp = new THREE.Group();
    grp.add(staticMesh, canopyMesh, bellPivot);
    grp.position.set(-10.8, 0, -33.2);
    grp.scale.setScalar(0.92);
    return { grp, canopyMat: canopyMesh.material, bellPivot };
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
    if (!scene.fog) scene.fog = new THREE.Fog(SKY_DEFAULT, 95, 240);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(240, 82, 1, 1), hard(0x84C960, { map: texGrassFar }));
    ground.rotation.x = -Math.PI / 2; ground.position.z = -1.0;
    root.add(ground);

    // 512px 구역별 손그림 수채 마당 바닥
    const patchMat = hard(0xFFFFFF, { map: yardTex.coop || texGrassFar, transparent: true, depthWrite: false });
    const patch = new THREE.Mesh(new THREE.PlaneGeometry(YARD.w + 2.4, YARD.d + 7.6), patchMat);
    patch.rotation.x = -Math.PI / 2; patch.position.set(0, 0.015, -YARD.d / 2 + 2.75);
    root.add(patch);


    // 부드러운 부채꼴 잔디 잎 묶음 (조약돌 느낌 제거 + 텃밭 화단 영역 제외)
    const tufts = new THREE.Group(); root.add(tufts);
    const tuftMat = hard(0x5CA844);
    const tuftGeo = new THREE.ConeGeometry(0.085, 0.36, 4);
    tuftGeo.scale(1.25, 1.0, 0.32);
    tuftGeo.translate(0, 0.16, 0);
    const TUFT_SPOTS = [];
    for (let i = 0; i < 46; i++) {
      const x = -YARD.w / 2 + 1.6 + Math.random() * (YARD.w - 3.2);
      const z = -YARD.d + 1.6 + Math.random() * (YARD.d - 2.8);
      if (Math.abs(x) < 7.0 && z > -20.2 && z < -5.8) continue;
      if (Math.hypot(x - 1.6, z + 9.8) < 3.6) continue;
      const midness = 1 - Math.min(1, Math.hypot(x / (YARD.w / 2), (z + YARD.d / 2) / (YARD.d / 2)));
      if (Math.random() < midness * 0.75) continue;
      TUFT_SPOTS.push([x, z]);
    }
    const tuftMesh = new THREE.InstancedMesh(tuftGeo, tuftMat, TUFT_SPOTS.length * 4);
    {
      const q = new THREE.Quaternion(), eul = new THREE.Euler(), p3 = new THREE.Vector3(), sc3 = new THREE.Vector3();
      let n = 0;
      for (const [x, z] of TUFT_SPOTS) {
        const baseY = Math.random() * Math.PI;
        for (let k = 0; k < 4; k++) {
          const s = 0.75 + Math.random() * 0.50;
          const fan = (k - 1.5) * 0.34;
          p3.set(x + (k - 1.5) * 0.06, 0.0, z + (k % 2 ? 0.05 : -0.05));
          eul.set(0.18 * (k % 2 ? 1 : -1), baseY + k * 0.55, fan);
          q.setFromEuler(eul);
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
    fields.visible = false;
    root.add(fields, hills);

    const treesObj = buildTreeInstanced(THREE, [
      [-22, -19, 1.06], [-26, -33, 1.14], [23, -19, 1.06], [27, -33, 1.16],
      [-19.2, -33, 1.06], [14.8, -34, 1.05], [-36, -12, 1.22], [37, -11, 1.20],
      [-21, 5, 1.04], [22, 6, 1.06],
    ]);
    const trees = treesObj.inst;
    root.add(trees);
    const front = buildFrontMerged(THREE, z1);
    root.add(front);
    const landmark = buildLandmark(THREE);
    root.add(landmark.grp);

    // 뭉게구름 (InstancedMesh 1드로우콜 — 파란 하늘 띠 위를 부드럽게 떠다님)
    const clouds = new THREE.Group();
    const clSpecs = [[-33, 4.1, -56, 1.42], [-16, 4.45, -58, 1.62], [2, 4.7, -60, 1.72], [20, 4.35, -57, 1.55], [35, 4.05, -55, 1.38]];
    const clPuffs = [[0, 0.08, 1.0], [-0.92, -0.14, 0.74], [0.96, -0.10, 0.80], [0.35, 0.24, 0.68]];
    const clMat = new THREE.MeshBasicMaterial({ color: 0xFFFDFB, transparent: true, opacity: 0.93, fog: false });
    const clMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 9, 7), clMat, clSpecs.length * clPuffs.length);
    {
      const q = new THREE.Quaternion(), p3 = new THREE.Vector3(), sc3 = new THREE.Vector3();
      let ci = 0;
      for (const [cx, cy, cz, cs] of clSpecs) {
        for (const [dx, dy, r] of clPuffs) {
          p3.set(cx + dx * cs, cy + dy * cs, cz);
          sc3.set(r * cs * 1.15, r * cs * 0.54, r * cs * 0.45);
          m4.compose(p3, q, sc3); clMesh.setMatrixAt(ci++, m4);
        }
      }
      clMesh.instanceMatrix.needsUpdate = true;
    }
    clouds.add(clMesh);
    root.add(clouds);

    let skyHex = SKY_DEFAULT, camD = 60, wind = 0.2, lowDetail = false;
    let curSeason = 'spring', bellRinging = false, bellPulse = 0;
    let curZone = 'coop';
    let customGround = false;

    function setZone(zone) {
      curZone = (zone === 'pig' || zone === 'garden') ? zone : 'coop';
      if (!customGround && yardTex[curZone]) {
        patchMat.map = yardTex[curZone];
        patchMat.needsUpdate = true;
      }
      if (typeof applySeasonTint === 'function') applySeasonTint();
      fenceMat.color.setHex(curZone === 'pig' ? 0xA87649 : curZone === 'garden' ? 0xF6F0E2 : 0xF8F4EA);
    }
    function setGround(...a) {
      const [near, mid, tuft, bloom, isGrassFlag] = a;
      setBloom(bloom || null);
      const isDefaultGrass = typeof isGrassFlag === 'boolean' ? isGrassFlag : (!bloom && (near === undefined || near === null));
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
      if (typeof applySeasonTint === 'function') applySeasonTint();
    }
    function applyFog() {
      if (scene.fog) { scene.fog.color.setHex(skyHex); scene.fog.near = Math.max(40, camD * 1.15); scene.fog.far = Math.max(120, camD * 3.1); }
    }
    function setSkyTone(hex, h) {
      skyHex = hex;
      clouds.visible = !lowDetail && (h === undefined || h < 0.75);
      applyFog();
    }
    function setCamDist(D) { camD = D; applyFog(); }
    const SEASON_PAL = {
      spring: { ground: 0x84C960, patch: 0xFFFFFF, tree: 0xFFFFFF, hill: 0xFFFFFF, tuft: 0x5CA844, canopy: 0xFFFFFF },
      summer: { ground: 0x74BC54, patch: 0xF2FAEE, tree: 0xDCF2D2, hill: 0xDDF0D6, tuft: 0x48943A, canopy: 0xDCF2D2 },
      autumn: { ground: 0xC6B25E, patch: 0xF8EED2, tree: 0xFF9F4A, hill: 0xE8CF92, tuft: 0xB88738, canopy: 0xFF8C3B },
      winter: { ground: 0x99BA9E, patch: 0xE6F1ED, tree: 0xB7D2CE, hill: 0xCBE0DF, tuft: 0x6E957C, canopy: 0xB7D2CE },
    };
    function applySeasonTint() {
      const sp = SEASON_PAL[curSeason] || SEASON_PAL.spring;
      if (treesObj.mat) treesObj.mat.color.setHex(sp.tree);
      if (landmark && landmark.canopyMat) landmark.canopyMat.color.setHex(sp.canopy);
      const hMesh = hills.children && hills.children[0];
      if (hMesh && hMesh.material) hMesh.material.color.setHex(sp.hill);
      if (!customGround) {
        ground.material.color.setHex(sp.ground);
        patchMat.color.setHex(sp.patch);
        tuftMat.color.setHex(sp.tuft);
      }
    }
    function setSeason(season) {
      curSeason = SEASON_PAL[season] ? season : 'spring';
      applySeasonTint();
    }
    function setBellRinging(on) {
      const next = !!on;
      if (next && !bellRinging) bellPulse = 2.6;
      bellRinging = next;
    }
        function setLowDetail(on) {
      lowDetail = !!on;
      tufts.visible = !lowDetail;
      clouds.visible = !lowDetail;
    }
    let t = 0;
    function tick(dt) {
      t += dt;
      if (!lowDetail && clouds.visible) clouds.position.x = Math.sin(t * 0.015) * (4 + wind * 8);
      if (landmark && landmark.bellPivot) {
        if (bellPulse > 0) bellPulse = Math.max(0, bellPulse - dt);
        const amp = bellPulse > 0 ? Math.min(1, bellPulse) * 0.24 : (bellRinging ? 0.055 : 0);
        landmark.bellPivot.rotation.z = amp > 0 ? Math.sin(t * (bellPulse > 0 ? 7.5 : 2.1)) * amp : 0;
      }
    }

    setZone('coop');
    return { root, parts: { ground, patch, fence, trees, fields, hills, front, flowers, tufts, landmark: landmark.grp }, setGround, setZone, setSkyTone, setCamDist, setWind: (w) => { wind = w; }, setSeason, setBellRinging, setLowDetail, tick };
  }

  g.TP_SCENERY = { build };
})(typeof window !== 'undefined' ? window : globalThis);
