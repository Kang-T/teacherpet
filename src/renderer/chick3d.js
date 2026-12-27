// 티처펫 — 3D 병아리 (three.js, 절차적 애니메이션)
// createChick(THREE, opts) → { group, update(dt, ctl), setLookTarget(v3) }
(function (global) {
  // 쪼기 리듬: 탁(0.18s) → 멈칫 → 탁 → 천천히 복귀 → 쉼
  function peckEnv(t) {
    const p = t % 1.95;
    if (p < 0.14) return Math.sin((p / 0.14) * Math.PI / 2);
    if (p < 0.30) return 1 - ((p - 0.14) / 0.16) * 0.8;
    if (p < 0.46) return 0.2 + Math.sin(((p - 0.30) / 0.16) * Math.PI / 2) * 0.8;
    if (p < 0.78) return 0.2 * (1 - (p - 0.46) / 0.32);
    return 0;
  }
  function createChick(THREE, opts = {}) {
    const P = Object.assign({
      body: 0xFFE352, belly: 0xFFF5C4, beak: 0xFF9438, leg: 0xF7A23A, cheek: 0xFF9DB0, eye: 0x1E1410,
      scale: 1, comb: 0, tail: 0, wattle: 0, // 어린닭·암탉·수탉용 부품 크기 (0이면 없음)
    }, opts);
    const dullMats = [], combMats = [];
    const topBits = [];                       // 볏·머리털 — 머리를 덮는 모자를 쓰면 숨긴다 (모자를 뚫고 나오면 이상하다)
    function registerComb(m) { m.userData.base = m.color.clone(); combMats.push(m); return m; }
    function registerDull(m) { m.userData.base = m.color.clone(); dullMats.push(m); return m; }
    const glbKey = opts.glbKey && global.TP_MODELS && global.TP_MODELS.has(opts.glbKey) ? opts.glbKey : null;
    const glbPart = (name, extra) => glbKey ? global.TP_MODELS.getPart(glbKey, name, extra) : null;
    const L = null;
    const mat = (color, extra = {}) => registerDull(new THREE.MeshPhysicalMaterial(Object.assign({ color, roughness: 0.9, metalness: 0, sheen: 0.8, sheenRoughness: 0.7, sheenColor: new THREE.Color(color).lerp(new THREE.Color(0xFFFFFF), 0.5) }, extra)));
    const hard = (color, extra = {}) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.5, metalness: 0 }, extra));
    const S = (r, w = 32, h = 24) => new THREE.SphereGeometry(r, w, h);

    const group = new THREE.Group();           // 발 밑 원점
    const root = new THREE.Group(); group.add(root);   // 점프·찌그러짐
    const bodyPivot = new THREE.Group(); root.add(bodyPivot); bodyPivot.position.y = 0.55;

    // 몸통 (달걀형 — GLB는 배 색상이 버텍스 컬러에 통합됨)
    const bodyGlb = glbPart('chick_body');
    const body = bodyGlb || new THREE.Mesh(S(0.9), mat(P.body));
    if (bodyGlb) registerDull(body.material);
    else {
      body.scale.set(1, 0.95, 1.02); body.position.y = 0.42;
      const belly = new THREE.Mesh(S(0.7), mat(P.belly)); belly.scale.set(1, 0.85, 0.5); belly.position.set(0, 0.2, 0.58); bodyPivot.add(belly);
    }
    body.castShadow = true; bodyPivot.add(body);
    // 날개
    const wings = [];
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group(); pivot.position.set(side * (L ? L.wing[0] : 0.74), L ? L.wing[1] : 0.7, L ? L.wing[2] : -0.02); bodyPivot.add(pivot);
      const wGlb = glbPart(side < 0 ? 'chick_wing_L' : 'chick_wing_R');
      const w = wGlb || new THREE.Mesh(S(0.4), mat(P.body));
      if (wGlb) registerDull(w.material);
      else { w.scale.set(0.42, 0.95, 0.7); w.position.set(side * 0.1, -0.36, 0.05); }
      w.castShadow = true; pivot.add(w);
      wings.push(pivot);
    }
    // 꼬리 (닭용)
    if (P.tail) {
      const tailGlb = glbPart('chick_tail');
      if (tailGlb) {
        if (P.tail <= 1) registerDull(tailGlb.material);
        bodyPivot.add(tailGlb);
      } else {
        const n = P.tail > 1 ? 5 : 3;
        for (let i = 0; i < n; i++) {
          const col = P.tail > 1 ? [0x2F6B4F, 0x1F4E3A, 0x3E7D5A, 0x24523F, 0x2F6B4F][i] : P.body;
          const f = new THREE.Mesh(S(0.24), P.tail > 1 ? hard(col, { roughness: 0.5 }) : mat(col)); f.scale.set(0.32, 1.35 * P.tail, 0.55);
          const spread = (i - (n - 1) / 2) * 0.16;
          f.position.set(spread, 0.95 + P.tail * 0.35 - Math.abs(spread) * 0.4, -0.95 - Math.abs(spread) * 0.2); f.rotation.x = -0.75 + Math.abs(spread) * 0.3; f.rotation.z = spread * 0.9; bodyPivot.add(f);
        }
      }
    }
    if (P.ruff) {
      const ruffGlb = glbPart('chick_ruff');
      if (ruffGlb) { registerDull(ruffGlb.material); bodyPivot.add(ruffGlb); }
      else { const r = new THREE.Mesh(S(0.86), mat(P.ruff)); r.scale.set(1.0, 0.42, 0.98); r.position.set(0, 1.08, 0.28); bodyPivot.add(r); }
    }
    // 머리
    const neck = new THREE.Group(); neck.position.set(L ? L.neck[0] : 0, L ? L.neck[1] : 1.0, L ? L.neck[2] : 0.28); bodyPivot.add(neck);
    const head = new THREE.Group(); neck.add(head);
    const skullGlb = glbPart('chick_skull');
    const skull = skullGlb || new THREE.Mesh(S(0.98), mat(P.body));
    if (skullGlb) registerDull(skull.material);
    else skull.position.y = 0.6;
    skull.castShadow = true; head.add(skull);
    // 눈
    const eyes = [];
    for (const side of [-1, 1]) {
      const eye = new THREE.Group();
      eye.position.set(side * (L ? L.eye[0] : 0.4), L ? L.eye[1] : 0.7, L ? L.eye[2] : 0.8);
      eye.rotation.y = side * (L ? L.eyeRotY : 0.35); head.add(eye);
      const tag = side < 0 ? 'L' : 'R';
      const ball = glbPart(`chick_eye_${tag}`) || new THREE.Mesh(S(0.24), hard(P.eye, { roughness: 0.12 })); eye.add(ball);
      if (!glbKey) {
        const hl = new THREE.Mesh(S(0.085), hard(0xFFFFFF, { emissive: 0xFFFFFF, emissiveIntensity: L ? 0.55 : 0.8 }));
        hl.position.set(L ? (-0.025 * side) : (-0.07 * side + 0.03), L ? L.eyeR * 0.32 : 0.1, L ? L.eyeR * 0.88 : 0.19);
        eye.add(hl); eye.userData.hl = hl;
        const hl2 = new THREE.Mesh(S(0.04), hard(0xFFFFFF, { emissive: 0xFFFFFF, emissiveIntensity: L ? 0.35 : 0.7 }));
        hl2.position.set(L ? (0.025 * side) : (0.07 * side), L ? -L.eyeR * 0.28 : -0.09, L ? L.eyeR * 0.88 : 0.2);
        eye.add(hl2); eye.userData.hl2 = hl2;
      }
      // 눈꺼풀: 위(졸림·화남)와 아래(웃음)에서 덮는 반구
      const lidTopGlb = glbPart(`chick_lid_top_${tag}`);
      const lidBotGlb = glbPart(`chick_lid_bot_${tag}`);
      const lidMat = lidTopGlb ? registerDull(lidTopGlb.material) : mat(P.body);
      const lidTop = lidTopGlb || new THREE.Mesh(new THREE.SphereGeometry(0.255, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), lidMat);
      if (lidBotGlb) registerDull(lidBotGlb.material);
      const lidBot = lidBotGlb || new THREE.Mesh(new THREE.SphereGeometry(0.255, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), lidMat);
      lidTop.position.z = -0.01; eye.add(lidTop); eye.userData.lidTop = lidTop;
      lidBot.position.z = -0.01; eye.add(lidBot); eye.userData.lidBot = lidBot;
      lidTop.rotation.x = -Math.PI * 0.5 - 1.6; lidBot.rotation.x = Math.PI * 0.5 + 1.6; lidTop.visible = false; lidBot.visible = false; // 기본: 활짝
      // 눈썹
      const brow = new THREE.Mesh(L ? new THREE.BoxGeometry(0.18, 0.045, 0.04) : new THREE.BoxGeometry(0.34, 0.09, 0.07), hard(0x6B4423));
      brow.position.set(side * (L ? L.eye[0] : 0.4), L ? L.browY : 1.06, L ? L.eye[2] : 0.8); brow.rotation.y = side * (L ? L.eyeRotY : 0.35); brow.visible = false; head.add(brow); eye.userData.brow = brow;
      const tearGeo = glbKey ? new THREE.SphereGeometry(0.07, 6, 4) : S(0.07);
      const tear = new THREE.Mesh(tearGeo, hard(0x7EC8FF, { roughness: 0.2, transparent: true, opacity: 0.9 })); tear.scale.set(0.8, 1.3, 0.8); tear.position.set(side * (L ? 0.06 : 0.12), L ? -0.14 : -0.3, L ? 0.09 : 0.16); tear.visible = false; eye.add(tear); eye.userData.tear = tear;
      eyes.push(eye);
      if (!glbKey) {
        const cheek = new THREE.Mesh(S(0.2), hard(P.cheek, { transparent: true, opacity: 0.5, roughness: 1 }));
        cheek.scale.set(1, 0.7, 0.3);
        cheek.position.set(side * (L ? L.eye[0] + 0.04 : 0.62), L ? L.eye[1] - 0.12 : 0.42, L ? L.eye[2] - 0.05 : 0.72); head.add(cheek); eye.userData.cheek = cheek;
      }
    }
    // 부리 (위/아래 — GLB 부리는 +Z가 정면이라 기본 회전각이 0이다)
    const beakBaseRotX = glbKey ? 0 : Math.PI / 2;
    const beakTop = glbPart('chick_beak_top') || new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.36, 24), hard(P.beak, { roughness: 0.45 }));
    beakTop.rotation.x = beakBaseRotX; beakTop.position.set(L ? L.beakTop[0] : 0, L ? L.beakTop[1] : 0.5, L ? L.beakTop[2] : 1.1); head.add(beakTop);
    const beakBot = glbPart('chick_beak_bot') || new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.28, 24), hard(0xE0761F, { roughness: 0.45 }));
    beakBot.rotation.x = beakBaseRotX; beakBot.position.set(L ? L.beakBot[0] : 0, L ? L.beakBot[1] : 0.42, L ? L.beakBot[2] : 1.05); head.add(beakBot);
    // 부리에 문 벌레 (물고 달아나기)
    const heldWorm = new THREE.Group(); heldWorm.position.set(0, L ? L.beakBot[1] : 0.42, L ? L.heldZ : 1.25); heldWorm.visible = false; head.add(heldWorm);
    for (let i = 0; i < 5; i++) {
      const wGeo = glbKey ? new THREE.SphereGeometry(0.075 - i * 0.006, 6, 4) : S(0.075 - i * 0.006);
      const seg = new THREE.Mesh(wGeo, hard(i ? 0xF29AA6 : 0xE87F8E, { roughness: 0.6 }));
      seg.position.set((i - 2) * 0.1, 0, 0); heldWorm.add(seg);
    }
    // 머리털 / 볏
    if (P.comb) {
      const combGlb = glbPart('chick_comb');
      if (combGlb) { registerComb(combGlb.material); head.add(combGlb); topBits.push(combGlb); }
      else {
        const n = 4;
        for (let i = 0; i < n; i++) {
          const k = 1 - Math.abs(i - (n - 1) / 2) / n; // 가운데가 크게
          const c = new THREE.Mesh(S(0.19 * P.comb * (0.7 + k * 0.6)), registerComb(hard(0xE8323C, { roughness: 0.55 })));
          c.scale.set(0.55, 1.25, 0.9); c.position.set(0, 1.45 + k * 0.12 * P.comb, 0.42 - i * 0.26); c.rotation.z = (i - (n - 1) / 2) * 0.12; head.add(c); topBits.push(c);
        }
      }
    } else {
      const tuftGlb = glbPart('chick_tuft');
      if (tuftGlb) { registerDull(tuftGlb.material); head.add(tuftGlb); topBits.push(tuftGlb); }
      else for (let i = 0; i < 3; i++) { const t = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.3, 12), mat(0xF2C230)); t.position.set((i - 1) * 0.1, 1.62, -0.05 + (i - 1) * 0.05); t.rotation.z = (i - 1) * 0.35; t.rotation.x = -0.2; head.add(t); topBits.push(t); }
    }
    if (P.wattle) {
      const wGlb = glbPart('chick_wattle');
      if (wGlb) { registerComb(wGlb.material); head.add(wGlb); }
      else { const w = new THREE.Mesh(S(0.13 * P.wattle), registerComb(hard(0xE8323C, { roughness: 0.55 }))); w.scale.set(0.6, 1.2, 0.6); w.position.set(0, 0.2, 0.95); head.add(w); }
    }
    // 다리·발
    const legs = [];
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group(); pivot.position.set(side * (L ? L.leg[0] : 0.3), L ? L.leg[1] : 0.6, L ? L.leg[2] : 0.08); root.add(pivot);
      const legGlb = glbPart(side < 0 ? 'chick_leg_L' : 'chick_leg_R');
      if (legGlb) pivot.add(legGlb);
      else {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.6, 12), hard(P.leg)); leg.position.y = -0.3; pivot.add(leg);
        for (let t = -1; t <= 1; t++) { const toe = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.065, 0.36, 10), hard(P.leg)); toe.rotation.x = Math.PI / 2; toe.rotation.y = t * 0.55; toe.position.set(t * 0.13, -0.6, 0.16); pivot.add(toe); }
      }
      legs.push(pivot);
    }
    group.scale.setScalar(P.scale);

    // ---- 애니메이션 상태 ----
    // 저사양 드로우콜 절감: GLB 모델에서 고정된 정적 파츠를 단일 메시로 병합 (버텍스 컬러·재질 틴트 유지)
    if (glbKey && window.TP_BATCH && window.TP_BATCH.mergeGlbParts) {
      const mParts = (arr, opts) => window.TP_BATCH.mergeGlbParts(THREE, arr, opts);
      const bodyKids = bodyPivot.children.filter((c) => c.isMesh && (c === body || c.name === 'chick_ruff' || (P.tail <= 1 && c.name === 'chick_tail')));
      if (bodyKids.length > 1) {
        const mb = mParts(bodyKids);
        if (mb) { registerDull(mb.material); bodyPivot.add(mb); }
      }
      const eyeBalls = [];
      for (const eg of eyes) {
        const eb = eg.children.find((c) => c.isMesh && c.name && c.name.startsWith('chick_eye_'));
        if (!eb) continue;
        eg.updateMatrix(); eb.updateMatrix();
        const tmp = eb.clone(); tmp.geometry = eb.geometry.clone();
        tmp.matrix.copy(eg.matrix).multiply(eb.matrix); tmp.matrixAutoUpdate = false;
        tmp.position.setFromMatrixPosition(tmp.matrix); tmp.quaternion.setFromRotationMatrix(tmp.matrix); tmp.scale.setFromMatrixScale(tmp.matrix);
        tmp.updateMatrix(); eyeBalls.push({ orig: eb, tmp });
      }
      if (eyeBalls.length === 2) {
        const me = mParts(eyeBalls.map((x) => x.tmp), { roughness: 0.12 });
        const dropEye = (x) => { if (x.orig.parent) x.orig.parent.remove(x.orig); x.orig.geometry.dispose(); x.orig.material.dispose(); };
        if (me) { eyeBalls.forEach(dropEye); head.add(me); }
      }
      const skullMesh = head.children.find((c) => c.isMesh && c.name === 'chick_skull');
      if (skullMesh && beakBot && beakBot.isMesh && beakBot.name === 'chick_beak_bot') {
        const ms = mParts([skullMesh, beakBot]);
        if (ms) { registerDull(ms.material); head.add(ms); }
      }
      const combMesh = head.children.find((c) => c.isMesh && c.name === 'chick_comb');
      const watMesh = head.children.find((c) => c.isMesh && c.name === 'chick_wattle');
      if (combMesh && watMesh) {
        const mc = mParts([combMesh, watMesh]);
        if (mc) {
          registerComb(mc.material);
          head.add(mc);
          const ci = topBits.indexOf(combMesh);
          if (ci >= 0) topBits[ci] = mc;
        }
      }
    }
    const st = { t: 0, phase: 0, actT: 0, lastAnim: '', bob: 0, roll: 0, blinkAt: 2 + Math.random() * 3, blink: 0, look: new THREE.Vector3(0, 1.5, 5), lookSmooth: new THREE.Vector3(0, 1.5, 5), yaw: 0, yawTarget: 0, squash: 0, squashV: 0, beakOpen: 0 };
    const lerp = (a, b, k) => a + (b - a) * k;
    const tmp = new THREE.Vector3();

    function update(dt, ctl) {
      // ctl: { anim, moving(0..1), dir(-1|1), speed, jumpY, lookTarget(v3 world) }
      st.t += dt;
      const a = ctl.anim || 'idle';
      if (a !== st.lastAnim) { st.actT = 0; st.lastAnim = a; } else st.actT += dt;
      const mood = ctl.mood || { valence: 0, arousal: 0.5, sleepy: 0 };
      // 방향 전환은 몸을 부드럽게 돌려서
      // rotation.y = θ 이면 정면(+z)이 (sinθ, 0, cosθ)를 향한다 → +x로 가려면 θ > 0
      const face = ctl.dir > 0 ? 1 : -1;
      st.yawTarget = face * 0.8;                          // 서 있을 땐 얼굴이 보이는 3/4
      if (ctl.moving > 0.5) st.yawTarget = face * 1.3;    // 걸을 땐 진행 방향(거의 옆모습)
      if (a === 'beg') st.yawTarget = face * 0.5;
      if (a === 'sleep' || a === 'brood' || a === 'roost' || a === 'wail') st.yawTarget = face * 0.7;
      // 땅을 쪼거나 긁을 때는 몸을 덜 틀어 정면에 가깝게 — 옆을 보며 쪼면 어색하다
      if (a === 'scratch') st.yawTarget = face * 0.5;
      if (a === 'peck' || a === 'eat' || a === 'drink') st.yawTarget = face * 0.4;
      if (a === 'peckat') st.yawTarget = face * 0.7;
      if (a === 'cock') st.yawTarget = face * 0.6;
      if (a === 'alert' || a === 'guard' || a === 'crouch') st.yawTarget = face * 0.55;
      if (a === 'tidbit') st.yawTarget = face * 0.8;
      if (a === 'huddle') st.yawTarget = face * 0.45;
      if (a === 'dustbath' || a === 'sunbathe') st.yawTarget = face * 0.6;
      if (a === 'squat') st.yawTarget = face * 0.75;
      if (a === 'ecstatic' || a === 'stomp') st.yawTarget = face * 0.5;
      if (a === 'pet') st.yawTarget = face * 0.55;
      if (a === 'scold' || a === 'startle' || a === 'flutter') st.yawTarget = face * 0.4;
      if (a === 'crow' || a === 'happy' || a === 'jump') st.yawTarget = face * 0.9;
      // 실제로 움직이고 있으면 무조건 가는 쪽을 본다 — 동작별 자세보다 이것이 우선이다.
      // (마당이 깊어져 앞뒤로도 달리는데, 옆을 본 채 달리면 미끄러지는 것처럼 보인다)
      if (ctl.heading !== undefined && ctl.heading !== null) st.yawTarget = ctl.heading;

      // 각도 차이를 -π~π 로 접어서 가까운 쪽으로 돈다.
      // 안 그러면 앞뒤로 방향을 바꿀 때 몸이 반대로 한 바퀴 돈다.
      let dYaw = st.yawTarget - st.yaw;
      while (dYaw > Math.PI) dYaw -= Math.PI * 2;
      while (dYaw < -Math.PI) dYaw += Math.PI * 2;
      st.yaw += dYaw * (1 - Math.exp(-dt * 6));
      root.rotation.y = st.yaw;

      // ── 땅 긁기 (활동 시간의 34%. 닭다움의 핵심)
      //    쫀다 → 쫀 자리로 올라선다 → 오른발·왼발로 뒤로 긁는다 → 뒤로 물러선다 → 고개 기울여 확인
      let scratchZ = 0, scratchPitch = null, scratchYaw = null, neckDown = 0, neckUp = 0;
      if (a === 'scratch') {
        const T = st.actT % 3.0;
        if (T < 0.45) {                       // ① 앞을 한 번 쫀다 — 부리가 땅에 닿는다
          const k = Math.sin((T / 0.45) * Math.PI);
          scratchPitch = 0.25 + k * 0.7; scratchYaw = 0;
          bodyPivot.rotation.x = 0.1 + k * 0.62;
          neckDown = k;
        } else if (T < 0.8) {                 // ② 쫀 자리로 한 걸음 올라선다
          const k = (T - 0.45) / 0.35;
          scratchZ = k * 0.32; scratchPitch = 0.45; scratchYaw = 0;
          bodyPivot.rotation.x = 0.16;
          legs[0].rotation.x = Math.sin(k * Math.PI) * 0.55;
        } else if (T < 1.85) {                // ③ 오른발·왼발 교대로 뒤로 긁기 (오른발 먼저)
          const k = (T - 0.8) / 0.35;         // 0~3 구간
          const idx = Math.floor(k);          // 0=오른, 1=왼, 2=오른
          const f = k - idx;
          const leg = legs[idx % 2 === 0 ? 0 : 1];
          leg.rotation.x = -Math.sin(f * Math.PI) * 1.25;          // 뒤로 차낸다
          legs[idx % 2 === 0 ? 1 : 0].rotation.x = Math.sin(f * Math.PI) * 0.2;
          scratchZ = 0.32 - f * 0.05;
          scratchPitch = 0.55; scratchYaw = 0;
          bodyPivot.rotation.x = 0.3; neckDown = 0.35;
          bodyPivot.rotation.z = (idx % 2 === 0 ? -1 : 1) * Math.sin(f * Math.PI) * 0.1;
        } else if (T < 2.25) {                // ④ 뒤로 물러선다 (파낸 곳이 발밑에 가려지므로)
          const k = (T - 1.85) / 0.4;
          scratchZ = 0.27 * (1 - k) - k * 0.2;
          scratchPitch = 0.4 - k * 0.2;
          bodyPivot.rotation.x = 0.14 * (1 - k);
          legs[0].rotation.x = Math.sin(k * Math.PI) * 0.35; legs[1].rotation.x = Math.sin(k * Math.PI) * 0.35;
        } else {                              // ⑤ 고개를 들어 주변을 살핀다 (이때는 커서를 쫓는다)
          scratchZ = -0.2;
          scratchPitch = null; scratchYaw = null;   // 시선 자유
        }
        root.position.z = scratchZ;
      } else if (root.position.z !== 0) root.position.z = lerp(root.position.z, 0, 1 - Math.exp(-dt * 8));

      // 걷기: 다리 교차 + 몸 좌우 흔들림 + 살짝 통통
      st.phase += dt * (a === 'walk' ? 9 : 0) * (ctl.speed || 1);
      const run = (ctl.speed || 1) > 1.5 ? 1 : 0;
      const mv = ctl.moving || 0;
      const sw = Math.sin(st.phase);
      // 다쳤으면 한쪽 다리를 끌고 몸이 기운다
      const hurt = ctl.hurt ? 1 : 0;
      legs[0].rotation.x = sw * 0.7 * mv * (1 - hurt * 0.75);
      legs[1].rotation.x = -sw * 0.7 * mv;
      bodyPivot.rotation.z = -sw * 0.08 * mv + hurt * (0.13 + Math.max(0, sw) * 0.12);
      bodyPivot.rotation.x = 0.05 * mv + 0.22 * run * mv;
      let hop = Math.abs(Math.cos(st.phase)) * 0.06 * mv;
      if (a === 'stomp') { const k = Math.sin(st.t * 16); legs[0].rotation.x = k * 0.9; legs[1].rotation.x = -k * 0.9; hop = Math.abs(k) * 0.12; }
      if (a === 'ecstatic') { hop = Math.abs(Math.sin(st.t * 14)) * 0.25; bodyPivot.rotation.z = Math.sin(st.t * 14) * 0.12; }

      // 숨쉬기
      const br = Math.sin(st.t * 2.4) * 0.018;
      // 아프면 깃털을 부풀려 몸이 커 보인다
      st.ill = lerp(st.ill || 0, ctl.sick ? 1 : 0, 1 - Math.exp(-dt * 2.5));
      let sy = (1 + br) * (1 + st.ill * 0.05), sx = (1 - br * 0.5) * (1 + st.ill * 0.1);
      // 착지 찌그러짐 (스프링) — 1/60초씩 잘게 나눠 계산한다.
      // 한 번에 dt 만큼 계산하면 화면이 느릴 때(dt 0.1초, 초당 10장 이하) 이 스프링이 출렁일수록 커져서,
      // 착지한 병아리가 화면을 덮을 만큼 부풀었다 (CI 에서 발견, 2026-10-03 — 느린 크롬북에서도 생길 수 있었다).
      for (let rem = dt; rem > 1e-6; rem -= 1 / 60) {
        const h = Math.min(rem, 1 / 60);
        st.squashV += (-st.squash * 140 - st.squashV * 14) * h; st.squash += st.squashV * h;
      }
      st.squash = Math.max(-0.5, Math.min(0.5, st.squash));
      sy *= 1 - st.squash; sx *= 1 + st.squash * 0.7;
      // 앉기(잠·품기): 몸을 찌그러뜨리지 않고 다리를 접어 몸을 내린다
      // 옆으로 눕는 자세(햇볕·모래목욕 4단계)는 몸 전체를 굴린다
      const P = ctl.phase || 0;
      const lieTarget = (a === 'dustbath' && P >= 0.66 && P < 0.9) ? 1 : 0;
      st.roll = lerp(st.roll, lieTarget, 1 - Math.exp(-dt * 4));
      const squat = a === 'brood' || a === 'sleep' || a === 'roost' || a === 'wail' || a === 'squat' || a === 'sunbathe' || a === 'crouch' || a === 'huddle' || a === 'sick'
        || (a === 'dustbath' && P >= 0.18 && P < 0.66);
      st.squat = lerp(st.squat || 0, squat ? 1 : 0, 1 - Math.exp(-dt * 5));
      if (a === 'sleep') { const b2 = Math.sin(st.t * 1.1) * 0.02; sy = 1 + b2; sx = 1 - b2 * 0.5; }
      for (const l of legs) {
        l.visible = st.squat < 0.7;
        if (a === 'carry') l.rotation.x = 0.6 + Math.sin(st.t * 7 + (l === legs[0] ? 0 : 1.5)) * 0.25;
        else if (a === 'flutter') l.rotation.x = -0.35 + Math.sin(st.t * 12 + (l === legs[0] ? 0 : 1)) * 0.15;   // 다리를 앞으로 뻗어 착지 준비
      }
      if (a === 'scold') { sx *= 1.04; sy *= 0.96; }
      root.scale.set(sx, sy, sx);
      // 옆으로 누울 때는 몸 중심(y≈1.0)을 축으로 굴리고, 가라앉지 않게 들어 올린다
      const lieAng = st.roll * 1.05;
      const CY = 1.0;
      root.position.y = (ctl.jumpY || 0) + hop - st.squat * 0.5 + st.roll * (CY - Math.cos(lieAng) * CY) + st.roll * 0.12 + (st.tiptoe || 0) * 0.22;
      root.rotation.z = lieAng * (ctl.dir > 0 ? 1 : -1);
      if (a === 'shake') { const k = Math.min(1, st.actT / 0.9); root.rotation.z += Math.sin(st.t * 30) * 0.1 * (1 - k); bodyPivot.rotation.z += Math.sin(st.t * 30 + 1) * 0.16 * (1 - k); }
      if (st.roll > 0.5) for (const l of legs) l.visible = false;
      // 스트레칭: 같은 쪽 다리를 뒤로 뻗는다
      if (a === 'stretch') { const k = Math.sin(Math.min(1, st.actT / 1.2) * Math.PI); legs[1].rotation.x = -k * 1.1; }
      bodyPivot.rotation.z += (a === 'pet' ? Math.sin(st.t * 3) * 0.06 : 0) + (a === 'scold' ? Math.sin(st.t * 30) * 0.03 : 0);

      // 머리 hold–thrust: 걷는 동안 머리를 공간의 한 점에 "정지"시켰다가 탄도처럼 앞으로 내던진다.
      // (닭의 눈은 눈구멍에 고정되어 있어 머리 자체로 시야를 안정시킨다. 등속 보간이면 닭처럼 안 보인다.)
      if (a === 'walk' && mv > 0.3) {
        const f = ((st.phase / (Math.PI * 2)) % 1 + 1) % 1;
        const back = f < 0.72 ? f / 0.72 : 1 - (f - 0.72) / 0.28;   // 천천히 뒤로 → 순간 앞으로
        st.bob = back;
        neck.position.z = (L ? L.neck[2] : 0.28) - back * 0.26;
        neck.position.y = (L ? L.neck[1] : 1.0) + back * 0.04;
      } else if (st.bob > 0.001) {
        st.bob = lerp(st.bob, 0, 1 - Math.exp(-dt * 10));
        neck.position.z = 0.28 - st.bob * 0.34; neck.position.y = 1.0 + st.bob * 0.05;
      }
      // 땅을 쫄 때는 목을 앞·아래로 길게 뺀다
      st.neck = lerp(st.neck || 0, neckDown, 1 - Math.exp(-dt * 14));
      st.neckUp = lerp(st.neckUp || 0, neckUp, 1 - Math.exp(-dt * 8));
      if (st.neck > 0.002) { neck.position.z = 0.28 + st.neck * 0.5; neck.position.y = 1.0 - st.neck * 0.42; }
      else if (st.neckUp > 0.002) { neck.position.y = 1.0 + st.neckUp * 0.52; neck.position.z = 0.28 - st.neckUp * 0.1; }

      // 머리: 시선 따라가기 (제한된 yaw/pitch), 자는 중엔 숙임
      if (ctl.lookTarget) st.look.copy(ctl.lookTarget);
      st.lookSmooth.lerp(st.look, 1 - Math.exp(-dt * 4));
      neck.getWorldPosition(tmp);
      const local = tmp.sub(st.lookSmooth).multiplyScalar(-1); // 목 → 목표
      // 월드 → 몸 기준으로 회전
      const inv = new THREE.Quaternion(); bodyPivot.getWorldQuaternion(inv); inv.invert(); local.applyQuaternion(inv);
      let hy = Math.atan2(local.x, local.z), hp = -Math.atan2(local.y, Math.hypot(local.x, local.z));
      const hyRaw = hy, hpRaw = hp;
      hy = Math.max(-1.0, Math.min(1.0, hy)); hp = Math.max(-0.5, Math.min(0.6, hp));
      let targetPitch = hp, targetYaw = hy, targetRoll = 0;
      if (a === 'peck') { const k = Math.max(0, Math.sin(st.t * 9)); targetPitch = 0.85 * k + 0.2; targetYaw = 0; bodyPivot.rotation.x = 0.68 * k + 0.1; neckDown = k; }
      if (a === 'sleep') { targetPitch = 0.42 + Math.sin(st.t * 1.1) * 0.03; targetYaw = 0.25 * (ctl.dir > 0 ? 1 : -1); targetRoll = 0.04; }
      if (a === 'pet') { targetPitch = 0.15; targetRoll = Math.sin(st.t * 3) * 0.22; }
      if (a === 'scold') { targetPitch = -0.15; targetYaw = Math.sin(st.t * 24) * 0.25; targetRoll = 0; }
      if (a === 'happy' || a === 'jump') { targetPitch = -0.35; }
      if (a === 'crow') { targetPitch = -0.7; targetYaw = 0; bodyPivot.rotation.x = -0.15; }
      if (a === 'eat') { const k = Math.max(0, Math.sin(st.t * 5)); targetPitch = 0.7 * k + 0.25; targetYaw = 0; bodyPivot.rotation.x = 0.55 * k + 0.08; neckDown = k * 0.8; }
      if (a === 'drink') { const k = Math.sin(st.t * 3); targetPitch = k > 0 ? 0.6 * k : -0.55 * -k; targetYaw = 0; bodyPivot.rotation.x = k > 0 ? 0.15 * k : -0.05 * -k; }
      if (a === 'sad') { targetPitch = 0.45; targetRoll = Math.sin(st.t * 1.2) * 0.08; }
      if (a === 'brood') { targetPitch = 0.15; targetRoll = Math.sin(st.t * 0.8) * 0.06; }
      if (a === 'carry') { targetPitch = -0.2; targetRoll = Math.sin(st.t * 6) * 0.1; }
      if (a === 'flutter') { targetPitch = -0.45; targetRoll = Math.sin(st.t * 9) * 0.14; targetYaw = 0; }
      if (a === 'preen') { targetYaw = 1.25 * (Math.sin(st.t * 0.9) > 0 ? 1 : -1); targetPitch = 0.55 + Math.sin(st.t * 9) * 0.08; targetRoll = 0.2; }
      if (a === 'nuzzle') { targetPitch = 0.75 + Math.sin(st.t * 5) * 0.1; targetYaw = 0.3 * Math.sin(st.t * 2.5); }
      if (a === 'startle') { targetPitch = -0.35; targetYaw = Math.sin(st.t * 30) * 0.15; }
      if (a === 'scratch' && scratchPitch !== null) { targetPitch = scratchPitch; targetYaw = scratchYaw; }
      // 모래 목욕 5단계 (Vestergaard 1982): 자리 파기 → 부리로 흙 긁어모으기 → 날개 떨어 먼지 튕기기 → 옆으로 누워 문지르기 → 일어나 털기
      if (a === 'dustbath') {
        const P = ctl.phase || 0;
        if (P < 0.18) { targetPitch = 0.7; targetYaw = Math.sin(st.t * 4) * 0.3; }
        else if (P < 0.4) { targetPitch = 0.85 + Math.sin(st.t * 7) * 0.12; targetYaw = Math.sin(st.t * 3.5) * 0.5; }
        else if (P < 0.66) { targetPitch = 0.35; targetYaw = Math.sin(st.t * 11) * 0.2; targetRoll = Math.sin(st.t * 11) * 0.1; }
        else if (P < 0.9) { targetPitch = 0.15; targetYaw = Math.sin(st.t * 2.5) * 0.45; targetRoll = -0.35; }
        else { targetPitch = -0.1; targetRoll = Math.sin(st.t * 26) * 0.18; }
      }
      // 햇볕 쬐기: 옆으로 누워 한쪽 날개를 펼치고 깃털을 세운다 (초보자가 죽은 줄 알고 놀라는 자세)
      if (a === 'sunbathe') { targetPitch = -0.5 + Math.sin(st.t * 0.6) * 0.06; targetRoll = Math.sin(st.t * 0.5) * 0.12; targetYaw = 0; }   // 고개를 젖혀 볕을 받는다
      // 날개·다리 동시 뻗기: 같은 쪽 날개와 다리를 뒤로 쭉
      if (a === 'stretch') { const k = Math.sin(Math.min(1, st.actT / 1.2) * Math.PI); targetPitch = -0.2 * k; targetRoll = 0.18 * k; }
      // submissive squat: 몸을 낮추고 날개를 살짝 벌린다 (첫 산란 임박 신호)
      if (a === 'squat') { targetPitch = 0.25; targetRoll = 0; }
      // 지상 경보 / 경계: 목을 길게 빼고 꼿꼿이 서서 좌우를 훑는다
      if (a === 'alert' || a === 'guard') {
        targetPitch = -0.3; targetYaw = Math.sin(st.t * (a === 'alert' ? 2.6 : 1.3)) * 0.85; targetRoll = 0;
        neckUp = a === 'alert' ? 1 : 0.7;
      }
      // 공중 경보: 납작 웅크리고 하늘을 올려다본다
      if (a === 'crouch') { targetPitch = -0.95 + Math.sin(st.t * 1.6) * 0.08; targetYaw = Math.sin(st.t * 0.9) * 0.3; }
      // 먹이 부르기(tidbitting): 먹이를 집었다 떨어뜨리며 머리를 까딱까딱, 부리로 운다
      if (a === 'tidbit') { const k = Math.max(0, Math.sin(st.t * 7)); targetPitch = 0.8 * k - 0.1; targetYaw = 0; bodyPivot.rotation.x = 0.45 * k; neckDown = k * 0.8; }
      // 병아리들이 서로 붙어 뭉친다
      // 눈앞의 것을 쫀다 — 목표를 정확히 겨누고, 빠르게 찍고 멈칫했다가 천천히 돌아온다.
      // (일정한 사인파로 흔들면 쪼는 게 아니라 인사하는 것처럼 보인다)
      if (a === 'peckat') {
        const strike = peckEnv(st.actT);
        const aimP = Math.max(-1.0, Math.min(1.5, hpRaw));      // 클램프를 풀어 실제 지점을 겨눈다
        targetPitch = aimP + strike * 0.5;
        targetYaw = Math.max(-1.2, Math.min(1.2, hyRaw));
        targetRoll = 0;
        if (aimP < -0.12) {
          // 높이 있는 것을 쪼려 애쓴다 — 몸을 세우고 목을 위로 쭉 뻗는다
          const up = Math.min(1, -aimP / 0.9);
          bodyPivot.rotation.x = -0.18 * up - strike * 0.12;
          neckUp = 0.5 + up * 0.7 + strike * 0.3;
          st.tiptoe = up;
        } else {
          const lean = Math.max(0, aimP) * 0.4 + strike * 0.28;
          bodyPivot.rotation.x = 0.08 + lean;
          neckDown = Math.max(0, aimP) * 0.55 + strike * 0.45;
          st.tiptoe = 0;
        }
      } else st.tiptoe = lerp(st.tiptoe || 0, 0, 1 - Math.exp(-dt * 8));
      // 고개 갸웃 — 한쪽 눈으로 대상을 뜯어본다 (닭이 궁금할 때 하는 진짜 동작)
      // 몸 털기 — 머리부터 꼬리까지 파도처럼 부르르 (닭이 수시로 한다)
      if (a === 'shake') { const k = Math.min(1, st.actT / 0.9); targetRoll = Math.sin(st.t * 34) * 0.35 * (1 - k); targetPitch = -0.1; }
      if (a === 'cock') { targetRoll = (Math.sin(st.t * 0.9) > 0 ? 1 : -1) * 1.05; targetPitch = 0.12; }
      if (a === 'huddle') { targetPitch = 0.12; targetRoll = Math.sin(st.t * 1.1) * 0.05; targetYaw = Math.sin(st.t * 0.7) * 0.15; }
      // 아픔: 고개를 몸쪽으로 파묻고 거의 움직이지 않는다
      if (a === 'sick') { targetPitch = 0.42 + Math.sin(st.t * 0.7) * 0.05; targetYaw = Math.sin(st.t * 0.35) * 0.1; targetRoll = 0; }
      // 더위: 날개를 몸에서 떼고 부리를 벌려 헐떡인다
      if (a === 'pant') { targetPitch = -0.05; targetYaw = Math.sin(st.t * 0.9) * 0.2; }
      if (a === 'ecstatic') { targetPitch = -0.45 + Math.sin(st.t * 12) * 0.15; targetRoll = Math.sin(st.t * 8) * 0.3; }
      if (a === 'wail') { targetPitch = 0.35 + Math.sin(st.t * 3) * 0.25; targetYaw = Math.sin(st.t * 2.2) * 0.6; targetRoll = Math.sin(st.t * 2.2) * 0.2; }
      if (a === 'stomp') { targetPitch = 0.1; targetYaw = Math.sin(st.t * 16) * 0.35; }
      if (a === 'roost') { targetPitch = -0.1; targetRoll = Math.sin(st.t * 1.5) * 0.06; }
      if (a === 'beg') { targetRoll = Math.sin(st.t * 5) * 0.12; }
      if (a === 'idle' && ctl.curious) { targetRoll = Math.sin(st.t * 1.7) * 0.18; }
      if (a === 'idle' || a === 'walk') { targetPitch += Math.max(0, -mood.valence) * 0.25 - Math.max(0, mood.arousal - 0.6) * 0.1; }
      head.rotation.y = lerp(head.rotation.y, targetYaw, 1 - Math.exp(-dt * 6));
      head.rotation.x = lerp(head.rotation.x, targetPitch, 1 - Math.exp(-dt * 6));
      head.rotation.z = lerp(head.rotation.z, targetRoll, 1 - Math.exp(-dt * 4));

      // 날개
      let wing = L ? 0.02 : 0.15;
      if (a === 'walk') wing = 0.15 + Math.abs(sw) * 0.1;
      if (a === 'flap' || a === 'happy' || a === 'jump' || a === 'crow' || a === 'beg') wing = 0.6 + Math.sin(st.t * 22) * 0.55;
      if (a === 'walk' && run) wing = 0.5 + Math.abs(sw) * 0.35;
      if (a === 'sleep') wing = 0.05;
      if (a === 'pet') wing = 0.25 + Math.sin(st.t * 3) * 0.1;
      if (a === 'scold' || a === 'startle') wing = 1.1;
      if (a === 'ecstatic') wing = 1.0 + Math.sin(st.t * 30) * 0.7;
      if (a === 'wail') wing = -0.15 + Math.sin(st.t * 3) * 0.1;
      if (a === 'stomp') wing = 0.8 + Math.abs(Math.sin(st.t * 16)) * 0.4;
      if (a === 'roost') wing = 0.12;
      if (a === 'preen') wing = 0.45 + Math.max(0, Math.sin(st.t * 0.9)) * 0.4;
      if (a === 'scratch') wing = 0.1;
      if (a === 'peckat') wing = 0.12 + (st.tiptoe || 0) * (0.5 + Math.abs(Math.sin(st.t * 16)) * 0.6);   // 높은 걸 노릴 땐 날개로 균형을 잡는다
      if (a === 'cock') wing = 0.08;
      if (a === 'shake') { const k = Math.min(1, st.actT / 0.9); wing = 0.25 + Math.abs(Math.sin(st.t * 30)) * 0.5 * (1 - k); }
      if (a === 'alert' || a === 'guard') wing = 0.05;
      if (a === 'crouch') wing = 0.0;
      if (a === 'huddle') wing = 0.08;
      if (a === 'sick') wing = 0.02;
      if (a === 'pant') wing = 0.75;      // 날개를 벌려 열을 뺀다
      if (a === 'tidbit') wing = 0.2 + Math.max(0, Math.sin(st.t * 7)) * 0.25;
      if (a === 'squat') wing = 0.45;
      if (a === 'dustbath') {
        const P = ctl.phase || 0;
        if (P < 0.4) wing = 0.3;
        else if (P < 0.66) wing = 0.9 + Math.sin(st.t * 30) * 0.8;      // 날개를 떨어 흙을 튕겨 올린다
        else if (P < 0.9) wing = 1.15 + Math.sin(st.t * 6) * 0.25;
        else wing = 0.8 + Math.sin(st.t * 28) * 0.7;
      }
      if (a === 'sunbathe') wing = 1.75 + Math.sin(st.t * 0.9) * 0.08;   // 양 날개를 활짝 펴고 깃털을 세워 볕을 쬔다
      if (a === 'stretch') wing = 0.15 + Math.sin(Math.min(1, st.actT / 1.2) * Math.PI) * 1.5;
      if (a === 'sad') wing = -0.1;
      if (a === 'brood') wing = 0.35;
      if (a === 'carry') wing = 0.9 + Math.sin(st.t * 18) * 0.3;
      if (a === 'flutter') wing = 1.25 + Math.sin(st.t * 34) * 0.75;   // 날개를 크게 퍼덕여 낙하를 늦춘다
      wing -= Math.max(0, -mood.valence) * 0.2;
      wings[0].rotation.z = -wing; wings[1].rotation.z = wing;
      // 햇볕 쬐기: 날개를 뒤로도 살짝 젖혀 넓게 편다
      st.sun = lerp(st.sun || 0, a === 'sunbathe' ? 1 : 0, 1 - Math.exp(-dt * 4));
      if (st.sun > 0.002) { wings[0].rotation.x = st.sun * 0.45; wings[1].rotation.x = st.sun * 0.45; }
      else if (wings[0].rotation.x !== 0) { wings[0].rotation.x = 0; wings[1].rotation.x = 0; }

      // 더러우면 깃털이 칙칙해진다 (모래 목욕을 하면 다시 반짝인다)
      const dull = Math.min(1, ctl.dull || 0);
      if (Math.abs((st.dull || 0) - dull) > 0.01) {
        st.dull = dull;
        for (const m of dullMats) { m.color.copy(m.userData.base).lerp(new THREE.Color(0x8A7C66), dull * 0.45); if ('sheen' in m) m.sheen = 0.8 * (1 - dull * 0.8); }
      }
      // 볏이 창백해진다 — 아픈 닭의 대표 신호
      if (Math.abs((st.illShown || 0) - (st.ill || 0)) > 0.02) {
        st.illShown = st.ill || 0;
        for (const m of combMats) m.color.copy(m.userData.base).lerp(new THREE.Color(0xE8A9A2), st.illShown * 0.85);
      }
      // 표정: 기분 → 눈꺼풀·눈썹·볼
      // 보통(-0.25~0.25)은 무표정. 그 밖에서만 표정이 나타나고, 커질수록 과장된다
      const v = mood.valence;
      let smile = v > 0.25 ? Math.min(1, (v - 0.25) / 0.5) : 0;
      if (a === 'pet' || a === 'happy' || a === 'jump' || a === 'ecstatic' || (a === 'eat' && v > -0.2)) smile = Math.max(smile, 0.9);
      const droop = Math.max(0, mood.sleepy - 0.45) * 1.8 + (a === 'sleep' ? 1 : 0);
      const angry = (v < -0.3 && mood.arousal > 0.45 && a !== 'wail') || a === 'scold' || a === 'stomp' ? Math.min(1, 0.5 + (-v)) : 0;
      const sad = (v < -0.25 && !angry) || a === 'wail' ? Math.min(1, Math.max(a === 'wail' ? 1 : 0, 0.4 + (-v - 0.25) / 0.5)) : 0;
      for (const e of eyes) {
        const side = Math.sign(e.position.x);
        const topT = -Math.PI * 0.5 - 1.6 + Math.min(1, droop + angry * 0.6 + sad * 0.25) * 1.55;
        const botT = Math.PI * 0.5 + 1.6 - Math.min(1, smile) * 1.6;
        e.userData.lidTop.rotation.x = lerp(e.userData.lidTop.rotation.x, topT, 1 - Math.exp(-dt * 8));
        e.userData.lidBot.rotation.x = lerp(e.userData.lidBot.rotation.x, botT, 1 - Math.exp(-dt * 8));
        e.userData.lidTop.visible = !(topT < -2.95);
        e.userData.lidBot.visible = !(botT > 2.95);
        const br = e.userData.brow; br.visible = angry > 0.15 || sad > 0.15;
        const target = angry > 0.15 ? side * 0.75 * angry : -side * 0.65 * sad; // 안쪽 내려감(화) / 안쪽 올라감(슬픔)
        br.rotation.z = lerp(br.rotation.z, target, 1 - Math.exp(-dt * 6)); br.position.y = (L ? L.browY : 1.06) - angry * (L ? 0.06 : 0.12) + sad * (L ? 0.03 : 0.06);
        e.userData.tear.visible = sad > 0.6 && Math.sin(st.t * 2) > -0.3;
        const covered = Math.max(smile, droop, angry * 0.6) > 0.7 || a === 'sleep';
        if (e.userData.hl) e.userData.hl.visible = !covered;
        if (e.userData.hl2) e.userData.hl2.visible = !covered;
        // 집중: 눈을 조금 키우고 하이라이트를 줄여 동공이 커진 느낌을 낸다
        const f = st.focus;
        e.scale.x = 1 + f * 0.2; e.scale.z = 1 + f * 0.2;
        if (e.userData.hl) e.userData.hl.scale.setScalar(1 - f * 0.45);
        if (e.userData.hl2) e.userData.hl2.scale.setScalar(1 - f * 0.55);
        if (!L && e.userData.cheek) e.userData.cheek.material.opacity = 0.12 + smile * 0.55;
      }
      // 집중도 (커서를 노려볼 때)
      st.focus = lerp(st.focus || 0, (a === 'peckat' || a === 'cock' || a === 'gopeckat' || ctl.focus) ? 1 : 0, 1 - Math.exp(-dt * 7));
      // 눈 깜빡임 / 감기
      st.blinkAt -= dt;
      if (st.blinkAt < 0) { st.blink = 0.14; st.blinkAt = (2 + Math.random() * 4) * (1 + st.focus * 1.8); }
      st.blink = Math.max(0, st.blink - dt);
      const closed = a === 'sleep' ? 0.08 : a === 'sick' ? 0.18 : (a === 'sunbathe' || a === 'dustbath') ? 0.4 : st.blink > 0 ? 0.1 : 1;
      for (const e of eyes) e.scale.y = lerp(e.scale.y, closed, 1 - Math.exp(-dt * 25));
      // 부리 (울기·먹기)
      const open = a === 'pant' ? 0.35 + Math.sin(st.t * 9) * 0.12 : (a === 'crow' || a === 'eat') ? Math.max(0, Math.sin(st.t * (a === 'eat' ? 12 : 6))) * 0.5
        : a === 'peckat' ? Math.max(0, Math.sin(st.t * 8)) * 0.35
        : a === 'tidbit' ? Math.max(0, Math.sin(st.t * 7)) * 0.4 : a === 'alert' ? Math.max(0, Math.sin(st.t * 5)) * 0.25 : 0;
      st.beakOpen = lerp(st.beakOpen, open, 1 - Math.exp(-dt * 20));
      beakBot.rotation.x = beakBaseRotX + st.beakOpen; beakTop.rotation.x = beakBaseRotX - st.beakOpen * 0.3;
      // 문 벌레는 달릴 때 흔들린다
      heldWorm.visible = !!ctl.holdWorm;
      if (heldWorm.visible) { heldWorm.rotation.z = Math.sin(st.t * 16) * 0.5; heldWorm.rotation.y = Math.sin(st.t * 11) * 0.3; }
    }
    function land() { st.squashV = -3.2; }

    // ── 모자 ──
    // 머리에 붙여 두면 고개를 돌리고 숙일 때 저절로 같이 움직인다.
    // 겉모습만 바꾼다 — 어떤 수치도 건드리지 않는다.
    const hatSlot = new THREE.Group();
    hatSlot.position.set(L ? L.hat[0] : 0, L ? L.hat[1] : 1.42, L ? L.hat[2] : 0.02);
    if (L) hatSlot.scale.setScalar(L.hatScale);
    head.add(hatSlot);
    let hatNow = null;
    function setHat(kind, spec) {
      if (kind === hatNow) return;
      hatNow = kind;
      while (hatSlot.children.length) {
        const c = hatSlot.children.pop();
        c.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
      }
      hatSlot.position.set(L ? L.hat[0] : 0, L ? L.hat[1] : 1.42, L ? L.hat[2] : 0.02);    // 리본·꽃이 옮겨 놓은 자리를 늘 되돌린다
      for (const t of topBits) t.visible = true;
      if (!kind || !spec) return;
      const col = hard(spec.color, { roughness: 0.65 });
      // 틀(style)마다 모양이 정해져 있고, 색은 가게 목록에서 온다. 옛 저장의 모자(id 만 있음)도 알아본다.
      const style = spec.style || ({ ribbon: 'ribbon', flower: 'flower', party: 'cone' })[kind] || 'brim';
      const add = (...a) => { const [geo, mat, x = 0, y = 0, z = 0] = a; const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); hatSlot.add(m); return m; };
      const Cyl = (rt, rb, h, n = 20) => new THREE.CylinderGeometry(rt, rb, h, n);
      const dome = (r) => new THREE.SphereGeometry(r, 22, 12, 0, Math.PI * 2, 0, Math.PI / 2);
      if (style === 'ribbon') {
        // 리본은 머리에 얹지 않고 옆에 단다 (정수리에 두면 볏과 겹친다)
        hatSlot.position.set(0.5, 1.12, 0.12);
        for (const side of [-1, 1]) {
          const loop = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.1, 8, 18), col);
          loop.position.set(0, side * 0.3, 0); loop.rotation.x = Math.PI / 2; loop.rotation.z = side * 0.5; hatSlot.add(loop);
        }
        add(S(0.16), col);
      } else if (style === 'flower') {
        hatSlot.position.set(0.42, 1.28, 0.16);
        for (let i = 0; i < 5; i++) {
          const pet = add(S(0.2), col, Math.cos(i / 5 * Math.PI * 2) * 0.24, 0, Math.sin(i / 5 * Math.PI * 2) * 0.24);
          pet.scale.set(1, 0.5, 1);
        }
        add(S(0.14), hard(spec.core || 0xE8913A), 0, 0.08, 0);
        add(Cyl(0.05, 0.05, 0.4, 6), hard(0x6FAF62), 0, -0.22, 0);
      } else if (style === 'cone' || style === 'witch' || style === 'santa') {
        const tall = style === 'witch' ? 1.35 : style === 'santa' ? 0.95 : (spec.top || 1.05);
        const r = style === 'witch' ? 0.55 : style === 'santa' ? 0.6 : (spec.crown || 0.58);
        const cone = add(new THREE.ConeGeometry(r, tall, 22), col, 0, tall / 2 + 0.04, 0);
        if (style === 'santa') { cone.rotation.z = -0.35; cone.position.x = 0.16; }
        if (style === 'witch') {
          add(Cyl(1.1, 1.1, 0.06, 26), col, 0, 0.02, 0);
          add(Cyl(0.56, 0.56, 0.12, 22), hard(spec.band || 0xF0892E), 0, 0.14, 0);
          cone.rotation.x = -0.12;
        }
        if (style === 'santa') {
          add(new THREE.TorusGeometry(0.58, 0.14, 10, 24), hard(0xFFFFFF, { roughness: 0.9 }), 0, 0.06, 0).rotation.x = Math.PI / 2;
          add(S(0.17), hard(0xFFFFFF, { roughness: 0.9 }), 0.16 + Math.sin(0.35) * tall, 0.04 + Math.cos(0.35) * tall, 0);
        }
        if (style === 'cone') add(S(0.13), hard(spec.ball || 0xFFE07A), 0, tall + 0.08, 0);
      } else if (style === 'cap') {
        add(dome(0.64), col, 0, -0.02, 0);
        const visor = add(Cyl(0.5, 0.5, 0.06, 20), col, 0, 0.0, 0.52);
        visor.scale.set(1, 1, 0.7);
        add(S(0.08), col, 0, 0.62, 0);
      } else if (style === 'beanie') {
        add(dome(0.66), col, 0, -0.04, 0);
        add(new THREE.TorusGeometry(0.64, 0.12, 10, 26), hard(spec.pom || 0xFFF5E6, { roughness: 0.95 }), 0, 0.0, 0).rotation.x = Math.PI / 2;
        add(S(0.2), hard(spec.pom || 0xFFF5E6, { roughness: 0.95 }), 0, 0.7, 0);
      } else if (style === 'beret') {
        const b = add(S(0.72), col, 0.08, 0.14, 0); b.scale.set(1, 0.32, 1); b.rotation.z = -0.22;
        add(Cyl(0.05, 0.07, 0.14, 8), col, 0.02, 0.36, 0);
      } else if (style === 'crown') {
        const gold = hard(spec.color, { roughness: 0.3, metalness: 0.4 });
        add(Cyl(0.5, 0.46, 0.3, 22), gold, 0, 0.15, 0);
        for (let i = 0; i < 5; i++) {
          const a = i / 5 * Math.PI * 2;
          add(new THREE.ConeGeometry(0.11, 0.3, 8), gold, Math.cos(a) * 0.46, 0.44, Math.sin(a) * 0.46);
          add(S(0.06), gold, Math.cos(a) * 0.46, 0.62, Math.sin(a) * 0.46);
        }
        add(S(0.09), hard(spec.gem || 0xD9574F, { roughness: 0.2 }), 0, 0.16, 0.48);
      } else if (style === 'halo') {
        const m = hard(spec.color, { roughness: 0.4 });
        if (m.emissive) m.emissive.setHex(0x7A5A00);
        add(new THREE.TorusGeometry(0.52, 0.07, 10, 30), m, 0, 0.72, 0).rotation.x = Math.PI / 2;
      } else if (style === 'gat') {
        // 갓 — 넓고 얇은 챙과 높은 대우. 챙은 살짝 비치게.
        const brimM = hard(spec.color, { roughness: 0.6 }); brimM.transparent = true; brimM.opacity = 0.82;
        add(Cyl(1.4, 1.4, 0.04, 30), brimM, 0, 0.02, 0);
        add(Cyl(0.4, 0.46, 0.62, 22), col, 0, 0.33, 0);
        add(Cyl(0.47, 0.47, 0.08, 22), hard(0x6B4A2E), 0, 0.08, 0);
      } else if (style === 'pumpkin') {
        const p = add(S(0.58), col, 0, 0.3, 0); p.scale.set(1, 0.78, 1);
        for (let i = 0; i < 6; i++) {
          const a = i / 6 * Math.PI * 2;
          const rib = add(S(0.2), col, Math.cos(a) * 0.46, 0.3, Math.sin(a) * 0.46); rib.scale.set(0.7, 1.9, 0.7);
        }
        add(Cyl(0.06, 0.08, 0.26, 8), hard(0x5E8C3A), 0, 0.8, 0);
      } else if (style === 'bokgeon') {
        // 색동 복건 — 머리를 덮는 검은 두건에 색동 띠
        const hood = add(dome(0.7), col, 0, -0.06, -0.04); hood.scale.set(1, 1.05, 1.08);
        const cols = [0xD9574F, 0xF2C14E, 0x6FAF62, 0x5E93D6, 0xF09AB4];
        cols.forEach((c, i) => { add(Cyl(0.72 - i * 0.004, 0.72, 0.06, 26), hard(c), 0, 0.02 + i * 0.06, -0.04); });
      } else {
        // brim — 챙 + 둥근 모자 (밀짚모자·낙엽관·신사 모자)
        if (spec.brim) add(Cyl(spec.brim, spec.brim, 0.08, 22), col);
        if (spec.top) {
          add(Cyl(spec.crown * 0.92, spec.crown, spec.top, 20), col, 0, spec.top / 2 + 0.04, 0);
          if (spec.band) add(Cyl(spec.crown * 1.01, spec.crown * 1.01, Math.min(0.14, spec.top * 0.25), 20), hard(spec.band), 0, 0.12, 0);
        }
      }
      // 머리를 덮는 모자면 볏을 숨긴다. 리본·꽃·왕관·천사 고리·낙엽관(챙만)은 볏이 보이는 게 자연스럽다.
      const covers = ['cone', 'witch', 'santa', 'cap', 'beanie', 'beret', 'gat', 'pumpkin', 'bokgeon'].includes(style) || (style === 'brim' && spec.top > 0);
      for (const t of topBits) t.visible = !covers;
      for (const o of hatSlot.children) o.castShadow = true;
    }

    // 부리 끝이 실제로 어디에 있는가 (검사에서 '커서를 쪼는가'를 재는 데 쓴다)
    function beakTip(out) {
      beakTop.updateWorldMatrix(true, false);
      const bz = L ? L.beakLen : 0.22;
      return (out || new THREE.Vector3(0, 0, bz)).set(0, L ? -0.04 : 0, bz).applyMatrix4(beakTop.matrixWorld);
    }
    return { group, update, land, setHat, beakTip, state: st, source: glbKey ? 'glb' : 'procedural' };
  }
  global.TP_CHICK3D = { createChick };
})(typeof window !== 'undefined' ? window : module.exports);
