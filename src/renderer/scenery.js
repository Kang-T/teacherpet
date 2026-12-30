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
    // 중성 명암(회백~밝은 크림) 정점 컬러로 구워 SEASON_PAL 곱연산 시 봄 연두·가을 황금주황이 탁해지지 않게 발색!
    const puffs = [
      [0.0, 3.65, 0.0, 1.55, 1.32, 1.55, 0xD6D6D2],
      [-1.08, 3.10, 0.42, 1.08, 0.94, 1.05, 0xB8B8B4],
      [1.06, 3.08, -0.32, 1.10, 0.96, 1.08, 0xC6C6C2],
      [-0.42, 3.02, -0.98, 1.02, 0.88, 1.00, 0xB0B0AC],
      [0.45, 3.02, 0.96, 1.05, 0.90, 1.02, 0xE2E2DC],
      [0.10, 4.52, 0.08, 1.12, 0.94, 1.10, 0xF2F2EC],
      [-0.42, 4.18, 0.35, 0.86, 0.72, 0.86, 0xFCFCF6],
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
    const tmpGeos = [], hillEntries = [];
    const moundGeo = new THREE.SphereGeometry(1, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2); tmpGeos.push(moundGeo);
    // 중성 명암 정점 컬러로 구워 SEASON_PAL.hill 곱연산 시 봄 연두·가을 황금·겨울 서리 언덕이 선명하게 발색!
    for (const [x, z, s, sy, col, ft] of [
      [-48, -46, 25, 2.8, 0xEAEAE4, 0.05], [-15, -47, 26, 3.2, 0xF2F2EC, 0.05], [19, -46, 25, 3.0, 0xE6E6E0, 0.05],
      [50, -46, 24, 2.7, 0xECECE6, 0.05], [-32, -52, 30, 3.7, 0xD6D6D2, 0.18], [4, -53, 32, 3.9, 0xDCDCD8, 0.18],
      [38, -52, 29, 3.6, 0xD8D8D4, 0.18], [-74, -45, 24, 2.6, 0xE0E0DA, 0.10], [76, -45, 24, 2.7, 0xE4E4DE, 0.10],
    ]) {
      hillEntries.push({ geo: moundGeo, color: fade(THREE, col, ft, 0xF0F4F8), matrix: new THREE.Matrix4().compose(new THREE.Vector3(x, -0.8, z), new THREE.Quaternion(), new THREE.Vector3(s, sy, s * 0.32)) });
    }
    const fields = new THREE.Group();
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
      [-14.5, 4.5, 1.25], [-10.5, 13, 1.0], [17.8, 5.2, 1.1], [10.0, 12.5, 1.3],
      [-17.2, -4.5, 1.15], [24.8, -2.5, 1.05], [-17.5, -24.0, 1.35], [19.4, -28.0, 1.15],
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

  
  // v3 공용 랜드마크: 솔바람 종탑 + 우측 끝 '다음 계절 숲길(연못·온실)' 나무 이정표 (단일 mergeColored + 흔들리는 종 = 총 2 드로우콜)
  // (종탑 옆 오래된 팽나무는 treesObj InstancedMesh에 편입해 드로우콜 -1 절감 + 계절 틴트·바닥 그림자 자동 적용!)
  function buildLandmark(THREE) {
    const B = g.TP_BATCH;
    const tmpGeos = [];
    const entries = [];
    const box = (w, h, d) => { const geo = new THREE.BoxGeometry(w, h, d); tmpGeos.push(geo); return geo; };
    const cone = (r, h, seg) => { const geo = new THREE.ConeGeometry(r, h, seg); tmpGeos.push(geo); return geo; };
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

    // 우측 끝 '다음 계절 숲길(연못·온실 예정)' 나무 이정표 + 이끼 디딤돌 2개 (울타리 밖 확 트인 초원 배치, 드로우콜 +0!)
    const BELL_WORLD = { x: -9.2, z: -35.0 };
    const SIGN_WORLD = { x: 17.6, z: -21.2 };
    const lmx = BELL_WORLD.x, lmz = BELL_WORLD.z;
    const sx = (SIGN_WORLD.x - lmx) / 0.92, sz = (SIGN_WORLD.z - lmz) / 0.92;
    const cream = 0xF5E9CE, ink = 0x5B3F28, pondTip = 0x55AED0, greenTip = 0x5DB34F;
    push(sph(0.48, 7, 5), stoneB, sx, 0.13, sz, 0, 0, 0, 1.30, 0.44, 1.15);
    push(box(0.28, 2.55, 0.28), woodD, sx, 1.32, sz);
    push(cone(0.24, 0.26, 4), roofA, sx, 2.70, sz, 0, Math.PI / 4, 0);
    // 위 화살표 판재 (연못길 방향 + 짙은 먹색 글씨선 힌트)
    push(box(1.52, 0.38, 0.12), cream, sx + 0.48, 2.18, sz + 0.08, 0, -0.20, 0.03);
    push(box(0.86, 0.08, 0.14), ink, sx + 0.42, 2.18, sz + 0.09, 0, -0.20, 0.03);
    push(cone(0.28, 0.40, 4), pondTip, sx + 1.36, 2.20, sz + 0.26, 0, -0.20, -Math.PI / 2);
    // 아래 화살표 판재 (온실길 방향 + 짙은 먹색 글씨선 힌트)
    push(box(1.40, 0.36, 0.12), cream, sx + 0.42, 1.66, sz - 0.06, 0, 0.14, -0.02);
    push(box(0.78, 0.08, 0.14), ink, sx + 0.36, 1.66, sz - 0.05, 0, 0.14, -0.02);
    push(cone(0.26, 0.38, 4), greenTip, sx + 1.24, 1.65, sz - 0.18, 0, 0.14, -Math.PI / 2);
    // 숲길로 이어지는 작은 디딤돌 2개
    push(sph(0.44, 7, 4), stoneA, sx + 1.40, 0.08, sz + 0.72, 0, 0.3, 0, 1.25, 0.28, 0.95);
    push(sph(0.38, 7, 4), stoneB, sx + 2.45, 0.07, sz + 1.28, 0, -0.2, 0, 1.15, 0.26, 0.90);

    const staticMesh = B.mergeColored(THREE, entries, { roughness: 0.84, metalness: 0 });
    for (const tg of tmpGeos) tg.dispose();

    // 수업 종 — 잔잔하게 흔들리는 황동 종 (1 드로우콜)
    const bellPivot = new THREE.Group();
    bellPivot.position.set(bx, 3.36, bz);
    const bellGeo = new THREE.CylinderGeometry(0.18, 0.44, 0.72, 10);
    const bellMat = new THREE.MeshStandardMaterial({ color: 0xE6BA52, roughness: 0.34, metalness: 0.55 });
    const bell = new THREE.Mesh(bellGeo, bellMat);
    bell.position.y = -0.42;
    bellPivot.add(bell);

    const grp = new THREE.Group();
    grp.add(staticMesh, bellPivot);
    grp.position.set(lmx, 0, lmz);
    grp.scale.setScalar(0.92);
    return { grp, bellPivot };
  }

  function build(THREE, scene, YARD) {
    const texGrassFar = g.TP_TEX ? g.TP_TEX.grass(THREE, 24, 10) : null;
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
      if (Math.abs(x) < 7.2 && z > -20.8 && z < -5.8) continue;
      if (Math.abs(x) < 4.2 && z > -7.8) continue;
      if (x < -6.2 && z < -16.2) continue;
      if (x > -9.2 && x < 1.5 && z > -22.2 && z < -9.5) continue;
      if (x > 4.8 && z > -22.0 && z < -12.0) continue;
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
      [-28.5, -18, 1.04], [-33.5, -34, 1.12], [28.5, -18, 1.04], [33.5, -34, 1.14],
      [-20.8, -34.5, 1.04], [-13.4, -35.6, 1.20], [14.8, -35, 1.05], [-43.0, -13, 1.16],
      [43.0, -12, 1.16], [-21, 5, 1.04], [22, 6, 1.06],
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
      spring: { ground: 0x84C960, patch: 0xFFFFFF, tree: 0x80D252, hill: 0x86CA62, tuft: 0x5CA844, front: 0xFFFFFF },
      summer: { ground: 0x74BC54, patch: 0xF2FAEE, tree: 0x4EA342, hill: 0x72B852, tuft: 0x48943A, front: 0xF2FAEE },
      autumn: { ground: 0xD2A64C, patch: 0xF0BC72, tree: 0xF59632, hill: 0xCFA04E, tuft: 0xC48430, front: 0xFFA347 },
      winter: { ground: 0x9BC6A4, patch: 0xEEF5F2, tree: 0x5E9E82, hill: 0xA8CEBE, tuft: 0x629678, front: 0xE2F0EC },
    };
    function applySeasonTint() {
      const sp = SEASON_PAL[curSeason] || SEASON_PAL.spring;
      if (treesObj.mat) treesObj.mat.color.setHex(sp.tree);
      const hMesh = hills.children && hills.children[0];
      if (hMesh && hMesh.material) hMesh.material.color.setHex(sp.hill);
      const fMesh = front.children && front.children[0];
      if (fMesh && fMesh.material) fMesh.material.color.setHex(sp.front);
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

    applySeasonTint();
    setZone('coop');
    return { root, parts: { ground, patch, fence, trees, fields, hills, front, flowers, tufts, landmark: landmark.grp }, setGround, setZone, setSkyTone, setCamDist, setWind: (w) => { wind = w; }, setSeason, setBellRinging, setLowDetail, tick };
  }

  g.TP_SCENERY = { build };
})(typeof window !== 'undefined' ? window : globalThis);
