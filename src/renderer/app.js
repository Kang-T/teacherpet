// 티처펫 — 렌더러. 닭 한살이 시뮬레이션 + 교사 도구
// 상수는 core/config.js, 저장·마이그레이션은 core/state.js, 성격·기분은 sim/mind.js,
// 애니메이션 메타는 sim/actions.js, 닭이 아닌 오브젝트는 sim/entities.js 에 있다.
(() => {
  const api = window.teacherpet;
  const THREE = window.THREE;
  const { util: U, config: C, state: ST, mind: MIND, actions: ACT, entities: ENT, hygiene: HYG, health: HLT, school: SCH, granny: GR, journal: JR, farmcode: FC, qr: QR, weather: WX, shop: SHOP, classroom: CLS, garden: GDN } = window.TP;
  const { $, $$, now, today, rand, pick, clamp, uid, esc } = U;
  const { RULE, STAGE_KO, STAGE_ORDER, SPEED, NAMES, PROP_NAMES, PROP_KO } = C;
  const { trait, moodOf, rank, TRAIT_DESC } = MIND;

  // ---- 상태 ----
  let state = ST.defaultState();
  let dirty = false;
  let wiping = false;                 // '새로 시작'을 누른 뒤에는 무슨 일이 있어도 저장하지 않는다
  const markDirty = () => { dirty = true; };
  async function persist() {
    if (wiping) return;
    state.lastSeen = now();
    const r2 = (v) => (typeof v === 'number' && isFinite(v) ? Math.round(v * 100) / 100 : v);
    for (const b of birds) {
      b.d.x = Math.round(toFrac(b.x) * 1e4) / 1e4; b.d.z = r2(b.z);
      // 반올림은 기댓값 편향이 0이라 욕구가 느려지지 않는다
      for (const k of ['hunger', 'thirst', 'happy', 'aff', 'energy', 'boredom', 'social', 'stress', 'health', 'clean']) b.d[k] = r2(b.d[k]);
    }
    state.poops = HYG.serialize();
    if (wiping) return;               // 기다리는 사이에 지우기가 시작됐을 수 있다
    await api.saveState(state);
    dirty = false;
  }
  const saveSoon = setInterval(() => { if (dirty) persist(); }, 3000);
  const saveSlow = setInterval(persist, 60000);
  function persistSync() {
    if (wiping) return;
    try {
      state.lastSeen = now();
      state.poops = HYG.serialize();
      localStorage.setItem('teacherpet.state.v1', JSON.stringify(state));
      dirty = false;
    } catch (_) {}
  }
  addEventListener('pagehide', persistSync);
  addEventListener('beforeunload', persistSync);
  document.addEventListener('visibilitychange', () => { if (document.hidden) persistSync(); });

  // 지난 농장을 지우고 처음부터 — 저장을 먼저 멈춘 뒤에 지운다.
  // 지우고 새로고침만 하면, 새로고침이 끝나기 전에 3초 저장이 한 번 더 돌아
  // 방금 지운 농장이 그대로 되살아난다. ('새로 시작이 안 된다'의 진짜 원인)
  window.__tpWipe = function () {
    wiping = true;
    clearInterval(saveSoon); clearInterval(saveSlow);
    try {
      for (const k of Object.keys(localStorage)) if (k.startsWith('teacherpet.')) localStorage.removeItem(k);
    } catch (e) { /* 저장을 못 쓰는 브라우저 */ }
    location.reload();
  };

  let payAllowanceRef = null;      // init 안에서 만들어진다 (돌본 직후에도 확인하려고 밖에 둔다)

  // ---- 꾸미기 ----
  // 겉모습만 바꾼다. 어떤 수치에도 손대지 않는다 (그래야 돈 쓴 아이가 유리해지지 않는다).
  function detectSeason() {
    const ov = (state.settings && state.settings.seasonOverride) || 'auto';
    if (ov === 'spring' || ov === 'summer' || ov === 'autumn' || ov === 'winter') return ov;
    const m = new Date().getMonth() + 1;
    if (m >= 3 && m <= 5) return 'spring';
    if (m >= 6 && m <= 8) return 'summer';
    if (m >= 9 && m <= 11) return 'autumn';
    return 'winter';
  }
  function applySeason() {
    if (world && world.scenery && world.scenery.setSeason) world.scenery.setSeason(detectSeason());
  }
    function applyDecor() {
    const f = state.farm;
    const skin = SHOP.get('coop', f.coopSkin) || SHOP.get('coop', 'red');
    world.setCoopSkin(skin);
    world.setDecos(f.decos);
    const gr = SHOP.get('ground', f.ground) || SHOP.get('ground', 'grass');
    world.scenery.setGround(gr.near, gr.mid, gr.tuft === undefined ? '#9BDA6E' : gr.tuft, gr.bloom, gr.id === 'grass');
    applySeason();
    for (const b of birds) applyHat(b);
  }
  function applyHat(b) {
    if (!b.b3 || !b.b3.model || !b.b3.model.setHat) return;   // 알에는 씌우지 않는다
    const id = b.d.hat || null;
    b.b3.model.setHat(id, id ? SHOP.get('hat', id) : null);
  }

  // ---- 오늘의 날씨 ----
  // 날짜와 '우리 반'만으로 정해진다. 저장하지 않는다 — 언제 물어도 같은 답이 나오기 때문이다.
  let wx = WX.of(today(), '');
  function applyWeather(forceKey) {
    wx = forceKey ? Object.assign({ key: forceKey }, WX.KINDS[forceKey]) : WX.of(today(), state.classCode);
    HLT.setRoom(wx.room);                       // 추운 날은 마당 전체가 춥다 → 병아리가 보온등을 찾는다
    const r = document.documentElement.style;
    r.setProperty('--sky1', wx.sky[0]);
    r.setProperty('--sky2', wx.sky[1]);
    r.setProperty('--sky3', wx.sky[2]);
    r.setProperty('--wx-dim', String(wx.dim));
    // 화면 위쪽의 '하늘'은 사실 아주 멀어서 하늘색이 된 땅이다.
    // 그래서 안개 색과 CSS 하늘의 아래쪽 색이 같아야 경계가 안 보인다.
    world.scenery.setSkyTone(wx.sky[2], wx.haze);
    world.scenery.setWind(wx.key === 'wind' ? 1 : 0);
    window.__tpWx = { clouds: wx.clouds, key: wx.key };
    if (window.__tpClouds) window.__tpClouds(wx.clouds, wx.key);
    const line = $('#wxLine');
    if (line) line.textContent = `${wx.icon} ${wx.name}${state.classCode ? ' · ' + state.classCode + '반' : ''}`;
    // 왼쪽 위 배지 — 아이가 오늘 무슨 날인지 언제든 볼 수 있어야 한다
    $('#wxIcon').textContent = wx.icon;
    $('#wxName').textContent = wx.name;
    $('#wxClass').textContent = state.classCode ? state.classCode + '반' : '';
    $('#wxBadge').classList.remove('hidden');
    refreshTemp();
    for (const b of birds) decide(b);
  }

  // ---- 3D 무대 ----
  const world = window.TP_WORLD.create($('#stageHost'));
  const canvas = world.renderer.domElement;
  let W = innerWidth, H = innerHeight;

  let currentZone = 'coop';
  let savedNonGardenView = null;
  const XMARGIN = 1.2; // 화면 가장자리 여유(유닛)
  function resize() {
    if (innerWidth < 2 || innerHeight < 2) return;   // 숨겨진 탭·회전 중에는 건드리지 않는다
    W = innerWidth; H = innerHeight;
    const baseZoom = currentZone === 'garden' ? 2.45 : (state.settings.zoom ?? 1);
    world.view.zoom = clamp(baseZoom, 0.6, 2.8);
    const baseElev = currentZone === 'garden' ? 26.5 : (state.settings.elev ?? 16.5);
    world.view.elev = clamp(baseElev, 15, 55);
    world.fit(W, H);
    layoutHome();
    for (const b of birds) b.x = clamp(b.x, world.xMin + XMARGIN, world.xMax - XMARGIN);
  }
  addEventListener('resize', resize);
  // 닭장 세트 배치 (월드 유닛). 왼쪽 가장자리 기준, 오른쪽이면 거울
  // 매 프레임 닭마다 불리므로 캐시한다. 배치가 바뀌는 곳은 layoutHome() 하나뿐이다.
  let homeCache = null;
  const LAYOUT_SPAN = 25.5;   // 기본 배치가 필요로 하는 가로 폭(유닛)
  function home() {
    if (homeCache) return homeCache;
    const left = state.settings.homeSide === 'left';
    // 화면이 좁으면(세로 태블릿·휴대폰) 배치 전체를 같은 비율로 줄여 화면 안에 넣는다.
    // 넓은 화면에서는 k = 1 이라 기존 배치 그대로다.
    const avail = (world.xMax - world.xMin) - XMARGIN * 2;
    const k = clamp(avail / LAYOUT_SPAN, 0.42, 1);
    const bx = (d) => (left ? world.xMin + XMARGIN + d * k : world.xMax - XMARGIN - d * k);
    // 앞뒤 위치는 '마당 깊이의 몇 %'로 정한다. 0 = 맨 뒤, 1 = 맨 앞.
    // 고정 좌표를 쓰면 세로 화면에서 소품이 전부 화면 맨 아래에 몰린다.
    const zNear = world.zMax - 0.8, zFar = world.zMin + 1.0;
    const USE = 0.78;                       // 맨 뒤쪽은 빈 마당으로 남겨 둔다
    const bz = (t) => zNear - (zNear - zFar) * USE * (1 - t);
    // 관련된 것끼리 모은다 — 닭장·둥지·보온등은 뒤쪽 한 덩어리(잠자리),
    // 모이통·물통은 가운데(매일 쓰는 것), 바구니·벌레통은 앞쪽(손이 자주 가는 것),
    // 모래 목욕터는 구석. 아이가 "여기가 자는 곳, 여기가 먹는 곳"으로 읽을 수 있게.
    const def = {
      coop: { x: bx(2.6), z: bz(0.08) }, nest: { x: bx(8.6), z: bz(0.14) }, lamp: { x: bx(6.4), z: bz(0.52) },
      basket: { x: bx(10.2), z: bz(0.36) },                // 달걀은 둥지에서 나온다 — 바구니도 그 옆에
      perch: { x: bx(16.2), z: bz(0.16) },
      // 병아리 모이통(빨강)·물통은 보온등 가장자리 안에 — 실제 육추 공간처럼. 멀면 병아리가 추워서 먹으러 가기 힘들다.
      // 파란 통(중병아리 이상)은 조금 떨어져 있어도 된다.
      feeder: { x: bx(9.0), z: bz(0.60) }, feeder2: { x: bx(14.4), z: bz(0.76) },
      waterer: { x: bx(5.0), z: bz(0.76) },
      wormbucket: { x: bx(19.2), z: bz(0.80) },
      dustpit: { x: bx(21.4), z: bz(0.34) },
      // 돼지 우리 전용 구역 (v2.5 Zone 2) — 넓고 여유로운 중앙 배치
      pigsty: { x: bx(13.0), z: bz(0.32) },
      trough: { x: bx(8.6), z: bz(0.64) },
      wallow: { x: bx(17.6), z: bz(0.66) },
      // 친환경 퇴비 텃밭 전용 구역 (v2.5 Zone 3) — 정원 중앙 배치
      garden: { x: bx(12.8), z: bz(0.48) },
    };
    const pos = (state.farm && state.farm.placements) || {}, hid = state.settings.propHidden || {};
    const out = { flip: !left };
    for (const k of PROP_NAMES) {
      const u = pos[k];
      out[k] = (u && typeof u.x === 'number') ? { x: clamp(u.x, world.xMin + 1, world.xMax - 1), z: clampZ(u.z) } : def[k];
      out[k].visible = !hid[k];
      if ((k === 'trough' || k === 'wallow' || k === 'pigsty') && !(state.pigs && state.pigs.on)) out[k].visible = false;
    }
    return (homeCache = out);
  }
  const propVisible = (k) => !(state.settings.propHidden || {})[k] && ((k !== 'trough' && k !== 'wallow' && k !== 'pigsty') || !!(state.pigs && state.pigs.on));
  // 소품의 '단단한 속' — 닭이 밀려나는 반지름 (0 이면 막지 않는다).
  // 먹고 마시려면 붙어서야 하므로 실제로 쓰는 자리보다 작게 잡는다.
  // 둥지(품는다)·모래밭(들어가 목욕한다)·횟대(올라탄다)는 닭이 겹쳐야 하는 물건이라 0 이다.
  const PROP_SOLID = {
    coop: 1.65, nest: 0, feeder: 1.02, feeder2: 1.02, waterer: 0.96,
    basket: 0.72, wormbucket: 0.64, lamp: 0.68, dustpit: 0, perch: 0, trough: 1.1, wallow: 0,
    pigsty: 0, garden: 1.5,
  };
  // 마당 장식의 몸통 — [반지름, 가로 반길이]. 가로 반길이가 있으면 원이 아니라 막대(울타리·벤치)로 막는다.
  // 0 이면 막지 않는다: 징검돌(밟고 지나간다), 그네·파라솔(밑으로 지나간다 — 기둥만 막는다).
  const DECO_SOLID = {
    rock: [0.62, 0], sunflower: [0.14, 0], mushroom: [0.34, 0], pot: [0.42, 0], haybale: [0.62, 0.5],
    fence: [0.16, 1.32], stones: [0, 0], flowerbed: [0.98, 0], mailbox: [0.3, 0], bench: [0.34, 0.8],
    pond: [1.12, 0], birdhouse: [0.14, 0], scarecrow: [0.16, 0], tree: [0.3, 0], swing: [0.12, 0.85],
    parasol: [0.1, 0], lamppost: [0.14, 0], windmill: [0.72, 0], well: [0.92, 0], statue: [0.62, 0],
    moonlantern: [0.1, 0], jackolantern: [0.56, 0], xmastree: [0.9, 0], snowman: [0.56, 0], kite: [0.1, 0],
  };
  // 지금 마당에 놓인 장식의 몸통들
  function decoShapes() {
    const out = [];
    for (const d of state.farm.decos) { const sp = DECO_SOLID[d.kind]; if (sp && sp[0] > 0) out.push({ x: d.x, z: d.z, r: sp[0], h: sp[1], kind: d.kind }); }
    return out;
  }
  // 그 몸통에서 (x,z) 까지 — 막대면 가장 가까운 한 점에서 잰다. 앞뒤는 소품처럼 납작하게 본다.
  function decoGap(sh, x, z) {
    const cx = clamp(x, sh.x - sh.h, sh.x + sh.h);
    const dx = x - cx, dz = (z - sh.z) * 1.35;
    return { cx, dx, dz, d: Math.hypot(dx, dz) };
  }
  // 몸통 속 점을 가장자리 밖으로 (목표·벌레가 장식 속에 있으면 영영 닿지 못한다)
  function outOfDeco(...a) {
    const [sh, x, z, rr, fx, fz] = a;
    const g = decoGap(sh, x, z);
    if (g.d >= rr) return null;
    let ux = g.dx, uz = g.dz, n = g.d;
    if (n < 0.001) { ux = fx || (sh.h > 0 ? 0 : 1); uz = fz || (sh.h > 0 ? 1 : 0); n = Math.hypot(ux, uz) || 1; }
    return { x: g.cx + (ux / n) * (rr + 0.08), z: sh.z + (uz / n) * (rr + 0.08) / 1.35 };
  }
  // 걷고 난 바로 뒤에도 장식 밖으로 — 느린 기기는 한 프레임에 크게 움직여서, 밀어낸 다음 걸음이 다시 파고든다
  function keepOut(b) {
    if (b.carrying || b.inCoop || b.anim === 'roost' || b.anim === 'goperch' || b.anim === 'gocoop' || b.anim === 'goroof') return;
    const bRad = { chick: 0.42, young: 0.62, hen: 0.78, rooster: 0.88 }[b.d.stage] || 0.55;
    for (const sh of decoShapes()) {
      const rr = sh.r + height(b) * 0.16;
      const o = outOfDeco(sh, b.x, b.z, rr - 0.08);
      if (o) { b.x = clamp(o.x, world.xMin + XMARGIN, world.xMax - XMARGIN); b.z = clampZ(o.z); }
    }
    if (b.d.stage !== 'egg' && b.anim !== 'dustbath' && b.anim !== 'godust' && propVisible('dustpit')) {
      const dp = home().dustpit, hx = 2.48 + bRad, hz = 1.62 + bRad;
      const dx = b.x - dp.x, dz = b.z - dp.z;
      const deepIn = Math.abs(dx) < 2.15 && Math.abs(dz) < 1.25;
      if (!deepIn && Math.abs(dx) < hx && Math.abs(dz) < hz) {
        const ox = hx - Math.abs(dx), oz = hz - Math.abs(dz);
        if (ox < oz) b.x = clamp(b.x + (dx >= 0 ? 1 : -1) * Math.min(0.22, ox + 0.04), world.xMin + XMARGIN, world.xMax - XMARGIN);
        else b.z = clampZ(b.z + (dz >= 0 ? 1 : -1) * Math.min(0.22, oz + 0.04));
      }
    }
    if (b.d.stage !== 'egg' && b.anim !== 'goperch' && b.anim !== 'roost' && propVisible('perch')) {
      const pc = home().perch, pr = 0.45 + bRad;
      for (const sx of [-1.5, 1.5]) {
        const dxp = b.x - (pc.x + sx), dzp = b.z - pc.z, dp2 = Math.hypot(dxp, dzp);
        if (dp2 < pr && dp2 > 0.001) { b.x = clamp(pc.x + sx + (dxp / dp2) * (pr + 0.03), world.xMin + XMARGIN, world.xMax - XMARGIN); b.z = clampZ(pc.z + (dzp / dp2) * (pr + 0.03)); }
      }
    }
    if ((b.d.stage === 'hen' || b.d.stage === 'rooster' || b.d.stage === 'young') && propVisible('lamp')) {
      const lp = home().lamp, lr = 1.05 + bRad * 0.45;
      const dxl = b.x - lp.x, dzl = (b.z - lp.z) * 1.25, dl = Math.hypot(dxl, dzl);
      if (dl < lr && dl > 0.001) { b.x = clamp(lp.x + (dxl / dl) * (lr + 0.04), world.xMin + XMARGIN, world.xMax - XMARGIN); b.z = clampZ(lp.z + (dzl / dl) * (lr + 0.04) / 1.25); }
    }
    const skipSep = (q) => !q || q.carrying || q.inCoop || q.y > 0.3 || q.d.stage === 'egg' || q.anim === 'huddle' || q.anim === 'gohuddle' || q.anim === 'brood' || q.anim === 'nuzzle' || q.anim === 'playhop';
    if (!skipSep(b)) {
      for (const o of birds) {
        if (o === b || skipSep(o)) continue;
        const oRad = { chick: 0.42, young: 0.62, hen: 0.78, rooster: 0.88 }[o.d.stage] || 0.55;
        const dxb = b.x - o.x, dzb = b.z - o.z, db = Math.hypot(dxb, dzb), minD = bRad + oRad;
        if (db < minD) {
          const nx = db > 0.001 ? dxb / db : 1, nz = db > 0.001 ? dzb / db : 0;
          const push = (minD - db) * 0.45;
          b.x = clamp(b.x + nx * push, world.xMin + XMARGIN, world.xMax - XMARGIN);
          b.z = clampZ(b.z + nz * push);
        }
      }
    }
  }
  // 소품은 언제나 끌어서 옮길 수 있다. 눌렀다 떼면 동작하고, 끌면 자리를 옮긴다.
  // (모드를 따로 켜게 했더니 오히려 번거로웠다)
  // ── 닭 카드에 쓸 그 아이의 모습 ──
  // 화면에서 그 닭만 잘라 작은 그림으로. 단계가 바뀌거나 한참 지났을 때만 새로 찍는다.
  let shotBusy = false;
  async function shotFor(b) {
    if (shotBusy) return;
    const key = b.d.stage + '|' + (b.d.sex || '');
    if (b.thumbKey === key && now() - (b.thumbAt || 0) < 60000) return;
    if (!visible || b.inCoop || currentZone !== 'coop') return;
    const pt = world.project(b.x, height(b) * 0.55, b.z);
    if (!pt || pt.x < 40 || pt.x > world.W - 40 || pt.y < 40 || pt.y > world.H - 40) return;
    shotBusy = true;
    try {
      const img = await Promise.race([
        world.capture(pt.x, pt.y, 96, 96),
        new Promise((r) => setTimeout(() => r(null), 1200)),
      ]);
      if (img) { b.thumb = img; b.thumbKey = key; b.thumbAt = now(); renderCoop(); }
    } catch (e) { /* 없어도 그만 */ }
    shotBusy = false;
  }

  // ── 관찰일지 ──
  // 아이가 따로 적지 않아도 한살이의 '순간'이 스스로 쌓인다.
  async function note(kind, b, once) {
    if (!b || !b.d) return;
    if (once && JR.has(state, kind, b.d.id)) return;
    let photo = null;
    const uiClear = $('#panel').classList.contains('hidden') && $('#journalModal').classList.contains('hidden') && $('#shopModal').classList.contains('hidden');
    if (currentZone === 'coop' && visible && !b.inCoop && uiClear) {
      try {
        const pt = world.project(b.x, height(b) * 0.55, b.z);
        const inside = pt && pt.x > 40 && pt.x < world.W - 40 && pt.y > 40 && pt.y < world.H - 40;
        if (inside) {
          photo = await Promise.race([
            world.capture(pt.x, pt.y, 200, 130),
            new Promise((r) => setTimeout(() => r(null), 1500)),
          ]);
        }
      } catch (e) { /* 사진은 없어도 기록은 남는다 */ }
    }
    if (JR.record(state, kind, b, photo)) markDirty();
  }

  // ══════════ 숲지기 다람 ══════════
  // 잔소리하지 않고, 실패를 나무라지 않는다. 물어보면 알려주고, 아니면 곁에 있을 뿐이다.
  const guideCfg = () => GR.GUIDE[(state.settings || {}).guide] || GR.GUIDE.often;
  // 초상 — npc/keeper.webp 가 있으면 그걸 쓰고, 없으면 임시 keeper.svg 로 떨어진다.
  // (CSP 가 통신을 막고 있어 파일 존재를 미리 확인할 수 없다. img 의 onerror 로 갈아탄다.)
  const FACE = { normal: 'keeper', smile: 'keeper_smile', worry: 'keeper_worry', proud: 'keeper_proud', think: 'keeper_think' };
  let curMood = 'normal';
  // 눈 깜빡임은 그림이 더 있어야 한다. 없으면 조용히 건너뛴다.
  // (입 움직임도 만들어 봤으나 두 장을 번갈아 쓰는 방식이 어색해서 뺐다.)
  const extra = {};
  for (const k of ['blink']) {
    const im = new Image();
    im.onload = () => { extra[k] = true; };
    im.src = 'npc/keeper_' + k + '.webp';
  }
  function frameSrc(kind) {
    if (kind && curMood === 'normal' && extra[kind]) return 'npc/keeper_' + kind + '.webp';
    return 'npc/' + (FACE[curMood] || FACE.normal) + '.webp';
  }
  function setFace(mood) {
    curMood = FACE[mood] ? mood : 'normal';
    const img = $('#gImg'), src = frameSrc(null);
    if (img.getAttribute('src') === src) return;
    img.onerror = () => { img.onerror = null; img.src = 'npc/keeper.svg'; };
    img.src = src;
  }
  // 이따금 눈을 깜빡인다 — 정지 그림 한 장 더면 살아 있는 것처럼 보인다.
  // 말하는 중에도 깜빡인다. 사람도 그렇다.
  let blinking = false;
  setInterval(() => {
    const card = $('#granny');
    if (!card || card.classList.contains('hidden') || !extra.blink || blinking) return;
    const img = $('#gImg');
    blinking = true;
    img.src = frameSrc('blink');
    setTimeout(() => { blinking = false; img.src = frameSrc(null); }, 130);
  }, 4200);

  let talking = false, typeTimer = null;
  function stopTyping(full) {
    clearInterval(typeTimer); talking = false;
    if (full !== undefined) $('#gSay').innerHTML = esc(full).replace(/\n/g, '<br>');
    if (!blinking) $('#gImg').src = frameSrc(null);
  }
  // opts.code — 농장 코드처럼 '읽고 옮겨 적는' 글자. 한 글자씩 찍으면 95자를 30초 동안 기다려야 하고
  // 말풍선 밖으로 넘친다. 그래서 코드는 처음부터 통째로, 줄바꿈되는 상자에 따로 보여 준다.
  function safeSvgEl(raw, cls) {
    const t = String(raw || '').trimStart();
    if (!t.startsWith('<svg')) return null;
    const doc = new DOMParser().parseFromString(t, 'image/svg+xml');
    const svg = doc.documentElement;
    if (!svg || svg.tagName.toLowerCase() !== 'svg' || doc.querySelector('parsererror,script,foreignObject')) return null;
    const wrap = document.createElement('div'); if (cls) wrap.className = cls;
    wrap.appendChild(document.importNode(svg, true));
    return wrap;
  }
  function grannySay(text, btns, mood, opts) {
    setFace(mood);
    const card = $('#granny'), box = $('#gBtns'), say = $('#gSay');
    const code = opts && opts.code ? String(opts.code) : '';
    // QR 은 safeSvgEl(DOMParser 검증)로 안전하게 DOM 노드로 삽입한다
    const qrRaw = opts && opts.qrText && QR && QR.svg ? String(QR.svg(opts.qrText, 148) || '').trimStart() : (opts && opts.qr ? String(opts.qr).trimStart() : '');
    const safeQrEl = safeSvgEl(qrRaw, 'gQr');
    const codeHtml = code ? `<div class="gCode">${esc(code)}</div>` : '';
    const draw = (n) => { say.innerHTML = esc(text.slice(0, n)).replace(/\n/g, '<br>') + codeHtml; if (safeQrEl) say.appendChild(safeQrEl); };
    stopTyping();
    box.innerHTML = '';
    card.classList.remove('hidden');
    document.body.classList.add('grannyOpen');
    syncGrannyGap();
    requestAnimationFrame(syncGrannyGap);

    // 한 글자씩 — 말하고 있다는 느낌이 여기서 나온다. 누르면 바로 다 보인다.
    let i = 0;
    talking = true;
    draw(0);
    const finish = () => {
      stopTyping(); draw(text.length);
      for (const b of (btns || [])) {
        const el = document.createElement('button');
        if (b.primary) el.className = 'primary';
        el.innerHTML = esc(b.label) + (b.sub ? `<small>${esc(b.sub)}</small>` : '');
        el.addEventListener('click', b.fn);
        box.appendChild(el);
      }
      requestAnimationFrame(syncGrannyGap);
    };
    typeTimer = setInterval(() => {
      i += 1;
      draw(i);
      if (i >= text.length) finish();
    }, 28);
    card.onclick = () => { if (talking) finish(); };
  }
  // 닫으면 글자 찍기도 멈춘다 — 안 그러면 뒤에서 계속 '말하는 중'으로 남아 다른 안내가 뜨지 못한다
  function syncGrannyGap() {
    const card = $('#granny');
    if (!card || card.classList.contains('hidden')) return;
    const h = card.getBoundingClientRect().height;
    document.documentElement.style.setProperty('--granny-h', Math.max(176, Math.ceil(h)) + 'px');
  }
  addEventListener('resize', () => { if (document.body.classList.contains('grannyOpen')) syncGrannyGap(); });
  function grannyHide() { stopTyping(); $('#granny').classList.add('hidden'); document.body.classList.remove('grannyOpen'); }
  // 여쭤보기 — 지금 상황에 맞는 조언 한 마디, 그리고 궁금한 것을 골라 물어본다.
  // 아이들이 "숲지기 다람과 대화하고 싶어요" 해서 넣은 오프라인 안내다. 인터넷·AI 없이 미리 적어 둔 답이다.
  function gardenAdvice() {
    if (!GDN) return null;
    const gm = GDN.summary(state, today());
    if (gm.canHarvest) return '퇴비 텃밭의 채소가 탐스럽게 다 자랐어요! 아래 [수확하기]를 눌러 닭과 돼지에게 줄 맛있는 간식을 거둬 보세요.';
    if (gm.canTend && gm.compost > 0) return `퇴비가 ${gm.compost}개 모여 있어요. [퇴비·물 주기]를 눌러 흙에 영양을 주면 채소가 쑥쑥 자라요.`;
    if (gm.canTend) return '오늘 아직 텃밭을 돌보지 않았어요. [퇴비·물 주기]를 눌러 촉촉하게 가꿔 주세요.';
    if (gm.veggies > 0) return `신선한 채소 ${gm.veggies}개가 바구니에 있어요. [간식 주기]로 동물 친구들에게 나눠 줄 수 있어요.`;
    return '오늘 텃밭 돌봄을 마쳤어요! 닭장이나 돼지 우리에서 똥을 치우면 퇴비가 더 모여 텃밭이 빨리 자라요.';
  }
  function askGranny() {
    const line = (currentZone === 'garden' && gardenAdvice()) || GR.advise(state, birds, HYG, (d) => ST.caredToday(d));
    grannySay(line, [{ label: '궁금한 게 있어요', primary: true, fn: askList }, { label: '알겠어요', fn: grannyHide }], adviceMood(line));
  }
  function askList() {
    const qs = GR.ASK.filter((q) => !q.when || q.when({ s: state, birds }));
    grannySay('무엇이 궁금해요?', qs.slice(0, 9).map((q) => ({ label: q.q, fn: () => grannySay(q.a, [{ label: '또 물어볼래요', primary: true, fn: askList }, { label: '고마워요', fn: grannyHide }], 'smile') }))
      .concat([{ label: '그만 물어볼래요', fn: grannyHide }]), 'think');
  }
  // 말의 내용에 따라 표정이 바뀐다
  const adviceMood = (line) => (/별일 없|잘했|고맙/.test(line) ? 'smile' : /아파|다쳤|비었|심하|추울|추워|웅크리/.test(line) ? 'worry' : 'think');
  // 숲지기 다람이 먼저 말을 거는 건 '자주 여쭤볼래요'를 고른 아이에게만
  function nudge() {
    if (!guideCfg().nudge) return;
    if (resting()) return;                          // 아무도 안 보고 있다 — 말을 걸지 않는다
    if (!$('#granny').classList.contains('hidden')) return;
    if (stepIdx >= 0) return;                       // 첫날 안내 중에는 끼어들지 않는다
    if (now() - lastNudge < 90000) return;
    const line = GR.advise(state, birds, HYG, (d) => ST.caredToday(d));
    if (line === lastLine) return;                  // 같은 말을 두 번 하지 않는다
    lastNudge = now(); lastLine = line;
    grannySay(line, [{ label: '알겠어요', primary: true, fn: grannyHide }], adviceMood(line));
  }
  let lastNudge = 0, lastLine = '';

  // ── 장 ──
  function chapter(n) {
    if ((state.chapter || 0) >= n) return;
    state.chapter = n; markDirty();
    const c = GR.CHAPTERS[n];
    if (c) later0(() => grannySay(c.say, [{ label: '네', primary: true, fn: grannyHide }], n >= 3 ? 'proud' : 'smile'), 1400);
  }
  // 받침 있으면 a, 없으면 b (예: 햇살 → 이라고, 보리 → 라고)
  const josa = (w, a, b) => { const c = String(w).charCodeAt(String(w).length - 1) - 0xAC00; return c >= 0 && c % 28 !== 0 ? a : b; };
  const later0 = (fn, ms) => setTimeout(fn, ms);

  // ── 첫날 안내: 한 번에 하나씩 ──
  let stepIdx = -1;
  function startSteps() { stepIdx = 0; showStep(); }
  function showStep() {
    const s = GR.STEPS[stepIdx];
    if (!s) { stepIdx = -1; grannyHide(); return; }
    grannySay(s.say, s.last ? [{ label: '알겠어요', primary: true, fn: () => { stepIdx = -1; state.onboarded = true; markDirty(); grannyHide(); } }]
      : s.next ? [{ label: '알겠어요', primary: true, fn: () => { stepIdx += 1; showStep(); } }]
      // 시킨 일을 할 때까지 창이 화면을 덮고 있었다 ("할머니가 계속 화면을 가려요"). 닫을 수 있게 한다.
      // 닫으면 안내는 여기서 끝나고, 할 일은 왼쪽 위 미션 카드에 남는다.
      : [{ label: '나중에 할게요', fn: () => { stepIdx = -1; state.onboarded = true; markDirty(); grannyHide(); toast(state.settings.guide && state.settings.guide !== 'alone' ? '📋 할 일은 왼쪽 위 미션 카드에 있어요' : '🐿️ 궁금한 게 있으면 [여쭤보기]를 눌러요', false, 6000); } }]);
  }
  function checkStep() {
    if (stepIdx < 0) return;
    const s = GR.STEPS[stepIdx];
    if (s && s.done(state)) { stepIdx += 1; showStep(); }
  }

  // ── 미션 카드 — '지금 할 일'을 화면에 계속 보여 준다 ──
  // 순서대로 하나씩. 끝낸 것은 state.quest.done 에 남겨 다시 나타나지 않게 한다.
  let questInit = false, questCur = null;
  // 직접 해 보는 미션 — 그 행동을 한 순간 표시해 둔다
  function questAct(k) { const Q = state.quest = state.quest || { done: [], seen: [] }; Q.acts = Q.acts || {}; if (!Q.acts[k]) { Q.acts[k] = true; markDirty(); } }
  function questTick() {
    const card = $('#quest');
    if (!card) return;
    if (!birds.length || !state.settings.guide || state.settings.guide === 'alone') { card.classList.add('hidden'); return; }
    const Q = state.quest = state.quest || { done: [], seen: [] };
    const ctx = { s: state, birds, poops: HYG.count(), caredToday: (d) => ST.caredToday(d) };
    const fresh = [];
    for (const q of GR.QUESTS) {
      if (Q.done.includes(q.id)) continue;
      if (q.when && !Q.seen.includes(q.id) && q.when(ctx)) Q.seen.push(q.id);
      if ((!q.when || Q.seen.includes(q.id)) && q.done(ctx)) { Q.done.push(q.id); fresh.push(q); }
    }
    if (fresh.length) {
      markDirty();
      if (questInit) {                           // 처음 켤 때 이미 끝난 것들은 조용히 넘긴다
        const q = fresh[fresh.length - 1];
        toast(`✅ 미션 완료! ${q.title}`, true, 5000); chime();
        card.classList.add('done'); setTimeout(() => card.classList.remove('done'), 1500);
      }
    }
    questInit = true;
    questCur = GR.QUESTS.find((q) => !Q.done.includes(q.id) && (!q.when || Q.seen.includes(q.id))) || null;
    const done = allCaredToday();
    card.classList.toggle('dayDone', done);
    $('#qDone').classList.toggle('hidden', !done);
    if (!questCur) {
      if (!done) { card.classList.add('hidden'); return; }   // 다 끝냈거나, 나타날 때가 아직 안 됐다
      card.classList.remove('hidden'); $('#qMission').classList.add('hidden'); return;
    }
    $('#qMission').classList.remove('hidden');
    card.classList.remove('hidden');
    const main = GR.QUESTS.filter((q) => !q.when);
    $('#qCount').textContent = questCur.when ? '추가' : `${main.filter((q) => Q.done.includes(q.id)).length + 1}/${main.length}`;
    $('#qIcon').textContent = questCur.icon; $('#qTitle').textContent = questCur.title; $('#qHint').textContent = questCur.hint;
  }
  $('#quest').addEventListener('click', () => {
    if (!questCur) return;
    grannySay(`${questCur.title}.\n${questCur.hint}`,[{ label: '알겠어요', primary: true, fn: grannyHide }], 'smile');
  });
  setInterval(questTick, 1000);

  // ── 대사 장면 — 한 줄씩 넘긴다 (게임 NPC 대화처럼) ──
  function scene(lines, then, mood) {
    let i = 0;
    const step = () => {
      if (i >= lines.length) { then(); return; }
      const line = lines[i++];
      grannySay(line, [{ label: i >= lines.length ? '네' : '계속', primary: true, fn: step }], mood);
    };
    step();
  }
  function startIntro() {
    $('#granny').classList.remove('choose');
    scene([
      '안녕! 나는 숲지기 다람이에요. 여기가 학교 뒤 작은 생태 숲마당이에요.',
      '오늘부터 이 마당은 네가 돌보는 거야.',
    ], askGuide);
  }

  // ── 처음 한 번: 안내 수준 고르기 ──
  function askGuide() {
    const pickGuide = (k) => {
      state.settings.guide = k;
      if (GR.GUIDE[k].detail) state.settings.detail = true;
      markDirty();
      $('#granny').classList.remove('choose');
      if (birds.length) {
        // 이미 닭이 있는 농장. 첫 병아리를 또 줄 수는 없으니 여기서 안내를 끝낸다.
        // (예전에는 그냥 giveFirstChick 을 불렀고, 그 함수는 닭이 있으면 조용히 되돌아가
        //  '네'를 눌러도 아무 일도 일어나지 않는 막다른 길이 됐다)
        state.onboarded = true; markDirty();
        scene(['좋아요! 그럼 우리 숲마당 친구들을 만나러 가요.'],
          () => { grannyHide(); $('#gAsk').classList.remove('hidden'); startSteps(); }, 'smile');
        return;
      }
      giveFirstChick();
    };
    $('#granny').classList.add('choose');
    grannySay('숲지기 다람이 옆에서 얼마나 자주 도와드릴까요?',
      Object.keys(GR.GUIDE).map((k) => ({ label: GR.GUIDE[k].label, sub: GR.GUIDE[k].desc, primary: k === 'often', fn: () => pickGuide(k) })));
  }

  // ── 품앗이: 친구의 수탉을 잠시 빌린다 ──
  // 성별이 무작위라 혼자서는 다음 세대가 없다. 친구에게 코드를 받아야 알이 생긴다.
  function borrowedOk() {
    const b = state.borrowed;
    return !!(b && b.until && today() <= b.until);
  }

  // 보온등을 켜고 끌 때 눈에 보이게 — 숫자가 아니라 빛으로 알 수 있어야 한다
  function lampEffect(power) {
    const hm = home();
    world.setLamp(propVisible('lamp') ? power : 0);
    if (!propVisible('lamp')) return;
    const p = world.props.lamp;
    if (p) {
      // '톡' 커졌다 돌아오는 효과. 늘 원래 크기(1)를 기준으로, 앞의 효과는 멈추고 새로 시작한다.
      // 예전에는 커지는 도중의 크기를 기준으로 삼아, 연달아 누르면 등이 점점 커졌다 (아이들 편지 2통, 2026-10-03).
      const t0 = performance.now(), id = (p.userData.popId = (p.userData.popId || 0) + 1);
      const pop = () => {
        if (p.userData.popId !== id) return;
        const k = Math.min(1, (performance.now() - t0) / 260);
        p.scale.setScalar(1 + Math.sin(k * Math.PI) * 0.12);
        if (k < 1) requestAnimationFrame(pop); else p.scale.setScalar(1);
      };
      requestAnimationFrame(pop);
    }
    if (power > 0.05) { world.sparkle(hm.lamp.x + 1.2, hm.lamp.z, 1.2); world.puff(hm.lamp.x + 1.2, hm.lamp.z, 5, 0.7, 0xFFD9A0); }
    else world.puff(hm.lamp.x + 1.2, hm.lamp.z, 6, 0.8, 0xBFC7D0);
    for (const b of birds) if (b.d.stage === 'chick') showIcon(b, power > 0.05 ? '☀️' : '❄️', 1600);
  }

  // 이 닭이 지금 자리에서 느끼는 온도 (병아리만 의미가 있다)
  function comfortOf(b) {
    // 어미 날개 밑에 든 병아리는 보온등이 없어도 따뜻하다.
    // 보온등은 원래 어미를 대신하는 물건이다 — 이 놀이에서 그게 그대로 보인다.
    if (b.tucked) return { state: 'ok', need: HLT.needC(b.d, daysCared(b)), actual: HLT.needC(b.d, daysCared(b)), diff: 0 };
    const ws = warmSpot();
    return HLT.comfort(b.d, daysCared(b), b.x, b.z, ws, ws ? (state.lampPower ?? 0.6) : 0);
  }
  // 배지의 온도 — 병아리가 있으면 '지금 몇 도인지'와 '몇 도가 필요한지'를 같이 보여 준다.
  // 그게 이 놀이에서 아이가 배워야 할 단 하나의 숫자다.
  function refreshTemp() {
    const el = $('#wxTemp'); if (!el) return;
    if (typeof currentZone !== 'undefined' && currentZone !== 'coop') {
      el.textContent = '· 🌡️ ' + Math.round(HLT.roomC()) + '℃';
      el.classList.remove('warn');
      return;
    }
    const chick = birds.find((b) => b.d.stage === 'chick');
    if (!chick) { el.textContent = '· 🌡️ ' + Math.round(HLT.roomC()) + '℃'; el.classList.remove('warn'); return; }
    const need = Math.round(HLT.needC(chick.d, daysCared(chick)));
    const nowC = Math.round(chick.comfort ? chick.comfort.actual : HLT.roomC());
    el.textContent = `· 🌡️ ${nowC}℃ (필요 ${need}℃)`;
    el.classList.toggle('warn', !!chick.comfort && chick.comfort.state !== 'ok');
  }
  // 이 닭에게 맞는 모이통. 통이 둘이면 제 단계에 맞는 사료가 든 통으로 간다.
  // (맞는 통이 없으면 가까운 통으로 — 그래야 굶지 않고, ⚠️ 로 아이에게 알려진다)
  const feedAmt = (key) => (key === 'feeder2' ? (state.feed2 ?? 0) : (state.feed ?? 0));
  const feedKind = (key) => (key === 'feeder2' ? (state.feedType2 || 'grower') : (state.feedType || 'starter'));
  function feederFor(b) {
    const hm = home();
    const list = [];
    if (propVisible('feeder')) list.push({ key: 'feeder', L: hm.feeder, type: feedKind('feeder') });
    if (propVisible('feeder2')) list.push({ key: 'feeder2', L: hm.feeder2, type: feedKind('feeder2') });
    if (!list.length) return null;
    // 빈 통에는 가지 않는다 (통마다 따로 차므로 한쪽만 비어 있을 수 있다)
    const has = list.filter((f) => feedAmt(f.key) >= RULE.feedPerMeal);
    const pool0 = has.length ? has : list;
    const right = pool0.filter((f) => (C.FEED[f.type] || {}).ok?.includes(b.d.stage));
    const pool = right.length ? right : pool0;
    // 맞는 통이 여럿이면 가까운 쪽
    return pool.reduce((a, c) => (gapTo(b, c.L.x, c.L.z) < gapTo(b, a.L.x, a.L.z) ? c : a));
  }
  // 한 입 먹는 순간. 어느 통에서 먹었는지(b.feederKey)로 사료를 정한다.
  function eatTick(b) {
    const which = b.feederKey === 'feeder2' ? 'feeder2' : 'feeder';
    if (feedAmt(which) >= RULE.feedPerMeal) {
      if (which === 'feeder2') state.feed2 -= RULE.feedPerMeal; else state.feed -= RULE.feedPerMeal;
      syncSupplies();
      const fd = C.FEED[feedKind(which)];
      const right = fd.ok.includes(b.d.stage);
      b.d.hunger = clamp(b.d.hunger + (right ? 35 : 18), 0, 100);
      b.d.happy = clamp(b.d.happy + (right ? 5 : 0), 0, 100);
      if (!right) {
        // 덜 배부른 것으로 끝낸다. 건강까지 깎으면, 통이 하나뿐이던 시절처럼
        // 아이가 어쩔 수 없는 이유로 닭이 아파진다.
        b.d.wrongFeed = (b.d.wrongFeed || 0) + 1;
        showIcon(b, '⚠️', 2200);
        if (b.d.wrongFeed === 3) toast(`⚠️ ${b.d.name}(이)에게 ${fd.name} 사료는 맞지 않아요 — ${STAGE_KO[b.d.stage]}에게 맞는 사료로 바꿔 주세요`, true, 10000);
      } else b.d.wrongFeed = 0;
      b.lastMeal = now(); careTick(b, 'ate');
      HYG.poopAfterMeal(b, (ms, fn) => later(b, ms, () => { if (fn()) { showIcon(b, '💩', 1400); markDirty(); renderCoop(); } }));
      markDirty(); renderCoop();
    }
    b.goal = null;
  }
  // 통 하나만 채운다. 예전에는 어느 통을 눌러도 둘 다 찼는데,
  // 그러면 통을 둘로 나눈 뜻이 없다 (사료를 따로 쓰려고 나눈 것이다).
  const refillKey = (k) => (k === 'feeder2' ? 'lastFeedRefill2' : 'lastFeedRefill');
  function fillFeeder(k) {
    const rk = refillKey(k);
    const left = RULE.refillCooldownMin * 60000 - (now() - (state[rk] || 0));
    if (left > 0) { toast(`${k === 'feeder2' ? '파란' : '빨간'} 통은 ${Math.ceil(left / 60000)}분 후에 다시 채울 수 있어요`); return false; }
    if (k === 'feeder2') state.feed2 = 100; else state.feed = 100;
    state[rk] = now();
    markDirty(); renderCoop(); checkStep(); syncSupplies();
    toast(`🌾 ${k === 'feeder2' ? '파란' : '빨간'} 통을 채웠어요 — ${C.FEED[feedKind(k)].name}`);
    for (const b of birds) if (b.d.stage !== 'egg' && b.d.hunger < 70 && !b.d.brooding) decide(b);
    return true;
  }
  // 오른쪽 버튼으로 사료를 바로 바꾼다 (메뉴를 열지 않고)
  const FEED_ORDER = ['starter', 'grower', 'layer'];
  function cycleFeed(k) {
    const cur = feedKind(k);
    const next = FEED_ORDER[(FEED_ORDER.indexOf(cur) + 1) % FEED_ORDER.length];
    if (k === 'feeder2') state.feedType2 = next; else state.feedType = next;
    for (const q of birds) q.d.wrongFeed = 0;
    markDirty(); renderCoop();
    const f = C.FEED[next];
    toast(`🌾 ${k === 'feeder2' ? '파란' : '빨간'} 통 → ${f.name} (${f.desc})`, false, 4500);
  }
  // 달걀 팔기 — 바구니를 누르면 판다.
  // 낳는 순간 코인이 들어오던 예전 방식은 바구니를 숫자판으로 만들었다.
  // 모았다가 파는 일이 아이 손에 있어야 '모으는 재미'가 생긴다.
  const EGG_PRICE = 1;
  function doSellEggs() {
    const n = state.basket | 0;
    if (!n) return false;
    const pay = n * EGG_PRICE;
    state.basket = 0; state.coins += pay;
    markDirty(); renderCoop(); syncSupplies();
    toast(`🪙 달걀 ${n}개를 팔아 ${pay}코인을 받았어요`, true, 6000);
    return true;
  }
  function sellEggs() {
    const n = state.basket | 0;
    if (!n) { toast('🧺 아직 달걀이 없어요. 암탉이 낳으면 여기 모여요', false, 5000); return false; }
    // 할머니가 묻는다. confirm() 은 미리보기·내장 브라우저에서 막히는 일이 있어
    // 버튼을 눌러도 아무 일이 없는 것처럼 보인다.
    grannySay(`달걀이 ${n}개 모였어요. 장터에 내다 팔까요?\n🪙 ${n * EGG_PRICE}코인을 받아요.`,
      [{ label: '팔게요', primary: true, fn: () => { grannyHide(); doSellEggs(); } },
       { label: '더 모을래요', fn: grannyHide }], 'smile');
    return true;
  }
  // 휘파람 — 화면의 한 점으로 닭들을 부른다. 메뉴 버튼과 땅 더블클릭이 같은 곳을 쓴다.
  // 화면 가운데가 보고 있는 마당의 한 점
  function lookSpot() { return { x: clamp(world.view.tx, world.xMin + 2, world.xMax - 2), z: clampZ(world.view.tz) }; }
  function whistleAt(px, py) {
    const gp = (px >= 0 && py >= 0) ? world.screenToGround(px, py) : null;
    // 누른 곳이 없으면(메뉴의 휘파람 단추) 아이가 지금 보고 있는 곳으로 부른다
    const look = lookSpot();
    const x = gp ? clamp(gp.x, world.xMin + 2, world.xMax - 2) : look.x;
    const z = gp ? clampZ(gp.z) : look.z;
    const n = callFlock(x, z, null);
    if (gp) world.sparkle(x, z, 0.5);
    toast(n ? '🎵 휘익~ 닭들이 달려와요' : '🎵 부를 닭이 없어요');
    return n;
  }
  // 화면 안에서 묻는다. prompt() 는 미리보기·내장 브라우저에서 막히는 일이 있고,
  // 막히면 null 이 돌아와 '눌러도 아무 일이 없는' 것처럼 보인다.
  function askText(question, initial, opts) {
    return new Promise((res) => {
      const box = $('#askModal'), inp = $('#askInput'), hEl = $('#askHint');
      const hint = typeof opts === 'string' ? opts : (opts && opts.hint) || '';
      const maxLen = typeof opts === 'object' && opts && opts.maxLength ? opts.maxLength : 120;
      const inpType = typeof opts === 'object' && opts && opts.type ? opts.type : 'text';
      const inpMode = typeof opts === 'object' && opts && opts.inputMode ? opts.inputMode : '';
      $('#askQ').textContent = question;
      if (hEl) {
        hEl.textContent = hint;
        hEl.classList.toggle('hidden', !hint);
      }
      inp.type = inpType;
      inp.inputMode = inpMode;
      inp.autocomplete = inpType === 'password' ? 'one-time-code' : 'off';
      inp.maxLength = maxLen;
      inp.value = initial === undefined || initial === null ? '' : String(initial);
      box.classList.remove('hidden');
      setTimeout(() => { inp.focus(); inp.select(); }, 30);
      const done = (v) => {
        box.classList.add('hidden');
        $('#askOk').removeEventListener('click', ok);
        $('#askNo').removeEventListener('click', no);
        inp.removeEventListener('keydown', key);
        box.removeEventListener('click', bg);
        res(v);
      };
      const ok = () => done(inp.value);
      const no = () => done(null);
      const key = (e) => { if (e.key === 'Enter') ok(); else if (e.key === 'Escape') no(); };
      const bg = (e) => { if (e.target === box) no(); };
      $('#askOk').addEventListener('click', ok);
      $('#askNo').addEventListener('click', no);
      inp.addEventListener('keydown', key);
      box.addEventListener('click', bg);
    });
  }
  // 보온등 칸 — 등 아래 24·27·30·33·36℃ (마당 21℃ 기준). 3℃ 간격이라 병아리가 편한 범위(필요 온도 ±2℃)에
  // 어느 날이든 맞는 칸이 하나는 있다. 예전 3칸(약 26·중 31·강 36℃)은 필요 온도가 33~34℃인 날 중은 춥고 강은 더웠다
  // (아이들 편지 2통, 2026-10-03).
  const LAMP_STEPS = [0, 0.2, 0.4, 0.6, 0.8, 1];
  const snapLamp = (v) => LAMP_STEPS.reduce((a, c) => (Math.abs(c - v) < Math.abs(a - v) ? c : a), LAMP_STEPS[0]);
  // 그 칸으로 켜면 등 바로 아래가 몇 도인가 (오늘 날씨까지 반영)
  function lampC(p) { const L = home().lamp, f = home().flip ? -1 : 1, ws = warmSpot() || { x: L.x + 1.2 * f, z: L.z }; return Math.round(HLT.tempAt(ws.x, ws.z, ws, p)); }
  const lampLabel = (p) => (p > 0.02 ? lampC(p) + '℃' : '끔');
  // 켤 때 알림 — 병아리가 있으면 '필요한 온도'를 나란히 보여 줘서 칸을 고를 수 있게 한다
  function lampToast(p) {
    if (!(p > 0.02)) return '🌙 보온등을 껐어요';
    const chick = birds.find((b) => b.d.stage === 'chick');
    if (chick) return `🔥 보온등 ${lampC(p)}℃ · 병아리에게 필요한 온도 ${Math.round(HLT.needC(chick.d, daysCared(chick)))}℃`;
    return `🔥 보온등 ${lampC(p)}℃ (마당 ${Math.round(HLT.roomC())}℃)`;
  }
  // 이 병아리에게 알맞은 온도의 자리 — 보온등을 가운데 둔 고리 위.
  // 실제 육추장에서 병아리는 춥지도 덥지도 않은 거리에 고리처럼 퍼진다. 추우면 등 밑으로 모이고, 더우면 가장자리로 흩어진다.
  // 예전에는 자러 갈 때·뭉칠 때·비 피할 때 늘 등 바로 밑으로 가서, 더워하면서도 등 밑으로 들어갔다 (아이 편지, 2026-10-03).
  function comfortSpot(b) {
    const ws = warmSpot(); if (!ws || !(state.lampPower > 0.02)) return null;
    const need = HLT.needC(b.d, daysCared(b)); if (need === null) return null;
    const p = state.lampPower, a0 = Math.atan2(b.z - ws.z, b.x - ws.x);
    let best = null;
    // 지금 서 있는 쪽 방향부터 — 마당 끝이나 닭장에 막히면 옆 방향으로 돌려 본다
    for (const da of [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9, 2.6, -2.6, Math.PI]) {
      const a = a0 + da;
      for (let r = 0; r <= HLT.LAMP_R + 1.5; r += 0.25) {
        const x = ws.x + Math.cos(a) * r, z = ws.z + Math.sin(a) * r;
        if (x < world.xMin + XMARGIN || x > world.xMax - XMARGIN || Math.abs(clampZ(z) - z) > 0.01) break;
        const err = Math.abs(HLT.tempAt(x, z, ws, p) - need);
        if (!best || err < best.err - 0.05) best = { x, z, err };
      }
      if (best && best.err < 1) break;
    }
    return best;
  }
  // 병아리가 쉬러·자러·뭉치러 가는 자리 (보온등이 없으면 null)
  function cosySpot(b) {
    const sp = comfortSpot(b);
    if (sp) return { x: sp.x + rand(-0.5, 0.5), z: clampZ(sp.z + rand(-0.4, 0.4)) };
    const ws = warmSpot(); return ws ? { x: ws.x + rand(-0.9, 0.9), z: ws.z + rand(-0.6, 0.6) } : null;
  }
  function warmSpot() { if (!propVisible('lamp')) return null; const L = home().lamp; const f = home().flip ? -1 : 1; return { x: L.x + 1.2 * f, z: clampZ(L.z + 0.42) }; }
  HYG.init(world, () => ({ min: world.xMin + XMARGIN, max: world.xMax - XMARGIN }));
  // 모이통 둘·물통·바구니의 겉모습을 한 번에 맞춘다 (호출부가 흩어져 있어 한 곳으로 모았다)
  const syncSupplies = () => world.setSupplies(state.feed, state.water, state.basket, state.feed2);
  function renderGardenHud() {
    const hud = $('#gardenHud'); if (!hud || !GDN) return;
    hud.classList.toggle('hidden', currentZone !== 'garden');
    if (currentZone !== 'garden') return;
    const gm = GDN.summary(state, today());
    const locked = classLocked();
    if ($('#ghStatus')) $('#ghStatus').textContent = '🌱 ' + gm.stageKo;
    if ($('#ghCompost')) $('#ghCompost').textContent = String(gm.compost);
    if ($('#ghVeggies')) $('#ghVeggies').textContent = String(gm.veggies);
    const bt = $('#ghBtnTend'), bh = $('#ghBtnHarvest'), bf = $('#ghBtnFeed');
    if (bt) { bt.disabled = locked || !gm.canTend; bt.classList.toggle('primary', !locked && gm.canTend && !gm.canHarvest); }
    if (bh) { bh.disabled = locked || !gm.canHarvest; bh.classList.toggle('primary', !locked && gm.canHarvest); }
    if (bf) { bf.disabled = locked || !gm.canFeed; bf.classList.toggle('primary', !locked && !gm.canHarvest && !gm.canTend && gm.canFeed); }
  }
  function syncGarden() {
    if (!GDN) return;
    const gd = GDN.ensure(state);
    if (world.setGarden) world.setGarden(gd.stage, gd.compost);
    renderGarden();
    renderGardenHud();
    updateZoneDots();
  }
  function syncZoneTabs() {
    const pOn = !!(state.pigs && state.pigs.on);
    const tabs = $$('#zoneTabs .zoneBtn');
    tabs.forEach((btn) => {
      const z = btn.dataset.zone;
      if (z === 'pig') btn.classList.toggle('hidden', !pOn);
      btn.classList.toggle('active', z === currentZone);
    });
    if (!pOn && currentZone === 'pig') setZone('coop');
  }
  function setZone(z) {
    const pOn = !!(state.pigs && state.pigs.on);
    const prev = currentZone;
    const next = (z === 'pig' && pOn) ? 'pig' : (z === 'garden' ? 'garden' : 'coop');
    currentZone = next;
    if (world.setZone) world.setZone(next);
    const hm = home();
    if (next === 'garden' && prev !== 'garden' && world.view && hm.garden) {
      savedNonGardenView = { zoom: world.view.zoom, elev: world.view.elev, tx: world.view.tx, tz: world.view.tz };
      world.view.zoom = 2.45; world.view.elev = 26.5;
      world.view.tx = hm.garden.x; world.view.tz = hm.garden.z + 0.35;
      resize();
    } else if (next !== 'garden' && prev === 'garden' && savedNonGardenView && world.view) {
      Object.assign(world.view, savedNonGardenView);
      savedNonGardenView = null;
      resize();
    }
    if ($('#granny') && !$('#granny').classList.contains('hidden') && stepIdx < 0) grannyHide();
    syncZoneTabs();
    renderGardenHud();
    refreshTemp();
    tickZzz();
    updateZoneDots();
    return next;
  }
  function zoneDots() {
    const pOn = !!(state.pigs && state.pigs.on);
    const coopNeed = (state.feed < 35 || state.water < 35 || (HYG && HYG.count && HYG.count() > 0));
    const pigNeed = pOn && pigSys && pigSys.summary && (() => {
      const sm = pigSys.summary();
      return sm.on && (sm.trough < 35 || sm.list.some((q) => !q.caredToday));
    })();
    const gardenNeed = !!(GDN && (() => {
      const gm = GDN.summary(state, today());
      return gm.canTend || gm.canHarvest;
    })());
    return { coop: !!coopNeed, pig: !!pigNeed, garden: !!gardenNeed };
  }
  function updateZoneDots() {
    const dots = zoneDots();
    $$('#zoneTabs .zoneBtn').forEach((btn) => {
      const z = btn.dataset.zone;
      const d = btn.querySelector('.zdot');
      if (d) d.classList.toggle('hidden', z === currentZone || !dots[z]);
    });
  }
  $$('#zoneTabs .zoneBtn').forEach((btn) => btn.addEventListener('click', () => {
    if (panel && !panel.classList.contains('hidden')) closePanel();
    if ($('#toasts')) $('#toasts').innerHTML = '';
    grannyHide();
    setZone(btn.dataset.zone);
  }));
  if ($('#ghBtnTend')) $('#ghBtnTend').addEventListener('click', () => {
    if (classLocked()) { toast('📚 수업 시간에는 텃밭 돌보기를 쉬고 있어요', false, 3500); return; }
    const r = GDN.tend(state, today(), false);
    if (r.ok) markDirty();
    syncGarden(); toast(r.msg, !r.ok, 4000);
  });
  if ($('#ghBtnHarvest')) $('#ghBtnHarvest').addEventListener('click', () => {
    if (classLocked()) { toast('📚 수업 시간에는 수확을 쉬고 있어요', false, 3500); return; }
    const r = GDN.harvest(state);
    if (r.ok) markDirty();
    syncGarden(); toast(r.msg, !r.ok, 4000);
  });
  if ($('#ghBtnFeed')) $('#ghBtnFeed').addEventListener('click', () => {
    if (classLocked()) { toast('📚 수업 시간에는 간식 주기를 쉬고 있어요', false, 3500); return; }
    const r = GDN.feedVeggie(state, today());
    if (r.ok) {
      for (const b of birds) if (!b.visitor && b.d.stage !== 'egg') { b.d.hunger = Math.min(100, b.d.hunger + 12); b.d.aff = Math.min(100, b.d.aff + 4); }
      markDirty();
    }
    syncGarden(); toast(r.msg, !r.ok, 4000);
  });
  setInterval(updateZoneDots, 2000);
  function layoutHome() { homeCache = null; world.setProps(home()); world.setLamp(propVisible('lamp') ? (state.lampPower ?? 0) : 0); syncSupplies(); world.setWormCount(state.worms); if (GDN && world.setGarden) { const gd = GDN.ensure(state); world.setGarden(gd.stage, gd.compost); } syncZoneTabs(); }
  const toWorldX = (frac) => world.xMin + XMARGIN + frac * (world.xMax - world.xMin - XMARGIN * 2);
  const toFrac = (x) => clamp((x - world.xMin - XMARGIN) / (world.xMax - world.xMin - XMARGIN * 2), 0, 1);

  // ---- 닭 ----
  let birds = [];      // 런타임 객체 (d = 저장 데이터)
  let selectedId = null, hoverId = null, visible = true;

  function newBird(stage, opts = {}) {
    return Object.assign({
      id: uid(), name: pick(NAMES), stage, sex: Math.random() < 0.5 ? 'f' : 'm', fertile: true, born: now(), stageSince: today(),
      care: {}, hunger: 70, thirst: 70, happy: 70, aff: 50, trait: pick(MIND.NAMES),
      energy: 80, boredom: 20, social: 20, stress: 0, health: 100, sick: null, momId: null, children: 0,
      eggsLaid: 0, lastLaid: '', brooding: null, x: rand(0.3, 0.8), z: 0, old: false, pets: 0,
    }, opts);
  }
  function makeRuntime(d) {
    ST.ensureBird(d); MIND.normalizeTrait(d);
    const b3 = world.addBird(d.id, d.stage);
    if (d.hat && b3.model && b3.model.setHat) b3.model.setHat(d.hat, SHOP.get('hat', d.hat));
    return { d, b3, x: toWorldX(d.x), z: d.z, dir: Math.random() < 0.5 ? 1 : -1, anim: d.stage === 'egg' ? 'egg' : 'idle', animT: 0, animDur: rand(2, 4),
      f: 0, y: 0, vy: 0, targetX: null, carrying: false, box: null, icon: null, iconUntil: 0, goal: null, inCoop: false, lastMeal: 0, lastDrink: 0,
      tagEl: null, iconEl: null, look: new THREE.Vector3(0, 2, 8), lookAt: 0 };
  }
  function disposeRuntime(b) { world.removeBird(b.d.id); if (b.tagEl) b.tagEl.remove(); if (b.iconEl) b.iconEl.remove(); }
  const SPECIAL = { chick: 'peck', young: 'flap', hen: 'peck', rooster: 'crow' };
  const spec = (b) => ({ speed: SPEED[b.d.stage] || 1.5, special: SPECIAL[b.d.stage] || 'peck' });
  const height = (b) => world.heightOf(b.b3);
  const isAdult = (b) => b.d.stage === 'hen' || b.d.stage === 'rooster';
  const hasRooster = () => birds.some((b) => b.d.stage === 'rooster') || borrowedOk();
  // 볏과 꽁지깃이 자라야 암수를 알 수 있다. 병아리 때는 사람도 구별하지 못한다.
  const sexKnown = (d) => d.stage === 'young' || d.stage === 'hen' || d.stage === 'rooster';
  const sexMark = (d) => (sexKnown(d) ? (d.sex === 'f' ? ' ♀' : ' ♂') : '');

  // ── 손 커서 ──
  // 닭은 커서를 '무언가'로 대한다 (다가오고, 한 번 쪼고, 가만히 두면 흥미를 잃는다).
  // 화살표보다 손이어야 "닭이 내 손을 쪼았다"가 된다. 모양이 곧 '여기서 무엇을 할 수 있는지'다.
  // 브라우저가 그리는 진짜 커서 모양만 바꾼다 — 그림을 직접 따라다니게 하면 느린 크롬북에서 손이 늦게 따라온다.
  const CUR_HOT = TP.cursorHot || {};
  const CUR_NATIVE = { open: 'default', pet: 'grab', grab: 'grabbing', point: 'pointer', hoe: 'crosshair', flinch: 'default' };
  let curKind = 'open', curHold = 0;        // curHold: 이 시각까지는 움찔 모양을 유지한다
  function setCur(kind, force) {
    // 깃털 놀이 중에는 계속 깃털을 든다 — 병아리가 깃털 밑으로 모여들어도 손으로 바뀌지 않게
    if ((kind === 'open' || kind === 'pet') && toyOn()) kind = 'feather';
    if (!force && now() < curHold) { curKind = kind; return; }
    curKind = kind;
    const nat = CUR_NATIVE[kind] || 'default';
    if (state.settings.plainCursor || !CUR_HOT[kind]) { canvas.style.cursor = nat; return; }
    const [hx, hy] = CUR_HOT[kind];
    // 먼저 1배 그림을 넣고, 고해상도 판을 덧씌운다. 브라우저가 image-set 을 모르면 두 번째는 무시되고 첫 번째가 남는다.
    canvas.style.cursor = `url(cursor/${kind}.png) ${hx} ${hy}, ${nat}`;
    canvas.style.cursor = `-webkit-image-set(url(cursor/${kind}.png) 1x, url(cursor/${kind}@2x.png) 2x) ${hx} ${hy}, ${nat}`;
  }
  // 닭이 커서를 쪼는 순간 — 손이 움찔한다. 아프다는 표현은 없다, "앗" 정도.
  function handPecked(b, delay) {
    // 멀리 있는 닭이 허공을 쫀 것까지 손이 움찔하면 이상하다 — 부리가 커서 가까이 있을 때만
    if (b) { const hp = world.project(b.x, height(b) * 0.6, b.z); if (!hp || Math.hypot(mouse.x - hp.x, mouse.y - hp.y) > 140) return; }
    setTimeout(() => {
      const back = curKind;
      setCur('flinch', true); curHold = now() + 300;
      setTimeout(() => { curHold = 0; setCur(curKind === 'flinch' ? back : curKind, true); }, 300);
    }, delay ?? 250);
  }
  function setAnim(b, anim, dur) {
    if (b.anim !== anim) { b.prevAnim = b.anim; b.prevAnimAt = now(); }   // 행동 도감: 방금 끝난 행동도 잠깐 봐준다
    b.anim = anim; b.animT = 0; b.animDur = dur;
  }
  // 방향은 0.5초에 한 번만 바꾼다 — 화면 끝이나 양쪽에 닭이 있을 때 매 프레임 뒤집히며 떨던 문제
  function faceDir(b, d) {
    if (!d || d === b.dir) return;
    if (now() - (b.dirAt || 0) < 500) return;
    b.dir = d; b.dirAt = now();
  }
  // 땅에 있을 때만 뛴다. 예전에는 공중에서도 위로 가는 힘을 다시 줘서, 연달아 누르거나 깃털 장난감을 대고 있으면
  // 병아리가 점점 하늘로 올라갔다 (아이들 편지 4통, 2026-10-03).
  function jump(b, v = 300) { if (b.d.hurt) { setAnim(b, 'sad', 1.5); showIcon(b, '🤕', 1200); return; } if (!grounded(b)) return; setAnim(b, 'jump', 0.9); b.vy = v / 60; }   // 유닛/초
  function showIcon(b, icon, ms = 2500) { b.icon = icon; b.iconUntil = now() + ms; }
  // 앞뒤 목표(z)까지 받는다. 예전에는 좌우로만 걸어간 뒤 도착하는 순간 z 를 툭 바꿔서,
  // 마당이 깊어지자 20칸을 순간이동하는 것처럼 보였다.
  function goTo(b, x, anim, z) {
    if (isHigh(b)) { leaveHigh(b); return; }
    b.inCoop = false; setVisible(b, true);
    b.targetX = clamp(x, world.xMin + XMARGIN, world.xMax - XMARGIN);
    b.targetZ = (z === undefined || z === null) ? null : clampZ(z);
    b.dir = b.targetX > b.x ? 1 : -1;
    setAnim(b, anim, 25);
  }
  function setVisible(b, v) { b.b3.holder.visible = v; }
  const GRAV = 22; // 유닛/초²
  // ---- 간식(벌레) · 부르기 ----
  let worm = null;   // { model, x, y, z, held, vy, bornAt, escapes, dir, dartUntil }
  // 벌레는 가만히 누워 있지 않는다. 꿈틀대며 기어가고, 닭이 다가오면 달아난다.
  // 다만 두 번까지만 빠져나간다 — 영영 못 잡으면 아이가 지친다.
  const WORM_ESCAPE_MAX = 2;
  const eligible = (b) => b.d.stage !== 'egg' && !b.d.brooding && !b.carrying;
  const affect = (b, delta) => { b.d.aff = clamp(b.d.aff + delta, 0, 100); markDirty(); };
  // ---- 마음 도우미 (sim/mind.js 위에) ----
  const isYoungling = (b) => b.d.stage === 'chick' || b.d.stage === 'young';
  const momOf = (b) => b.d.momId ? birds.find((h) => h.d.id === b.d.momId) || null : null;
  const kidsOf = (h) => birds.filter((k) => k.d.momId === h.d.id && isYoungling(k));
  const clampZ = (z) => clamp(z, world.zMin + 0.4, world.zMax - 0.4);
  const near = (a, c, r) => Math.abs(a.x - c.x) < r && Math.abs(a.z - c.z) < r;
  // 마당이 깊어진 뒤로는 거리를 좌우로만 재면 안 된다.
  // (좌우만 재던 탓에 순간이동·못 쫓아감·헛놀람·엉뚱한 온도가 연달아 나왔다)
  const gap2 = (a, c) => Math.hypot(a.x - c.x, (a.z || 0) - (c.z || 0));
  const gapTo = (b, x, z) => Math.hypot(b.x - x, b.z - (z === undefined ? b.z : z));
  // 무리의 중심 (알·닭장 안은 제외)
  function flockCenter(except) {
    let sx = 0, sz = 0, n = 0;
    for (const q of birds) { if (q === except || q.d.stage === 'egg' || q.inCoop) continue; sx += q.x; sz += q.z; n++; }
    return n ? { x: sx / n, z: sz / n } : null;
  }
  function chaseTarget(b) { const car = wormCarrier(); if (car && car !== b) return { x: car.x, z: car.z, kind: 'worm' };
    // 벌레는 간식 — 배가 불러도 먹으러 온다 (예전에는 95% 넘으면 무시해서, 미션대로 모이부터 준 아이가 벌레 미션에서 막혔다)
    if (worm && !((b.anim === 'sleep' || b.inCoop || b.anim === 'roost') && gapTo(b, worm.x, worm.z) > 2.5)) return { x: worm.x, z: worm.z, kind: 'worm' }; if (b.callTarget) { if (b.callTarget.follow) { const o = birds.find((q) => q.d.id === b.callTarget.follow); if (o) { b.callTarget.x = o.x; b.callTarget.z = o.z; } } return Object.assign({ kind: 'call' }, b.callTarget); } return null; }
  const HOLD_Y = 1.3;                       // 손에 들고 있을 때의 높이
  // 커서가 가리키는 '마당 바닥' 위의 자리. 마당 밖으로는 나가지 않는다.
  function wormSpot(px, py) {
    const g = world.screenToGround(px, py);
    if (!g) return null;
    return { x: clamp(g.x, world.xMin + 0.8, world.xMax - 0.8), z: clampZ(g.z) };
  }
  function spawnWorm(px, py) {
    if (classLocked()) { toast('📚 수업 시간에는 벌레 주기를 쉬고 있어요. 쉬는 시간에 다시 해 봐요!', false, 4000); return false; }
    if (state.worms <= 0) { toast(digToday().found < DIG_MAX ? '🪱 벌레통이 비었어요. 마당 빈 땅을 꾹 누르고 있으면 흙 속 지렁이를 찾을 수 있어요' : '🪱 벌레통이 비었어요. 내일 아침에 3마리가 또 와요', false, 6000); return false; }
    if (worm) return false;
    const sp = wormSpot(px, py);
    if (!sp) return false;
    state.worms -= 1; markDirty(); world.setWormCount(state.worms);
    const m = world.makeWorm(); world.scene.add(m.group);
    worm = { model: m, x: sp.x, y: HOLD_Y, z: sp.z, held: true, vy: 0, bornAt: now(), escapes: 0, dir: rand(0, Math.PI * 2), turnAt: 0, dartUntil: 0 };
    return true;
  }
  // 벌레가 기어간다. 닭이 가까이 오면 반대쪽으로 달아나지만, 닭보다 느리다.
  // (벌레 속도 1.5 vs 병아리 1.5·암탉 1.8 — 쫓기면 결국 잡힌다)
  function tickWormCrawl(dt) {
    if (!worm || worm.held || worm.carrier) return;
    for (const sh of decoShapes()) { const o = outOfDeco(sh, worm.x, worm.z, sh.r + 0.2); if (o) { worm.x = o.x; worm.z = clampZ(o.z); } }
    let near = null, nd = 1e9;
    for (const b of birds) {
      if (!eligible(b)) continue;
      const d = Math.hypot(b.x - worm.x, b.z - worm.z);
      if (d < nd) { nd = d; near = b; }
    }
    const scared = near && nd < 3.4 && worm.escapes < WORM_ESCAPE_MAX;
    let speed;
    if (now() < worm.dartUntil) speed = 3.2;            // 헛챈 직후 — 쏙 달아난다
    else if (scared) speed = 1.5;
    else speed = 0.22;                                   // 평소엔 느릿느릿 꿈틀
    if (scared || now() < worm.dartUntil) {
      const away = Math.atan2(worm.z - near.z, worm.x - near.x);
      // 곧장 반대로만 가면 뻔하다. 조금씩 비틀며 달아난다.
      worm.dir += Math.atan2(Math.sin(away - worm.dir), Math.cos(away - worm.dir)) * Math.min(1, dt * 6);
      worm.dir += Math.sin(now() / 240) * dt * 1.6;
    } else if (now() > worm.turnAt) {
      worm.turnAt = now() + rand(900, 2200);
      worm.dir += rand(-1.2, 1.2);
    }
    const nx = worm.x + Math.cos(worm.dir) * speed * dt;
    const nz = worm.z + Math.sin(worm.dir) * speed * dt;
    const cx = clamp(nx, world.xMin + 1.2, world.xMax - 1.2);
    const cz = clampZ(nz);
    if (cx !== nx || cz !== nz) worm.dir += Math.PI * 0.6;    // 울타리에 닿으면 튕겨 돌아선다
    worm.x = cx; worm.z = cz;
  }
  function removeWorm() { if (!worm) return; world.scene.remove(worm.model.group); worm = null; for (const b of birds) { b.wormRun = 0; b.fleeing = false; if (b.anim === 'chase' || b.anim === 'beg') decide(b); } }
  function eatWorm(b) {
    questAct('worm'); removeWorm(); b.goal = 'treat'; setAnim(b, 'eat', 1.6); showIcon(b, '😋', 2000);
  }
  // 벌레를 부리로 찍는다 — 단번에 물리지 않는다.
  // 닿자마자 물면 '잡았다'는 느낌이 없다. 한두 번 놓쳐야 쫓는 맛이 난다.
  // 다만 놓치는 횟수는 벌레마다 두 번까지다(WORM_ESCAPE_MAX). 영영 못 잡으면 아이가 지친다.
  function stabWorm(b) {
    if (!worm || worm.carrier) return;
    faceDir(b, worm.x > b.x ? 1 : -1);
    const T = trait(b);
    // 큰 닭일수록, 대담할수록 한 번에 잘 문다. 병아리는 자주 놓친다.
    const skill = (b.d.stage === 'chick' ? 0.32 : b.d.stage === 'young' ? 0.5 : 0.66) * (0.8 + T.bold * 0.25);
    if (worm.escapes >= WORM_ESCAPE_MAX || Math.random() < skill) { grabWorm(b); return; }
    // 헛챘다 — 벌레가 쏙 빠져나간다
    worm.escapes += 1;
    worm.dartUntil = now() + rand(420, 800);
    worm.dir = Math.atan2(worm.z - b.z, worm.x - b.x) + rand(-0.6, 0.6);
    setAnim(b, 'peckat', rand(0.45, 0.8));
    b.d.boredom = clamp(b.d.boredom - 8, 0, 100);
    if (Math.random() < 0.5) showIcon(b, '💢', 900);
    later(b, 500, () => { if (b.anim === 'peckat' && worm && !worm.carrier) setAnim(b, 'chase', 30); });
  }
  // 물고 달아나기(worm running) — 실제 닭의 놀이 행동. 한 마리가 물고 뛰면 나머지가 전원 추격한다.
  function grabWorm(b) {
    if (!worm || worm.carrier) return;
    worm.carrier = b.d.id; worm.held = false;
    // 물고 달아나기는 '뺏길 상대'가 있을 때만 한다. 혼자면 그냥 자리에서 먹는다.
    const rivals = birds.filter((q) => q !== b && eligible(q));
    b.wormRun = rivals.length ? rand(3.5, 7.5) : 0;
    b.fleeing = rivals.length > 0;
    setAnim(b, 'chase', 30); showIcon(b, '🪱', 1800);
    b.d.boredom = clamp(b.d.boredom - 25, 0, 100);
    toast(rivals.length ? `🪱 ${b.d.name}(이)가 벌레를 물고 달아나요!` : `🪱 ${b.d.name}(이)가 벌레를 물었어요`, false, 3500);
  }
  function stealWorm(from, to) {
    worm.carrier = to.d.id; to.wormRun = rand(2.5, 5); to.fleeing = true;
    setAnim(to, 'chase', 30); showIcon(to, '🪱', 1500); showIcon(from, '😮', 1500);
    from.wormRun = 0; from.fleeing = false; setAnim(from, 'chase', 20);
    from.d.boredom = clamp(from.d.boredom - 20, 0, 100);
  }
  const wormCarrier = () => (worm && worm.carrier ? birds.find((q) => q.d.id === worm.carrier) : null);
  // 새끼를 들어 올리면 어미가 놀라 그 아래로 달려와 올려다본다
  function momPanic(kid) {
    const mom = momOf(kid);
    if (!mom || !eligible(mom)) return null;
    mom.inCoop = false; setVisible(mom, true); mom.targetX = null; mom.leap = null;
    if (isHigh(mom)) leaveHigh(mom);
    mom.panicKid = kid.d.id;
    mom.d.stress = clamp(mom.d.stress + 45, 0, 100);
    goTo(mom, kid.x, 'panic');
    showIcon(mom, '😰', 3000);
    toast(`😰 ${mom.d.name}(이)가 ${kid.d.name}(이)를 보고 달려와요`, false, 4000);
    return mom;
  }
  function momRelief(kid) {
    const mom = birds.find((q) => q.panicKid === kid.d.id);
    if (!mom) return;
    mom.panicKid = null;
    mom.d.stress = clamp(mom.d.stress - 30, 0, 100);
    mom.careKid = kid.d.id;
    goTo(mom, kid.x + (mom.x < kid.x ? -1 : 1) * 1.0, 'gokid');
    showIcon(mom, '❤️', 2500);
  }
  function callFlock(x, z, except) {
    let n = 0;
    for (const b of birds) { if (!eligible(b) || b === except) continue; if ((b.d.aff < 35 && Math.random() < 0.7) || (trait(b).stubborn >= 1.4 && Math.random() < 0.5)) { showIcon(b, '😒', 1500); continue; } if (isHigh(b)) leaveHigh(b); b.callTarget = { x: clamp(x + rand(-1.6, 1.6), world.xMin + XMARGIN, world.xMax - XMARGIN), z: clampZ(z + rand(-0.8, 0.8)) }; b.inCoop = false; setVisible(b, true); setAnim(b, 'chase', 30); n++; }
    return n;
  }

  // 알림 카드 (동물은 말하지 않는다 — 사건만 화면 구석에)
  function toast(text, big = false, ms = 5000) {
    const el = document.createElement('div'); el.className = 'toast' + (big ? ' big' : ''); el.textContent = text;
    $('#toasts').appendChild(el); setTimeout(() => el.remove(), ms);
  }

  function decide(b) {
    const hm = home();
    if (b.d.stage === 'egg') { setAnim(b, 'egg', rand(3, 6)); return; }
    b.fleeing = false; b.curious = false; b.dashing = false;
    // 품는 어미는 아무 데도 가지 않는다. 자세만 되돌리는 것으로는 부족했다 —
    // 닭장으로 들어가 버리면 그 순간 품기가 끝나 새끼가 파고들 틈이 없었다.
    if (b.hovering && !b.carrying && !b.d.hurt) { if (b.anim !== 'hover') setAnim(b, 'hover', rand(10, 18)); return; }
    if (b.tucked) { if (b.anim !== 'tuck') setAnim(b, 'tuck', rand(8, 16)); return; }
    const T = trait(b), d = b.d, M = moodOf(b);
    // 어느 통이든 모이가 남아 있는가 (통마다 따로 차므로 한쪽만 비어 있을 수 있다)
    const anyFeed = Math.max(propVisible('feeder') ? (state.feed ?? 0) : 0, propVisible('feeder2') ? (state.feed2 ?? 0) : 0);
    // 품는 암탉은 둥지에 머문다 (가끔 밥 먹으러)
    if (d.brooding && b.anim !== 'gofeed' && b.anim !== 'gowater') {
      if (Math.random() < 0.15 && d.hunger < 60 && anyFeed > 0) { const fd3 = feederFor(b); b.feederKey = fd3 ? fd3.key : null; const L3 = fd3 ? fd3.L : hm.feeder; goTo(b, L3.x + (hm.flip ? -1 : 1) * 1.3, 'gofeed', L3.z + rand(-0.4, 0.4)); return; }
      if (gapTo(b, hm.nest.x, hm.nest.z) > 0.2) { goTo(b, hm.nest.x, 'gonest', hm.nest.z); return; }
      setAnim(b, 'brood', rand(8, 20)); return;
    }
    // 화면을 켜 둔 채 아무도 안 보면 닭들도 자러 들어간다 (누가 다시 만지면 깬다)
    if (resting() && !b.carrying) {
      if (b.inCoop) { setAnim(b, 'sleep', rand(20, 40)); return; }
      if (now() - (b.lastStuckAt || 0) < 15000) { b.targetX = null; setAnim(b, 'sleep', rand(20, 40)); return; }   // 닭장 가는 길이 막혔으면 그 자리에서 잔다
      const cs = d.stage === 'chick' && !b.visitor ? cosySpot(b) : null;
      if (cs) { goTo(b, cs.x, 'golamp-sleep', cs.z); return; }
      if (!b.visitor && propVisible('coop') && !isYoungling(b)) { goTo(b, hm.coop.x + (hm.flip ? -1 : 1) * 0.3, 'gocoop', hm.coop.z); return; }
      setAnim(b, 'sleep', rand(20, 40)); return;
    }
    const gp = (mouse.x >= 0 && now() - mouse.movedAt < 3000) ? world.screenToGround(mouse.x, mouse.y) : null;
    const cursorDist = gp ? gapTo(b, gp.x, gp.z) : 99;
    const mom = momOf(b), kids = kidsOf(b);
    const friends = birds.filter((o) => o !== b && eligible(o) && !o.inCoop && isYoungling(o) === isYoungling(b));
    const cands = [];
    const add = (name, score, run) => { if (score > 0) cands.push({ name, score, run }); };
    const feedOk = anyFeed >= RULE.feedPerMeal && now() - b.lastMeal > 60000, waterOk = state.water >= RULE.waterPerDrink && now() - b.lastDrink > 60000;
    // 생리 욕구
    // 몹시 배고프거나 목마르면(35 아래) 비가 와도, 추워도 먼저 먹고 마신다 — 비 피하기(최대 3.4)·보온등(3.2)이
    // 먹기(최대 1.7)를 늘 이겨서, 궂은 날 병아리가 배고프다·목마르다 하면서도 먹지 못했다.
    const URGENT = 2.6;
    add('eat', (((100 - d.hunger) / 100) ** 1.5 * 2.2 * T.appetite + (d.hunger < 35 ? URGENT : 0)) * (feedOk ? 1 : 0) * (d.stress > 60 && d.hunger >= 35 ? 0.3 : 1), () => {
      const fd2 = feederFor(b);
      b.feederKey = fd2 ? fd2.key : null;                 // 어느 통에서 먹었는지 기억한다
      if (!fd2) { goTo(b, b.x, 'gofeed'); return; }
      goTo(b, fd2.L.x + (hm.flip ? -1 : 1) * rand(1.1, 1.6), 'gofeed', fd2.L.z + rand(-0.4, 0.4));
    });
    add('drink', (((100 - d.thirst) / 100) ** 1.5 * 2.2 + (d.thirst < 35 ? URGENT : 0)) * (waterOk ? 1 : 0), () => goTo(b, propVisible('waterer') ? hm.waterer.x + (hm.flip ? -1 : 1) * rand(1.1, 1.5) : b.x, 'gowater', propVisible('waterer') ? hm.waterer.z + rand(-0.4, 0.4) : undefined));
    // 어미가 품고 있으면 새끼는 혼자 자지 않는다 — 품에 들어가 잔다
    const momHover = d.stage === 'chick' && !b.tucked && (momOf(b) || {}).hovering;
    const sleepGate = !momHover && (M.sleepy > 0.6 || (d.stage === 'chick' && M.sleepy > 0.45));
    add('sleep', (sleepGate ? (M.sleepy ** 2) * 2.6 * (d.stage === 'chick' ? 1.8 : 1) * T.sleepy : 0) + (d.old && M.sleepy > 0.4 ? 0.3 : 0), () => {
      const cs = d.stage === 'chick' ? cosySpot(b) : null;
      if (cs) goTo(b, cs.x, 'golamp-sleep', cs.z);
      else if (!b.inCoop && propVisible('coop') && !isYoungling(b) && Math.random() < 0.6) goTo(b, hm.coop.x + (hm.flip ? -1 : 1) * 0.3, 'gocoop', hm.coop.z);
      else if (mom && Math.random() < 0.6) goTo(b, mom.x + rand(-1.2, 1.2), 'gomom-sleep', mom.z + rand(-0.8, 0.8));
      else setAnim(b, 'sleep', rand(15, 35));
    });
    // 놀이 · 사회
    if (d.stress < 50) {
      add('play', (d.boredom / 100) * 1.6 * T.playful * (d.energy / 100), () => {
        const f = friends.filter((o) => isYoungling(o) && o.anim !== 'sleep');
        if (f.length && Math.random() < 0.6) { const o = pick(f); b.playWith = o.d.id; b.callTarget = { x: o.x, z: o.z, follow: o.d.id }; setAnim(b, 'chase', 6); o.playFlee = b.d.id; if (o.anim === 'idle' || o.anim === 'walk') { goTo(o, o.x + (o.x > b.x ? 1 : -1) * rand(3, 6), 'walk'); o.fleeing = true; } }
        else if (Math.random() < 0.5) setAnim(b, 'flap', rand(1.5, 3)); else { goTo(b, b.x + (Math.random() < 0.5 ? -1 : 1) * rand(4, 9), 'walk'); b.fleeing = true; }
      });
      // 각인: 병아리는 어미가 멀어지면 종종 따라간다 (10~12일까지 바짝 붙어 다닌다)
      if (mom && isYoungling(b)) {
        const gap = gap2(b, mom);
        add('follow', gap > 3.5 ? 2.2 * (d.stage === 'chick' ? 1.4 : 0.7) : 0.2, () => goTo(b, mom.x + (b.x < mom.x ? -1 : 1) * rand(0.8, 1.6), 'follow', mom.z + rand(-0.6, 0.6)));
      }
      add('social', (d.social / 100) * 1.4 * T.sociable * (friends.length || mom ? 1 : 0) * (isYoungling(b) && mom ? 1.5 : 1), () => {
        const target = mom && Math.random() < 0.7 ? mom : pick(friends);
        if (target) goTo(b, target.x + (b.x < target.x ? -1 : 1) * rand(1.2, 2), 'walk');
      });
      // 어미 돌봄
      if (kids.length) add('care', 0.9 * T.sociable * (kids.some((k) => !near(k, b, 3)) ? 1 : 0.5), () => { const k = pick(kids); b.careKid = k.d.id; goTo(b, k.x + (b.x < k.x ? -1 : 1) * 1.1, 'gokid'); });
      // 품기 — 알을 품던 그대로 갓 깬 병아리를 날개 밑에 품는다.
      // 추워하거나 졸린 새끼가 있으면 어미가 먼저 자리를 잡고 앉는다.
      const chicks = kids.filter((k) => k.d.stage === 'chick');
      const needWarm = chicks.filter((k) => (k.comfort && k.comfort.state === 'cold') || moodOf(k).sleepy > 0.5 || k.newborn);
      if (chicks.length && !b.hovering) {
        add('hover', (needWarm.length ? 2.6 : 0.5) * T.sociable, () => {
          const c0 = needWarm[0] || chicks[0];
          if (gap2(b, c0) > 2.2) goTo(b, c0.x + rand(-0.6, 0.6), 'gohover', clampZ(c0.z + rand(-0.4, 0.4)));
          else startHover(b);
        });
      }
    }
    // 선생님(커서)
    if (gp) {
      add('approach', (d.aff / 100) * T.approach * T.curiosity * (cursorDist > 2 && cursorDist < 10 ? 1 : 0) * 0.9, () => { goTo(b, gp.x - Math.sign(gp.x - b.x) * 1.4, 'walk'); b.curious = true; });
      add('flee', ((100 - d.aff) / 100) * T.flee * (d.aff < 40 && cursorDist < 3.5 ? 1.6 : 0) * (1 - T.bold * 0.2), () => { goTo(b, b.x - Math.sign(gp.x - b.x || 1) * rand(3, 6), 'walk'); b.fleeing = true; showIcon(b, '💨', 1200); });
    }
    // ── 생태 (실제 닭의 활동 시간 배분을 반영) ──
    // 땅 긁기 = 활동 시간의 34%. 먹이통이 가득해도 긁는다(逆무임승차). 이것이 기본 자세다.
    // 긁기: 암탉이 가장 오래, 병아리는 짧게, 수탉은 덜 (파수를 보느라)
    const SCR = { chick: [0.9, 2, 4], young: [1.2, 3, 6], hen: [1.4, 5, 10], rooster: [0.9, 3, 7] }[d.stage] || [1.3, 4, 9];
    if (d.sick) SCR[0] *= 0.25;
    add('scratch', wx.outdoor * SCR[0] * (d.hurt ? 0.4 : 1) * T.appetite * (0.6 + d.energy / 200) * (d.stress > 60 ? 0.3 : 1), () => setAnim(b, 'scratch', rand(SCR[1], SCR[2])));
    // 모래 목욕 — 이틀에 한 번, 평균 27분(게임 12초). 전염된다.
    // 한 번도 안 해 본 닭은 첫 목욕을 일찍 한다 — 병아리 한 마리만 키우면 끝내 못 본다는 편지가 왔다 (2026-10-03).
    const dustGap = d.lastDust ? U.daysBetween(d.lastDust, today()) : 99;
    const dirty = Math.max(0, 70 - (d.clean ?? 85)) / 70;         // 더러울수록 하고 싶어진다
    const dustUsers = birds.filter((q) => q !== b && (q.anim === 'dustbath' || q.anim === 'godust'));
    if (dustUsers.length === 0) {
      add('dustbath', wx.dust * (dustGap >= 2 ? 1.2 : 0.05) * (1 + dirty * 2.2) * T.tidy * ({ chick: 0.45, young: 0.8, hen: 1.3, rooster: 1 }[d.stage] || 1) * (1 + (b.dustUrge || 0)) * (d.stress > 50 ? 0.2 : 1) * (!d.lastDust && !b.visitor && propVisible('dustpit') ? 4 : 1), () => {
        if (propVisible('dustpit')) {
          const sx = hm.dustpit.x + rand(-0.45, 0.45), sz = hm.dustpit.z + rand(-0.14, 0.14);
          if (gapTo(b, sx, sz) > 0.35) goTo(b, sx, 'godust', sz);
          else startDustBath(b);
        } else startDustBath(b);
      });
    }
    // 햇볕 쬐기 — 끝나면 반드시 깃털 다듬기로 이어진다
    add('sunbathe', 0.35 * wx.dust * T.tidy * (M.valence > -0.2 ? 1 : 0.2), () => setAnim(b, 'sunbathe', rand(5, 9)));
    // 편안함 행동
    add('stretch', 0.22 * (d.energy / 100), () => setAnim(b, 'stretch', rand(1.4, 2.2)));
    add('shake', 0.3, () => setAnim(b, 'shake', 1.0));
    // 산책: 혼자 너무 멀어지면 무리 쪽으로 돌아간다 (닭은 몰려다닌다)
    const fc = flockCenter(b);
    const strayed = fc ? gap2(b, fc) : 0;
    add('walk', wx.outdoor * 0.9 * T.curiosity * (d.energy / 100), () => {
      b.walkZ = clampZ(b.z + rand(-1, 1) * rand(0.6, 3.5) * T.curiosity);
      let tx = b.x + rand(-1, 1) * rand(3, 10) * (d.old ? 0.6 : 1) * (T.curiosity > 1.4 ? 1.6 : 1);
      if (fc !== null) {
        const pull = clamp((strayed - 3) / 9, 0, 1) * T.sociable * 0.75;     // 멀수록 강하게 끌린다
        tx = tx * (1 - pull) + (fc.x + rand(-1.8, 1.8)) * pull;
      }
      goTo(b, tx, 'walk');
    });
    // 무리에서 멀어지면 불안해져서 돌아간다
    if (fc && strayed > 7) add('regroup', (strayed - 7) / 6 * 1.8 * T.sociable, () => { goTo(b, fc.x + rand(-1.5, 1.5), 'walk', fc.z + rand(-1.2, 1.2)); showIcon(b, '👀', 1400); });
    add('preen', 0.16 * T.tidy, () => setAnim(b, 'preen', rand(2.5, 4.5)));
    // 궂은 날엔 처마 밑으로 — 닭은 비를 맞으면 체온을 잃는다.
    // 이미 처마 밑이면 그 자리에 머문다(다시 부르지 않는다).
    if (wx.indoor > 0 && propVisible('coop')) {
      const ex = hm.coop.x + (hm.flip ? -1 : 1) * 1.5, ez = hm.coop.z + 1.1;
      const far = gapTo(b, ex, ez) > 2.4;
      add('shelter', wx.indoor * (far ? 2.6 : 0.9) * (d.stage === 'chick' ? 1.3 : 1),
        () => {
          // 예전에는 'gocoop'(닭장에 자러 가기)으로 걸어가서, 처마 밑에 닿는 순간 닭장에 들어가 잠들어 버렸다.
          // 병아리는 닭장이 춥고 먹이·물과도 멀어, 배고프고 목말라도 못 나왔다 (아이가 알려 준 버그).
          // 병아리의 처마 밑은 보온등이다.
          const ws2 = d.stage === 'chick' ? cosySpot(b) : null;
          if (ws2) { if (gapTo(b, ws2.x, ws2.z) > 1.2) goTo(b, ws2.x, 'gowarm', ws2.z); else setAnim(b, 'huddle', rand(4, 8)); return; }
          if (far) goTo(b, ex + rand(-1.1, 1.1), 'goshelter', ez + rand(-0.5, 0.5));
          else if (d.stage === 'chick') setAnim(b, 'huddle', rand(4, 8));   // 뭉치기는 병아리 자세다
          else setAnim(b, 'preen', rand(3, 6));                             // 어른은 처마 밑에서 깃털을 다듬는다
        });
    }
    // "저게 뭐지?" — 멀리서 커서가 얼쩡거리면 겁내면서도 조금씩 다가가 목을 빼고 본다
    if (d.stage === 'chick' && warmSpot()) { const ws = comfortSpot(b) || warmSpot(); add('warm', (gapTo(b, ws.x, ws.z) > 1.6 ? 0.55 : 0.1) * (1 + M.sleepy), () => { const cs = cosySpot(b); goTo(b, cs.x, 'golamp', cs.z); }); }
    // 수탉: 지붕에 올라가 울기
    if (isAdult(b) && propVisible('coop') && !isHigh(b)) {
      // 수탉은 울려고, 암탉은 졸릴 때 높은 곳으로 (서열이 높을수록 자주)
      const wantRoof = d.stage === 'rooster' ? 0.22 * T.noisy * T.bold : 0.18 * (M.sleepy > 0.45 ? 1.8 : 0.4) * T.bold;
      add('roof', wantRoof * (1 + rank(b) * 0.15), () => goTo(b, hm.coop.x + roostSlot(b), 'goroof', hm.coop.z + 1.2));
    }
    if (b.onRoof) { add('crowroof', 0.6 * T.noisy, () => { setAnim(b, 'crow', 2.4); crowSound(); startleKids(b); }); add('roost', 0.5, () => setAnim(b, 'roost', rand(6, 14))); add('down', 0.35, () => leaveRoof(b)); }
    // 횟대 — 닭은 원래 나무 위에서 자는 새다. 졸릴수록 오르고 싶어 한다.
    // 병아리는 아직 못 오른다 (날갯죽지가 여물지 않았다).
    if (!b.onPerch && !b.onRoof && d.stage !== 'chick' && d.stage !== 'egg' && propVisible('perch') && !d.brooding) {
      const p = hm.perch;
      const near = gapTo(b, p.x, p.z) < 2.2;
      add('perch', (0.25 + M.sleepy * 1.9) * T.bold * (near ? 1.5 : 1),
        () => { if (near) jumpToPerch(b); else goTo(b, p.x + rand(-1, 1), 'goperch', p.z + rand(-0.4, 0.4)); });
    }
    if (b.onPerch) {
      add('roostperch', 0.9 + M.sleepy, () => setAnim(b, 'roost', rand(6, 16)));
      add('preenperch', 0.25 * T.tidy, () => setAnim(b, 'preen', rand(2.5, 4)));
      add('downperch', 0.3 * (1 - M.sleepy), () => leavePerch(b));
    }
    add('idle', 0.18, () => setAnim(b, 'idle', rand(1.5, 3.5)));
    // 기쁨 세기: 1(미소) → 2(폴짝·날개짓) → 3(신나서 뛰어다니기)
    const joy = M.valence > 0.25 ? (M.valence - 0.25) / 0.75 : 0;
    if (joy > 0) add('happy', (0.25 + joy * 0.9) * T.playful, () => {
      if (joy > 0.65) burst(b, 'ecstatic');
      else if (joy > 0.3 && isYoungling(b)) frolic(b);        // 까불며 뛰기 — 어린 것만
      else if (joy > 0.3) { setAnim(b, 'flap', 1.2); later(b, 900, () => { if (b.anim === 'flap' || b.anim === 'idle') jump(b, 300); }); }
      else jump(b, 240);
    });
    // 목적 없는 폭발적 질주 — 10주 이후 사라지는 어린 시절의 행동
    if (isYoungling(b) && !d.hurt) add('frolic', 0.5 * T.playful * (d.energy / 100) * (d.stress < 40 ? 1 : 0.2), () => frolic(b));
    // 슬픔 세기: 1(처짐) → 2(눈물) → 3(주저앉아 엉엉 + 빙글)
    const grief = M.valence < -0.25 ? (-M.valence - 0.25) / 0.75 : 0;
    if (grief > 0 && d.stress < 70) add('grieve', 0.4 + grief * 0.9, () => { if (grief > 0.65) burst(b, 'wail'); else setAnim(b, 'sad', rand(3, 6)); });
    // 화남: 긴장 높고 친밀도 낮으면 발 구르기
    if (d.stress > 55 && d.aff < 45) add('stomp', 0.5 + d.stress / 200, () => setAnim(b, 'stomp', rand(1.5, 2.5)));
    // ════ 단계별 고유 행동 ════
    const kidsNear = birds.filter((q) => q !== b && isYoungling(q) && eligible(q));
    // 온도 반응 — 숫자를 보지 않고 병아리의 모습으로 알 수 있게
    // 어미가 품고 있으면 파고든다. 추울수록·졸릴수록 더.
    if (d.stage === 'chick' && !b.tucked) {
      const mom2 = momOf(b);
      if (mom2 && mom2.hovering) {
        const cold2 = b.comfort && b.comfort.state === 'cold' ? 2.2 : 0;
        add('tuck', 2.0 + cold2 * 2.2 + M.sleepy * 4.0, () => {
          if (gap2(b, mom2) > 1.1) goTo(b, mom2.x + rand(-0.5, 0.5), 'gotuck', clampZ(mom2.z + rand(-0.3, 0.3)));
          else tuckUnder(b, mom2);
        });
      }
    }
    if (d.stage === 'chick' && b.comfort) {
      const ws = warmSpot();
      if (b.comfort.state === 'cold') {
        add('gowarm', 3.2, () => {
          const sp = comfortSpot(b);                  // 등이 약하면 등 바로 밑, 알맞으면 그 온도의 자리
          if (sp && gapTo(b, sp.x, sp.z) > 0.8) goTo(b, sp.x, 'gowarm', sp.z);
          else if (!sp && ws && gapTo(b, ws.x, ws.z) > 1.0) goTo(b, ws.x + rand(-0.7, 0.7), 'gowarm', ws.z + rand(-0.6, 0.6));
          else {
            setAnim(b, 'huddle', rand(3, 6));
            // 판단이 3~6초마다 다시 돌아서, 그때마다 알리면 아이콘과 울음이 끝없이 도배된다.
            // 춥다는 건 한 번 알면 되는 것이지 계속 소리칠 일이 아니다.
            if (now() - (b.coldTold || 0) > 14000) {
              b.coldTold = now(); showIcon(b, '🥶', 2200); peepSound();
            }
          }
        });
      } else if (b.comfort.state === 'hot') {
        add('gocool', 3.0, () => {
          // 알맞은 온도의 자리(고리)로 물러난다. 예전에는 등에서 4.5 안쪽일 때만 피해서, 등 둘레를 6.5로 넓힌 뒤로는
          // 아직 더운 자리에서 헐떡이기만 했다.
          const sp = comfortSpot(b);
          if (sp && gapTo(b, sp.x, sp.z) > 0.8) goTo(b, sp.x, 'gocool', sp.z);
          else { setAnim(b, 'pant', rand(3, 6)); showIcon(b, '🥵', 2200); }                  // 조용히 헐떡인다
        });
      }
    }
    if (d.stage === 'chick') {
      // 병아리: 서로 몸을 붙여 뭉친다. 춥거나 놀랐을 때 특히.
      const buddy = kidsNear.sort((x, y) => gap2(x, b) - gap2(y, b))[0];
      const wantHuddle = (d.stress / 60) + (M.sleepy * 0.6) + 0.35;
      if (buddy) add('huddle', wantHuddle * T.sociable * 1.3, () => {
        if (gap2(buddy, b) > 1.0) goTo(b, buddy.x + (b.x < buddy.x ? -0.7 : 0.7), 'gohuddle');
        else { setAnim(b, 'huddle', rand(4, 9)); b.d.stress = clamp(b.d.stress - 12, 0, 100); b.d.social = clamp(b.d.social - 25, 0, 100); }
      });
      else if (warmSpot()) add('huddle', wantHuddle * 0.8, () => { const cs = cosySpot(b); goTo(b, cs.x, 'golamp', cs.z); });   // 혼자면 등 둘레 알맞은 자리로
      add('peck', 0.9 * T.appetite, () => setAnim(b, 'peck', rand(1.5, 3)));      // 짧게 자주 쫀다
    }
    if (d.stage === 'young') {
      // 어린닭: 날개 연습을 아주 자주 한다. 또래끼리 가슴을 부딪치며 겨룬다.
      add('flap', 1.1 * T.playful * (d.energy / 100), () => { setAnim(b, 'flap', rand(1.8, 3.2)); if (Math.random() < 0.5) later(b, 800, () => { if (b.anim === 'flap') jump(b, 260); }); });
      const rival = kidsNear.filter((q) => q.d.stage === 'young' && gap2(q, b) < 6)[0];
      if (rival && !d.hurt) add('playhop', 0.7 * T.playful * T.bold, () => {
        b.playWith = rival.d.id;
        goTo(b, rival.x + (b.x < rival.x ? -0.9 : 0.9), 'walk');
        later(b, 900, () => { if (!eligible(b)) return; setAnim(b, 'playhop', 1.6); jump(b, 230); showIcon(b, '💨', 1400);   // 껑충 뛰기 놀이 — 평화로운 장난 동작
          if (eligible(rival) && ACT.canInterrupt(rival.anim, 'playhop')) { setAnim(rival, 'playhop', 1.6); jump(rival, 230); rival.d.boredom = clamp(rival.d.boredom - 30, 0, 100); }
          b.d.boredom = clamp(b.d.boredom - 30, 0, 100); });
      });
    }
    if (d.stage === 'hen') {
      // 주인 없는 알이 있으면 품어 준다 (품는 암탉이 없으면 부화가 진행되지 않는다)
      const orphan = birds.find((q) => q.d.stage === 'egg' && !birds.some((h2) => h2.d.brooding === q.d.id));
      if (orphan && !d.brooding && !d.old && !b.visitor) add('adopt', 2.4 * T.sociable, () => startBrooding(b, orphan));
      // 암탉: 둥지를 들여다보고, 오래 긁는다
      if (propVisible('nest')) add('checknest', 0.35 * (d.lastLaid === today() ? 0.1 : 1), () => goTo(b, hm.nest.x + rand(-0.8, 0.8), 'gonest', hm.nest.z + rand(-0.4, 0.4)));
    }
    if (d.stage === 'rooster') {
      // 수탉: 무리가 먹는 동안 자기는 먹지 않고 서서 경계한다
      const othersEating = birds.some((q) => q !== b && (q.anim === 'eat' || q.anim === 'gofeed'));
      add('guard', (othersEating ? 1.5 : 0.5) * T.bold, () => setAnim(b, 'guard', rand(4, 9)));
      // 먹이를 찾으면 자기가 먹지 않고 암탉을 부른다 (tidbitting).
      // 암탉이 없으면 어린 닭·병아리를 부른다 — 암탉 없이 수탉만 키우면 '할 줄 아는 게 없다'는 편지가 왔다 (2026-10-13)
      const hens0 = birds.filter((q) => q.d.stage === 'hen' && eligible(q));
      const hens = hens0.length ? hens0 : birds.filter((q) => isYoungling(q) && eligible(q));
      if (hens.length && state.feed >= RULE.feedPerMeal) add('tidbit', 0.8 * T.sociable, () => {
        setAnim(b, 'tidbit', rand(3, 5)); showIcon(b, '🌾', 2600); crowSound();
        for (const h of hens) if (gap2(h, b) < 12 && ACT.canInterrupt(h.anim, 'chase')) {
          h.callTarget = { x: b.x + rand(-1.4, 1.4), z: b.z }; h.inCoop = false; setVisible(h, true); setAnim(h, 'chase', 12);
        }
      });
    }
    if (d.stage === 'rooster') add('crow', 0.12 * T.noisy * (1 + rank(b) * 0.2), () => {
      setAnim(b, 'crow', 2.2); crowSound(); startleKids(b); note('firstCrow', b, true);
      // 아래 서열 수탉들이 이어 운다
      const lower = birds.filter((q) => q !== b && q.d.stage === 'rooster' && eligible(q) && rank(q) < rank(b)).sort((x, y) => rank(y) - rank(x));
      triggerEchoCrows(lower);
    });
    if (d.stage === 'hen') add('peck', 0.3 * T.appetite, () => setAnim(b, 'peck', rand(2, 4)));

    if (d.sick) add('sick', 2.6 + (100 - (d.health ?? 100)) / 40, () => { setAnim(b, 'sick', rand(5, 11)); if (Math.random() < 0.3) showIcon(b, HLT.info(d.sick.type).icon, 2000); });
    if (d.hunger < 30 || d.thirst < 30 || d.hurt) add('sad', d.hurt ? 1.6 : 0.8, () => setAnim(b, 'sad', rand(3, 6)));
    // 첫 산란이 가까운 어린닭은 손을 뻗으면 납작 웅크린다
    if (d.stage === 'young' && daysCared(b) >= RULE.daysYoung - 4) add('squat', 0.4, () => { setAnim(b, 'squat', rand(2, 3.5)); showIcon(b, '🥚', 1500); });
    // 소프트맥스 선택 (온도 0.35)
    const mx = Math.max(...cands.map((c) => c.score));
    const ws = cands.map((c) => Math.exp((c.score - mx) / 0.35));
    let r = Math.random() * ws.reduce((a, w) => a + w, 0), chosen = cands[0];
    for (let i = 0; i < cands.length; i++) { r -= ws[i]; if (r <= 0) { chosen = cands[i]; break; } }
    b.lastCands = cands.map((c) => c.name + ':' + c.score.toFixed(2)).sort();
    if (chosen) { b.lastChoice = chosen.name; chosen.run(); }
    if (!ACT.keepsCoop(b.anim) && b.anim !== 'gocoop' && b.anim !== 'gomom-sleep') b.inCoop = false;
  }
  // setTimeout 안전판 — 그 사이 닭이 떠났으면 실행하지 않는다
  function later(b, ms, fn) { const id = b.d.id; setTimeout(() => { if (birds.some((q) => q.d.id === id)) fn(); }, ms); }

  // 모래 목욕: 5단계를 12초에 (실제 평균 27분). 옆의 닭에게 전염된다.
  const DUST_SEC = 12;
  function startDustBath(b) {
    note('firstDust', b, true);
    b.targetX = null; b.inCoop = false; setVisible(b, true);
    if (propVisible('dustpit')) { const dp = home().dustpit; b.x = clamp(b.x, dp.x - 0.95, dp.x + 0.95); b.z = clampZ(clamp(b.z, dp.z - 0.30, dp.z + 0.30)); }
    b.dustPhase = 0; b.dustT = 0;
    setAnim(b, 'dustbath', DUST_SEC + 1);
    b.d.lastDust = today(); markDirty();
    if (!state.told.dust && !b.visitor) {
      const line = '저것 보세요, 모래 목욕을 하고 있어요!\n닭은 물 대신 모래에 몸을 비벼서 깃털 속 먼지를 털어 내요.\n이틀에 한 번쯤 하니 가끔 모래밭을 살펴봐요.';
      setTimeout(() => {
        if (currentZone !== 'coop' || state.told.dust) return;
        state.told.dust = now(); markDirty();
        if ($('#granny').classList.contains('hidden') && !talking && stepIdx < 0) grannySay(line, [{ label: '네!', primary: true, fn: grannyHide }], 'smile');
        else toast('🛁 닭은 물 대신 모래로 목욕해요 — 이틀에 한 번쯤', false, 7000);
      }, 1800);
    }
    // 전염: 반경 안의 닭들에게 목욕 욕구를 퍼뜨린다 (참여자가 많을수록 각자는 짧아진다)
    let joined = 0;
    for (const o of birds) {
      if (o === b || !eligible(o) || !near(o, b, 5)) continue;
      o.dustUrge = (o.dustUrge || 0) + 1.2; joined++;
      setTimeout(() => { if (o.dustUrge) o.dustUrge = Math.max(0, o.dustUrge - 1.2); }, 30000);
    }
    b.dustCrowd = joined;
  }
  // 조심스러운 접근: 조금 다가가 → 멈춰 목을 빼고 본다 → 또 조금. 겁쟁이는 더 자주 멈춘다.
  function peek(b) {
    const T = trait(b);
    const step = rand(1.6, 3.2) / Math.max(0.6, T.flee);
    const dir = Math.sign(lure.x - b.x) || 1;
    b.peekLeft = (b.peekLeft || 0) > 0 ? b.peekLeft - 1 : Math.round(rand(2, 4));
    b.curious = true;
    goTo(b, b.x + dir * Math.max(0.6, Math.min(step, Math.abs(lure.x - b.x) - 0.8)), 'gopeek', lure.z);
  }
  function frolic(b) {
    b.targetX = null; b.inCoop = false; setVisible(b, true);
    b.frolicT = rand(1.2, 2.6); b.dir = Math.random() < 0.5 ? 1 : -1;
    setAnim(b, 'chase', 30); b.fleeing = true; b.frolicking = true;
    b.d.boredom = clamp(b.d.boredom - 35, 0, 100);
    showIcon(b, '💨', 900);
  }

  // 감정 폭발 (세기 3): 신남 = 뛰어다니며 파닥, 엉엉 = 주저앉아 빙글빙글 울기
  function burst(b, kind) {
    b.targetX = null; b.inCoop = false; setVisible(b, true);
    setAnim(b, kind, kind === 'ecstatic' ? rand(4, 6) : rand(4, 7));
    b.burstT = 0; b.spin = 0;
    if (kind === 'ecstatic') showIcon(b, pick(['🎉', '✨', '💖']), 1500); else showIcon(b, '😭', 1500);
  }
  const world3dRoof = () => window.TP_WORLD.COOP_ROOF_Y;
  const perchY = () => window.TP_WORLD.PERCH_Y;
  // 그 닭에게 '바닥'이 어디인가. 지붕 위면 지붕, 횟대 위면 횟대.
  const floorY = (b) => (b.onRoof ? world3dRoof() : b.onPerch ? perchY() : 0);
  const grounded = (b) => b.vy === 0 && b.y <= floorY(b) + 0.02;
  // 지붕이든 횟대든 '높은 데'에서 내려오게 한다. 부르는 쪽이 둘을 따로 챙기지 않게.
  const isHigh = (b) => !!(b.onRoof || b.onPerch);
  function leaveHigh(b) { if (b.onRoof) leaveRoof(b); else if (b.onPerch) leavePerch(b); }
  // 포물선 도약: 나는 동안 x·z를 함께 옮겨서 닭장을 통과하지 않는다
  function leapTo(...a) {
    const [b, x1, z1, vy, dur] = a; b.leap = { x0: b.x, z0: b.z, x1, z1, t: 0, dur }; b.vy = vy; }
  // 홰(지붕) 자리는 서열이 정한다. 1위가 용마루 한가운데, 아래로 갈수록 양쪽 끝.
  function roostSlot(b) {
    const onRoof = birds.filter((q) => q.onRoof || q.anim === 'goroof');
    const order = onRoof.concat(onRoof.includes(b) ? [] : [b]).sort((x, y) => rank(y) - rank(x));
    const i = Math.max(0, order.indexOf(b));
    // 0 → 가운데, 1 → 오른쪽, 2 → 왼쪽, ...
    const side = i === 0 ? 0 : (i % 2 === 1 ? 1 : -1) * Math.ceil(i / 2);
    return side * 1.15;
  }
  function jumpToRoof(b) {
    const c = home().coop, h = world3dRoof(), vy = Math.sqrt(2 * GRAV * h) + 1.2;
    const dur = (vy + Math.sqrt(Math.max(0, vy * vy - 2 * GRAV * h))) / GRAV;
    b.roostOffset = roostSlot(b);
    b.onRoof = true;
    leapTo(b, clamp(c.x + b.roostOffset, world.xMin + XMARGIN, world.xMax - XMARGIN), c.z, vy, dur);
    setAnim(b, 'jump', 2.2); showIcon(b, '⬆️', 900);
  }
  // 횟대 자리 — 서열이 높을수록 가운데. 지붕과 같은 규칙이다.
  function perchSlot(b) {
    const on = birds.filter((q) => q.onPerch || q.anim === 'goperch');
    const order = on.concat(on.includes(b) ? [] : [b]).sort((x, y) => rank(y) - rank(x));
    const i = Math.max(0, order.indexOf(b));
    const side = i === 0 ? 0 : (i % 2 === 1 ? 1 : -1) * Math.ceil(i / 2);
    return side * 1.0;
  }
  function jumpToPerch(b) {
    const p = home().perch, h = perchY(), vy = Math.sqrt(2 * GRAV * h) + 1.0;
    const dur = (vy + Math.sqrt(Math.max(0, vy * vy - 2 * GRAV * h))) / GRAV;
    b.perchOffset = perchSlot(b);
    b.onPerch = true;
    leapTo(b, clamp(p.x + b.perchOffset, world.xMin + XMARGIN, world.xMax - XMARGIN), p.z, vy, dur);
    setAnim(b, 'jump', 1.8); showIcon(b, '⬆️', 800);
  }
  function leavePerch(b) {
    const p = home().perch, h = perchY(), vy = 1.6;
    const dur = (vy + Math.sqrt(vy * vy + 2 * GRAV * h)) / GRAV;
    b.onPerch = false; b.y = Math.max(b.y, h);
    const side = b.x > p.x ? 1 : -1;
    leapTo(b, clamp(p.x + side * rand(1.2, 1.9), world.xMin + XMARGIN, world.xMax - XMARGIN), clampZ(p.z + rand(1.4, 2.0)), vy, dur);
    setAnim(b, 'fall', 99); showIcon(b, '⬇️', 600);
  }
  function leaveRoof(b) {
    const c = home().coop, h = world3dRoof(), vy = 2.2;
    const dur = (vy + Math.sqrt(vy * vy + 2 * GRAV * h)) / GRAV;
    b.onRoof = false; b.y = Math.max(b.y, h);
    const side = b.x > c.x ? 1 : -1;
    leapTo(b, clamp(c.x + side * rand(1.6, 2.4), world.xMin + XMARGIN, world.xMax - XMARGIN), clampZ(c.z + rand(2.4, 3.0)), vy, dur);
    setAnim(b, 'fall', 99); showIcon(b, '⬇️', 700);
  }
  // ── 경보 ──
  // 공중(aerial): 납작 웅크리고 하늘을 본다 / 지상(ground): 목을 빼고 꼿꼿이 경계한다
  // 한 마리가 놀라면 정서가 전염되어 무리 전체가 흩어진다.
  let lastAlarm = 0, fastFrames = 0;
  function soundAlarm(kind, srcX, srcZ, radius) {
    if (now() - lastAlarm < 9000) return 0;        // 자주 놀라면 피곤하다
    lastAlarm = now();
    let n = 0;
    for (const b of birds) {
      if (!eligible(b) || Math.hypot(b.x - srcX, b.z - (srcZ === undefined ? b.z : srcZ)) > (radius || 10)) continue;
      const T = trait(b);
      if (Math.random() > 0.85 - T.bold * 0.3) continue;          // 대담한 성격은 안 놀란다
      b.d.stress = clamp(b.d.stress + (kind === 'aerial' ? 34 : 22) * T.flee, 0, 100);
      b.inCoop = false; setVisible(b, true); b.targetX = null; b.dustPhase = 0;
      if (isHigh(b)) { leaveHigh(b); continue; }
      setAnim(b, kind === 'aerial' ? 'crouch' : 'alert', rand(1.0, 1.8));   // 짧게 놀라고 곧 흩어진다
      if (n === 0) showIcon(b, '❗', 1800);
      n++;
    }
    if (n) {
      // 경계가 풀리면 흩어졌다가 다시 모인다
      for (const b of birds) if (b.anim === 'crouch' || b.anim === 'alert') {
        later(b, 1100 + Math.random() * 900, () => {
          if (b.anim !== 'crouch' && b.anim !== 'alert') return;
          const T = trait(b);
          goTo(b, b.x + (Math.sign(b.x - srcX) || 1) * rand(3, 6) * T.flee, 'walk');
          b.fleeing = true;
        });
      }
    }
    return n;
  }
  // 커서가 멀리서 계속 얼쩡거리면 호기심이 쌓인다 (겁은 나지만 보고 싶은 상태)
  let lure = { x: 0, z: 0, active: 0, at: 0 };
  function trackLure(x, y, speed) {
    if (resting()) return;
    if (speed > 2200) { lure.active = Math.max(0, lure.active - 0.03); return; }   // 휙 지나가면 유인이 아니라 위협
    if (speed < 90 && cursorStill < 0.5) { lure.active = Math.max(0, lure.active - 0.012); return; }
    const gp = world.screenToGround(x, y); if (!gp) return;
    lure.x = gp.x; lure.z = gp.z; lure.at = now();
    lure.active = Math.min(1, lure.active + 0.06);
  }
  // 눈앞에 커서가 오면 쫀다. 닭은 눈에 띄는 건 일단 쪼아 본다.
  let peckScan = 0;
  // 커서를 '그 자리에서' 쪼게 하려면, 닭이 커서의 바닥 그림자에 서면 안 된다.
  // 그 자리에 서는 순간 커서는 정확히 닭의 발밑이 되어, 고개를 들 이유가 없어진다.
  // 카메라 쪽으로 조금 앞에 세워야 커서가 머리 높이로 올라온다.
  // (화면의 커서는 광선 하나다. 그 광선 위에서 높이가 머리만큼 되는 지점을 찾는다)
  // 커서를 '닭의 머리보다 조금 위'에 두어야 고개를 치켜든다.
  // 키의 0.6 배로 낮췄더니 머리보다 아래가 되어 오히려 내려다보며 땅을 쪼았다(부리 1.91).
  // 0.7~0.86 구간에서는 부리가 키의 79% 까지 올라가고 화면의 커서와도 20px 안에 든다.
  // 화면의 커서는 언제나 땅의 한 점을 가리킨다. 그러니 '커서를 쫀다'는 것은
  // 그 땅점을 쫀다는 뜻이다. 문제는 닭이 그 점 '위에' 올라서는 것이었다 —
  // 그러면 제 몸으로 자리를 가린 채 발밑을 내리찍게 된다.
  // 한 걸음 물러서서 앞으로 목을 뻗게 하면, 부리가 커서 쪽으로 나아가는 게 보인다.
  const PECK_BACK = 0.72;
  function cursorStand() {
    if (!cursorSpot || mouse.x < 0) return null;
    return { x: cursorSpot.x, z: clampZ(cursorSpot.z + PECK_BACK) };
  }

  const CURSOR_BORED = 9;      // 초. 이만큼 가만히 있으면 닭들이 흥미를 잃는다
  function tickCursorPeck(dt) {
    peckScan -= dt; if (peckScan > 0) return; peckScan = 0.4;
    if (!cursorSpot) return;
    if (resting()) return;                 // 아무도 없다 — 남아 있는 커서 자리를 궁금해하지 않고 자러 간다
    // 커서가 멈춰 있어야 관심을 보인다. 다만 너무 오래 그대로면 질린다 —
    // 움직이지 않는 것에 닭이 계속 매달려 있으면 그것대로 이상하다.
    const still = cursorStill > 0.7 && cursorStill < CURSOR_BORED;

    for (const b of birds) {
      if (!eligible(b) || b.d.hurt) continue;
      if (b.hovering || b.tucked) continue;        // 품는 중에는 커서에 반응하지 않는다
      if (b.peckedFor === mouse.movedAt) continue; // 이 자리에서는 이미 쪼았다 — 커서가 움직여야 다시
      // 거리는 '커서를 쪼려면 서야 할 자리'를 기준으로 잰다 (바닥 그림자가 아니라)
      const stand0 = cursorStand() || cursorSpot;
      const dx = stand0.x - b.x, d2 = Math.abs(dx), dz = Math.abs(b.z - stand0.z);

      // 이미 쪼는 중 — 제자리에서 좌우로만 맞추고, 높으면 폴짝 뛰어 잡으려 한다
      if (b.anim === 'peckat') {
        if (!still || d2 > 2.8) { setAnim(b, 'idle', 0.6); continue; }
        if (b.peckedFor === mouse.movedAt && b.animT > 0.5) { setAnim(b, 'idle', rand(0.6, 1.2)); continue; }
        faceDir(b, dx > 0 ? 1 : -1);
        if (d2 > 0.5) b.x = clamp(b.x + Math.sign(dx) * spec(b).speed * 0.45 * dt, world.xMin + XMARGIN, world.xMax - XMARGIN);
        // 앞뒤도 슬금슬금 맞춘다 — 앞뒤가 어긋나면 커서가 옆으로 비껴 보인다
        if (Math.abs(b.z - stand0.z) > 0.4) b.z = clampZ(b.z + Math.sign(stand0.z - b.z) * spec(b).speed * 0.35 * dt);
        // 커서가 머리보다 한참 위면 뛰어서 닿으려 한다
        const head = world.project(b.x, height(b), b.z);
        const high = head && mouse.y < head.y - 26;
        if (high && b.y === 0 && b.vy === 0) {
          const Tp = trait(b);
          // 드센 수탉은 높이 있는 손에 날아오른다. 실제 수탉이 무리를 지키는 행동이다.
          // (이 놀이에서는 다치게 하지 않는다 — 소리치고 날아올라 부리로 툭 건드릴 뿐)
          cursorJumpReaction(b, Tp, head);
        }
        continue;
      }
      // 다가가는 중이면 그대로 둔다
      if (b.anim === 'gopeckat') { if (!still) { b.targetX = null; decide(b); } continue; }
      if (!still) continue;

      const T = trait(b);
      // ① 눈앞이면 바로 쫀다. 배고프면 쪼는 데서 그치지 않고 보챈다.
      const hungry0 = Math.max(0, (40 - b.d.hunger) / 40);
      if (d2 < 1.6 && dz < 3.6) {
        if (!ACT.canInterrupt(b.anim, 'peckat') || b.d.stress > 60) continue;
        if (Math.random() > (0.8 + hungry0 * 0.6) * T.curiosity) continue;
        b.targetX = null; b.inCoop = false; setVisible(b, true);
        faceDir(b, dx > 0 ? 1 : -1);
        // 배고프면 졸라댄다 — 폴짝 뛰고, 날개를 퍼덕이고, 참다 못해 발을 구른다.
        // 실제로 배고픈 닭은 사람 발치까지 와서 보챈다. 성질부리는 게 아니라 조르는 것이다.
        if (hungry0 > 0.35 && Math.random() < 0.5 + hungry0 * 0.4) { doHungryBeg(b, hungry0); continue; }
        // 한 번만 쫀다. 커서가 다시 움직이기 전에는 또 쪼지 않는다.
        // (예전에는 2.5~5초 동안 계속 쪼아 대서, 가만히 둬도 끝없이 쪼았다)
        b.peckedFor = mouse.movedAt;
        setAnim(b, 'peckat', rand(0.7, 1.1));
        handPecked(b);
        b.d.boredom = clamp(b.d.boredom - 12, 0, 100);
        continue;
      }
      // ② 멀리 있어도, 커서가 오래 멈춰 있으면 궁금해서 보러 온다
      // 배고프면 훨씬 멀리서도 달려온다. 사람 손을 먹이 주는 손으로 알기 때문이다.
      const hungry = Math.max(0, (40 - b.d.hunger) / 40);          // 0~1
      const reach = (3.5 + cursorStill * 1.8) * (1 + hungry * 1.6);
      if (d2 < reach && d2 >= 1.6 && ACT.canInterrupt(b.anim, 'gopeckat') && b.d.stress < 55) {
        if (Math.random() > (0.45 + hungry * 0.5) * T.curiosity * T.approach) continue;
        b.curious = true;
        const stand = cursorStand() || cursorSpot;
        // 늘 같은 걸음으로 오면 심심하다. 성격과 그날 기분에 따라 두 가지로 온다.
        //  · 조심조심 — 조금 가다 멈춰 고개를 갸웃하고, 또 조금 (겁 많은 닭·낯선 사이)
        //  · 냅다 달려오기 — 한달음에 와서 쫀다 (대담한 닭·친한 사이·배고플 때)
        const boldNow = T.bold * (0.6 + b.d.aff / 130) * (1 + hungry * 1.4) / Math.max(0.5, T.flee);
        if (Math.random() < boldNow * 0.45) {
          b.dashTo = { x: stand.x - Math.sign(dx) * 0.7, z: stand.z };
          goTo(b, b.dashTo.x, 'gopeckat', b.dashTo.z);
          b.dashing = true;                                   // 달리는 걸음 (draw 에서 속도를 올린다)
          if (Math.random() < 0.4) showIcon(b, '❗', 1200);
        } else {
          b.dashing = false;
          lure.x = stand.x; lure.z = stand.z; lure.at = now();
          b.peekLeft = Math.round(rand(2, 4));
          peek(b);                                            // 조심스러운 접근 (멈췄다 보고 또 간다)
          if (Math.random() < 0.35) showIcon(b, '👀', 1600);
        }
      }
    }
  }
  // 커서가 닭 근처에서 갑자기 빠르게 움직이면 놀란다
  function checkCursorScare(x, y, vx, vy) {
    if (!visible) return;
    const speed = Math.hypot(vx, vy);
    fastFrames = speed > 2200 ? fastFrames + 1 : 0;
    if (fastFrames < 2) return;
    fastFrames = 0;                                     // px/초
    const gp = world.screenToGround(x, y); if (!gp) return;
    if (!birds.some((b) => eligible(b) && Math.hypot(b.x - gp.x, b.z - gp.z) < 5)) return;
    soundAlarm(vy > Math.abs(vx) * 0.6 ? 'aerial' : 'ground', gp.x, gp.z, 6);
  }

  // 수탉 울음 → 근처 새끼들이 놀란다
  function startleKids(r) {
    for (const k of birds) {
      if (!isYoungling(k) || !eligible(k) || gap2(k, r) > 8) continue;
      const T = trait(k); if (T.bold >= 1.5 || Math.random() < (T.bold - 0.4) * 0.4) continue;
      k.d.stress = clamp(k.d.stress + 25, 0, 100); k.inCoop = false; setVisible(k, true);
      setAnim(k, 'startle', 0.7); if (grounded(k)) k.vy = 3; showIcon(k, '❗', 900);
      later(k, 700, () => { if (k.anim === 'startle' || k.anim === 'idle') { goTo(k, k.x + (Math.sign(k.x - r.x) || 1) * rand(2, 4) * T.flee, 'walk'); k.fleeing = true; } });
    }
  }
  function triggerEchoCrows(lower) {
    lower.forEach((r, i) => later(r, (i + 1) * 1500, () => {
      if (eligible(r) && ACT.canInterrupt(r.anim, 'crow')) { setAnim(r, 'crow', 2.2); crowSound(); showIcon(r, '🎵', 1800); }
    }));
  }
  function promptRenamePig(id) {
    const q = pigSys.summary().list.find((x) => x.id === id); if (!q) return;
    askText('돼지의 새 이름을 정해 주세요', q.name, { hint: '🔒 실명·학교·전화번호 대신 귀여운 동물 별명만 적어요 (최대 12자)', maxLength: 12 }).then((nm) => {
      if (nm && nm.trim() && pigSys.rename(q.id, nm.trim().slice(0, 12))) renderCoop();
    });
  }
  function cursorJumpReaction(b, Tp, head) {
    const fierce = b.d.stage === 'rooster' && Tp.bold * Tp.stubborn >= 1.7 && b.d.aff < 75;
    if (fierce && Math.random() < 0.5) {
      b.vy = rand(7.0, 9.0); b.flyStrike = now(); showIcon(b, '💢', 1400); crowSound();
      if (Math.random() < 0.5) toast(`🐓 ${b.d.name}(이)가 날아올라요 — 무리를 지키는 거예요`, false, 4000);
    } else if (Math.random() < 0.55) {
      b.vy = rand(3.4, 5.2) * (mouse.y < head.y - 90 ? 1.25 : 1);
      if (Math.random() < 0.35) showIcon(b, '✨', 700);
    }
  }
  function doHungryBeg(b, hungry0) {
    const how = Math.random();
    if (how < 0.45) { setAnim(b, 'beg', rand(0.8, 1.4)); if (b.y === 0) b.vy = 3.2 + hungry0 * 1.6; }
    else if (how < 0.75) setAnim(b, 'flap', rand(0.7, 1.1));
    else setAnim(b, 'stomp', rand(1.0, 1.8));
    if (now() > b.iconUntil) showIcon(b, hungry0 > 0.7 ? '😤' : '🌾', 1500);
    b.d.boredom = clamp(b.d.boredom - 8, 0, 100);
  }
  function handleFallHurt(b) {
    b.d.health = clamp(b.d.health - (isYoungling(b) ? 25 : 12), 0, 100);
    b.d.stress = clamp(b.d.stress + 25, 0, 100);
    showIcon(b, '🤕', 4000); peepSound();
    toast(`🤕 ${b.d.name}(이)가 떨어지며 다쳤어요. 하루 쉬면 나아요`, true, 8000);
    setAnim(b, 'sad', rand(3, 5));
    const mom = momOf(b);
    if (mom && eligible(mom)) { mom.careKid = b.d.id; goTo(mom, b.x + (mom.x < b.x ? -1 : 1) * 1.0, 'gokid'); showIcon(mom, '😰', 3000); }
    markDirty(); renderCoop();
  }
  function handleSoftLand(b, hard) {
    if (isYoungling(b)) showIcon(b, '😵', 1600);
    else if (hard > 6.5) { setAnim(b, 'flap', rand(0.9, 1.4)); world.puff(b.x, b.z, 9, 0.5); }
    if (b.anim !== 'flap') setAnim(b, isHigh(b) ? 'roost' : 'idle', rand(0.8, 1.6));
  }
  function applyDecoMove(b, aim, moved) {
    if (b.targetX !== null && b.targetX !== undefined) {
      b.targetX = clamp(moved.x, world.xMin + XMARGIN, world.xMax - XMARGIN);
      if (b.targetZ !== null && b.targetZ !== undefined) b.targetZ = clampZ(moved.z);
    } else if (b.callTarget && aim === b.callTarget) {
      b.callTarget.x = moved.x; b.callTarget.z = clampZ(moved.z);
    }
  }
  function contestWorm(car, b) {
    if (Math.random() < 0.45) stealWorm(car, b);
    else { setAnim(b, 'beg', rand(0.4, 0.8)); if (b.y === 0) b.vy = 3.2; }
  }
  function finishCallTarget(b) {
    const wasPlay = !!b.callTarget.follow; b.callTarget = null; jump(b, 240);
    if (!wasPlay) { showIcon(b, '❤️', 1500); return; }
    b.d.boredom = clamp(b.d.boredom - 40, 0, 100);
    const o = birds.find((q) => q.playFlee === b.d.id);
    if (o) { o.playFlee = null; o.d.boredom = clamp(o.d.boredom - 40, 0, 100); showIcon(o, '😆', 1200); }
    showIcon(b, '😆', 1200);
  }
  function careForKid(b) {
    const k = birds.find((q) => q.d.id === b.careKid); setAnim(b, 'nuzzle', 2.2);
    if (k) {
      showIcon(k, '❤️', 1500);
      k.d.stress = clamp(k.d.stress - 30, 0, 100); k.d.social = clamp(k.d.social - 30, 0, 100);
      if (k.anim === 'idle' || k.anim === 'walk') setAnim(k, 'pet', 2);
    }
    b.d.social = clamp(b.d.social - 20, 0, 100);
  }
  function sleepByMom(b) {
    setAnim(b, 'sleep', rand(15, 35));
    const m = momOf(b);
    if (m && eligible(m) && (m.anim === 'idle' || m.anim === 'walk' || m.anim === 'preen')) { m.targetX = null; setAnim(m, 'brood', rand(15, 35)); }
  }
  function update(b, dt) {
    const s = spec(b);
    if (b.d.stage !== 'egg') {
      b.d.hunger = clamp(b.d.hunger - dt * (100 / (8 * 3600)), 0, 100);
      b.d.thirst = clamp(b.d.thirst - dt * wx.thirst * (100 / (6 * 3600)), 0, 100);   // 무더위엔 물이 빨리 준다
      b.d.happy = clamp(b.d.happy - dt * (100 / (12 * 3600)), 10, 100);
      if (b.d.hunger < 30 || b.d.thirst < 30) b.d.aff = clamp(b.d.aff - dt * (3 / 3600), 0, 100);
      const T = trait(b), sleeping = b.anim === 'sleep';
      b.d.energy = clamp(b.d.energy + (sleeping ? dt * 0.12 : -dt * (100 / (14 * 3600)) * T.energy * (b.anim === 'chase' || b.fleeing || b.anim === 'ecstatic' ? 2.5 : 1)), 0, 100);
      const playing = ACT.isPlaying(b.anim);
      b.d.boredom = clamp(b.d.boredom + (playing ? -dt * 4 : sleeping ? 0 : dt * (100 / (3 * 3600)) * T.playful), 0, 100);
      const friendNear = birds.some((o) => o !== b && o.d.stage !== 'egg' && !o.inCoop && near(o, b, 2.2));
      const fcx = flockCenter(b);
      const alone = fcx && gap2(b, fcx) > 7;
      b.d.social = clamp(b.d.social + (friendNear ? -dt * 1.5 : dt * (100 / (4 * 3600)) * T.sociable * (alone ? 2.5 : 1)), 0, 100);
      b.d.clean = clamp((b.d.clean ?? 85) - dt * (C.CLEAN.decayPerHour / 3600), 0, 100);
      if (b.visitor) { b.d.hunger = Math.max(b.d.hunger, 70); b.d.thirst = Math.max(b.d.thirst, 70); b.d.sick = null; b.d.health = 100; b.d.clean = 90; }   // 손님은 돌봄 부담이 없다
      else if (HYG.maybePoop(b, dt)) { markDirty(); if (Math.random() < 0.4) showIcon(b, '💩', 1200); }
      // 온도와 질병
      const cf = comfortOf(b);
      b.comfort = cf;
      if (cf.state === 'cold') b.d.stress = clamp(b.d.stress + dt * (6 / 3600), 0, 100);
      const risk = HLT.riskTick(b, { comfort: cf, ammonia: state.ammonia || 0, bedding: state.bedding ?? 100 }, dt);
      if (risk && HLT.fallSick(b.d, risk)) {
        const inf = HLT.info(risk);
        showIcon(b, inf.icon, 5000);
        toast(`${inf.icon} ${b.d.name}(이)가 ${inf.name}에 걸렸어요 — ${inf.why}\n${inf.cure}`, true, 14000);
        markDirty(); renderCoop();
      }
      HLT.sickTick(b.d, dt);
      const momNear = momOf(b) && near(momOf(b), b, 2.5);
      b.d.stress = clamp(b.d.stress - dt * (50 / 900) * (momNear ? 3 : 1), 0, 100);
      if (b.d.hunger < 30 && now() > b.iconUntil) showIcon(b, '🌾', 1500);
      else if (b.d.thirst < 30 && now() > b.iconUntil) showIcon(b, '💧', 1500);
    }
    if (b.anim === 'hatch') {
      const prev = b.hatching || 0;
      b.hatching = Math.min(1, prev + dt / HATCH_SEC);
      if (prev < 0.2 && b.hatching >= 0.2) { pipSound(); toast('🐣 부리로 껍질을 톡톡 쪼기 시작했어요', false, 5000); }
      else if (prev < 0.3 && b.hatching >= 0.3) { pipSound(); toast('🐣 껍질을 빙 둘러 깨는 중이에요', false, 5000); }
      else if (prev < 0.72 && b.hatching >= 0.72) pipSound();
      if (b.hatching >= 1) finishHatch(b);
      return;
    }
    if (b.carrying) return;
    // 놀란 어미는 새끼 밑을 따라다니며 올려다본다
    if (b.panicKid) {
      const kid = birds.find((q) => q.d.id === b.panicKid);
      if (!kid || !kid.carrying) { b.panicKid = null; if (kid) momRelief(kid); }
      else {
        const dx = kid.x - b.x;
        if (Math.abs(dx) > 0.6) { faceDir(b, dx > 0 ? 1 : -1); b.x = clamp(b.x + b.dir * s.speed * 2.2 * dt, world.xMin + XMARGIN, world.xMax - XMARGIN); if (b.anim !== 'panic') setAnim(b, 'panic', 30); }
        else if (b.anim !== 'flap') setAnim(b, 'flap', 1.2);
        b.look.set(kid.x, kid.y + height(kid) * 0.6, kid.z);
        if (now() > (b.panicIconAt || 0)) { b.panicIconAt = now() + 2200; showIcon(b, pick(['😰', '❗', '🆘']), 1600); }
        return;
      }
    }
    // 품는 중: 알을 몸 아래에 두고, 가끔 부리로 알을 돌린다
    if (b.d.brooding) {
      const egg = birds.find((q) => q.d.id === b.d.brooding);
      if (!egg) b.d.brooding = null;
      else if (b.anim === 'brood') {
        egg.x = b.x; egg.z = b.z + 0.12; egg.y = 0;
        if (now() > (b.turnAt || 0)) {
          b.turnAt = now() + rand(9000, 16000);
          egg.f = 1; egg.wobbleUntil = performance.now() / 1000 + 0.8;
          showIcon(b, '🥚', 2200);
        }
      }
    }
    // 모래 목욕 진행 — 5단계, 먼지는 3단계(날개 떨기)와 5단계(털기)에 터진다
    if (b.anim === 'dustbath') {
      const dur = DUST_SEC * (b.dustCrowd > 1 ? 0.65 : 1);     // 붐비면 짧게 끝난다
      b.dustT = (b.dustT || 0) + dt;
      const prev = b.dustPhase || 0;
      b.dustPhase = Math.min(1, b.dustT / dur);
      const SAND = 0xE3CFA0;
      if (prev < 0.22 && b.dustPhase >= 0.22) world.puff(b.x, b.z, 6, 0.5, SAND);
      if (prev < 0.42 && b.dustPhase >= 0.42) world.puff(b.x, b.z, 14, 0.8, SAND);
      if (prev < 0.52 && b.dustPhase >= 0.52) world.puff(b.x, b.z, 14, 0.9, SAND);
      if (prev < 0.62 && b.dustPhase >= 0.62) world.puff(b.x, b.z, 12, 1.0, SAND);
      if (prev < 0.75 && b.dustPhase >= 0.75) world.puff(b.x, b.z, 8, 0.8, SAND);
      if (prev < 0.93 && b.dustPhase >= 0.93) world.puff(b.x, b.z, 22, 1.3, SAND);
      if (b.dustPhase >= 1) {
        b.d.boredom = clamp(b.d.boredom - 45, 0, 100);
        b.d.happy = clamp(b.d.happy + 8, 0, 100);
        b.d.clean = clamp((b.d.clean ?? 85) + C.CLEAN.dustBathGain, 0, 100);
        b.dustUrge = 0; markDirty(); renderCoop();
        world.sparkle(b.x, b.z, height(b));
        showIcon(b, '✨', 2600);
        toast(`🛁 ${b.d.name}(이)가 모래 목욕을 마쳤어요 — 깃털이 반짝반짝`, false, 4000);
        setAnim(b, 'preen', rand(3, 5));                        // 목욕 뒤엔 깃털을 다듬는다
      }
      return;
    }
    // 까불며 뛰기 — 폭발적 질주 + 급격한 방향 전환
    if (b.frolicking) {
      b.frolicT -= dt;
      if (Math.random() < dt * 1.6) faceDir(b, -b.dir);
      b.x = clamp(b.x + b.dir * s.speed * 2.8 * dt, world.xMin + XMARGIN, world.xMax - XMARGIN);
      if (b.y === 0 && b.vy === 0 && Math.random() < dt * 1.8) b.vy = rand(3, 5);
      if (b.frolicT <= 0) { b.frolicking = false; b.fleeing = false; decide(b); }
      return;
    }
    // 벌레를 물고 달아나는 중
    if (worm && worm.carrier === b.d.id) {
      b.wormRun -= dt;
      const chasers = birds.filter((o) => o !== b && (o.anim === 'chase' || o.anim === 'beg'));
      let near0 = null, nd = Infinity;
      for (const o of chasers) { const d2 = gap2(o, b); if (d2 < nd) { nd = d2; near0 = o; } }
      // 도망 방향: 쫓는 놈이 확실히 가까이 붙었을 때만 튼다. 끝에 몰리면 돌파한다.
      const atEdge = b.x < world.xMin + XMARGIN + 1.2 || b.x > world.xMax - XMARGIN - 1.2;
      if (near0 && nd < 2.2) {
        const away = Math.sign(b.x - near0.x) || 1;
        if (atEdge && Math.sign(b.x) === away) faceDir(b, -away);   // 벽을 등졌으면 뚫고 나간다
        else faceDir(b, away);
      }
      b.x = clamp(b.x + b.dir * s.speed * 2.5 * dt, world.xMin + XMARGIN, world.xMax - XMARGIN);
      worm.x = b.x + b.dir * 0.45; worm.z = b.z + 0.1; worm.y = height(b) * 0.5;
      if (near0 && nd < 0.75 && Math.random() < dt * 0.9) { stealWorm(b, near0); return; }
      const cornered = b.x <= world.xMin + XMARGIN + 0.05 || b.x >= world.xMax - XMARGIN - 0.05;
      if (b.wormRun <= 0 || (cornered && nd < 0.9)) { b.fleeing = false; eatWorm(b); }
      return;
    }
    // 감정 폭발 진행 (신남: 뛰어다니며 파닥 / 엉엉: 주저앉아 빙글빙글)
    if (b.anim === 'ecstatic') {
      b.burstT = (b.burstT || 0) + dt; faceDir(b, Math.sin(b.burstT * 2.2) > 0 ? 1 : -1);
      b.x = clamp(b.x + b.dir * s.speed * 2.6 * dt, world.xMin + XMARGIN, world.xMax - XMARGIN);
      if (b.y === 0 && b.vy === 0 && Math.random() < dt * 2.5) b.vy = rand(4, 6.5);
      b.spin = (b.spin || 0) + dt * 5; b.b3.holder.rotation.y = Math.sin(b.spin) * 0.6;
    } else if (b.anim === 'wail') {
      b.spin = (b.spin || 0) + dt * 1.6; b.b3.holder.rotation.y = b.spin;
    } else if (b.b3.holder.rotation.y !== 0) { b.b3.holder.rotation.y *= Math.max(0, 1 - dt * 6); if (Math.abs(b.b3.holder.rotation.y) < 0.01) b.b3.holder.rotation.y = 0; }
    if (b.leap) {
      b.leap.t += dt;
      const k = Math.min(1, b.leap.t / b.leap.dur);
      b.x = b.leap.x0 + (b.leap.x1 - b.leap.x0) * k;
      b.z = b.leap.z0 + (b.leap.z1 - b.leap.z0) * k;
      if (Math.abs(b.leap.x1 - b.leap.x0) > 0.2) b.dir = b.leap.x1 > b.leap.x0 ? 1 : -1;
      if (k >= 1) b.leap = null;
    }
    // 중력 (지붕이나 횟대 위면 그것이 바닥)
    const gY = floorY(b);
    if (b.y > gY || b.vy > 0) {
      const fluttering = b.anim === 'fall';
      b.vyPrev = b.vy;
      b.vy -= GRAV * (fluttering ? 0.9 : 1) * dt;           // 닭은 날지 못한다 — 퍼덕여도 10%만 느려진다
      if (fluttering && b.vy < -9) b.vy = -9;
      b.y += b.vy * dt;
      if (b.y <= gY && b.vy <= 0) {
        b.y = gY; b.vy = 0; b.b3.model.land();
        if (b.anim === 'fall') {
          const hard = -b.vyPrev || 0;
          world.puff(b.x, b.z, 7, 0.45);                     // 착지 먼지
          b.d.stress = clamp(b.d.stress + (isYoungling(b) ? 18 : 6), 0, 100);
          // 높은 데서 떨어지면 다친다. 어린 것일수록 쉽게 다친다.
          // 어른 닭은 날개가 있다. 높은 데서 떨어져도 퍼덕여 내려앉지 다치지 않는다.
          // (병아리·어린닭은 날갯죽지가 여물지 않아 다친다 — 그게 이 놀이에서 조심해야 할 이유다)
          const hurtLine = isYoungling(b) ? 6.5 : 8.5;
          if (hard > hurtLine && !isHigh(b) && !isAdult(b)) {
            b.d.hurt = { since: today(), heals: 1 };
            handleFallHurt(b);
          } else {
            handleSoftLand(b, hard);
          }
        } else if (b.anim === 'jump') setAnim(b, isHigh(b) ? 'roost' : 'idle', rand(0.6, 1.5));
      }
    }
    if (b.anim === 'fall') return;
    // 겹침 방지: 가까운 닭끼리 서로 살짝 밀어낸다 (알·품는 닭 제외)
    // 겹침: 느긋하게 있을 때만 서로 밀어낸다. 달리거나 도망칠 때는 그냥 스쳐 지나간다.
    const FAST = b.anim === 'chase' || b.frolicking || b.fleeing || b.anim === 'panic' || b.anim === 'playhop';
    if (b.d.stage !== 'egg' && !b.d.brooding && !b.inCoop && !isHigh(b) && !b.leap && !FAST && !b.tucked && !b.hovering) {
      for (const o of birds) {
        if (o === b || o.d.stage === 'egg' || o.inCoop || o.carrying || isHigh(o) || o.tucked || o.hovering) continue;
        if (o.anim === 'chase' || o.frolicking || o.fleeing || o.anim === 'panic') continue;   // 달려오는 놈은 통과시킨다
        const dx = b.x - o.x, dz = b.z - o.z, minD = 0.55 * (height(b) + height(o)) * 0.55;
        const dist = Math.hypot(dx, dz * 1.6);
        if (dist < minD && dist > 0.001) {
          // 서열이 낮은 쪽이 더 많이 밀린다
          const mine = rank(b), theirs = rank(o);
          const share = mine > theirs ? 0.35 : mine < theirs ? 1.5 : 1;
          const push = (minD - dist) * dt * 2.2 * share;
          b.x += (dx / dist) * push;
          b.z = clampZ(b.z + (dz / dist) * push * 0.6);
        }
      }
      b.x = clamp(b.x, world.xMin + XMARGIN, world.xMax - XMARGIN);
    }
    // 소품을 뚫고 지나가지 않게 한다.
    // 다만 모이통·물통은 붙어서 먹어야 하므로, '쓰는 자리'보다 작은 속만 막는다.
    // 둥지·모래밭·횟대는 닭이 올라타거나 들어가는 물건이라 아예 막지 않는다.
    if (b.d.stage !== 'egg' && !b.d.brooding && !b.inCoop && !isHigh(b) && !b.leap && !b.carrying) {
      const hm2 = home();
      let aim = null;                                            // 가려는 곳 — 막히면 이쪽으로 비껴 돈다
      if (b.targetX !== null && b.targetX !== undefined) aim = { x: b.targetX, z: (b.targetZ !== null && b.targetZ !== undefined) ? b.targetZ : b.z };
      else if (b.anim === 'chase' && b.callTarget) aim = b.callTarget;
      else if (b.anim === 'chase' && worm) aim = { x: worm.x, z: worm.z };
      // 막힌 쪽의 옆으로 한 걸음 — 정면으로 밀리기만 하면 그 자리에 멈춘다
      const slideAround = (ux, uz, n) => {
        if (!aim) return;
        const ax = aim.x - b.x, az = (aim.z - b.z) * 1.35;
        let tx = -uz / n, tz = ux / n;
        if (tx * ax + tz * az < 0) { tx = -tx; tz = -tz; }
        const slide = spec(b).speed * dt * 0.9;
        b.x = clamp(b.x + tx * slide, world.xMin + XMARGIN, world.xMax - XMARGIN);
        b.z = clampZ(b.z + (tz * slide) / 1.35);
        b.blockedAt = now();
      };
      for (const k of PROP_NAMES) {
        const r = PROP_SOLID[k];
        if (!r || !propVisible(k)) continue;
        if (k === 'coop' && (b.anim === 'gocoop' || b.anim === 'goroof')) continue;   // 들어가는 중이면 통과
        const L = hm2[k]; if (!L) continue;
        const dx = b.x - L.x, dz = (b.z - L.z) * 1.35;          // 앞뒤는 납작하게 본다 (내려다보는 화면)
        const dist = Math.hypot(dx, dz);
        const rr = r + height(b) * 0.16;                         // 큰 닭일수록 조금 더 비켜선다
        if (dist < rr && dist > 0.001) {
          const push = (rr - dist) * Math.min(1, dt * 7);
          b.x = clamp(b.x + (dx / dist) * push, world.xMin + XMARGIN, world.xMax - XMARGIN);
          b.z = clampZ(b.z + (dz / dist) * push * 0.7);
          // 모이통·물통은 '쓰러 가는 곳'이라 그곳이 목적지면 비껴 돌지 않는다
          if (aim && Math.hypot(aim.x - L.x, (aim.z - L.z) * 1.35) > rr + 1.2) slideAround(dx, dz, dist);
        }
      }
      // 마당 장식도 뚫고 지나가지 않는다 (아이들이 산 우물·벤치를 닭이 통과하면 이상하다)
      const shapes = decoShapes();
      if (shapes.length) {
        for (const sh of shapes) {
          const rr = sh.r + height(b) * 0.16;
          const g = decoGap(sh, b.x, b.z);
          if (g.d >= rr) continue;
          // 밀어낼 방향. 몸통의 한가운데 선 위에 딱 서 있으면 방향이 없다 —
          // 막대(울타리)면 앞뒤로, 원이면 좌우로 민다. (여기서 거리를 1로 꾸며 넣었다가 거꾸로 끌어당긴 적이 있다)
          let ux = g.dx, uz = g.dz, n = g.d;
          if (n < 0.001) { ux = sh.h > 0 ? 0 : (b.x >= sh.x ? 1 : -1); uz = sh.h > 0 ? (b.z >= sh.z ? 1 : -1) : 0; n = 1; }
          // 기구와 달리 한 번에 가장자리까지 밀어낸다 — 조금씩 밀면 걸어 들어가는 힘과 비겨서 반쯤 박힌 채로 지나간다
          const push = rr - g.d;
          b.x = clamp(b.x + (ux / n) * push, world.xMin + XMARGIN, world.xMax - XMARGIN);
          b.z = clampZ(b.z + (uz / n) * push * 0.7);
          if (!aim) continue;
          // 가려는 곳이 장식 속이면 가장자리로 옮긴다 — 닿을 수 없는 곳을 향해 제자리걸음하지 않게
          const moved = outOfDeco(sh, aim.x, aim.z, rr, ux, uz);
          if (moved) {
            applyDecoMove(b, aim, moved);
            continue;
          }
          // 가려는 곳이 장식 너머면 옆으로 비껴 돈다
          slideAround(ux, uz, n);
        }
      }
      // 장식과 기구 사이 틈처럼 비껴 돌아도 빠져나가지 못하는 곳이 있다.
      // 1.5초 넘게 막혀 제자리면 그쪽으로 가기를 그만두고 다른 일을 고른다 — 진짜 닭도 막히면 돌아선다.
      if (b.blockedAt && now() - b.blockedAt < 400) {
        if (!b.stuck || Math.hypot(b.x - b.stuck.x, b.z - b.stuck.z) > 0.35) b.stuck = { x: b.x, z: b.z, t: now() };
        else if (now() - b.stuck.t > 1500) {
          b.stuck = null; b.blockedAt = 0; b.lastStuckAt = now();
          if (b.anim === 'chase' && b.callTarget) b.callTarget = null;
          b.targetX = null; b.targetZ = null; decide(b);
        }
      } else b.stuck = null;
    }
    // 벌레가 나타나면 하던 일을 멈추고 달려간다
    const tgt = chaseTarget(b);
    if (tgt && eligible(b) && ACT.canInterrupt(b.anim, 'chase') && !(tgt.kind === 'call' && (b.anim === 'sleep' || b.inCoop) && b.d.aff < 60)) {
      b.inCoop = false; setVisible(b, true); b.targetX = null;
      if (isHigh(b)) { leaveHigh(b); return; }
      setAnim(b, 'chase', 30);
    }
    if (b.anim === 'chase') {
      if (!tgt) { decide(b); return; }
      // 선생님 손에 들려 있으면 반원으로 둘러싸 조르고, 바닥에 놓여 있으면 바로 앞까지 간다
      let reach = 0.5;
      if (tgt.kind === 'worm' && worm && !worm.carrier) {
        if (worm.held || worm.y > 0.4) {
          const crowd = birds.filter((q) => q.anim === 'chase' || q.anim === 'beg');
          const i = Math.max(0, crowd.indexOf(b)), n = Math.max(1, crowd.length);
          const ang = Math.PI * (0.15 + 0.7 * (n === 1 ? 0.5 : i / (n - 1)));
          tgt.x = worm.x + Math.cos(ang) * (0.9 + 0.35 * height(b));
          tgt.z = worm.z - 0.3 - Math.sin(ang) * 1.5;
          reach = 0.35;
        } else {
          // 바닥의 벌레도 여럿이면 빙 둘러선다. 한 점에 겹쳐 서면 서로 밀기만 한다.
          const crowd = birds.filter((q) => q.anim === 'chase' || q.anim === 'beg');
          const i = Math.max(0, crowd.indexOf(b)), n = Math.max(1, crowd.length);
          if (n > 1) {
            const ang = (i / n) * Math.PI * 2;
            tgt.x = worm.x + Math.cos(ang) * 0.6;
            tgt.z = worm.z + Math.sin(ang) * 0.4;
          } else { tgt.x = worm.x; tgt.z = worm.z; }
          reach = 0.22 + 0.06 * height(b);
        }
      }
      // 거리는 앞뒤까지 함께 본다. 좌우로만 재면 벌레가 바로 앞이나 뒤에 있을 때
      // 이미 도착한 줄 알고 그 자리에 서 버린다.
      const dx = tgt.x - b.x, dz = (tgt.z === undefined ? b.z : tgt.z) - b.z;
      const dist = Math.hypot(dx, dz);
      if (dist > reach) {
        if (Math.abs(dx) > 0.12) faceDir(b, dx > 0 ? 1 : -1);
        const step = s.speed * 2.4 * (b.d.old ? 0.7 : 1) * dt;
        const k = Math.min(1, step / Math.max(0.0001, dist));
        b.x += dx * k;
        b.z = clampZ(b.z + dz * k); keepOut(b);
      } else if (tgt.kind === 'worm') {
        const car = wormCarrier();
        if (car && car !== b) { contestWorm(car, b); return; }
        if (!worm.held && worm.y <= 0.35 && !worm.carrier) { stabWorm(b); return; }
        setAnim(b, 'beg', rand(0.6, 1.2)); if (Math.random() < 0.35 && grounded(b)) { b.vy = 3.5; }
      } else if (b.callTarget.toy) { b.callTarget = null; jump(b, 320); if (Math.random() < 0.5) showIcon(b, pick(['✨', '😆', '🪶']), 900); setAnim(b, 'idle', 0.4); return;
      } else { finishCallTarget(b); return; }
      b.animT += dt; if (b.animT > b.animDur) { b.callTarget = null; decide(b); }
      return;
    }
    if (b.anim === 'beg') {
      b.animT += dt;
      if (!worm) { decide(b); return; }
      if (Math.hypot(worm.x - b.x, worm.z - b.z) > 2.4) { setAnim(b, 'chase', 30); return; }
      if (!worm.held && worm.y <= 0.05) { eatWorm(b); return; }
      if (b.animT > b.animDur) { setAnim(b, 'beg', rand(0.6, 1.2)); if (Math.random() < 0.4 && b.y === 0) b.vy = 3.2; }
      return;
    }
    if (ACT.isGoal(b.anim) && b.targetX !== null) {
      const speed = s.speed * (b.d.old ? 0.6 : 1) * (b.fleeing ? 2 : 1) * (b.dashing ? 2.1 : 1) * (b.d.hurt ? 0.45 : 1) * (b.d.sick ? 0.55 : 1);
      const tz = (b.targetZ !== null && b.targetZ !== undefined) ? b.targetZ
        : (b.walkZ !== undefined ? b.walkZ : b.z);
      const gx = b.targetX - b.x, gz = tz - b.z;
      let gd = Math.hypot(gx, gz);
      if (gd > 0.08) {
        const k = Math.min(1, speed * dt / gd);
        b.x += gx * k; b.z = clampZ(b.z + gz * k); keepOut(b);
        if (Math.abs(gx) > 0.05) faceDir(b, gx > 0 ? 1 : -1);
      }
      // 닭장은 문 앞까지만 오면 들어간다 — 문 앞에 다른 닭이 있으면 딱 그 점에는 닿지 못한다
      if (b.anim === 'gocoop') { const hc = home().coop; if (Math.hypot(b.x - hc.x, b.z - hc.z) < 1.5) gd = 0; }
      // 3초 동안 거의 못 가면(닭끼리 밀리거나 막힘) 거기까지 온 것으로 친다 — 영영 '가는 중'으로 남지 않게
      if (!b.goalProg || Math.hypot(b.x - b.goalProg.x, b.z - b.goalProg.z) > 0.3) b.goalProg = { x: b.x, z: b.z, t: now() };
      else if (now() - b.goalProg.t > 3000) { b.goalProg = null; if (gd < 2.5) gd = 0; else { b.targetX = null; b.targetZ = null; decide(b); return; } }
      if (gd <= 0.08) {
        b.goalProg = null;
        b.dashing = false;
        if (Math.hypot(b.x - b.targetX, (b.targetZ ?? b.z) - b.z) < 0.3) { b.x = b.targetX; if (b.targetZ !== null && b.targetZ !== undefined) b.z = b.targetZ; }   // 멀리서 멈췄으면 순간이동하지 않는다
        b.targetX = null; b.targetZ = null; b.walkZ = undefined;
        if (b.anim === 'gofeed') { b.goal = 'eat'; setAnim(b, 'eat', 3); }
        else if (b.anim === 'gowater') { b.goal = 'drink'; setAnim(b, 'drink', 2.5); }
        else if (b.anim === 'gocoop') { b.inCoop = true; setVisible(b, false); setAnim(b, 'sleep', rand(15, 30)); showIcon(b, '💤', 3000); }
        else if (b.anim === 'goshelter') { if (b.d.stage === 'chick') setAnim(b, 'huddle', rand(4, 8)); else setAnim(b, 'preen', rand(3, 6)); }   // 처마 밑 — 닭장에는 들어가지 않는다
        else if (b.anim === 'gonest') setAnim(b, 'brood', rand(8, 20));
        else if (b.anim === 'gohover') startHover(b);
        else if (b.anim === 'gotuck') { const m2 = momOf(b); if (m2 && m2.hovering) tuckUnder(b, m2); else decide(b); }
        else if (b.anim === 'gopeek') {
          setAnim(b, 'cock', rand(0.7, 1.3));                  // 멈춰 서서 고개를 갸웃한다
          later(b, 1000, () => {
            if (b.anim !== 'cock') return;
            const gap = gapTo(b, lure.x, lure.z);
            // 충분히 가까워졌으면 이제 부리로 쪼아 본다
            if (gap < 2.0) { faceDir(b, lure.x > b.x ? 1 : -1); setAnim(b, 'peckat', rand(2.5, 5)); handPecked(b); b.d.boredom = clamp(b.d.boredom - 12, 0, 100); return; }
            if ((b.peekLeft || 0) > 0 && lure.active > 0.3 && now() - lure.at < 4000) peek(b);
            else { b.peekLeft = 0; decide(b); }
          });
        }
        else if (b.anim === 'gowarm') {
          setAnim(b, 'huddle', rand(4, 8));
          if (now() - (b.coldTold || 0) > 14000) { b.coldTold = now(); showIcon(b, '🥶', 2000); }
        }
        else if (b.anim === 'gocool') { setAnim(b, 'pant', rand(3, 6)); showIcon(b, '🥵', 2000); }
        else if (b.anim === 'gopeckat') setAnim(b, 'peckat', rand(2.5, 5));
        else if (b.anim === 'gohuddle') { setAnim(b, 'huddle', rand(4, 9)); b.d.stress = clamp(b.d.stress - 12, 0, 100); b.d.social = clamp(b.d.social - 25, 0, 100); }
        else if (b.anim === 'godust') { startDustBath(b); }
        else if (b.anim === 'panic') { setAnim(b, 'flap', 1.2); }
        else if (b.anim === 'follow') { setAnim(b, 'scratch', rand(3, 6)); b.d.social = clamp(b.d.social - 35, 0, 100); }
        else if (b.anim === 'gokid') { careForKid(b); }
        else if (b.anim === 'golamp') { setAnim(b, Math.random() < 0.5 ? 'idle' : 'preen', rand(4, 9)); showIcon(b, '🔥', 1200); b.d.stress = clamp(b.d.stress - 10, 0, 100); }
        else if (b.anim === 'golamp-sleep') { setAnim(b, 'sleep', rand(20, 40)); showIcon(b, '💤', 2000); }
        else if (b.anim === 'goroof') jumpToRoof(b);
        else if (b.anim === 'goperch') jumpToPerch(b);
        else if (b.anim === 'gomom-sleep') { sleepByMom(b); }
        else setAnim(b, 'idle', rand(1, 3));
        b.fleeing = false;
      }
      if (b.x < world.xMin + XMARGIN || b.x > world.xMax - XMARGIN) { b.x = clamp(b.x, world.xMin + XMARGIN, world.xMax - XMARGIN); b.dir = -b.dir; b.dirAt = now(); b.targetX = null; setAnim(b, 'idle', 1); }
    }
    b.animT += dt;
    if (b.animT >= b.animDur) {
      if (b.anim === 'eat' && b.goal === 'eat' && trait(b).stubborn < 1.4) {
        const boss = birds.find((o) => o !== b && rank(o) > rank(b) && (o.anim === 'gofeed' || o.anim === 'eat') && gap2(o, b) < 1.6);
        if (boss) { b.goal = null; showIcon(b, '😣', 1200); goTo(b, b.x + (Math.sign(b.x - boss.x) || 1) * rand(2, 3.5), 'walk'); b.d.stress = clamp(b.d.stress + 8, 0, 100); return; }
      }
      if (b.anim === 'eat' && b.goal === 'treat') {
        b.d.happy = clamp(b.d.happy + 15, 0, 100); b.d.hunger = clamp(b.d.hunger + 8, 0, 100); b.goal = null; affect(b, 6 * trait(b).affGain); careTick(b, 'ate'); markDirty(); renderCoop(); if (moodOf(b).valence > 0.55) burst(b, 'ecstatic'); else jump(b, 260); showIcon(b, '❤️', 1500);
      } else if (b.anim === 'eat' && b.goal === 'eat') {
        eatTick(b);
      } else if (b.anim === 'drink' && b.goal === 'drink') {
        if (state.water >= RULE.waterPerDrink) { state.water -= RULE.waterPerDrink; syncSupplies(); b.d.thirst = clamp(b.d.thirst + 40, 0, 100); b.lastDrink = now(); careTick(b, 'drank'); later(b, 200, () => { if (b.anim === 'drink' || b.anim === 'idle') setAnim(b, 'shake', 1.0); });
          if (Math.random() < 0.45) HYG.poopAfterMeal(b, (ms, fn) => later(b, ms, () => { if (fn()) { showIcon(b, '💩', 1400); markDirty(); renderCoop(); } }));
          markDirty(); renderCoop(); }
        b.goal = null;
      }
      if (b.anim === 'preen') b.d.clean = clamp((b.d.clean ?? 85) + C.CLEAN.preenGain, 0, 100);
      if (b.anim === 'sunbathe') { setAnim(b, 'preen', rand(3, 5)); return; }
      if (b.anim === 'scratch' && Math.random() < 0.65) { goTo(b, b.x + rand(-1, 1) * rand(0.8, 2.6), 'walk'); return; }   // 볕을 쬐면 반드시 깃털을 다듬는다
      if (b.anim === 'sleep' && b.inCoop && Math.random() < 0.5 && b.d.hunger >= 35 && b.d.thirst >= 35) { setAnim(b, 'sleep', rand(15, 30)); return; }   // 배고프거나 목마르면 깨어 나온다
      decide(b);
    }
  }

  // ---- 하루 단위 성장 규칙 ----
  // 하루에 먹고 마시면 그날이 '돌본 날'. 알은 품어진 날이 '돌본 날'.
  // 먹고+마신 날만 "돌본 날". 기록은 저장 데이터(b.d.care)에 남는다 — 껐다 켜도 유지.
  function careTick(b, what) {
    if (b.visitor) return;                         // 놀러 온 닭을 먹여도 우리 닭 돌봄이 되지는 않는다
    const wasCared = ST.caredToday(b.d);
    ST.markCare(b.d, what); forgetCare(b);
    markDirty();
    if (!wasCared && ST.caredToday(b.d)) {
      if ((b.d.wrongFeed || 0) >= 2) { showIcon(b, '⚠️', 2500); }
      if (b.d.hurt) { b.d.hurt = null; b.d.health = clamp(b.d.health + 25, 0, 100); showIcon(b, '💚', 3000); toast(`💚 ${b.d.name}(이)의 다리가 다 나았어요`, false, 5000); note('healed', b); }
      growCheck(b); layCheck(b); tryReturn();
      if (daysCared(b) >= 3) chapter(2);
      if (payAllowanceRef) payAllowanceRef();     // 마지막 한 마리를 챙긴 순간 바로 준다

    }
  }
  function broodTick(egg) {
    if (ST.caredToday(egg.d)) return;
    ST.markCare(egg.d, 'brooded'); forgetCare(egg); markDirty(); growCheck(egg);
  }
  // 돌본 날 수는 매 프레임 불리지만 계산은 기록 전체를 훑는다.
  // 기록이 바뀌는 곳은 careTick·brood·advance 셋뿐이므로 그때만 다시 센다.
  function daysCared(b) {
    const day = today();
    if (b._dc === undefined || b._dcDay !== day) { b._dcDay = day; b._dc = ST.daysCared(b.d); }
    return b._dc;
  }
  const forgetCare = (b) => { b._dc = undefined; };
  function advance(b, stage) { b.d.stage = stage; b.d.stageSince = today(); forgetCare(b); world.setStage(b.b3, stage); applyHat(b); b.anim = 'idle'; }
  function growCheck(b) {
    if (b.visitor) return;
    if (HYG.level(state.ammonia) === 'bad') { showIcon(b, '🤢', 2000); return; }   // 암모니아가 심하면 자라지 못한다
    if (b.d.sick) { showIcon(b, HLT.info(b.d.sick.type).icon, 2000); return; }      // 아픈 동안은 자라지 않는다
    const n = daysCared(b);
    if (b.d.stage === 'egg' && n >= RULE.daysEgg) {
      if (b.hatching === undefined || b.hatching === null) startHatching(b);
    } else if (b.d.stage === 'chick' && n >= RULE.daysChick) {
      advance(b, 'young'); jump(b, 280); chime(); later0(() => note('young', b), 700);
      toast(`${b.d.name}(이)가 어린닭이 됐어요. 볏이 자라서 ${b.d.sex === 'f' ? '암컷' : '수컷'}인 걸 알 수 있어요`, true, 8000);
      if ((state.settings.propHidden || {}).perch) {
        // 닭은 높은 데서 잔다. 어린닭이 되면 그 습성이 나오므로 그때 횟대를 준다.
        state.settings.propHidden = Object.assign({}, state.settings.propHidden, { perch: false });
        layoutHome(); markDirty();
        later0(() => scene(['이제 높은 곳에서 자고 싶을 거예요. 닭은 원래 나무 위에서 자는 새예요.',
          '횟대를 놓아 두었으니 졸리면 올라가 잘 거예요.'], grannyHide, 'proud'), 2600);
      }
      // 단계가 섞이면 먹는 것이 달라진다. 통이 하나면 한쪽은 반드시 틀린 사료를 먹게 된다.
      if ((state.settings.propHidden || {}).feeder2 && birds.some((q) => q !== b && q.d.stage === 'chick')) {
        state.settings.propHidden = Object.assign({}, state.settings.propHidden, { feeder2: false });
        state.feedType2 = 'grower';
        layoutHome(); markDirty(); renderCoop();
        later0(() => scene([
          '이제는 먹는 먹이가 달라져요. 병아리와 어린닭은 필요한 영양이 다르거든요.',
          '통을 하나 더 놓아 주었으니, 파란 통에는 어린닭 사료를 담으렴.',
        ], grannyHide, 'proud'), 5200);
      }
      chapter(3);
    } else if (b.d.stage === 'young' && n >= RULE.daysYoung) {
      const sex = b.d.sex || (Math.random() < 0.5 ? 'f' : 'm');
      b.d.sex = sex; advance(b, sex === 'f' ? 'hen' : 'rooster'); jump(b, 300); later0(() => note('adult', b), 700);
      if (sex === 'f' && (state.settings.propHidden || {}).nest) {
        // 첫 암탉 — 이제 둥지와 바구니가 필요해졌다
        state.settings.propHidden = Object.assign({}, state.settings.propHidden, { nest: false, basket: false });
        layoutHome(); markDirty();
        later0(() => scene(['알을 낳기 시작할 테니 둥지가 필요해요.', '둥지랑 달걀 바구니를 마당에 놓아 두었어요.'], grannyHide, 'proud'), 2600);
      }
      chapter(4);
      toast(sex === 'f' ? `🐔 ${b.d.name}(이)가 암탉이 됐어요! 이제 알을 낳을 수 있어요` : `🐓 ${b.d.name}(이)가 수탉이 됐어요! 꼬끼오~`, true, 8000); chime();
      if (sex === 'm') crowSound();
    } else if (isAdult(b) && !b.d.old && n >= RULE.daysToOld) {
      b.d.old = true; toast(`${b.d.name}(이)가 나이가 들었어요. 천천히 걷고 알은 더 낳지 않아요`, false, 8000);
    } else if (isAdult(b) && b.d.old && n >= RULE.daysToLeave) {
      farewell(b);
    }
    markDirty();
  }
  // 부화: 톡톡(pip) → 빙 둘러 깨기(zip) → 뚜껑 열림 → 젖은 병아리가 마르며 일어선다
  const HATCH_SEC = 12;
  // ── 품기 ──
  // 실제 암탉은 알을 품던 그대로 갓 깬 병아리를 날개 밑에 품는다.
  // 보온등은 원래 이것을 대신하는 물건이다 — 그래서 품은 병아리는 등이 없어도 따뜻하다.
  function startHover(mom) {
    mom.hovering = now();
    mom.targetX = null; mom.targetZ = null;
    setAnim(mom, 'hover', rand(14, 26));
    showIcon(mom, '🪶', 2200);
  }
  function stopHover(mom) {
    if (!mom.hovering) return;
    mom.hovering = 0;
    for (const k of birds) if (k.tuckedTo === mom.d.id) untuck(k);
    decide(mom);
  }
  function tuckUnder(k, mom) {
    k.tucked = now(); k.tuckedTo = mom.d.id;
    k.targetX = null; k.targetZ = null; k.callTarget = null;
    // 어미 품 안쪽에 자리를 잡는다 (앞뒤로 살짝 흩어져 앉는다)
    k.x = clamp(mom.x + rand(-0.45, 0.45), world.xMin + XMARGIN, world.xMax - XMARGIN);
    k.z = clampZ(mom.z + rand(0.1, 0.5));
    setAnim(k, 'tuck', rand(10, 20));
    if (Math.random() < 0.5) showIcon(k, '💛', 1800);
    k.d.stress = clamp(k.d.stress - 25, 0, 100);
    affect(k, 2);
  }
  function untuck(k) {
    if (!k.tucked) return;
    k.tucked = 0; k.tuckedTo = null;
    setAnim(k, 'idle', rand(0.6, 1.2));
  }
  // 품기는 오래 가지 않는다. 어미가 일어나면 새끼들도 나온다.
  function tickHover() {
    for (const b of birds) {
      if (b.hovering) {
        // 들어 올리거나 다치면 품기를 그만둔다
        if (b.carrying || b.d.hurt || b.inCoop || isHigh(b)) { stopHover(b); continue; }
        if (now() - b.hovering > 40000) { stopHover(b); continue; }
        // 품는 동안에는 자리를 지킨다. 다른 판단이 끼어들어 일어서면 새끼가 파고들 틈이 없다.
        if (b.anim !== 'hover' && b.anim !== 'gohover' && b.anim !== 'nuzzle') {
          b.targetX = null; b.targetZ = null;
          setAnim(b, 'hover', rand(10, 18));
        }
      }
      if (b.tucked) {
        const mom = birds.find((q) => q.d.id === b.tuckedTo);
        if (!mom || !mom.hovering || b.carrying) { untuck(b); continue; }
        // 어미 곁에 붙어 있게 (어미가 조금 움직여도 따라간다)
        if (gap2(b, mom) > 1.2) { b.x = mom.x + rand(-0.4, 0.4); b.z = clampZ(mom.z + rand(0.1, 0.45)); }
        if (now() - b.tucked > 22000) untuck(b);
      }
    }
  }
  function startHatching(b) {
    b.hatching = 0; b.targetX = null; b.leap = null; b.inCoop = false; setVisible(b, true);
    setAnim(b, 'hatch', 99);
    toast(`🥚 ${b.d.name}... 알이 움직여요!`, true, 6000);
    const mom = birds.find((h) => h.d.brooding === b.d.id);
    if (mom) { mom.targetX = null; setAnim(mom, 'brood', HATCH_SEC); showIcon(mom, '👀', 4000); }
    markDirty();
  }
  function finishHatch(b) {
    const mom = birds.find((h) => h.d.brooding === b.d.id);
    world.addShells(b.x, b.z);
    advance(b, 'chick');
    b.hatching = null; b.newborn = 4;
    b.d.energy = 55; b.d.hunger = 60; b.d.thirst = 60; b.d.stress = 30;
    setAnim(b, 'idle', 3); showIcon(b, '🐣', 3500);
    if (mom) {
      mom.d.brooding = null; mom.d.children = (mom.d.children || 0) + 1; b.d.momId = mom.d.id;
      setAnim(mom, 'nuzzle', 3); showIcon(mom, '❤️', 3000);
      toast(`🐣 ${b.d.name}(이)가 태어났어요! 엄마는 ${mom.d.name}`, true, 10000);
      // 갓 깬 병아리는 곧바로 어미 날개 밑으로 든다 — 실제로 그렇게 몸을 말린다
      later(mom, 3200, () => { if (!mom.d.hurt && !mom.carrying) startHover(mom); });
    } else toast(`🐣 ${b.d.name}(이)가 태어났어요!`, true, 10000);
    chime(); peepSound();
    markDirty(); renderCoop();
  }
  // ── 이별 ──
  // 기본은 "완화된 이별": 오래 방치하면 편지를 남기고 떠나지만, 다시 잘 돌보면 돌아온다.
  // 안심 모드에서는 아무도 떠나지 않는다.
  const LEAVE_WARN = 3, LEAVE_DAYS = 5, RETURN_DAYS = 3;
  function depart(b, reason) {
    const safe = state.settings.lifeEnd === 'safe';
    if (safe && reason === 'neglect') return false;
    const rec = {
      id: b.d.id, name: b.d.name, stage: STAGE_KO[b.d.stage], trait: b.d.trait,
      born: U.ymd(new Date(b.d.born)), left: today(),
      eggs: b.d.eggsLaid || 0, children: b.d.children || 0, reason,
    };
    if (reason === 'neglect') {
      state.away.push(Object.assign({ data: b.d, progress: 0 }, rec));
      toast(`✉️ ${b.d.name}(이)가 편지를 남기고 떠났어요 — "더 잘 돌봐줄 농장에 잠시 다녀올게요"`, true, 14000);
      toast(`${RETURN_DAYS}일 연속으로 남은 친구들을 잘 돌보면 ${b.d.name}(이)가 돌아와요`, false, 12000);
    } else {
      state.album.push(rec);
      toast(reason === 'natural' ? `🌿 ${b.d.name}(이)가 자연으로 돌아갔어요. 앨범에서 만나요`
        : `🚜 ${b.d.name}(이)가 넓은 농장으로 은퇴했어요. 앨범에서 만나요`, true, 13000);
    }
    disposeRuntime(b);
    birds = birds.filter((x) => x !== b);
    state.flock = state.flock.filter((x) => x.id !== b.d.id);
    markDirty(); renderCoop();
    return true;
  }
  const farewell = (b) => depart(b, state.settings.lifeEnd === 'natural' ? 'natural' : 'retire');

  // 떠난 닭이 돌아온다
  function tryReturn() {
    if (!state.away.length) return;
    const caredToday = birds.length
      ? birds.every((q) => q.d.stage === 'egg' || ST.caredToday(q.d))
      : (state.feed > 40 && state.water > 40);
    if (!caredToday) return;
    for (const a of state.away.slice()) {
      if (a.lastProgressDay === today()) continue;
      a.lastProgressDay = today(); a.progress = (a.progress || 0) + 1;
      if (a.progress >= RETURN_DAYS && birds.length < RULE.maxFlock) {
        state.away = state.away.filter((x) => x !== a);
        const d = a.data; d.aff = clamp((d.aff || 50) + 10, 0, 100); d.stress = 20;
        state.flock.push(d);
        const rt = makeRuntime(d); rt.x = (world.xMin + world.xMax) / 2; birds.push(rt);
        jump(rt, 320); showIcon(rt, '❤️', 5000);
        toast(`🎉 ${a.name}(이)가 돌아왔어요!`, true, 14000); chime();
      } else {
        toast(`✉️ ${a.name}(이)에게 소식이 갔어요 (${a.progress}/${RETURN_DAYS}일)`, false, 6000);
      }
    }
    markDirty(); renderCoop();
  }

  // 방치를 확인한다 — 등교일만 센다. 주말·방학은 세지 않는다.
  function checkNeglect() {
    if (state.settings.lifeEnd === 'safe') return;
    for (const b of birds.slice()) {
      if (b.d.stage === 'egg' || b.visitor) continue;
      try {
      let missed = SCH.neglectedDays(b.d, state);
      if (missed.length >= LEAVE_DAYS && state.freezes > 0) {
        const used = SCH.useFreeze(b.d, missed.slice(0, missed.length - (LEAVE_WARN - 1)), state);
        if (used) { toast(`🧊 돌봄 프리즈 ${used}개를 써서 ${b.d.name}의 빠진 날을 덮었어요 (남은 프리즈 ${state.freezes}개)`, true, 10000); missed = SCH.neglectedDays(b.d, state); }
      }
      if (missed.length >= LEAVE_DAYS) { depart(b, 'neglect'); continue; }
      if (missed.length >= LEAVE_WARN) {
        b.d.stress = clamp(b.d.stress + 30, 0, 100);
        b.d.aff = clamp(b.d.aff - 10, 0, 100);
        showIcon(b, '🥺', 5000);
        toast(`🥺 ${b.d.name}(이)가 ${missed.length}일째 혼자예요. ${LEAVE_DAYS - missed.length}일 더 지나면 떠나요`, true, 12000);
      }
      } catch (err) { console.error('checkNeglect', b.d.name, err); }
    }
    markDirty();
  }

  // 암탉: 돌본 날 하루 1알
  // 품기를 시작한다 — 알을 둥지로 옮기고 그 위에 앉는다
  function startBrooding(hen, egg) {
    const hm = home();
    hen.d.brooding = egg.d.id;
    egg.x = hm.nest.x; egg.z = hm.nest.z; egg.d.x = toFrac(egg.x); egg.d.z = egg.z;
    hen.inCoop = false; setVisible(hen, true);
    goTo(hen, hm.nest.x, 'gonest');
    showIcon(hen, '🥚', 3000);
    toast(`🥚 ${hen.d.name}(이)가 ${egg.d.name}을(를) 품기 시작했어요. 매일 품어야 부화해요`, true, 9000);
    markDirty(); renderCoop();
  }
  function layCheck(hen) {
    if (hen.visitor) return;
    if (hen.d.stage !== 'hen' || hen.d.old || hen.d.lastLaid === today()) return;
    if (HYG.level(state.ammonia) === 'bad') { showIcon(hen, '🚫', 2200); return; }  // 암모니아가 심하면 알을 낳지 않는다
    hen.d.lastLaid = today(); hen.d.eggsLaid += 1; showIcon(hen, '🥚', 4000);
    if (hen.d.eggsLaid === 1) later0(() => note('firstEgg', hen), 600);
    const fertile = hasRooster();
    const room = birds.length < RULE.maxFlock;
    if (fertile && room && !hen.d.brooding) {
      const egg = newBird('egg', { fertile: true, x: toFrac(home().nest.x), z: home().nest.z, name: pick(NAMES.filter((n) => !birds.some((b) => b.d.name === n))) || pick(NAMES) });
      state.flock.push(egg); const rt = makeRuntime(egg); rt.x = home().nest.x; rt.z = home().nest.z; birds.push(rt);
      hen.d.brooding = egg.id; syncSupplies();
      toast(`🥚 ${hen.d.name}(이)가 둥지에 알을 낳았어요. 품기 시작!`, true, 8000);
    } else {
      state.basket += 1; syncSupplies();
      toast(fertile && !room ? `🥚 ${hen.d.name}(이)가 알을 낳았어요 → 닭장이 꽉 차서 바구니로` : `🥚 ${hen.d.name}(이)가 알을 낳았어요 → 수탉이 없어서 바구니로 (무정란)`, false, 8000);
    }
    markDirty(); renderCoop();
  }
  // 품는 암탉이 둥지에 있으면 매일 알의 '돌본 날'이 쌓인다 (1분마다 확인)
  setInterval(() => { for (const h of birds) if (h.d.brooding && h.anim === 'brood') { const egg = birds.find((e) => e.d.id === h.d.brooding); if (egg) broodTick(egg); else h.d.brooding = null; } }, 60000);

  // ---- 그리기 (3D) ----
  const overlay = $('#bubbles');
  let mouse = { x: -1, y: -1, movedAt: 0 };
  // 커서가 실제로 가리키는 지점(바닥 위 살짝 띄운 곳). 닭들은 이 점을 본다.
  let cursorSpot = null, cursorStill = 0, lastCursor = { x: 0, y: 0, t: 0 };
  function updateCursorSpot(dt) {
    if (mouse.x < 0 || !visible || now() - mouse.movedAt > 45000) { cursorSpot = null; cursorStill = 0; return; }
    const gp = world.screenToGround(mouse.x, mouse.y);
    cursorSpot = gp ? { x: gp.x, y: 0.3, z: clampZ(gp.z) } : null;
    // 커서가 얼마나 가만히 있는가 — 멈춰 있어야 닭이 다가와 쫀다
    const moved = Math.hypot(mouse.x - lastCursor.x, mouse.y - lastCursor.y);
    lastCursor = { x: mouse.x, y: mouse.y };
    cursorStill = moved < 6 ? Math.min(8, cursorStill + dt) : 0;
    if (cursorSpot && cursorStill > 0.4) {
      lure.x = cursorSpot.x; lure.z = cursorSpot.z; lure.at = now();
      lure.active = Math.min(1, lure.active + dt * 0.5);       // 가만히 있을수록 궁금해진다
    }
  }
  function draw(dt) {
    const t = performance.now() / 1000;
    updateCursorSpot(dt);
    for (const b of birds) {
      const m = b.b3;
      m.holder.position.set(b.x, 0, b.z);
      // 시선: 커서가 최근에 움직였으면 커서를, 아니면 이따금 다른 곳을
      const moving = ACT.isMoving(b.anim) ? 1 : 0;
      // 쪼거나 갸웃할 때는 '화면 위의 커서 그 자체'를 겨눈다 (바닥 그림자가 아니라)
      if ((b.anim === 'peckat' || b.anim === 'cock' || b.anim === 'gopeckat') && mouse.x >= 0) {
        // 커서가 가리키는 땅점을 본다. 닭은 그보다 한 걸음 뒤에 서 있으므로
        // 앞으로·아래로 목을 뻗는 자세가 된다 (제자리에서 발밑을 찍는 게 아니라).
        const pt = cursorSpot || world.screenToPlaneZ(mouse.x, mouse.y, b.z);
        if (pt) { b.look.set(pt.x, 0.12, pt.z === undefined ? b.z : pt.z); b.aimed = true; }
      } else b.aimed = false;
      if (b.aimed) { /* 위에서 이미 조준함 */ } else
      if (worm && (b.anim === 'chase' || b.anim === 'beg')) b.look.set(worm.x, worm.y + 0.3, worm.z);
      else if (moving) b.look.set(b.x + b.dir * 8, 1.4, b.z + 3);                  // 걸을 땐 앞을 본다
      else if (b.carrying && cursorSpot) b.look.set(cursorSpot.x, cursorSpot.y, cursorSpot.z);
      else if (cursorSpot && now() - mouse.movedAt < 5000) b.look.set(cursorSpot.x, cursorSpot.y, cursorSpot.z);
      else if (t > b.lookAt) {
        b.lookAt = t + rand(2, 5);
        const kids = kidsOf(b), mom = momOf(b);
        if (kids.length && Math.random() < 0.5) { const k = pick(kids); b.look.set(k.x, 0.6, k.z); }
        else if (mom && Math.random() < 0.4) b.look.set(mom.x, 1.5, mom.z);
        else b.look.set(b.x + rand(-6, 6), rand(0.5, 4), rand(2, 10));
      }
      const anim = ACT.pose(b.anim);
      const mdx = b.x - (b.lastX === undefined ? b.x : b.lastX);
      const mdz = b.z - (b.lastZ === undefined ? b.z : b.lastZ);
      if (Math.hypot(mdx, mdz) > 0.004) { b.heading = Math.atan2(mdx, mdz); b.headAt = now(); }
      else if (now() - (b.headAt || 0) > 350) b.heading = undefined;   // 멈추면 원래 자세로
      b.lastX = b.x; b.lastZ = b.z;
      m.model.update(dt, { anim, moving, dir: b.dir, heading: b.heading, jumpY: b.y, lookTarget: b.look, curious: true, wobble: b.f === 1, hatch: b.hatching || 0, phase: b.dustPhase || 0, holdWorm: !!(worm && worm.carrier === b.d.id), sick: !!b.d.sick, hurt: !!b.d.hurt, dull: Math.max(0, (C.CLEAN.dullBelow - (b.d.clean ?? 85)) / C.CLEAN.dullBelow), speed: (b.anim === 'chase' || b.fleeing) ? 2.2 : b.dashing ? 2.0 : 1, mood: b.d.stage === 'egg' ? null : moodOf(b) });
      if (b.f === 1 && b.d.stage === 'egg' && t > (b.wobbleUntil || 0)) b.f = 0;
      // 오버레이(아이콘·이름표) 위치
      const iconLift = b.d.stage === 'rooster' ? 0.56 : (b.d.stage === 'hen' ? 0.44 : 0.34);
      const top = world.project(b.x, height(b) + b.y + iconLift, b.z);
      b.box = m.holder.visible ? { top: top.y, x: top.x } : null;
      if (sleepingNow && b.anim === 'sleep' && !(b.icon && now() < b.iconUntil)) showIcon(b, '💤', 3000);
      const showIconNow = b.icon && now() < b.iconUntil && m.holder.visible;
      if (showIconNow) { if (!b.iconEl) { b.iconEl = document.createElement('div'); b.iconEl.className = 'icon'; overlay.appendChild(b.iconEl); } b.iconEl.textContent = b.icon; b.iconEl.style.left = top.x + 'px'; b.iconEl.style.top = (top.y - 4 + Math.sin(t * 4) * 2) + 'px'; if (currentZone !== 'coop') { b.iconEl.style.display = 'none'; } else b.iconEl.style.display = ''; }
      else if (b.iconEl) b.iconEl.style.display = 'none';
      const showTag = m.holder.visible && (hoverId === b.d.id || (selectedId === b.d.id && !panel.classList.contains('hidden')));
      if (showTag) { if (!b.tagEl) { b.tagEl = document.createElement('div'); b.tagEl.className = 'tag'; overlay.appendChild(b.tagEl); } b.tagEl.textContent = `${b.d.name} · ${STAGE_KO[b.d.stage]}${sexMark(b.d)}${b.visitor ? ' · 놀러 옴' : ''}`; b.tagEl.style.left = top.x + 'px'; b.tagEl.style.top = (top.y - (showIconNow ? 34 : 4)) + 'px'; b.tagEl.style.display = ''; }
      else if (b.tagEl) b.tagEl.style.display = 'none';
    }
    tickDig(); tickZzz(); pigSys.tick(dt);
    if (worm) {
      if (!worm.held && !worm.carrier) {
        if (worm.y > 0 || worm.vy > 0) { worm.vy -= GRAV * dt; worm.y += worm.vy * dt; if (worm.y <= 0) { worm.y = 0; worm.vy = 0; } }
        if (worm.y <= 0.02) tickWormCrawl(dt);
        if (now() - worm.bornAt > 90000) removeWorm();
      }
      if (worm) {
        worm.model.group.visible = !worm.carrier;
        worm.model.group.position.set(worm.x, worm.y + 0.12, worm.z);
        if (!worm.held && !worm.carrier) worm.model.group.rotation.y = -worm.dir + Math.PI / 2;   // 가는 쪽으로 몸을 튼다
        worm.model.update(dt);
      }
    }
    tickHygiene(dt);
    tickHover(dt);
    tickCursorPeck(dt);
    if (visible) world.render();
  }
  // 위생: 암모니아 누적 · 로봇청소기 · 경고
  let hygT = 0, lastHygLevel = 'ok';
  function tickHygiene(dt) {
    hygT += dt; if (hygT < 1) return;
    const step = hygT; hygT = 0;
    HYG.tickAmmonia(state, step);
    if (HYG.vacuumTick(state, step)) markDirty();
    const lv = HYG.level(state.ammonia);
    if (lv !== lastHygLevel) {
      lastHygLevel = lv;
      if (lv === 'smell') toast('😷 냄새가 나기 시작해요 — 닭장을 치워 주세요 (똥을 클릭하면 치워져요)', true, 9000);
      else if (lv === 'bad') toast('🚨 암모니아가 심해요! 닭들이 자라지도 알을 낳지도 못해요', true, 12000);
      renderCoop();
    }
    if (lv !== 'ok' && Math.random() < step / 12) {
      const b = pick(birds.filter(eligible));
      if (b) showIcon(b, lv === 'bad' ? '🤢' : '😷', 1800);
    }
  }
  let last = performance.now();
  let acc = 0;
  let lastInputAt = performance.now();
  let fpsWinStart = performance.now(), fpsFrames = 0;
  for (const ev of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart']) {
    window.addEventListener(ev, () => { lastInputAt = performance.now(); }, { passive: true });
  }
  function applyPerfMode() {
    const lp = !!state.settings.lowPower;
    const m2d = !!state.settings.mode2d;
    if (world.setLowPower) world.setLowPower(lp);
    if (world.setRenderMode) world.setRenderMode(m2d ? '2d' : '3d');
    const btn = document.getElementById('wbLowPower');
    if (btn) btn.classList.toggle('on', lp || m2d);
    const lpEl = $('#lowPowerOn'), mEl = $('#mode2dOn');
    if (lpEl) lpEl.checked = lp;
    if (mEl) mEl.checked = m2d;
  }
  window.__tpContextLost = () => {
    state.settings.mode2d = true; markDirty(); applyPerfMode();
    toast('🖼️ 그래픽 호환을 위해 2D 모드로 전환했어요', true, 7000);
  };
  let perfHintDismissed = false;
  if ($('#btnPerfLow')) $('#btnPerfLow').addEventListener('click', () => {
    state.settings.lowPower = true; markDirty(); applyPerfMode(); renderSettings();
    const ph = $('#perfHint'); if (ph) ph.classList.add('hidden');
    toast('⚡ 저사양 모드로 바꿨어요', false, 3500);
  });
  if ($('#btnPerf2d')) $('#btnPerf2d').addEventListener('click', () => {
    state.settings.mode2d = true; markDirty(); applyPerfMode(); renderSettings();
    const ph = $('#perfHint'); if (ph) ph.classList.add('hidden');
    toast('🖼️ 2D 호환 모드로 바꿨어요', false, 3500);
  });
  if ($('#btnPerfClose')) $('#btnPerfClose').addEventListener('click', () => {
    perfHintDismissed = true;
    const ph = $('#perfHint'); if (ph) ph.classList.add('hidden');
  });
  function loop(t) {
    const dt = Math.min(0.1, (t - last) / 1000); last = t;
    if (document.hidden) { requestAnimationFrame(loop); return; }
    acc += dt;
    const idle = (t - lastInputAt) > 30000 && !birds.some((b) => (b.hatching || 0) > 0);
    const targetFps = idle ? 12 : (state.settings.lowPower ? 24 : 32);
    if (acc >= 1 / targetFps) {
      for (const b of birds) update(b, acc);
      tickFollow();
      draw(acc);
      acc = 0;
      fpsFrames++;
      const elapsed = t - fpsWinStart;
      if (elapsed >= 3000) {
        const avgFps = fpsFrames * 1000 / elapsed;
        fpsWinStart = t; fpsFrames = 0;
        if (!navigator.webdriver && !idle && world.renderMode === '3d' && !state.settings.lowPower && !state.settings.mode2d && !perfHintDismissed && avgFps < 20) {
          const ph = $('#perfHint'); if (ph) ph.classList.remove('hidden');
        }
      }
    }
    requestAnimationFrame(loop);
  }

  // ---- 마우스 ----
  function birdAt(x, y) { const h = world.pick(x, y); return h && h.type === 'bird' ? birds.find((b) => b.d.id === h.id) || null : null; }
  function propAt(x, y) { const h = world.pick(x, y); return h && h.type === 'prop' ? h.name : null; }
  const propPartAt = (x, y) => { const h = world.pick(x, y); return h && h.type === 'prop' ? h.part : null; };
  function poopAt(x, y) { const h = world.pick(x, y); return h && h.type === 'poop' ? ENT.get(h.id) : null; }
  function sweep(p) {
    if (!p) return false;
    world.puff(p.x, p.z, 5, 0.3, 0xBFAE8C);
    ENT.remove(p);
    state.ammonia = Math.max(0, (state.ammonia || 0) - 1.2);
    if (GDN) { GDN.addCompost(state, 1); syncGarden(); }
    sweepSound(); markDirty(); renderCoop();
    return true;
  }
  let hoverProp = null, hoverPig = null;
  const propTag = document.createElement('div'); propTag.className = 'tag'; propTag.style.display = 'none'; $('#bubbles').appendChild(propTag);
  function propLabel(name) {
    if (name === 'feeder' || name === 'feeder2') return `🌾 ${name === 'feeder2' ? '파란' : '빨간'} 통 · ${C.FEED[feedKind(name)].name} ${Math.round(feedAmt(name))}% — 클릭 채우기 · 오른쪽 클릭 사료 바꾸기`;
    if (name === 'waterer') return `💧 물통 ${Math.round(state.water)}% — 클릭하면 채우기`;
    if (name === 'basket') return state.basket ? `🧺 달걀 ${state.basket}개 — 클릭하면 팔아요 (🪙 ${state.basket * EGG_PRICE})` : '🧺 달걀 바구니 — 아직 비었어요';
    if (name === 'wormbucket') return `🪱 벌레 ${state.worms}마리 — 잡아서 끌어다 놓기`;
    if (name === 'garden' && GDN) {
      const gm = GDN.summary(state, today());
      return `🌱 퇴비 텃밭 (${gm.stageKo}) · 퇴비 ${gm.compost}개 · 채소 ${gm.veggies}개`;
    }
    if (name === 'coop' && birds.some((b) => b.d.stage === 'chick' && !b.visitor)) return '🏠 닭장 — 병아리는 아직 어려서 보온등 밑에서 자요. 어린닭이 되면 닭장에 들어가요';
    return PROP_KO[name] || name;
  }
  function propClick(name) {
    home();
    if (name !== 'coop' && classLocked()) {
      const st = classStatus();
      toast(`📚 지금은 수업 시간이에요. 동물들도 쉬고 있어요 (${st.nextBreak || '쉬는 시간'}에 만나요)`, false, 4000);
      return;
    }
    if (name === 'garden') {
      const gm = GDN.summary(state, today());
      const res = gm.canHarvest ? GDN.harvest(state) : GDN.tend(state, today());
      if (res.ok) { markDirty(); syncGarden(); renderCoop(); }
      toast(res.msg, false, 4500);
      return;
    }
    if (name === 'pigsty') { toast('🐷 돼지들은 잠자리와 화장실을 따로 구분하는 깔끔한 친구예요!', false, 4500); return; }
    if (name === 'trough') { pigSys.fillTrough(); return; }
    if (name === 'wallow') { pigSys.waterWallow(); return; }
    if (name === 'feeder' || name === 'feeder2') { fillFeeder(name); }
    else if (name === 'waterer') { if (now() - state.lastWaterRefill < RULE.refillCooldownMin * 60000) { toast(`물은 ${Math.ceil((RULE.refillCooldownMin * 60000 - (now() - state.lastWaterRefill)) / 60000)}분 후에 다시 채울 수 있어요`); return; } $('#btnWater').click(); }
    else if (name === 'nest') {
      const eggs = birds.filter((b) => b.d.stage === 'egg' && !ST.caredToday(b.d));
      if (!eggs.length) { toast(birds.some((b) => b.d.stage === 'egg') ? '오늘은 이미 품어줬어요. 내일 또 만나요' : '둥지에 알이 없어요'); return; }
      for (const e of eggs) { broodTick(e); e.f = 1; e.wobbleUntil = performance.now() / 1000 + 1; showIcon(e, '✨'); }
      toast(`🤲 알 ${eggs.length}개를 따뜻하게 품어줬어요`); renderCoop();
    }
    else if (name === 'basket') sellEggs();
    else if (name === 'coop') togglePanel();
    else if (name === 'lamp') {
      // 껐다 켰다만 되면 '온도를 맞춘다'는 이 놀이의 핵심이 메뉴 속에 숨는다.
      // 누를 때마다 한 칸씩 돌아가게 해서, 온도 조절을 손끝에서 하게 한다.
      const STEPS = LAMP_STEPS;
      const cur = state.lampPower ?? 0;
      let i = 0;
      for (let k = 0; k < STEPS.length; k++) if (Math.abs(STEPS[k] - cur) < 0.06) i = k;
      const next = STEPS[(i + 1) % STEPS.length];
      state.lampPower = next;
      if (next > 0) state.lampLast = next;
      markDirty(); questAct('lamp'); renderCoop(); lampEffect(next); setTimeout(checkStep, 60);
      toast(lampToast(next), false, 4000);
    }
  }
  let drag = null;
  // 문지르기(쓰다듬기): 버튼을 누르지 않고 닭 위에서 마우스를 왔다갔다 하면 발동
  const rub = { id: null, lastX: 0, sign: 0, rev: 0, dist: 0, lastT: 0, active: false, tickT: 0 };
  function rubTick(b, x) {
    if (classLocked()) return;
    const t = now();
    if (rub.id !== b.d.id || t - rub.lastT > 900) { Object.assign(rub, { id: b.d.id, lastX: x, sign: 0, rev: 0, dist: 0, active: false }); }
    const dx = x - rub.lastX; rub.lastX = x; rub.lastT = t;
    if (Math.abs(dx) > 1) { const sg = Math.sign(dx); if (rub.sign && sg !== rub.sign) rub.rev++; rub.sign = sg; rub.dist += Math.abs(dx); }
    if (!rub.active && rub.dist > 70 && rub.rev >= 2 && eligible(b) && !b.carrying) {
      rub.active = true; questAct('pet'); rub.tickT = t; b.inCoop = false; setVisible(b, true); b.targetX = null; setAnim(b, 'pet', 1.5); showIcon(b, '❤️', 900);
      if (b.d.aff < 25 && trait(b).flee > 1.2 && Math.random() < 0.5) { rub.active = false; scoldFlee(b); return; }
    }
    if (rub.active) {
      if (b.anim !== 'pet') setAnim(b, 'pet', 1.5); else b.animT = 0;
      if (t - rub.tickT > 500) { rub.tickT = t; affect(b, 2 * trait(b).affGain); b.d.happy = clamp(b.d.happy + 2, 0, 100); b.d.pets += 1; showIcon(b, pick(['❤️', '💕', '🎵', '😊']), 900); }
    }
  }
  function rubEnd() { if (rub.active) { const b = birds.find((q) => q.d.id === rub.id); if (b && b.anim === 'pet') setAnim(b, 'idle', rand(1, 2)); renderCoop(); } rub.id = null; rub.active = false; }
  function scoldFlee(b) { showIcon(b, '💨', 1200); const gx = mouse.x >= 0 ? (world.screenToGround(mouse.x, mouse.y) || { x: b.x }).x : b.x; goTo(b, b.x + (Math.sign(b.x - gx) || 1) * rand(3, 5), 'walk'); b.fleeing = true; }

  let pigHeavyAt = 0;                    // '무거워서 못 들어요' 는 1분에 한 번만
  addEventListener('mousemove', (e) => {
    if (drag) {
      if (drag.sweeping) { sweep(poopAt(e.clientX, e.clientY)); return; }
      if (drag.pig) {
        // 젖먹이 새끼만 들어 옮긴다. 어미·어린 돼지는 무거워서 들지 않는다 (끌면 한 번 알려 준다)
        if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 6) {
          drag.moved = true;
          drag.lifted = pigSys.hold(drag.pig);
          if (drag.lifted) setCur('grab');
          else if (now() - pigHeavyAt > 60000) { pigHeavyAt = now(); toast('🐖 어미 돼지와 어린 돼지는 무거워서 들 수 없어요. 젖먹이 새끼 돼지만 안아 옮길 수 있어요', false, 5000); }
        }
        if (drag.lifted) { const g = world.screenToGround(e.clientX, e.clientY); if (g) pigSys.moveHeld(g.x, g.z); }
        return;
      }
      if (drag.pan) {
        // 누른 자리의 땅이 손끝에 붙어 따라오게 한다 (휠 확대가 쓰는 방법과 같다).
        // 카메라가 움직인 뒤 다시 재므로, 몇 프레임이면 정확히 맞춰진다.
        if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 3) {
          drag.moved = true; follow = null;
          const cur = world.screenToGround(e.clientX, e.clientY);
          if (cur && drag.gx !== undefined) {
            world.view.tx += drag.gx - cur.x; world.view.tz += drag.gz - cur.z;
            panClamp(); world.fit(W, H);
          } else if (cur) { drag.gx = cur.x; drag.gz = cur.z; }
        }
        return;
      }
      if (drag.worm) { if (worm) { const sp = wormSpot(e.clientX, e.clientY); if (sp) { worm.x = sp.x; worm.z = sp.z; worm.y = HOLD_Y; } } return; }
      if (drag.deco) {  // 장식물 옮기기
        const gp = world.screenToGround(e.clientX, e.clientY);
        if (gp && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 4) {
          drag.moved = true;
          drag.deco.x = clamp(gp.x - drag.offX, world.xMin + 1, world.xMax - 1);
          drag.deco.z = clampZ(gp.z - drag.offZ);
          world.setDecos(state.farm.decos); markDirty();
        }
        return;
      }
      if (drag.prop) { // 소품 옮기기
        const gp = world.screenToGround(e.clientX, e.clientY);
        if (gp && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 4) {
          drag.moved = true; state.farm.placements = state.farm.placements || {};
          state.farm.placements[drag.prop] = { x: clamp(gp.x - drag.offX, world.xMin + 1, world.xMax - 1), z: clampZ(gp.z - drag.offZ) };   // 마당 전체가 범위다
          layoutHome(); markDirty();
        }
        return;
      }
      // 닭 들어 올리기
      if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 6) {
        drag.moved = true; drag.b.carrying = true; drag.b.inCoop = false; setVisible(drag.b, true); setAnim(drag.b, 'carry', 99);
        if (isYoungling(drag.b)) { drag.b.d.stress = clamp(drag.b.d.stress + 30, 0, 100); showIcon(drag.b, '😣', 2000); peepSound(); momPanic(drag.b); }
        else if (drag.b.d.aff < 40 && Math.random() < 0.5) showIcon(drag.b, '😣', 1500);
      }
      if (drag.moved) {
        // 위로 크게 들어 올리면 공중으로, 아니면 바닥을 따라 앞뒤·좌우로 옮긴다.
        // (예전에는 언제나 들어 올리기여서 앞뒤로 옮길 수가 없었다)
        const lifted = (drag.sy - e.clientY) > 55;
        if (lifted) {
          const p = world.screenToPlaneZ(e.clientX, e.clientY, drag.b.z);
          if (p) { drag.b.x = clamp(p.x - drag.offX, world.xMin + XMARGIN, world.xMax - XMARGIN); drag.b.y = Math.max(0, p.y - height(drag.b) * 0.5); }
        } else {
          const g = world.screenToGround(e.clientX, e.clientY);
          if (g) { drag.b.x = clamp(g.x - drag.offX, world.xMin + XMARGIN, world.xMax - XMARGIN); drag.b.z = clampZ(g.z - (drag.offZ || 0)); drag.b.y = 0; }
        }
      }
      return;
    }
    const dtm = Math.max(16, now() - (mouse.movedAt || now()));
    const mvx = (e.clientX - mouse.x) / dtm * 1000, mvy = (e.clientY - mouse.y) / dtm * 1000;
    checkCursorScare(e.clientX, e.clientY, mvx, mvy);
    trackLure(e.clientX, e.clientY, Math.hypot(mvx, mvy));
    mouse = { x: e.clientX, y: e.clientY, movedAt: now() };
    const hit = visible ? world.pick(e.clientX, e.clientY) : null;
    const b = hit && hit.type === 'bird' ? birds.find((q) => q.d.id === hit.id) : null;
    hoverId = b ? b.d.id : null;
    hoverProp = hit && hit.type === 'prop' ? hit.name : null;
    hoverPig = hit && hit.type === 'pig' ? hit.id : null;
    const hoverPoop = hit && hit.type === 'poop';
    if (b && b.d.stage !== 'egg') rubTick(b, e.clientX); else if (rub.id && now() - rub.lastT > 400) rubEnd();
    if (hoverPoop) { const e2 = ENT.get(hit.id); propTag.textContent = e2 && e2.cecal ? '💩 맹장 똥 — 흐물흐물하고 냄새가 나지만 정상이에요 (클릭·드래그로 치우기)' : '💩 똥 — 클릭하거나 드래그해서 치우세요'; propTag.style.display = ''; propTag.style.left = e.clientX + 'px'; propTag.style.top = (e.clientY - 14) + 'px'; }
    else if (hoverProp) { propTag.textContent = propLabel(hoverProp); propTag.style.display = ''; propTag.style.left = e.clientX + 'px'; propTag.style.top = (e.clientY - 14) + 'px'; }
    else propTag.style.display = 'none';
    setCur(b || hoverPig ? 'pet' : (hoverProp || hoverPoop) ? 'point' : 'open');
  });
  setInterval(() => { if (rub.id && now() - rub.lastT > 700) rubEnd(); }, 300);
  setInterval(() => { if (birds.length && state.onboarded) nudge(); }, 20000);
  setInterval(() => tellOnce(), 15000);
  setTimeout(() => tellOnce(), 6000);          // 새 소식은 들어오자마자 (15초는 아이에게 길다)
  canvas.addEventListener('mousemove', (e) => { if (digging && Math.hypot(e.clientX - digging.px, e.clientY - digging.py) > 8) cancelDig(); });
  addEventListener('mouseup', () => cancelDig());
  addEventListener('blur', () => { cancelDig(); if (drag && drag.lifted) { pigSys.drop(); drag = null; } });   // 창을 벗어나면 들고 있던 새끼를 내려놓는다
  setInterval(refreshTemp, 1000);          // 병아리가 움직이면 온도도 바뀐다
  canvas.addEventListener('mousedown', (e) => {
    const b = birdAt(e.clientX, e.clientY);
    if (e.button === 2) return;
    if (!b) {
      const pg = world.pick(e.clientX, e.clientY);
      if (pg && pg.type === 'pig') { drag = { pig: pg.id, sx: e.clientX, sy: e.clientY, moved: false }; setCur('pet'); return; }
      const pp = poopAt(e.clientX, e.clientY);
      if (pp) { sweep(pp); drag = { sweeping: true, sx: e.clientX, sy: e.clientY }; setCur('grab'); return; }
      const dc = world.pick(e.clientX, e.clientY);
      if (dc && dc.type === 'deco') {
        const d0 = state.farm.decos.find((q) => q.uid === dc.uid);
        const gp0 = world.screenToGround(e.clientX, e.clientY);
        if (d0) { drag = { deco: d0, sx: e.clientX, sy: e.clientY, offX: gp0 ? gp0.x - d0.x : 0, offZ: gp0 ? gp0.z - d0.z : 0, moved: false }; setCur('grab'); return; }
      }
      const pr = propAt(e.clientX, e.clientY);
      if (pr === 'wormbucket' && propPartAt(e.clientX, e.clientY) === 'worms') {
        // 통 위의 벌레를 집으면 그대로 끌고 다닌다. 통 몸통을 잡으면 통이 움직인다.
        if (spawnWorm(e.clientX, e.clientY)) { drag = { worm: true, sx: e.clientX, sy: e.clientY }; setCur('grab'); }
      }
      else if (pr) { const gp = world.screenToGround(e.clientX, e.clientY), L = home()[pr]; drag = { prop: pr, sx: e.clientX, sy: e.clientY, offX: gp ? gp.x - L.x : 0, offZ: gp ? gp.z - L.z : 0, moved: false }; setCur('grab'); }
      else {
        // 빈 땅을 끌면 화면이 따라온다 — 확대했을 때만. 다 보이는 상태에서 밀면 오히려 헷갈린다.
        // 누르기만 하고 놓으면 예전처럼 메뉴가 닫힌다 (mouseup 에서 moved 를 본다).
        const gp = world.view.zoom > 1.05 ? world.screenToGround(e.clientX, e.clientY) : null;
        if (tryHideAt(e.clientX, e.clientY)) return;          // 고구마를 묻는 중이면 파지 않고 묻는다
        startDig(e.clientX, e.clientY);          // 꾹 누르고 있으면 판다 — 움직이면 취소되고 화면 옮기기가 된다
        if (gp) { drag = { pan: true, sx: e.clientX, sy: e.clientY, gx: gp.x, gz: gp.z, moved: false }; setCur('grab'); }
        else closePanel();
      }
      return;
    }
    const p = world.screenToPlaneZ(e.clientX, e.clientY, b.z);
    const g0 = world.screenToGround(e.clientX, e.clientY);
    drag = { b, offX: p ? p.x - b.x : 0, offZ: g0 ? g0.z - b.z : 0, sx: e.clientX, sy: e.clientY, moved: false };
    setCur('grab');
  });
  addEventListener('mouseup', () => {
    if (!drag) return;
    if (drag.sweeping) { drag = null; setCur('open'); return; }
    if (drag.pig) {
      if (drag.lifted) { const r = pigSys.drop(); if (r === 'warm') toast('🐷 따뜻한 보온등 밑에서 새끼 돼지가 몸을 웅크려요', false, 4500); }
      else if (!drag.moved) pigSys.touch(drag.pig);
      drag = null; setCur('pet'); return;
    }
    if (drag.pan) { if (!drag.moved) closePanel(); else markDirty(); drag = null; setCur('open'); return; }
    if (drag.deco) {
      // 끌지 않고 눌렀다 떼면 '치울까?' 하고 묻는다 (마당에서 빼는 유일한 길)
      if (!drag.moved) {
        const d0 = drag.deco, it = SHOP.get('deco', d0.kind);
        // 할머니가 묻는다 — confirm() 은 내장 브라우저에서 막히면 '아니요'가 되어 버린다
        grannySay(`${it ? it.icon + ' ' + it.name : '장식'}을(를) 보관함에 넣어 둘까요?\n가게에서 언제든 공짜로 다시 꺼낼 수 있어요.`,
          [{ label: '넣어 둘래요', primary: true, fn: () => { grannyHide(); storeDeco(d0.kind, d0.uid); } },
           { label: '그냥 둘래요', fn: grannyHide }], 'think');
      } else toast('📦 자리를 옮겼어요');
      drag = null; setCur('open'); return;
    }
    if (drag.worm) { if (worm) worm.held = false; drag = null; setCur('open'); return; }
    if (drag.prop) {
      // 벌레통은 눌렀다 떼면 벌레가 나오고, 끌면 통이 움직인다
      if (!drag.moved) { if (drag.prop === 'wormbucket') toast('🪱 통 위의 벌레를 집어서 끌어다 놓으세요', false, 5000); else propClick(drag.prop); }
      else toast('📦 자리를 옮겼어요');
      drag = null; setCur('point'); return;
    }
    const b = drag.b;
    if (drag.moved) {
      b.carrying = false; b.d.x = toFrac(b.x); b.d.z = b.z; b.targetX = null;
      if (b.y > 0) { setAnim(b, 'fall', 99); b.vy = 0; } else decide(b);
      momRelief(b);
      markDirty();
    }
    else touch(b);
    drag = null; setCur('pet');
  });
  // ── 찾기: 그 아이에게 화면을 옮기고 잠시 따라다닌다 ──
  let follow = null;
  function followBird(b) {
    follow = { id: b.d.id, until: now() + 9000 };
    state.settings.zoom = clamp(Math.max(state.settings.zoom ?? 1, 1.7), 0.6, 2.4);
    hoverId = b.d.id;
    later(b, 9000, () => { if (hoverId === b.d.id) hoverId = null; });
    toast(`📍 ${b.d.name}(이)를 따라가요`, false, 3000);
    resize();
  }
  function tickFollow() {
    if (!follow) return;
    const b = birds.find((q) => q.d.id === follow.id);
    if (!b || now() > follow.until) { follow = null; return; }
    const v = world.view;
    v.tx += (b.x - v.tx) * 0.12;
    v.tz += (b.z - v.tz) * 0.12;
    panClamp(); world.fit(W, H);
  }

  // 확대·축소 — 커서 아래의 땅을 붙잡고 확대한다.
  // 그 지점이 제자리에 있어야 '확대'로 느껴진다. 예전에는 화면이 통째로 미끄러졌다.
  // 바라보는 지점은 언제나 마당 안에 있어야 한다.
  // 안 그러면 아이가 빈 구석을 확대하다 닭을 잃어버린다.
  function panClamp() {
    const v = world.view;
    v.tx = clamp(v.tx, world.xMin + 2, world.xMax - 2);
    v.tz = clamp(v.tz, world.zMin + 2, world.zMax - 2);
  }
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault(); follow = null;
    const z0 = world.view.zoom;
    const z1 = clamp(z0 * (e.deltaY > 0 ? 0.9 : 1.111), 0.6, 2.4);
    if (Math.abs(z1 - z0) < 0.001) return;
    const before = world.screenToGround(e.clientX, e.clientY);
    state.settings.zoom = z1; world.view.zoom = z1; world.fit(W, H);
    const after = world.screenToGround(e.clientX, e.clientY);
    if (before && after) { world.view.tx += before.x - after.x; world.view.tz += before.z - after.z; panClamp(); }
    markDirty(); resize();
  }, { passive: false });

  // 시점 — 오른쪽 버튼을 누른 채 위아래로. 마당은 가만히 있고 카메라만 돈다.
  let tilt = null;
  canvas.addEventListener('mousedown', (e) => { if (e.button === 2) { follow = null; tilt = { y: e.clientY, from: world.view.elev }; e.preventDefault(); } });
  addEventListener('mousemove', (e) => {
    if (!tilt) return;
    const v = clamp(tilt.from + (e.clientY - tilt.y) * 0.16, 16, 55);
    if (Math.abs(v - world.view.elev) < 0.15) return;
    state.settings.elev = v; resize();
  });
  addEventListener('mouseup', () => { if (tilt) { tilt = null; markDirty(); } });

  // ── 손가락(터치 화면) ──
  // 마우스 코드를 그대로 쓴다 — 손가락 하나는 마우스 하나처럼 옮겨 준다.
  //   누르기 = 클릭(쓰다듬기·채우기)   끌기 = 끌기(닭·기구 옮기기, 확대했을 때 화면 옮기기)
  //   빈 땅 꾹 = 땅 파기   두 번 톡톡 = 휘파람   모이통 꾹 = 사료 바꾸기(마우스의 오른쪽 버튼)
  //   두 손가락 벌리기·오므리기 = 확대·축소   두 손가락 위아래 = 시점
  // 닭 위를 꾹 누르는 것은 아무 일도 없다 — 마우스 오른쪽 버튼(야단치기)을 손가락에 주면
  // 닭을 오래 만지는 아이가 뜻하지 않게 닭을 혼내게 된다.
  const TOUCH_LONG = 600;
  let touch1 = null, pinch = null, lastTap = null;
  const fireMouse = (type, x, y, target) => (target || canvas).dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y, button: 0, buttons: type === 'mouseup' ? 0 : 1, bubbles: true, cancelable: true }));
  canvas.style.touchAction = 'none';            // 브라우저가 화면을 스크롤·확대하지 않게
  canvas.addEventListener('touchstart', (e) => {
    e.preventDefault();
    if (e.touches.length === 1 && !pinch) {
      const t = e.touches[0];
      touch1 = { x0: t.clientX, y0: t.clientY, x: t.clientX, y: t.clientY, t0: now(), moved: false, long: null };
      fireMouse('mousemove', t.clientX, t.clientY);
      fireMouse('mousedown', t.clientX, t.clientY);
      // 모이통을 꾹 — 사료 바꾸기
      const pr = propAt(t.clientX, t.clientY);
      if (pr === 'feeder' || pr === 'feeder2') {
        touch1.long = setTimeout(() => {
          if (!touch1 || touch1.moved) return;
          drag = null; setCur('open'); cycleFeed(pr); touch1.used = true;
        }, TOUCH_LONG);
      }
    } else if (e.touches.length === 2) {
      // 두 번째 손가락 — 하던 끌기를 거두고 확대·시점으로
      if (touch1) { clearTimeout(touch1.long); cancelDig(); drag = null; touch1 = null; }
      const [a, b2] = [e.touches[0], e.touches[1]];
      pinch = { d: Math.hypot(a.clientX - b2.clientX, a.clientY - b2.clientY), y: (a.clientY + b2.clientY) / 2, elev: world.view.elev };
    }
  }, { passive: false });
  canvas.addEventListener('touchmove', (e) => {
    e.preventDefault();
    if (pinch && e.touches.length >= 2) {
      const [a, b2] = [e.touches[0], e.touches[1]];
      const d = Math.hypot(a.clientX - b2.clientX, a.clientY - b2.clientY);
      const cx = (a.clientX + b2.clientX) / 2, cy = (a.clientY + b2.clientY) / 2;
      // 벌린 만큼 휠을 한 칸씩 굴린다 (확대 코드를 그대로 쓴다 — 누른 곳을 붙잡고 확대한다)
      while (d / pinch.d > 1.1) { canvas.dispatchEvent(new WheelEvent('wheel', { clientX: cx, clientY: cy, deltaY: -1, bubbles: true, cancelable: true })); pinch.d *= 1.1; }
      while (d / pinch.d < 0.9) { canvas.dispatchEvent(new WheelEvent('wheel', { clientX: cx, clientY: cy, deltaY: 1, bubbles: true, cancelable: true })); pinch.d *= 0.9; }
      // 두 손가락을 함께 위아래로 — 시점
      const v = clamp(pinch.elev + (cy - pinch.y) * 0.16, 16, 55);
      if (Math.abs(v - world.view.elev) >= 0.15) { state.settings.elev = v; resize(); }
      return;
    }
    if (!touch1 || !e.touches.length) return;
    const t = e.touches[0];
    touch1.x = t.clientX; touch1.y = t.clientY;
    if (Math.hypot(t.clientX - touch1.x0, t.clientY - touch1.y0) > 10) { touch1.moved = true; clearTimeout(touch1.long); }
    fireMouse('mousemove', t.clientX, t.clientY);      // 캔버스에서 쏜다 — 땅 파기 취소가 캔버스에서 듣는다 (창까지 올라간다)
  }, { passive: false });
  function touchEnd(e) {
    e.preventDefault();                          // 브라우저가 뒤따라 보내는 가짜 마우스 클릭을 막는다 (두 번 눌리지 않게)
    if (pinch) { if (e.touches.length < 2) { pinch = null; markDirty(); } return; }
    if (!touch1) return;
    const t = touch1; touch1 = null;
    clearTimeout(t.long);
    if (!t.used) fireMouse('mouseup', t.x, t.y, window);
    // 두 번 톡톡 — 휘파람 (마우스의 더블클릭)
    const quick = !t.moved && !t.used && now() - t.t0 < 350;
    if (quick && lastTap && now() - lastTap.at < 380 && Math.hypot(t.x - lastTap.x, t.y - lastTap.y) < 30) {
      canvas.dispatchEvent(new MouseEvent('dblclick', { clientX: t.x, clientY: t.y, bubbles: true }));
      lastTap = null;
    } else lastTap = quick ? { x: t.x, y: t.y, at: now() } : null;
    // 손가락을 떼면 '커서'도 사라진다 — 안 그러면 닭들이 아무도 없는 자리를 계속 궁금해한다
    setTimeout(() => { if (!touch1) { mouse = { x: -1, y: -1, movedAt: 0 }; propTag.style.display = 'none'; hoverId = null; } }, 400);
  }
  canvas.addEventListener('touchend', touchEnd, { passive: false });
  canvas.addEventListener('touchcancel', touchEnd, { passive: false });

  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    // 모이통을 오른쪽 버튼으로 누르면 사료가 바뀐다 (메뉴를 열지 않고)
    const pr = propAt(e.clientX, e.clientY);
    if (pr === 'feeder' || pr === 'feeder2') { cycleFeed(pr); return; }
    const b = birdAt(e.clientX, e.clientY); if (!b || b.d.stage === 'egg') return;
    scold(b);
  });
  function scold(b) {
    b.inCoop = false; setVisible(b, true); b.targetX = null; b.callTarget = null;
    affect(b, -6 * trait(b).flee); b.d.happy = clamp(b.d.happy - 4, 10, 100); b.d.stress = clamp(b.d.stress + 40, 0, 100);
    setAnim(b, 'scold', 0.9); if (grounded(b)) b.vy = 2.5; showIcon(b, '💢', 900);
    soundAlarm('ground', b.x, b.z, 7);
    b.scolds = (b.scolds || 0) + 1; setTimeout(() => { b.scolds = Math.max(0, (b.scolds || 1) - 1); }, 60000);
    if (b.scolds >= 3) { later(b, 1000, () => burst(b, 'wail')); return; }
    later(b, 900, () => { if (b.anim === 'scold' || b.anim === 'idle') { showIcon(b, pick(['😢', '😳', '🥺']), 2200); const away = mouse.x >= 0 ? Math.sign(b.x - (world.screenToGround(mouse.x, mouse.y) || { x: b.x }).x) || 1 : b.dir; goTo(b, b.x + away * rand(3, 6) * trait(b).flee, 'walk'); b.fleeing = true; } });
    renderCoop();
  }
  canvas.addEventListener('dblclick', (e) => {
    const b = birdAt(e.clientX, e.clientY);
    if (b) { selectedId = b.d.id; if (b.d.stage === 'egg') { openPanel('coop'); return; } showIcon(b, '📣', 2000); const n = callFlock(b.x, b.z, b); toast(n ? `📣 ${b.d.name}(이)가 친구들을 불렀어요` : `📣 ${b.d.name}: 올 친구가 없네요`); return; }
    // 빈 땅을 두 번 누르면 휘파람 — 그 자리로 부른다.
    // 메뉴에서 버튼을 찾는 것보다, 부르고 싶은 자리를 바로 짚는 편이 빠르다.
    if (poopAt(e.clientX, e.clientY) || propAt(e.clientX, e.clientY)) return;
    whistleAt(e.clientX, e.clientY);
  });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') { closePanel(); $('#journalModal').classList.add('hidden'); $('#shopModal').classList.add('hidden'); $('#chalModal').classList.add('hidden'); grannyHide(); } });
  // 창 바깥(어두운 곳)을 누르면 닫힌다 — ✕ 를 못 찾는 아이가 있다
  for (const id of ['#journalModal', '#chalModal']) $(id).addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.classList.add('hidden'); });
  function treat(b) {
    const k = b.d.sick && b.d.sick.type;
    if (k === 'pasty') { HLT.cure(b.d); showIcon(b, '✨', 3000); toast(`💧 ${b.d.name}(이)의 엉덩이를 닦아 줬어요. 다 나았어요`, true, 7000); markDirty(); renderCoop(); return true; }
    if (k === 'cold') { toast(`🥶 ${b.d.name}(이)는 따뜻하게 해 줘야 나아요. 보온등을 켜고 온도를 맞춰 주세요`, false, 8000); return false; }
    if (k === 'cocci') { toast(`🩸 콕시듐증은 약이 필요해요. 닭장 메뉴에서 약을 사서 물에 타 주세요`, false, 8000); return false; }
    if (k === 'crop') { toast(`🚫 하루 동안 사료를 끊고 물만 주면 나아요. 그릿도 사 두세요`, false, 8000); return false; }
    return false;
  }

  // ── 행동 도감 ──
  // 닭이 무언가 하는 순간 클릭하면 모인다. 처음 보면 1코인과 함께 '왜 그러는지'를 알려 준다.
  // 이미 본 행동은 코인 없이 설명만 다시 — 클릭이 곧 '지금 뭐 해?'라는 질문이 된다.
  const DEX = TP.dex, QUIZ = TP.quiz;
  const DEX_GRACE = 1500;                  // 방금 끝난 행동도 이만큼은 봐준다 (아이 손은 닭보다 느리다)
  function dexOf(b) {
    let e = DEX.match(b.anim, b.d.stage);
    if (!e && b.prevAnim && now() - (b.prevAnimAt || 0) < DEX_GRACE) e = DEX.match(b.prevAnim, b.d.stage);
    return e;
  }
  function dexSpot(b) {
    if (b.d.stage === 'egg') return null;
    const e = dexOf(b);
    if (!e) return null;
    if (!state.dex[e.id]) {
      state.dex[e.id] = { day: today(), by: b.d.name };
      state.coins += 1; markDirty(); renderCoop(); chime();
      toast(`📔 새 행동 발견! ${e.icon} ${e.name}  +1🪙  (${dexCount()}/${dexList().length})`, true, 6000);
      toast(e.why, false, 9000);
      return 'new';
    }
    if (now() - (b.dexSaidAt || 0) > 6000) { b.dexSaidAt = now(); toast(`${e.icon} ${b.d.name}: ${e.name} — ${e.why}`, false, 6000); }
    return 'seen';
  }
  // 이 농장에서 볼 수 있는 칸 — 돼지 칸은 돼지를 들인 농장에서만
  const dexList = () => DEX.LIST.filter((e) => !e.animal || (e.animal === 'pig' && pigSys.on()));
  const dexCount = () => dexList().filter((e) => state.dex[e.id]).length;

  // ── 땅 파기 ──
  // 빈 땅을 꾹 누르고 있으면 흙이 튀다가 가끔 지렁이가 나온다. 끌면 파기가 아니라 화면 옮기기다.
  // 하루에 찾을 수 있는 수는 정해져 있다 — 지렁이가 끝없이 나오면 또 10분 만에 할 게 없어진다.
  const DIG_HOLD = 1100;                   // 이만큼 누르고 있으면 한 번 판다 (ms)
  const DIG_MAX = 5;                       // 하루에 찾는 지렁이
  const DIG_CHANCE = 0.4;
  const DIG_PITY = 3;                      // 이만큼 연달아 허탕이면 다음엔 꼭 나온다 (운이 나빠 포기하지 않게)
  let digging = null;
  function inYard(x, z) { return x > world.xMin + 0.6 && x < world.xMax - 0.6 && z > world.zMin + 0.6 && z < world.zMax - 0.6; }
  function startDig(px, py) {
    const g = world.screenToGround(px, py);
    if (!g || !inYard(g.x, g.z)) return false;
    const me = digging = { px, py, x: g.x, z: g.z, t0: now(), lastPuff: 0 };
    // 호미 모양은 시간으로 바꾼다 — 화면 그리기에 맡기면 느린 크롬북에서 한참 늦게 바뀐다
    setTimeout(() => { if (digging === me && !me.hoe) { me.hoe = true; setCur('hoe'); } }, 250);
    return true;
  }
  function cancelDig() { if (digging && digging.hoe && curKind === 'hoe') setCur('open'); digging = null; }
  function tickDig() {
    if (!digging) return;
    const t = now() - digging.t0;
    if (t > 250 && !digging.hoe) { digging.hoe = true; setCur('hoe'); }
    if (t > 250 && now() - digging.lastPuff > 170) { world.puff(digging.x, digging.z, 3, 0.3, 0x9A7A55); digging.lastPuff = now(); }
    if (t >= DIG_HOLD) { const d = digging; digging = null; digAt(d.x, d.z); setTimeout(() => { if (curKind === 'hoe') setCur('open'); }, 350); }
  }
  function digToday() {
    if (state.dig.day !== today()) state.dig = { day: today(), found: 0, tries: 0, miss: 0 };
    return state.dig;
  }
  function digAt(x, z, force) {
    const dg = digToday();
    dg.tries += 1;
    world.puff(x, z, 9, 0.55, 0x8B6B47);
    if (dg.found >= DIG_MAX) { markDirty(); toast('🕳️ 흙만 나왔어요. 오늘은 땅속 벌레가 다 숨었나 봐요 — 내일 또 파 보세요', false, 6000); return 'done'; }
    const hit = force === true || (force !== false && (Math.random() < DIG_CHANCE || dg.miss >= DIG_PITY));
    if (!hit) {
      dg.miss += 1; markDirty();
      toast(pick(['🕳️ 흙만 나왔어요. 조금 옆을 파 볼까요?', '🪨 작은 돌멩이! 닭은 이런 돌을 삼켜서 모래주머니에서 먹이를 갈아요', '🌱 풀뿌리만 나왔어요. 한 번 더!']), false, 4500);
      // 두 번 허탕이면 할머니가 흙 속 퀴즈를 낸다 — 맞히면 그 자리에 지렁이 (아이 편지, 2026-10-03). 하루 두 번까지.
      if (dg.miss === 2 && (dg.quiz || 0) < 2 && QUIZ.READY && force !== false && $('#granny').classList.contains('hidden') && !talking && stepIdx < 0) {
        dg.quiz = (dg.quiz || 0) + 1; markDirty();
        setTimeout(() => soilQuiz(x, z), 700);
      }
      return 'miss';
    }
    dg.found += 1; dg.miss = 0; questAct('dig'); markDirty();
    if (!worm) {
      const m = world.makeWorm(); world.scene.add(m.group);
      worm = { model: m, x: clamp(x, world.xMin + XMARGIN, world.xMax - XMARGIN), y: 0, z: clampZ(z), held: false, vy: 0, bornAt: now(), escapes: 0, dir: rand(0, Math.PI * 2), turnAt: 0, dartUntil: 0 };
      toast(`🪱 지렁이다! 닭들이 알아챘어요 (오늘 ${dg.found}/${DIG_MAX})`, true, 5000);
      for (const b of birds) if (eligible(b)) decide(b);
    } else {
      state.worms = Math.min(12, state.worms + 1); world.setWormCount(state.worms); renderCoop();
      toast(`🪱 지렁이를 찾아 벌레통에 넣었어요 (오늘 ${dg.found}/${DIG_MAX})`, false, 5000);
    }
    return 'worm';
  }

  // 흙 속 퀴즈 — 코인은 없고, 맞히면 지렁이가 나온다. 틀려도 잃는 것은 없다(계속 파면 세 번째 허탕 뒤엔 꼭 나온다).
  function soilQuiz(x, z) {
    if (!$('#granny').classList.contains('hidden') || talking) return null;
    const dg = digToday(), pool = QUIZ.Q.filter((q) => q.animal === 'soil');
    const fresh = pool.filter((q) => !(dg.soil || []).includes(q.id));
    const item = pick(fresh.length ? fresh : pool);
    const order = [0, 1, 2, 3].sort(() => Math.random() - 0.5);
    const answer = (i) => {
      dg.soil = (dg.soil || []).concat(item.id); markDirty();
      const right = i === item.a;
      grannySay(`${right ? '맞았어요! 바로 거기를 다시 파 보세요.' : `아쉽네요. 답은 「${item.c[item.a]}」예요.`}\n${item.why}`,
        [{ label: right ? '🪱 파 볼래요!' : '계속 파 볼래요', primary: true, fn: () => { grannyHide(); if (right && digToday().found < DIG_MAX) digAt(x, z, true); } }], right ? 'proud' : 'think');
    };
    grannySay(`흙 속 퀴즈! 맞히면 지렁이가 숨은 곳을 알려 드릴게요.\n${item.q}`, [...order.map((i) => ({ label: item.c[i], fn: () => answer(i) })), { label: '그냥 팔래요', fn: grannyHide }], 'think');
    return item.id;
  }

  // ── 코인이 모자랄 때 — 그 아이가 지금 할 수 있는 길만 알려 준다 ──
  // 예전에는 늘 "달걀을 팔아 보세요"였다. 병아리로 막 시작한 아이에게는 팔 달걀이 없다.
  function coinWays() {
    const ways = [];
    if (state.allowance.day !== today() && birds.some((b) => b.d.stage !== 'egg')) ways.push('모든 닭에게 모이와 물을 챙겨 주면 하루 한 번 용돈을 드려요');
    if (dexCount() < dexList().length) ways.push('닭이 무언가 하는 순간 클릭하면 행동 도감이 채워지고 코인이 생겨요');
    if (QUIZ.READY && quizLeft() > 0) ways.push('숲지기 퀴즈를 맞혀 보세요');
    if (state.basket > 0) ways.push('달걀 바구니를 눌러 달걀을 팔 수 있어요');
    else if (birds.some((b) => b.d.stage === 'hen')) ways.push('암탉이 알을 낳으면 팔 수 있어요');
    return ways;
  }
  function coinShort(need) {
    const ways = coinWays();
    toast(`🪙 코인이 모자라요${need ? ` (${need}개 필요)` : ''}`, false, 6000);
    if (ways.length) toast('💡 ' + ways.slice(0, 2).join('\n💡 '), false, 8000);
    else toast('💡 오늘은 코인을 다 모았어요. 내일 또 돌봐 주세요', false, 6000);
  }

  // ── 할머니 퀴즈 ── (QUIZ.READY 가 false 면 나오지 않는다 — 문항 검토 전)
  function quizToday() {
    if (state.quiz.day !== today()) { state.quiz.day = today(); state.quiz.n = 0; }
    return state.quiz;
  }
  function quizLeft() { return Math.max(0, QUIZ.PER_DAY - quizToday().n); }
  function askQuiz(force) {
    if (!QUIZ.READY && !force) return null;
    const qs = quizToday();
    if (qs.n >= QUIZ.PER_DAY) { grannySay('오늘 문제는 다 풀었어요! 내일 또 재미있는 퀴즈로 만나요.', [{ label: '네!', primary: true, fn: grannyHide }], 'smile'); return null; }
    const allQ = QUIZ.Q.filter((x) => !x.animal || (x.animal === 'pig' && pigSys.on()));   // 돼지 문제는 돼지를 들인 농장에서만
    let pool = allQ.filter((x) => !qs.done.includes(x.id));
    if (!pool.length) { qs.done = []; pool = allQ.slice(); }
    const item = pick(pool);
    const order = [0, 1, 2, 3].sort(() => Math.random() - 0.5);
    const answer = (i) => {
      qs.n += 1; qs.done.push(item.id);
      const right = i === item.a;
      if (right) state.coins += 1;
      markDirty(); renderCoop();
      const more = qs.n < QUIZ.PER_DAY;
      grannySay(`${right ? '맞았어요! 🪙 1코인' : `아쉽네요. 답은 「${item.c[item.a]}」예요.`}\n${item.why}`,
        [more ? { label: '다음 문제', primary: true, fn: () => askQuiz(force) } : { label: '내일 또 풀래요', primary: true, fn: grannyHide },
         ...(more ? [{ label: '그만할래요', fn: grannyHide }] : [])], right ? 'proud' : 'think');
    };
    grannySay(`숲지기 다람의 생태 퀴즈 (${qs.n + 1}/${QUIZ.PER_DAY})\n${item.q}`, order.map((i) => ({ label: item.c[i], fn: () => answer(i) })), 'think');
    return item.id;
  }

  // ── 할머니가 한 번씩만 알려 주는 것 ──
  // 용돈 조건과 도감은 알려 주지 않으면 아이들이 끝내 모른다 (실제로 "코인 어떻게 얻어요?"가 나왔다).
  function tellOnce() {
    if (!state.onboarded || talking || !$('#granny').classList.contains('hidden')) return;
    if (resting()) return;                          // 닭들이 자는 동안(아무도 안 볼 때)은 말을 걸지 않는다
    if (!birds.some((b) => b.d.stage !== 'egg') && !(TP.news && TP.news.since(state.newsSeen).length)) return;
    const t = state.told;
    // 새로 생긴 것 — 업데이트 뒤 처음 한 번
    const fresh = TP.news ? TP.news.since(state.newsSeen) : [];
    if (fresh.length) {
      const items = [].concat(...fresh.map((n) => n.items)).slice(0, 8);
      state.newsSeen = TP.news.latest(); markDirty();
      grannySay('숲마당에 새로 생긴 소식이 있어요!\n\n' + items.map((x) => '• ' + x).join('\n'), [{ label: '찾아볼게요!', primary: true, fn: grannyHide }], 'smile');
      return;
    }
    if (!t.allowance) {
      t.allowance = now(); markDirty();
      grannySay('모든 닭에게 모이와 물을 챙겨 주면, 하루 한 번 용돈을 드려요.\n그 코인으로 벌레도 사고 숲마당도 꾸밀 수 있어요.', [{ label: '네!', primary: true, fn: grannyHide }], 'smile');
      return;
    }
    // 수탉이 처음 생기면 — 수탉이 하는 일을 알려 준다 (수탉이 '할 줄 아는 게 없다'는 편지, 2026-10-13)
    if (!t.rooster && birds.some((b) => b.d.stage === 'rooster' && !b.visitor)) {
      t.rooster = now(); markDirty();
      grannySay('우리 숲마당에 수탉이 왔어요!\n수탉이 있어야 암탉이 낳은 알이 병아리가 돼요.\n\n수탉은 이런 일을 해요.\n1. 꼬끼오 — "여기는 우리 마당이야" 하고 알려요\n2. 망보기 — 다들 먹을 때 고개 들고 지켜요\n3. 꾹꾹 부르기 — 먹이를 찾으면 자기는 안 먹고 식구들을 불러요\n\n(그 순간을 눌러 도감을 채우면 1코인씩!)', [{ label: '찾아볼게요', primary: true, fn: grannyHide }], 'smile');
      return;
    }
    if (!t.dex && now() - t.allowance > 3 * 60 * 1000) {
      t.dex = now(); markDirty();
      grannySay('닭이 무엇을 하는지 가만히 보다가 그 순간을 눌러 보세요.\n모래 목욕, 깃털 다듬기, 기지개처럼 처음 보는 행동을 찾으면 도감에 적히고 1코인을 받아요.', [{ label: '찾아볼게요', primary: true, fn: grannyHide }], 'smile');
    }
  }

  function touch(b) {
    selectedId = b.d.id;
    dexSpot(b);
    if (b.d.sick && treat(b)) return;
    if (b.d.stage === 'egg') { b.f = 1; b.wobbleUntil = performance.now() / 1000 + 1; setAnim(b, 'egg', 1.5); showIcon(b, '✨', 1500); return; }
    if (now() - (b.lastPet || 0) > 20000) { b.d.happy = clamp(b.d.happy + 3, 0, 100); b.d.pets += 1; b.lastPet = now(); affect(b, 1.5 * trait(b).affGain); markDirty(); }
    b.inCoop = false; setVisible(b, true); if (b.d.brooding) { showIcon(b, '❤️'); return; }
    jump(b, 240); showIcon(b, '❤️');
  }

  // ---- 소리 ----
  let audio = null;
  const ac = () => (audio = audio || new (window.AudioContext || window.webkitAudioContext)());
  function tone(...a) {
    const [f0, f1, t0, dur, type = 'triangle', vol = 0.2] = a;
    const o = ac().createOscillator(), g = ac().createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t0); o.frequency.linearRampToValueAtTime(f1, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(ac().destination); o.start(t0); o.stop(t0 + dur + 0.05);
  }
  function chime() { if (!state.settings.sound) return; try { const t = ac().currentTime; [523, 659, 784].forEach((f, i) => tone(f, f, t + i * 0.18, 0.5)); } catch (_) {} }
  function sweepSound() { if (!state.settings.sound) return; try { const t = ac().currentTime; tone(2200, 700, t, 0.09, 'triangle', 0.09); } catch (_) {} }
  function pipSound() { if (!state.settings.sound) return; try { const t = ac().currentTime; for (let i = 0; i < 3; i++) tone(1400, 900, t + i * 0.13, 0.06, 'square', 0.07); } catch (_) {} }
  function peepSound() { if (!state.settings.sound) return; try { const t = ac().currentTime; [880, 1180, 980, 1320].forEach((f, i) => tone(f, f * 1.15, t + i * 0.16, 0.13, 'sine', 0.13)); } catch (_) {} }
  function crowSound() { if (!state.settings.sound) return; try { const t = ac().currentTime; tone(520, 620, t, 0.18, 'sawtooth', 0.12); tone(700, 760, t + 0.2, 0.18, 'sawtooth', 0.12); tone(880, 980, t + 0.4, 0.35, 'sawtooth', 0.14); tone(760, 520, t + 0.78, 0.5, 'sawtooth', 0.1); } catch (_) {} }
  // 수탉은 항상 서열 1위부터 내림차순으로 이어 운다. 1위가 없으면 2위가 첫 울음을 맡는다.
  function crowChain(announce) {
    const roosters = birds.filter((q) => q.d.stage === 'rooster' && eligible(q)).sort((a, c) => rank(c) - rank(a));
    if (!roosters.length) return 0;
    roosters.forEach((r, i) => {
      later(r, i * 1600, () => {
        if (!eligible(r)) return;
        r.inCoop = false; setVisible(r, true); r.targetX = null;
        setAnim(r, 'crow', 2.4); crowSound(); startleKids(r);
        if (i === 0 && announce) toast('🐓 꼬끼오! 좋은 아침이에요', true, 6000);
        else if (i > 0) showIcon(r, '🎵', 2000);
      });
    });
    return roosters.length;
  }
  function morningCrow() {
    if (state.lastCrow === today()) return;
    if (crowChain(true)) { state.lastCrow = today(); markDirty(); }
  }

  // ---- 패널 ----
  const panel = $('#panel');
  function openPanel(tab) { panel.classList.remove('hidden'); document.body.classList.add('menuOpen'); if (tab) showTab(tab); renderCoop(); renderSettings(); }
  function closePanel() { panel.classList.add('hidden'); document.body.classList.remove('menuOpen'); }
  function togglePanel() { if (panel.classList.contains('hidden')) openPanel(); else closePanel(); }
  function showTab(name) { $$('.tabs button[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === name)); $$('section.tab').forEach((s) => s.classList.toggle('active', s.dataset.tab === name)); }
  $$('.tabs button[data-tab]').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
  $('#closePanel').addEventListener('click', closePanel);

  const DOING = {
    idle: '두리번거리는 중', sit: '앉아 있는 중', walk: '산책 중', scratch: '땅을 긁는 중', peck: '땅을 쪼는 중',
    eat: '먹는 중', drink: '물 마시는 중', sleep: '자는 중', preen: '깃털을 다듬는 중', dustbath: '모래 목욕 중',
    sunbathe: '햇볕 쬐는 중', stretch: '기지개 켜는 중', flap: '날개를 퍼덕이는 중', frolic: '까불며 뛰는 중',
    brood: '알을 품는 중 🥚', gonest: '둥지로 가는 중', nuzzle: '새끼를 다독이는 중', huddle: '친구와 붙어 있는 중',
    crow: '우는 중 🐓', guard: '망을 보는 중', tidbit: '먹이를 알리는 중', roost: '홰에 앉아 있는 중',
    chase: '쫓아가는 중', beg: '조르는 중', jump: '폴짝', happy: '신난 중', ecstatic: '신나서 뛰는 중',
    wail: '엉엉 우는 중', sad: '시무룩한 중', stomp: '화난 중', scold: '혼나는 중', startle: '놀란 중',
    alert: '경계하는 중', crouch: '납작 엎드린 중', pet: '쓰다듬 받는 중', carry: '들려 있는 중', fall: '떨어지는 중',
    sick: '아파서 웅크린 중', pant: '더워서 헐떡이는 중', egg: '알 속에서 자라는 중', hatch: '알을 깨는 중 🐣',
    playhop: '껑충 노는 중', squat: '웅크린 중', follow: '엄마를 따라가는 중', gofeed: '밥 먹으러 가는 중',
    gowater: '물 마시러 가는 중', gocoop: '닭장으로 가는 중', godust: '모래밭으로 가는 중', gopeek: '살피러 가는 중',
    gowarm: '따뜻한 데로 가는 중', gocool: '시원한 데로 가는 중', golamp: '보온등으로 가는 중', gokid: '새끼에게 가는 중',
    panic: '새끼에게 달려가는 중', gohuddle: '친구에게 가는 중', goroof: '지붕에 오르는 중',
  };
  const doing = (b) => DOING[b.anim] || '';
  // ── 숫자 대신 말 ──
  // 게이지는 초등 저·중학년에게 읽히지 않는다. 물통이 비어 보이고 닭이 웅크린 것이 지표다.
  // 여기 카드에서도 숫자 대신 말로 적고, 숫자는 '자세히 보기'를 켠 사람에게만 보인다.
  const detailOn = () => !!(state.settings || {}).detail;
  function levelSay(v, words) {           // words = [바닥, 적음, 보통, 넉넉]
    const i = v < 12 ? 0 : v < 35 ? 1 : v < 70 ? 2 : 3;
    return words[i] + (detailOn() ? ` (${Math.round(v)}%)` : '');
  }
  // 이 닭이 지금 무엇을 바라는가 — 급한 것부터
  function needSay(d) {
    const out = [];
    if (d.sick) out.push('🤒 아파요');
    if (d.hurt) out.push('🤕 다쳤어요');
    if (d.hunger < 35) out.push('🌾 배가 고파요');
    if (d.thirst < 35) out.push('💧 목이 말라요');
    if ((d.clean ?? 85) < 40) out.push('🛁 꾀죄죄해요');
    if (d.energy < 25) out.push('😴 졸려요');
    if (d.stress > 50) out.push('😰 놀랐어요');
    if (d.boredom > 70) out.push('🥱 심심해요');
    if (!out.length) out.push(d.aff >= 70 ? '❤️ 기분이 좋아요' : '🙂 별일 없어요');
    return out.slice(0, 3).join(' · ');
  }
  const affSay = (v) => (v >= 70 ? '❤️ 나를 좋아해요' : v < 30 ? '😒 아직 서먹해요' : '🙂 조금씩 친해지는 중');

  let calmRestToastedDay = '';
  function renderGarden() {
    if (!GDN) return;
    const gm = GDN.summary(state, today());
    const stEl = $('#gardenStage'), cpEl = $('#gardenCompost'), vgEl = $('#gardenVeggies');
    if (stEl) stEl.textContent = gm.stageKo;
    if (cpEl) cpEl.textContent = `${gm.compost}개`;
    if (vgEl) vgEl.textContent = `${gm.veggies}개`;
    const bt = $('#btnGardenTend'), bh = $('#btnGardenHarvest'), bf = $('#btnGardenFeed');
    if (bt) bt.disabled = !gm.canTend;
    if (bh) bh.disabled = !gm.canHarvest;
    if (bf) bf.disabled = !gm.canFeed;
  }
  function feedVeggieTreat() {
    const res = GDN.feedVeggie(state, today());
    if (!res.ok) { toast(res.msg, false, 4000); return; }
    for (const b of birds) {
      if (b.visitor || b.d.stage === 'egg') continue;
      b.d.happy = clamp((b.d.happy || 50) + 12, 0, 100);
      b.d.health = clamp((b.d.health || 80) + 8, 0, 100);
      b.d.aff = clamp((b.d.aff || 0) + 4, 0, 100);
      showIcon(b, '🥬', 1200);
    }
    markDirty(); syncGarden(); renderCoop(); toast(res.msg, false, 4500);
  }
  function buildVisitorCard(b) {
    const card = document.createElement('div'); card.className = 'petCard visitorCard';
    card.innerHTML = `<div class="head"><span class="name">${esc(b.d.name)}</span><span class="sex">${esc(STAGE_KO[b.d.stage])} · 놀러 옴</span><span class="stage">${esc(doing(b))}</span></div>
      <div class="hint">친구네 닭이 오늘 하루 놀러 왔어요. 내일 집으로 돌아가요.${b.d.stage === 'rooster' ? ' 이 수탉이 머무는 동안 우리 알에서 병아리가 태어나요.' : ''}</div>
      <div class="actions"><button class="small" data-vact="find">📍 찾기</button><button class="small" data-vact="home">🏠 집으로 보내기</button></div>`;
    card.addEventListener('click', (e) => {
      const a = e.target.dataset && e.target.dataset.vact;
      if (a === 'find') { followBird(b); closePanel(); } else if (a === 'home') sendHome(b);
    });
    return card;
  }
  function onBirdCardClick(b, e) {
    const act = e.target.dataset && e.target.dataset.act; selectedId = b.d.id;
    if (act === 'brood') { broodTick(b); b.f = 1; b.wobbleUntil = performance.now() / 1000 + 1; setAnim(b, 'egg', 1.5); showIcon(b, '✨'); }
    else if (act === 'rename') askText('닭의 새 이름을 정해 주세요', b.d.name, { hint: '🔒 실명·전화번호 대신 동물 별명만 적어요 (최대 12자 · 코드 공유 시 별명 표시)', maxLength: 12 }).then((nm) => { if (nm && nm.trim()) { b.d.name = nm.trim().slice(0, 12); markDirty(); renderCoop(); } });
    else if (act === 'find') { b.inCoop = false; setVisible(b, true); if (b.d.stage !== 'egg') jump(b, 300); followBird(b); closePanel(); }
    else if (act === 'hat') { openShop('hat', b); return; }
    else if (act === 'release') { if (e.target.dataset.confirm) depart(b, 'retire'); else { e.target.dataset.confirm = '1'; e.target.textContent = '정말요? 한 번 더'; return; } }
    renderCoop();
  }
  function buildBirdCard(b) {
    const need = { egg: RULE.daysEgg, chick: RULE.daysChick, young: RULE.daysYoung }[b.d.stage];
    const n = daysCared(b);
    const card = document.createElement('div'); card.className = 'petCard' + (selectedId === b.d.id ? ' selected' : '');
    shotFor(b);
    const days = Math.max(1, Math.ceil((now() - b.d.born) / 86400000));
    const broodedToday = b.d.stage === 'egg' && ST.caredToday(b.d);
    const safeThumb = typeof b.thumb === 'string' && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i.test(b.thumb) ? esc(b.thumb) : '';
    const momName = esc((birds.find((h) => h.d.id === b.d.momId) || {}).d?.name || '떠남');
    card.innerHTML = `<div class="head"><span class="name">${esc(b.d.name)}</span><button class="iconBtn" data-act="rename" title="이름 바꾸기">✏️</button>
      <span class="sex ${sexKnown(b.d) ? esc(b.d.sex) : ''}">${esc(STAGE_KO[b.d.stage])}${esc(sexMark(b.d))}${b.d.old ? ' · 노년' : ''}</span><span class="stage">${esc(doing(b))}</span></div>
      <div class="head"><span class="stage">${days}일째 · ${esc(b.d.trait)}${b.d.stage === 'hen' ? ` · 알 ${Number(b.d.eggsLaid) || 0}개` : ''}${b.d.brooding ? ' · 품는 중' : ''}</span></div>
      ${need ? `<div class="stat"><b>${b.d.stage === 'egg' ? '부화' : '성장'}</b><span class="say">${n >= need ? '곧 자라요!' : `${need - n}번 더 돌보면 자라요`}${detailOn() ? ` (${n}/${need}일)` : ''}</span></div>` : ''}
      ${b.d.stage !== 'egg' ? `<div class="stat"><b>지금</b><span class="say">${esc(needSay(b.d))}</span></div><div class="stat"><b>나와</b><span class="say">${esc(affSay(b.d.aff))}${detailOn() ? ` (${Math.round(b.d.aff)}%)` : ''}</span></div>
      ${detailOn() ? `<div class="nums">배부름 ${Math.round(b.d.hunger)} · 물 ${Math.round(b.d.thirst)} · 기운 ${Math.round(b.d.energy)} · 깨끗함 ${Math.round(b.d.clean ?? 85)} · 긴장 ${Math.round(b.d.stress || 0)}</div>` : ''}
      <div class="hint">${esc(b.d.trait)} — ${esc(TRAIT_DESC[b.d.trait] || '')}${b.d.momId ? ` · 엄마: ${momName}` : ''}</div>` : ''}
      <div class="actions">${b.d.stage === 'egg' ? `<button class="small primary" data-act="brood" ${broodedToday ? 'disabled' : ''}>🤲 ${broodedToday ? '오늘 품었어요' : '품어주기'}</button>` : ''}
      <button class="small" data-act="find">📍 찾기</button>${b.d.stage === 'egg' ? '' : `<button class="small" data-act="hat">${b.d.hat ? '🧢 모자 바꾸기' : '🧢 모자'}</button>`}<button class="small danger" data-act="release">농장으로 보내기</button></div>
      ${safeThumb ? `<img class="petShot" src="${safeThumb}" alt="">` : '<div class="petShot noshot">🐔</div>'}`;
    card.addEventListener('click', (e) => onBirdCardClick(b, e));
    return card;
  }
  function renderCoop() {
    if (panel.classList.contains('hidden')) return;
    renderGarden();
    renderPigs();
    $('#feedSay').textContent = propVisible('feeder2')
      ? `빨강 ${levelSay(state.feed, ['텅 빔', '거의 없음', '조금', '넉넉'])} · 파랑 ${levelSay(state.feed2 ?? 0, ['텅 빔', '거의 없음', '조금', '넉넉'])}`
      : levelSay(state.feed, ['텅 비었어요', '거의 없어요', '조금 남았어요', '넉넉해요']);
    $('#waterSay').textContent = levelSay(state.water, ['텅 비었어요', '거의 없어요', '조금 남았어요', '넉넉해요']);
    $('#basketCount').textContent = state.basket; $('#coinCount').textContent = state.coins; $('#wormCount').textContent = state.worms;
    $('#dexCount').textContent = `${dexCount()}/${dexList().length}`;
    $('#btnQuiz').classList.toggle('hidden', !QUIZ.READY);
    if (QUIZ.READY) $('#quizLeft').textContent = quizLeft();
    const lv = HYG.level(state.ammonia), n = HYG.count();
    $('#poopCount').textContent = n;
    $('#ammLabel').textContent = HYG.LABEL[lv] + (detailOn() ? ` (${Math.round(state.ammonia || 0)}ppm)` : '');
    $('#ammLabel').className = 'say ' + (lv === 'ok' ? '' : lv);
    const fd = C.FEED[state.feedType || 'starter'];
    const fd2 = C.FEED[state.feedType2 || 'grower'];
    const has2 = propVisible('feeder2');
    $$('[data-feed]').forEach((x) => x.classList.toggle('primary', x.dataset.feed === (state.feedType || 'starter')));
    $$('[data-feed2]').forEach((x) => x.classList.toggle('primary', x.dataset.feed2 === (state.feedType2 || 'grower')));
    $('#feed2Row').classList.toggle('hidden', !has2);
    // 통이 둘이면 '둘 중 어느 것도 맞지 않는 닭'만 경고한다.
    // 통이 하나뿐이던 시절의 경고를 그대로 두면, 통을 제대로 나눠 놓고도 계속 혼난다.
    const okFor = (q) => fd.ok.includes(q.d.stage) || (has2 && fd2.ok.includes(q.d.stage));
    const wrong = birds.filter((q) => q.d.stage !== 'egg' && !okFor(q));
    $('#feedHint').textContent = wrong.length
      ? `⚠️ ${wrong.map((q) => STAGE_KO[q.d.stage]).filter((v, i, a) => a.indexOf(v) === i).join('·')}에게 맞는 사료가 없어요`
      : (has2 ? `✅ ${fd.protein} · ${fd2.protein}` : `✅ ${fd.protein}`);
    $$('[data-lamp]').forEach((x) => { x.classList.toggle('primary', Math.abs(+x.dataset.lamp - (state.lampPower ?? 0.6)) < 0.02); x.textContent = lampLabel(+x.dataset.lamp); });
    const chicks = birds.filter((q) => q.d.stage === 'chick');
    const cold = chicks.filter((q) => q.comfort && q.comfort.state === 'cold').length;
    const hot = chicks.filter((q) => q.comfort && q.comfort.state === 'hot').length;
    $('#lampHint').textContent = !chicks.length ? '병아리가 없어요' : cold ? `🥶 추워하는 병아리 ${cold}마리` : hot ? `🥵 더워하는 병아리 ${hot}마리` : '✅ 병아리들이 편안해요';
    $('#bedSay').textContent = levelSay(state.bedding ?? 100, ['다 젖었어요', '축축해요', '조금 눅눅해요', '보송보송해요']);
    $('#btnBedding').textContent = (state.bedding ?? 100) > 70 ? '아직 깨끗' : '갈기';
    const fl = Math.min(Math.max(0, RULE.refillCooldownMin * 60000 - (now() - state.lastFeedRefill)), propVisible('feeder2') ? Math.max(0, RULE.refillCooldownMin * 60000 - (now() - (state.lastFeedRefill2 || 0))) : Infinity), wl = Math.max(0, RULE.refillCooldownMin * 60000 - (now() - state.lastWaterRefill));
    $('#btnFeed').textContent = fl ? `${Math.ceil(fl / 60000)}분 후` : '채우기'; $('#btnWater').textContent = wl ? `${Math.ceil(wl / 60000)}분 후` : '채우기';
    const box = $('#flockList'); box.innerHTML = '';
    $('#starterBox').classList.toggle('hidden', birds.length > 0);
    const order = STAGE_ORDER;
    for (const b of birds.filter((q) => q.visitor)) box.appendChild(buildVisitorCard(b));
    for (const b of birds.filter((q) => !q.visitor).sort((a, c) => order[a.d.stage] - order[c.d.stage])) box.appendChild(buildBirdCard(b));
    const hens = birds.filter((b) => b.d.stage === 'hen').length;
    const calmDone = state.settings.calmRest !== false && allCaredToday();
    if (calmDone && calmRestToastedDay !== today()) {
      calmRestToastedDay = today();
      toast('🌙 오늘 돌봄을 모두 마쳤어요 · 동물들이 편안히 쉬고 있어요', false, 5000);
    }
    $('#coopHint').textContent = calmDone ? '🌙 오늘 돌봄을 모두 마쳤어요 · 동물들이 편안히 쉬고 있어요.' : birds.length >= RULE.maxFlock ? '닭장이 꽉 찼어요 (6마리). 새 알은 바구니로 가요.' : hens && !hasRooster() ? '수탉이 없어서 지금 낳는 알은 부화하지 않아요. 친구에게 씨알 코드를 받아 보세요.' : '';
  }
  // 메뉴 버튼은 두 통을 한 번에 (마당에서 통을 직접 누르면 그 통만)
  $('#btnFeed').addEventListener('click', () => { const a = fillFeeder('feeder'); const b2 = propVisible('feeder2') ? fillFeeder('feeder2') : false; if (!a && !b2) return; });
  $('#btnWater').addEventListener('click', () => { if (now() - state.lastWaterRefill < RULE.refillCooldownMin * 60000) return; state.water = 100; state.lastWaterRefill = now(); markDirty(); renderCoop(); checkStep(); syncSupplies(); toast('💧 물통을 채웠어요'); });
  $('#btnStarter').addEventListener('click', () => { if (!giveFirstChick()) toast('이미 닭이 있어요', false, 4000); });
  // 첫 병아리는 할머니가 건넨다. 알이 아니라 병아리로 시작하는 이유는,
  // 알로 시작하면 7일 동안 할 수 있는 일이 '품기' 버튼 하나뿐이기 때문이다.
  function giveFirstChick() {
    if (birds.length) return false;        // 부르는 쪽이 '못 줬다'는 걸 알 수 있어야 한다
    // 아이가 처음 받는 병아리다. 반드시 눈에 잘 띄는 곳에 둔다.
    // (닭장 옆에 두었더니 마당 뒤쪽 구석이라 화면 밖으로 밀렸다)
    const cx = (world.xMin + world.xMax) / 2;
    const cz = world.zMax - (world.zMax - world.zMin) * 0.22;
    const d = newBird('chick', { x: toFrac(cx), z: cz });
    state.flock.push(d);
    const rt = makeRuntime(d); rt.x = cx; rt.z = cz; birds.push(rt);
    // 알을 받을 자리는 아직 필요 없다. 첫 암탉이 나오면 할머니가 가져다 주신다.
    state.settings.propHidden = Object.assign({}, state.settings.propHidden, { nest: true, basket: true, perch: true, feeder2: true });
    layoutHome();
    state.chapter = 1; state.onboarded = false; markDirty(); renderCoop(); closePanel();
    $('#gAsk').classList.remove('hidden');
    later0(() => note('start', rt), 900);
    scene([`${GR.CHAPTERS[1].say}\n별명은 "${d.name}"${josa(d.name, '이라고', '라고')} 지어 두었어요. (실명 말고 다른 별명으로 바꿔도 좋아요)`],
      () => { $('#gAsk').classList.remove('hidden'); startSteps(); }, 'proud');
    return true;
  }
  $$('[data-feed]').forEach((x) => x.addEventListener('click', () => {
    state.feedType = x.dataset.feed; for (const q of birds) q.d.wrongFeed = 0;
    markDirty(); renderCoop();
    const f = C.FEED[state.feedType];
    toast(`🌾 빨간 통에 ${f.name} 사료를 넣었어요 — ${f.desc}`, false, 4500);
  }));
  $$('[data-feed2]').forEach((x) => x.addEventListener('click', () => {
    state.feedType2 = x.dataset.feed2; for (const q of birds) q.d.wrongFeed = 0;
    markDirty(); renderCoop();
    const f = C.FEED[state.feedType2];
    toast(`🌾 파란 통에 ${f.name} 사료를 넣었어요 — ${f.desc}`, false, 4500);
  }));
  $$('[data-lamp]').forEach((x) => x.addEventListener('click', () => { setTimeout(checkStep, 60); lampEffect(+x.dataset.lamp);
    state.lampPower = +x.dataset.lamp; markDirty(); renderCoop(); world.setLamp(state.lampPower);
    toast(lampToast(state.lampPower), false, 3500);
  }));
  $('#btnBuyMed').addEventListener('click', () => {
    const sick = birds.filter((q) => q.d.sick && q.d.sick.type === 'cocci');
    if (!sick.length) { toast('💊 지금은 약이 필요한 닭이 없어요'); return; }
    const price = (C.price('약_콕시듐') || { 가격: 12000 }).가격;
    if (state.coins < price) { toast(`🪙 코인이 부족해요 (약 ${price.toLocaleString()}코인)`); return; }
    state.coins -= price;
    for (const q of sick) { HLT.cure(q.d); showIcon(q, '💚', 3500); }
    markDirty(); renderCoop();
    toast(`💊 약을 물에 타 줬어요 — ${sick.length}마리가 나았어요`, true, 8000);
  });
  $('#btnBedding').addEventListener('click', () => {
    if ((state.bedding ?? 100) > 70) { toast('깔짚이 아직 깨끗해요'); return; }
    state.bedding = 100; state.ammonia = Math.max(0, (state.ammonia || 0) * 0.35);
    markDirty(); renderCoop(); toast('🌾 깔짚을 새로 깔았어요 — 공기가 한결 나아졌어요', false, 4500);
  });
  // PowerWash의 "남은 곳 보기" — 놓친 똥을 잠깐 반짝여 알려준다
  $('#btnFindPoop').addEventListener('click', () => {
    const list = HYG.poops();
    if (!list.length) { toast('✨ 치울 게 없어요. 아주 깨끗합니다'); return; }
    for (const p2 of list) world.sparkle(p2.x, p2.z, 0.9);
    toast(`🔦 남은 똥 ${list.length}개를 표시했어요`, false, 3500);
  });
  $('#btnSellEggs').addEventListener('click', () => sellEggs());
    $('#btnBuyWorm').addEventListener('click', () => { if (state.coins < 1) { coinShort(1); return; } state.coins -= 1; state.worms += 1; markDirty(); world.setWormCount(state.worms); renderCoop(); toast('🪱 벌레 한 마리를 샀어요'); });
  $('#btnWhistle').addEventListener('click', () => { whistleAt(mouse.x, mouse.y); closePanel(); });
  // ── 온도 챌린지 (5분) — 추운 날 → 갑자기 더운 날. 보온등 세기를 바꿔 병아리를 편안하게 지킨다 ──
  // 점수 = 병아리가 모두 편안했던 시간의 비율. 결과 화면에서 배운 것을 한 줄로 쓰게 한다.
  const CHAL = { sec: 300, flipAt: 150 };
  let chal = null;
  const chalChicks = () => birds.filter((b) => b.d.stage === 'chick');
  function chalStart() {
    if (chal) return;
    if (classLocked()) { toast('📚 수업 시간에는 온도 챌린지를 쉬고 있어요. 쉬는 시간에 도전해 봐요', false, 4500); return; }
    if (!chalChicks().length) { toast('병아리가 있을 때 도전할 수 있어요', false, 4000); return; }
    closePanel();
    chal = { t: 0, ok: 0, cold: 0, hot: 0, changes: 0, lamp0: state.lampPower ?? 1, last: 0.2, wx0: wx.key };
    state.lampPower = 0.2; markDirty(); renderCoop(); lampEffect(0.2);
    applyWeather('cold');
    toast('❄️ 갑자기 추워졌어요! 보온등 세기를 바꿔 병아리를 지켜 주세요', true, 7000);
    chal.timer = setInterval(chalTick, 1000); chalTick();
  }
  function chalTick() {
    const c = chal; if (!c) return;
    const chicks = chalChicks();
    const anyCold = chicks.some((b) => b.comfort && b.comfort.state === 'cold');
    const anyHot = chicks.some((b) => b.comfort && b.comfort.state === 'hot');
    if (chicks.length) { if (anyCold) c.cold++; else if (anyHot) c.hot++; else c.ok++; }
    const lp = state.lampPower ?? 0;
    if (Math.abs(lp - c.last) > 0.01) { c.changes++; c.last = lp; }
    c.t++;
    if (c.t === CHAL.flipAt) { applyWeather('hot'); toast('🔥 이번엔 갑자기 더워졌어요! 병아리 모습을 보세요', true, 7000); }
    const left = CHAL.sec - c.t, pct = Math.round(c.ok / Math.max(1, c.t) * 100);
    const st = anyCold ? '🥶 추워해요' : anyHot ? '🥵 더워해요' : '😊 편안해요';
    const hud = $('#chalHud'); hud.classList.remove('hidden');
    hud.innerHTML = `${wx.icon} ${wx.name} · 남은 시간 <b>${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}</b><br>${st} · 편안한 시간 ${pct}%<div class="cBar"><i style="width:${pct}%"></i></div>`;
    if (left <= 0) chalEnd();
  }
  function chalEnd() {
    const c = chal; if (!c) return;
    clearInterval(c.timer); chal = null;
    $('#chalHud').classList.add('hidden');
    state.lampPower = c.lamp0; markDirty(); renderCoop(); lampEffect(c.lamp0);
    // 시작하기 전 날씨로 돌아온다 (보통은 오늘의 날씨. 선생님이 날씨를 바꿔 두었으면 그 날씨)
    applyWeather(c.wx0 && c.wx0 !== WX.of(today(), state.classCode).key ? c.wx0 : undefined);
    const pct = Math.round(c.ok / Math.max(1, c.t) * 100);
    // 최고 기록은 보여 주지 않는다 — '한 판만 더'를 부른다. 그 판의 결과만.
    const G = state.chal = state.chal || { runs: 0 }; G.runs++; markDirty();
    const grade = pct >= 80 ? '🏅 훌륭해요! 온도 박사예요' : pct >= 50 ? '👍 잘했어요' : '💪 괜찮아요. 다시 도전해 봐요';
    const tip = c.cold >= c.hot ? '추워한 시간이 더 길었어요. 추울 때는 보온등 세기를 <b>올려야</b> 해요.' : '더워한 시간이 더 길었어요. 더울 때는 보온등 세기를 <b>낮춰야</b> 해요.';
    const m = (s) => Math.floor(s / 60) + '분 ' + (s % 60) + '초';
    $('#chalBody').innerHTML = `<div class="big">${pct}점</div><div>${grade}</div>
      <div>😊 편안한 시간 ${m(c.ok)}<br>🥶 추웠던 시간 ${m(c.cold)}<br>🥵 더웠던 시간 ${m(c.hot)}<br>🔥 보온등을 바꾼 횟수 ${c.changes}번</div>
      <div>${tip}</div>`;
    $('#chalNote').value = '';
    document.body.classList.remove('printChal');
    $('#chalModal').classList.remove('hidden'); chime();
  }
  $('#btnChal').addEventListener('click', chalStart);

  // ── 깃털 놀이 ──
  // 아이들이 "병아리랑 놀아 주는 기능"을 원했다. 깃털을 움직이면 병아리·어린닭이 쫓아와 폴짝 뛴다.
  // 코인은 주지 않는다 — 놀면 코인을 주면 오래 할수록 더 받는 장치가 된다 (로드맵 부록 C).
  // 닭마다 1분쯤 놀면 지쳐서(😪) 10분 동안 쉰다. 모두 지치면 놀이가 저절로 끝난다 — 멈출 자리가 있다.
  const TOY_PLAY = 55, TOY_REST = 10 * 60000;
  let toy = null;
  function toyOn() { return !!toy; }
  const toyFans = () => birds.filter((b) => eligible(b) && (b.d.stage === 'chick' || b.d.stage === 'young' || trait(b).playful >= 1.2) && !b.d.brooding && !b.hovering);
  function dailyPlayState() {
    const d = today();
    if (!state.dailyPlay || state.dailyPlay.day !== d) state.dailyPlay = { day: d, count: 0 };
    return state.dailyPlay;
  }
  function toyStart() {
    if (classLocked()) { toast('📚 수업 시간에는 놀이를 쉬고 있어요. 쉬는 시간에 함께 놀아요!', false, 4500); return false; }
    const dp = dailyPlayState();
    const cap = RULE.maxPlayPerDay || 3;
    if (dp.count >= cap) {
      toast(`🌙 오늘 놀이 ${cap}번을 다 했어요. 동물들도 쉬게 해 줘요! (내일 다시 놀아요)`, false, 5000);
      return false;
    }
    const fans = toyFans().filter((b) => now() > (b.toyTiredUntil || 0));
    if (!fans.length) { toast(toyFans().length ? '😪 닭들이 아직 지쳐 있어요. 조금 쉬게 해 주세요' : '🪶 깃털을 쫓을 병아리나 어린닭이 없어요', false, 5000); return false; }
    dp.count += 1; markDirty();
    toy = { at: now(), moved: now() };
    closePanel(); setCur(curKind === 'feather' ? 'open' : curKind, true);
    toast('🪶 깃털을 살살 움직여 보세요. 병아리들이 쫓아와요 (다시 누르면 그만)', false, 6000);
    $('#btnToy').classList.add('primary');
    return true;
  }
  function toyStop(msg) {
    if (!toy) return; toy = null;
    for (const b of birds) if (b.callTarget && b.callTarget.toy) b.callTarget = null;
    setCur('open', true); $('#btnToy').classList.remove('primary');
    if (msg) toast(msg, false, 6000);
  }
  function tickToy() {
    if (!toy) return;
    if (mouse.x >= 0 && now() - mouse.movedAt < 300) toy.moved = now();
    if (now() - toy.moved > 30000) { toyStop('🪶 깃털 놀이를 마쳤어요'); return; }
    const gp = mouse.x >= 0 && now() - mouse.movedAt < 2500 ? world.screenToGround(mouse.x, mouse.y) : null;
    let any = false;
    for (const b of toyFans()) {
      if (now() < (b.toyTiredUntil || 0)) continue;
      // 지쳤는지는 거리와 상관없이 먼저 본다 (먼 닭을 건너뛰면 놀이가 끝나지 않았다)
      if ((b.toyPlay || 0) > TOY_PLAY) { b.toyPlay = 0; b.toyTiredUntil = now() + TOY_REST; if (b.callTarget && b.callTarget.toy) b.callTarget = null; setAnim(b, 'idle', 3); showIcon(b, '😪', 2500); continue; }
      any = true;
      if (!gp || gapTo(b, gp.x, gp.z) > 12) continue;
      b.toyPlay = (b.toyPlay || 0) + 0.3;
      if (!ACT.canInterrupt(b.anim, 'chase') && b.anim !== 'chase') continue;
      b.inCoop = false; setVisible(b, true); b.targetX = null;
      b.callTarget = { x: clamp(gp.x + rand(-0.5, 0.5), world.xMin + XMARGIN, world.xMax - XMARGIN), z: clampZ(gp.z + rand(-0.4, 0.4)), toy: true };
      if (b.anim !== 'chase') setAnim(b, 'chase', 8);
      b.d.boredom = clamp(b.d.boredom - 1.2, 0, 100);
    }
    if (!any) toyStop('😪 모두 지쳤어요. 닭들도 쉬어야 해요 — 조금 있다 또 놀아 줘요');
  }
  setInterval(tickToy, 300);
  $('#btnToy').addEventListener('click', () => { if (toy) toyStop('🪶 깃털 놀이를 마쳤어요'); else toyStart(); });

  // ── 아무도 안 볼 때는 잔다 ──
  // 화면을 켜 둔 채 10분 동안 아무도 만지지 않으면 닭들이 닭장·보온등 밑으로 자러 들어간다.
  // 닭장 위에 💤 말풍선이 떠서 '없어진 게 아니라 자는 중'임을 알 수 있다.
  // 누가 다시 화면을 만지면(마우스를 움직이기만 해도) 깨어나 나온다.
  // 켜고 몇 분 뒤에 재우는 제한은 두지 않는다 — 수업에서 오래 쓸 수도 있다. 기존 행동은 그대로다.
  let IDLE_SLEEP = 10 * 60000;
  let lastInput = now(), sleepingNow = false, lastMoveMark = 0;
  let classObserveTemp = false;
  function classStatus() {
    if (!CLS) return { enabled: false, locked: false, observed: false, period: 0, nextBreak: null };
    return CLS.status(new Date(), {
      enabled: !!(state.settings && state.settings.classLock),
      schedule: state.settings && state.settings.classSchedule,
      observeOverride: classObserveTemp,
    });
  }
  function classLocked() { return classStatus().locked; }
  function updateClassBanner() {
    const bn = $('#classBanner'), tx = $('#classBannerText');
    if (!bn) return;
    const st = classStatus();
    bn.classList.toggle('hidden', !st.locked);
    if (world && world.scenery && world.scenery.setBellRinging) world.scenery.setBellRinging(st.locked);
    if (st.locked && tx) {
      tx.textContent = `🔔 수업 중(${st.period}교시) · 숲마당도 쉬고 있어요 · 쉬는 시간 ${st.nextBreak || ''}`;
    }
  }
  function activity(e) {
    if (e && e.type === 'mousemove') { if (now() - lastMoveMark < 1000) return; lastMoveMark = now(); }   // 움직임은 1초에 한 번만 센다
    lastInput = now();
    if (sleepingNow && !classLocked()) wakeAll();
  }
  for (const ev of ['pointerdown', 'mousedown', 'mousemove', 'keydown', 'wheel', 'touchstart']) addEventListener(ev, activity, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) activity(); });
  function resting() { return classLocked() || (now() - lastInput > IDLE_SLEEP); }
  function tickRest() {
    updateClassBanner();
    const shouldRest = resting();
    if (shouldRest && !sleepingNow) {
      sleepingNow = true;
      const hm = home();
      const locked = classLocked();
      for (const b of birds) if (eligible(b) && b.anim !== 'chase') {
        if (locked && b.d.stage !== 'egg') { b.targetX = null; setAnim(b, 'sleep', 30); }
        else decide(b);
      }
      if (locked && pigSys && pigSys.list && hm.pigsty) {
        const pl = pigSys.list();
        const pigletSpots = [[-1.86, 0.72], [-0.74, 1.28], [0.74, 1.28], [1.70, 0.76], [0.0, 1.62]];
        let pi = 0;
        for (const rt of pl) {
          rt.tx = null; rt.tz = null; rt.arrive = null;
          if (rt.d && rt.d.stage === 'sow') {
            rt.x = hm.pigsty.x;
            rt.z = hm.pigsty.z - 1.24;
          } else {
            const sp = pigletSpots[pi++ % pigletSpots.length];
            rt.x = hm.pigsty.x + sp[0];
            rt.z = hm.pigsty.z + sp[1];
          }
          rt.anim = 'sleep'; rt.animT = 0; rt.animDur = 3600;
          rt.animUntil = now() + 3600000;
          const pYaws = [0.24, 0.12, -0.12, -0.24, 0.0];
          rt.heading = rt.d && rt.d.stage === 'sow' ? 0.58 : pYaws[(pi - 1) % pYaws.length];
          if (rt.m && rt.m.holder) { rt.m.holder.position.set(rt.x, 0, rt.z); rt.m.holder.rotation.y = rt.heading; }
        }
      } else {
        pigSys.decide();
      }
    } else if (!shouldRest && sleepingNow) {
      wakeAll();
    }
  }
  function wakeAll() {
    sleepingNow = false;
    pigSys.wakeAll();
    const hm = home();
    for (const b of birds) {
      if (b.d.stage === 'egg' || b.d.brooding || b.hovering || b.tucked) continue;
      if (b.inCoop) { b.inCoop = false; setVisible(b, true); b.x = hm.coop.x + (hm.flip ? -1 : 1) * rand(1.2, 2.2); b.z = clampZ(hm.coop.z + rand(-0.6, 0.8)); }
      if (b.anim === 'sleep' || b.anim === 'gocoop' || b.anim === 'golamp-sleep') { b.targetX = null; decide(b); if (Math.random() < 0.6) showIcon(b, '❗', 1200); }
    }
  }
  setInterval(tickRest, 5000);
  // 닭장 위 💤 — 닭이 닭장에서 자고 있을 때
  const coopZzz = document.createElement('div'); coopZzz.className = 'icon coopZzz'; coopZzz.innerHTML = '<span class="z1">z</span><span class="z2">z</span><span class="z3">Z</span>'; coopZzz.style.display = 'none'; overlay.appendChild(coopZzz);
  const pigZzz = document.createElement('div'); pigZzz.className = 'icon coopZzz'; pigZzz.innerHTML = '<span class="z1">z</span><span class="z2">z</span><span class="z3">Z</span>'; pigZzz.style.display = 'none'; overlay.appendChild(pigZzz);
  function tickZzz() {
    const hm = home();
    const locked = classLocked();
    const inside = currentZone === 'coop' && propVisible('coop') && (locked || (birds.some((b) => b.inCoop && b.d.stage !== 'egg') && (sleepingNow || birds.some((b) => b.inCoop && b.anim === 'sleep'))));
    if (!inside) { coopZzz.style.display = 'none'; }
    else {
      const p = world.project(hm.coop.x, 3.4, hm.coop.z);
      if (!p) coopZzz.style.display = 'none';
      else { coopZzz.style.display = ''; coopZzz.style.left = p.x + 'px'; coopZzz.style.top = (p.y + Math.sin(now() / 500) * 3) + 'px'; }
    }
    if (currentZone === 'pig' && locked && propVisible('pigsty') && hm.pigsty) {
      const pp = world.project(hm.pigsty.x + 0.95, 3.55, hm.pigsty.z - 0.55);
      if (!pp) pigZzz.style.display = 'none';
      else { pigZzz.style.display = ''; pigZzz.style.left = pp.x + 'px'; pigZzz.style.top = (pp.y + Math.cos(now() / 520) * 3) + 'px'; }
    } else {
      pigZzz.style.display = 'none';
    }
  }
  // ── 모이통·물통이 보온등에서 너무 멀 때 ──
  // 아이가 통을 멀리 옮겨 두면 병아리가 추워서 먹으러 가기 힘들어한다. 아이는 그걸 모르고 '버그인가' 하게 된다.
  // 숲지기 다람이 오른쪽 아래 알림으로 무엇을 하면 되는지 알려 준다 (한 통마다 8분에 한 번까지).
  const farTold = {};
  function farSupplies() {
    const ws = warmSpot(); if (!ws || !propVisible('lamp')) return [];
    const chicks = birds.filter((b) => b.d.stage === 'chick' && !b.visitor && !b.inCoop);
    if (!chicks.length) return [];
    const hm = home(), out = [];
    const far = (L) => L && Math.hypot(L.x - ws.x, L.z - ws.z) > HLT.LAMP_R;
    const hungry = chicks.filter((b) => b.d.hunger < 45);
    const fk = hungry.length ? (feederFor(hungry[0]) || {}).key : null;
    if (fk && propVisible(fk) && far(hm[fk])) out.push({ key: fk, what: fk === 'feeder2' ? '파란 모이통' : '빨간 모이통' });
    if (chicks.some((b) => b.d.thirst < 45) && propVisible('waterer') && far(hm.waterer)) out.push({ key: 'waterer', what: '물통' });
    return out;
  }
  function tellFarSupplies(force) {
    if (!state.onboarded || resting()) return null;
    const list = farSupplies();
    for (const f of list) {
      if (!force && now() - (farTold[f.key] || 0) < 8 * 60000) continue;
      farTold[f.key] = now();
      const msg = `🐿️ ${f.what}이 보온등에서 너무 멀어요. 병아리가 추워서 ${f.key === 'waterer' ? '마시러' : '먹으러'} 가기 힘들어해요. ${f.what}을 보온등 곁으로 끌어다 놓아 주세요`;
      toast(msg, true, 12000);
      return msg;
    }
    return null;
  }
  setInterval(() => tellFarSupplies(false), 15000);

  // ── 돼지 가족 (2편) ── 닭과 따로 산다: farm/pigs.js · pig3d.js
  function pushOutPig(rt, r) {
    const hm = home();
    // 여물통 — 긴 나무 상자(2.4 × 0.9)라 원이 아니라 상자로 막는다. 가까운 변 밖으로 밀어낸다.
    if (propVisible('trough') && hm.trough) {
      const L = hm.trough, hx = 1.2 + r * 0.7, hz = 0.45 + r;
      const dx = rt.x - L.x, dz = rt.z - L.z;
      if (Math.abs(dx) < hx && Math.abs(dz) < hz) {
        if (hx - Math.abs(dx) < hz - Math.abs(dz)) rt.x = clamp(L.x + (Math.sign(dx) || 1) * hx, world.xMin + 1.5, world.xMax - 1.5);
        else rt.z = clampZ(L.z + (Math.sign(dz) || 1) * hz);
      }
    }
    for (const k of PROP_NAMES) {
      if (k === 'trough' || k === 'wallow') continue;
      const R = PROP_SOLID[k]; if (!R || !propVisible(k)) continue;
      const L = hm[k]; if (!L) continue;
      const dx = rt.x - L.x, dz = (rt.z - L.z) * 1.35, d = Math.hypot(dx, dz), rr = R + r;
      if (d < rr && d > 0.001) { rt.x = clamp(rt.x + dx / d * (rr - d), world.xMin + 1.5, world.xMax - 1.5); rt.z = clampZ(rt.z + (dz / d) * (rr - d) / 1.35); }
    }
    for (const sh of decoShapes()) { const o = outOfDeco(sh, rt.x, rt.z, sh.r + r); if (o) { rt.x = clamp(o.x, world.xMin + 1.5, world.xMax - 1.5); rt.z = clampZ(o.z); } }
  }
  const pigSys = TP.pigs.create({
    world, now, today, rand, clamp, clampZ, pick, toast, markDirty, addDays: U.addDays,
    state: () => state, home, layout: () => layoutHome(), refresh: () => renderCoop(),
    later: (fn, ms) => setTimeout(fn, ms || 0),
    say: (text, mood) => {
      if ($('#granny').classList.contains('hidden') && !talking && stepIdx < 0) grannySay(text, [{ label: '네!', primary: true, fn: grannyHide }], mood || 'smile');
      else toast(text.split('\n')[0], true, 8000);
    },
    note: (kind, rt) => { JR.record(state, kind, rt); markDirty(); },
    hot: () => wx.key === 'hot', cold: () => wx.key === 'cold',
    warmSpot: () => warmSpot(), resting: () => resting(), sleeping: () => sleepingNow,
    overlay, hoverPig: () => hoverPig,
    dex: (rt) => dexSpot(rt),
    poop: (x, z) => { HYG.dropPoop(x, z, false); markDirty(); },
    keepOut: pushOutPig,
    cared: () => { if (payAllowanceRef) payAllowanceRef(); },
  });
  $('#pigOn').addEventListener('change', (e) => { pigSys.enable(e.target.checked); layoutHome(); renderSettings(); });
  if ($('#btnGardenTend')) $('#btnGardenTend').addEventListener('click', () => {
    const res = GDN.tend(state, today());
    if (res.ok) { markDirty(); syncGarden(); renderCoop(); }
    toast(res.msg, false, 4500);
  });
  if ($('#btnGardenHarvest')) $('#btnGardenHarvest').addEventListener('click', () => {
    const res = GDN.harvest(state);
    if (res.ok) { markDirty(); syncGarden(); renderCoop(); }
    toast(res.msg, false, 4500);
  });
  if ($('#btnGardenFeed')) $('#btnGardenFeed').addEventListener('click', feedVeggieTreat);
  if ($('#lowPowerOn')) $('#lowPowerOn').addEventListener('change', (e) => { state.settings.lowPower = e.target.checked; markDirty(); applyPerfMode(); renderSettings(); });
  if ($('#mode2dOn')) $('#mode2dOn').addEventListener('change', (e) => { state.settings.mode2d = e.target.checked; markDirty(); applyPerfMode(); renderSettings(); });
  if ($('#classLockOn')) $('#classLockOn').addEventListener('change', (e) => {
    const next = e.target.checked;
    const hash = state.settings.teacherPinHash || '';
    if (!next && hash) {
      askText('수업 자동 낮잠을 끄려면 교사 4자리 PIN을 입력하세요', '', { type: 'password', inputMode: 'numeric', maxLength: 4 }).then((v) => {
        if (!v || !CLS.verifyPin(v.trim(), hash)) {
          e.target.checked = true;
          toast(v ? 'PIN 번호가 맞지 않아요' : '취소했어요', true, 3500);
          return;
        }
        state.settings.classLock = false; classObserveTemp = false;
        markDirty(); persistSync(); tickRest(); renderSettings();
        toast('수업 시간 자동 낮잠을 껐어요', false, 4000);
      });
      return;
    }
    state.settings.classLock = next;
    if (!next) classObserveTemp = false;
    markDirty(); persistSync(); tickRest(); renderSettings();
    toast(next ? '📚 수업 시간 자동 낮잠을 켰어요' : '수업 시간 자동 낮잠을 껐어요', false, 4000);
  });
  const CLASS_PRESETS = {
    elem: '0900-0940,0950-1030,1040-1120,1130-1210,1300-1340,1350-1430',
    lower: '0900-0935,0945-1020,1030-1105,1115-1150,1240-1315',
    morning: '0900-0940,0950-1030,1040-1120,1130-1210',
  };
  function requirePinThen(onFail, onOk, msg) {
    const hash = state.settings.teacherPinHash || '';
    if (!hash) { onOk(); return; }
    askText(msg || '설정을 바꾸려면 교사 4자리 PIN을 입력하세요', '', { type: 'password', inputMode: 'numeric', maxLength: 4 }).then((v) => {
      if (!v || !CLS.verifyPin(v.trim(), hash)) {
        if (onFail) onFail();
        toast(v ? 'PIN 번호가 맞지 않아요' : '취소했어요', true, 3500);
        return;
      }
      onOk();
    });
  }
  if ($('#classPreset')) $('#classPreset').addEventListener('change', (e) => {
    const prev = state.settings.classPreset || 'elem';
    const key = CLASS_PRESETS[e.target.value] ? e.target.value : 'elem';
    requirePinThen(() => { e.target.value = prev; }, () => {
      state.settings.classPreset = key;
      state.settings.classSchedule = CLS ? CLS.parseSchedule(CLASS_PRESETS[key]) : null;
      markDirty(); persistSync(); tickRest();
      toast('시간표 프리셋을 적용했어요', false, 3000);
    }, '시간표를 바꾸려면 교사 4자리 PIN을 입력하세요');
  });
  if ($('#calmRestOn')) $('#calmRestOn').addEventListener('change', (e) => {
    const next = e.target.checked;
    if (!next && state.settings.teacherPinHash) {
      requirePinThen(() => { e.target.checked = true; }, () => {
        state.settings.calmRest = false;
        markDirty(); persistSync(); renderCoop(); renderSettings();
      }, '자연 휴식을 끄려면 교사 4자리 PIN을 입력하세요');
      return;
    }
    state.settings.calmRest = next;
    markDirty(); persistSync(); renderCoop(); renderSettings();
  });
  if ($('#seasonOverride')) $('#seasonOverride').addEventListener('change', (e) => {
    const prev = state.settings.seasonOverride || 'auto';
    const next = e.target.value || 'auto';
    requirePinThen(() => { e.target.value = prev; }, () => {
      state.settings.seasonOverride = next;
      markDirty(); persistSync(); applySeason();
      toast('숲마당 계절 분위기를 바꿨어요', false, 3000);
    }, '계절 표시를 바꾸려면 교사 4자리 PIN을 입력하세요');
  });
  if ($('#btnSetPin')) $('#btnSetPin').addEventListener('click', () => {
    const saveNewPin = () => {
      askText('새 교사 4자리 숫자 PIN을 입력하세요\n(비우면 해제됩니다)', '', { type: 'password', inputMode: 'numeric', maxLength: 4 }).then((v) => {
        if (v === null) return;
        const clean = v.trim();
        if (!clean) { state.settings.teacherPinHash = ''; markDirty(); persistSync(); renderSettings(); toast('교사 PIN을 해제했어요'); return; }
        const h = CLS.hashPin(clean);
        if (!h) { toast('숫자 4자리로 입력해 주세요 (예: 1234)', true, 4000); return; }
        state.settings.teacherPinHash = h; markDirty(); persistSync(); renderSettings();
        toast('🔐 교사 PIN을 이 기기에 저장했어요', false, 4000);
      });
    };
    const oldHash = state.settings.teacherPinHash || '';
    if (oldHash) {
      askText('기존 교사 4자리 PIN을 먼저 입력하세요', '', { type: 'password', inputMode: 'numeric', maxLength: 4 }).then((oldV) => {
        if (oldV === null) return;
        if (!CLS.verifyPin(oldV.trim(), oldHash)) { toast('기존 PIN 번호가 맞지 않아요', true, 3500); return; }
        saveNewPin();
      });
      return;
    }
    saveNewPin();
  });
  if ($('#btnClassObserve')) $('#btnClassObserve').addEventListener('click', () => {
    const hash = state.settings.teacherPinHash || '';
    if (!hash) {
      toast('🔐 아직 교사 PIN이 없어요. 설정에서 선생님이 먼저 4자리 PIN을 정해 주세요', true, 5000);
      return;
    }
    askText('수업 중 관찰 모드를 열려면 교사 4자리 PIN을 입력하세요', '', { type: 'password', inputMode: 'numeric', maxLength: 4 }).then((v) => {
      if (!v) return;
      if (CLS.verifyPin(v.trim(), hash)) {
        classObserveTemp = true; tickRest();
        toast('🔓 선생님 관찰 모드로 잠깐 열었어요', false, 4500);
      } else {
        toast('PIN 번호가 맞지 않아요', true, 3500);
      }
    });
  });
  if ($('#btnClassLink')) $('#btnClassLink').addEventListener('click', () => {
    const url = CLS.buildShareUrl(location.href, {
      fast: !!state.settings.fast,
      pig: pigSys.on(),
      classMode: state.settings.classLock ? (state.settings.classPreset || 'elem') : '',
      low: !!state.settings.lowPower,
    });
    const box = $('#classShareBox'), inp = $('#classShareUrl'), qrw = $('#classQrWrap');
    if (box) box.classList.remove('hidden');
    if (inp) inp.value = url;
    if (qrw && QR && QR.svg) { qrw.textContent = ''; const el = safeSvgEl(QR.svg(url, 124)); if (el) qrw.appendChild(el); }
    toast('🔗 수업용 배포 링크와 QR 코드를 만들었어요', false, 4000);
  });
  if ($('#btnCopyClassUrl')) $('#btnCopyClassUrl').addEventListener('click', () => {
    const inp = $('#classShareUrl'); if (!inp || !inp.value) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(inp.value).then(() => toast('주소를 복사했어요!')).catch(() => toast('주소 칸을 선택해 복사해 주세요'));
    } else { inp.select(); toast('주소 칸을 선택했어요 (Ctrl+C)'); }
  });
  // 닭장 메뉴의 돼지 가족 칸
  function renderPigs() {
    const box = $('#pigBox'); if (!box) return;
    const sm = pigSys.summary();
    box.classList.toggle('hidden', !sm.on);
    if (!sm.on) return;
    const lv = (v) => (v > 70 ? '넉넉' : v > 30 ? '조금' : v > 0 ? '거의 없음' : '텅 빔');
    box.innerHTML = `<div class="petCard pigCard"><div class="head"><span class="name">🐷 돼지 가족</span><span class="stage">${sm.list.every((q) => q.caredToday) ? '✅ 오늘 여물 먹음' : '여물을 기다려요'}</span></div>
      <div class="stat"><b>🐖 여물통</b><span class="say">${lv(sm.trough)} (${sm.trough}%)</span><button class="small primary" data-pig="trough">채우기</button></div>
      <div class="stat"><b>🟤 진흙탕</b><span class="say">${sm.wallow > 60 ? '촉촉해요' : sm.wallow > 20 ? '말라 가요' : '말랐어요'}</span><button class="small" data-pig="wallow">물 붓기</button></div>
      <div class="stat"><b>🥔 놀이</b><span class="say">${sm.hiding ? '돼지들이 냄새로 찾는 중…' : sm.hideToday ? '오늘은 숨겼어요 (내일 또)' : '흙 속에 고구마를 숨겨 보세요'}</span><button class="small" data-pig="hide" ${sm.canHide ? '' : 'disabled'}>숨기기</button></div>
      <div class="pigList">${sm.list.map((q) => `<div>${q.stage === 'sow' ? '🐖' : '🐷'} <b>${esc(q.name)}</b><button class="iconBtn" data-pigname="${esc(q.id)}" title="이름 바꾸기">✏️</button> · ${esc(q.ko)}${q.pregnant ? ` · 새끼까지 ${q.left}번 더 돌보면` : q.left !== null ? ` · 자라기까지 ${q.left}번 더` : ''}</div>`).join('')}</div>
      <div class="hint">닭은 알을 낳지만 돼지는 새끼를 낳아 젖을 먹여요. 새끼는 어미 젖을 먹으니 여물통만 하루 한 번 채워 주세요.${sm.litters > 1 ? ` · 지금까지 새끼를 ${sm.litters}번 낳았어요` : ''}${sm.album ? ` · 큰 농장으로 이사 간 돼지 ${sm.album}마리` : ''}</div></div>`;
    box.querySelectorAll('[data-pig]').forEach((el) => el.addEventListener('click', () => {
      if (el.dataset.pig === 'trough') pigSys.fillTrough();
      else if (el.dataset.pig === 'hide') startHidePick();
      else pigSys.waterWallow();
    }));
    // 돼지 이름 바꾸기 — 닭과 같은 규칙 (아이들 편지 2통, 2026-10-03)
    box.querySelectorAll('[data-pigname]').forEach((el) => el.addEventListener('click', () => promptRenamePig(el.dataset.pigname)));
  }
  // 고구마 숨기기 — 단추를 누른 뒤 마당 빈 땅을 한 번 누르면 거기에 묻는다 (20초 안에 안 누르면 그만둔다)
  let hidePick = 0;
  function startHidePick() {
    closePanel();
    if (pigSys && pigSys.on && pigSys.on()) setZone('pig');
    hidePick = now() + 20000;
    toast('🥔 마당의 빈 땅을 누르면 거기에 고구마를 묻어요 (돼지에게서 멀수록 찾기 어려워요)', true, 6000);
  }
  function tryHideAt(px, py) {
    if (!hidePick || now() > hidePick) { hidePick = 0; return false; }
    const g = world.screenToGround(px, py);
    if (!g || !inYard(g.x, g.z)) return false;
    hidePick = 0;
    pigSys.hideFood(g.x, g.z);
    return true;
  }
  // 오늘 할 일을 다 했다 — 멈출 자리를 알려 준다 (멈출 곳이 없으면 아이들은 계속 무언가를 찾는다)
  function dayDone(pay) {
    const line = `🪙 오늘 용돈 ${pay}코인을 드려요!\n오늘 할 일은 다 했어요. 동물들은 이제 쉬니, 내일 또 만나요.`;
    if ($('#granny').classList.contains('hidden') && !talking && stepIdx < 0) grannySay(line, [{ label: '네!', primary: true, fn: grannyHide }], 'proud');
    else { toast(`🪙 숲지기 다람이 용돈 ${pay}코인을 드렸어요`, false, 7000); toast('✅ 오늘 할 일은 다 했어요. 내일 또 보러 와요', true, 8000); }
  }
  const allCaredToday = () => { const mine = birds.filter((b) => !b.visitor && b.d.stage !== 'egg'); return mine.length > 0 && mine.every((b) => ST.caredToday(b.d)) && pigSys.caredToday(); };
  $('#btnChalClose').addEventListener('click', () => $('#chalModal').classList.add('hidden'));
  $('#btnChalPrint').addEventListener('click', () => {
    const n = $('#chalNote'); n.textContent = n.value;                 // 인쇄에는 입력한 글이 그대로 나오게
    document.body.classList.add('printChal');
    const off = () => { document.body.classList.remove('printChal'); removeEventListener('afterprint', off); };
    addEventListener('afterprint', off); window.print();
  });

  let ecoTab = 'journal';
  function setEcoTab(tab) {
    ecoTab = (tab === 'dex' || tab === 'chal') ? tab : 'journal';
    $('#journalModal').dataset.activeTab = ecoTab;
    $$('#journalModal .etab').forEach((b) => {
      const on = b.dataset.etab === ecoTab;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    $$('#journalList .ecoPane').forEach((pEl) => pEl.classList.toggle('hidden', pEl.dataset.epane !== ecoTab));
  }
  function openEcoNotebook(tab) {
    renderJournal(tab || ecoTab);
    $('#journalModal').classList.remove('hidden');
    closePanel();
  }
  $$('#journalModal .etab').forEach((b) => b.addEventListener('click', () => setEcoTab(b.dataset.etab)));
  $('#btnAlbum').addEventListener('click', () => openEcoNotebook('journal'));
  $('#btnDex').addEventListener('click', () => openEcoNotebook('dex'));
  $('#btnQuiz').addEventListener('click', () => { closePanel(); askQuiz(); });
  function journalLines() {
    const out = [`🔍 행동 도감: ${dexCount()} / ${dexList().length} 발견 · 🌱 친환경 퇴비 ${Number((state.garden && state.garden.compost) || 0)}개 · 🥕 채소 ${Number((state.garden && state.garden.veggies) || 0)}개`];
    for (const e of (state.journal || [])) out.push(`${e.day}  ${JR.KINDS[e.kind] ? JR.KINDS[e.kind].icon : '·'} ${e.text}`);
    for (const a of (state.album || [])) out.push(`${a.left}  🌾 ${a.name}(${a.stage}) — ${a.born} 부터 함께. 낳은 알 ${a.eggs}개, 자손 ${a.children}마리`);
    if (out.length === 1) out.push('아직 기록된 관찰 일지가 없어요.');
    return out;
  }
  function renderJournal(tab) {
    if (tab) ecoTab = (tab === 'dex' || tab === 'chal') ? tab : 'journal';
    const box = $('#journalList'); box.innerHTML = '';
    const dCnt = dexCount(), dTot = dexList().length;
    if ($('#ecoDexBadge')) $('#ecoDexBadge').textContent = `${dCnt}/${dTot}`;

    // 1) 관찰일지 탭
    const jPane = document.createElement('div');
    jPane.className = 'ecoPane'; jPane.id = 'ecoPaneJournal'; jPane.setAttribute('role', 'tabpanel'); jPane.dataset.epane = 'journal';
    jPane.insertAdjacentHTML('beforeend', '<div class="ecoPrintSec">📔 우리 반 생태 관찰일지</div>');
    const gSt = state.garden || { compost: 0, veggies: 0 };
    const livingCount = birds.filter((b) => !b.visitor && b.d.stage !== 'egg').length + (pigSys && pigSys.on && pigSys.on() ? pigSys.list().length : 0);
    const eggCount = birds.filter((b) => !b.visitor && b.d.stage === 'egg').length;
    const friendTxt = livingCount > 0 ? `${livingCount}마리` : (eggCount > 0 ? `알 ${eggCount}개` : '0마리');
    const js = (state.journal || []);
    const sum = document.createElement('div'); sum.className = 'ecoSummary';
    sum.innerHTML = `<div class="ecoStat">🐾 돌보는 친구<b>${friendTxt}</b></div>
      <div class="ecoStat">♻️ 텃밭 순환<b>퇴비 ${Number(gSt.compost) || 0} · 채소 ${Number(gSt.veggies) || 0}</b></div>
      <div class="ecoStat">📝 관찰 기록<b>${js.length + (state.album || []).length}건</b></div>`;
    jPane.appendChild(sum);
    if (!js.length && !(state.album || []).length) {
      jPane.insertAdjacentHTML('beforeend', '<p class="hint">아직 관찰 기록이 없어요. 동물 친구들을 돌보고 자라는 모습을 지켜보면 이곳에 자동으로 쌓여요.</p>');
    } else {
      for (const e of js) {
        const k = JR.KINDS[e.kind] || { icon: '·', title: '' };
        const el = document.createElement('div'); el.className = 'jItem';
        const safePhoto = typeof e.photo === 'string' && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i.test(e.photo) ? esc(e.photo) : '';
        el.innerHTML = `${safePhoto ? `<img class="jShot" src="${safePhoto}" alt="">` : '<div class="jShot noshot">' + esc(k.icon) + '</div>'}
          <div class="jBody"><div class="jTop"><b>${esc(k.icon)} ${esc(k.title)}</b><span class="jDay">${esc(e.day)}</span></div>
          <p>${esc(e.text)}</p></div>`;
        jPane.appendChild(el);
      }
      for (const a of (state.album || [])) {
        const el = document.createElement('div'); el.className = 'jItem';
        el.innerHTML = `<div class="jShot noshot">🌾</div><div class="jBody">
          <div class="jTop"><b>🌾 ${esc(a.name)}</b><span class="jDay">${esc(a.left)}</span></div>
          <p>${esc(a.born)} 부터 함께 지냈어요. 낳은 알 ${Number(a.eggs) || 0}개 · 자손 ${Number(a.children) || 0}마리</p></div>`;
        jPane.appendChild(el);
      }
    }
    box.appendChild(jPane);

    // 2) 행동 도감 탭 — 못 본 행동도 이름은 보여 준다. (#dexBox 계약 유지)
    const dPane = document.createElement('div');
    dPane.className = 'ecoPane'; dPane.id = 'ecoPaneDex'; dPane.setAttribute('role', 'tabpanel'); dPane.dataset.epane = 'dex';
    dPane.insertAdjacentHTML('beforeend', '<div class="ecoPrintSec">🔍 동물 행동 도감</div>');
    const dx = document.createElement('div'); dx.className = 'dexBox'; dx.id = 'dexBox';
    dx.innerHTML = `<div class="dexHead"><b>🔍 행동 도감</b><span>${dCnt} / ${dTot}</span></div>
      <p class="hint">동물이 특별한 행동을 하는 순간 눌러 보세요. 처음 발견하면 🪙 1코인을 받아요. (아래로 내려 30가지 행동을 모두 볼 수 있어요)</p>
      <div class="dexGrid">${dexList().map((e) => {
        const got = state.dex[e.id];
        return `<div class="dexCell ${got ? 'got' : ''}" title="${got ? esc(e.why) : '아직 못 봤어요'}"><span class="di${got ? '' : ' qmark'}">${got ? esc(e.icon) : '?'}</span><span class="dn">${esc(e.name)}</span>${got ? `<span class="dw">${esc(e.why)}</span><span class="dd">${esc(String(got.day || '').slice(5).replace('-', '/'))} · ${esc(got.by || '')}</span>` : ''}</div>`;
      }).join('')}</div>`;
    dPane.appendChild(dx);
    box.appendChild(dPane);

    // 3) 온도 챌린지 탭 — 초등 안내 형식(핵심 1줄 → 번호 목록 → 괄호 부가설명) + 인쇄용 손글씨 학습지
    const cPane = document.createElement('div');
    cPane.className = 'ecoPane'; cPane.id = 'ecoPaneChal'; cPane.setAttribute('role', 'tabpanel'); cPane.dataset.epane = 'chal';
    cPane.insertAdjacentHTML('beforeend', '<div class="ecoPrintSec">🌡️ 보온등 온도 지키기 관찰 학습지</div>');
    const cCard = document.createElement('div'); cCard.className = 'ecoChalCard';
    cCard.innerHTML = `<h4>🌡️ 5분 보온등 온도 지키기 실험</h4>
      <p><b>추운 날 보온등을 조절해 병아리가 편안한 온도를 지켜 보는 활동이에요.</b></p>
      <ol>
        <li>병아리가 보온등 아래로 뭉치면 보온등 온도를 올려요 (몸이 춥다는 신호예요).</li>
        <li>가장자리로 흩어지거나 헐떡이면 보온등 온도를 낮춰요 (너무 덥다는 신호예요).</li>
        <li>5분이 끝나면 오늘 실험에서 알게 된 점을 한 줄로 적어 정리해요 (이름은 인쇄지에만 손으로 적어요).</li>
      </ol>
      <div class="ecoChalPrint">✏️ 오늘 실험에서 알게 된 점:<span class="ecoWriteLine"></span><span class="ecoWriteLine"></span></div>
      <button class="primary" id="btnEcoStartChal">🌡️ 온도 챌린지 시작하기</button>`;
    cPane.appendChild(cCard);
    box.appendChild(cPane);
    const startBtn = $('#btnEcoStartChal');
    if (startBtn) startBtn.addEventListener('click', () => { $('#journalModal').classList.add('hidden'); chalStart(); });

    setEcoTab(ecoTab);
  }
  $('#btnJPrint').addEventListener('click', () => window.print());
  $('#btnJCopy').addEventListener('click', () => {
    const txt = ['📔 티처펫 · 우리 반 생태 수첩', ''].concat(journalLines()).join('\n');
    const fail = () => toast('복사가 안 되는 브라우저예요. 인쇄를 써 보세요', false, 6000);
    if (!navigator.clipboard || !navigator.clipboard.writeText) { fail(); return; }
    Promise.resolve(navigator.clipboard.writeText(txt))
      .then(() => toast('📋 생태 수첩을 복사했어요. 패들렛이나 문서에 붙여 넣으세요', false, 6000))
      .catch(fail);
  });
  $('#closeJournal').addEventListener('click', () => $('#journalModal').classList.add('hidden'));

  // 타이머 탭

  // 설정 탭
  function renderSettings() {
    $('#classCode').value = state.classCode || '';
    $('#wxLine').textContent = `${wx.icon} ${wx.name}${state.classCode ? ' · ' + state.classCode + '반' : ''}`;
    $('#soundOn').checked = state.settings.sound;
    $('#plainCursor').checked = !!state.settings.plainCursor;
    $('#fastGrow').checked = !!state.settings.fast;
    $('#pigOn').checked = pigSys.on();
    if ($('#lowPowerOn')) $('#lowPowerOn').checked = !!state.settings.lowPower;
    if ($('#mode2dOn')) $('#mode2dOn').checked = !!state.settings.mode2d;
    if ($('#classLockOn')) $('#classLockOn').checked = !!state.settings.classLock;
    if ($('#classPreset')) $('#classPreset').value = state.settings.classPreset || 'elem';
    if ($('#calmRestOn')) $('#calmRestOn').checked = state.settings.calmRest !== false;
    if ($('#seasonOverride')) $('#seasonOverride').value = state.settings.seasonOverride || 'auto';
    const pinSt = $('#pinStatus'); if (pinSt) { const hasP = !!state.settings.teacherPinHash; pinSt.textContent = hasP ? '🔒 설정됨' : '🔓 미설정'; pinSt.classList.toggle('set', hasP); }
    const cal = !!state.settings.useCalendar;
    $('#useCalendar').checked = cal;
    $('#pauseWeekends').checked = state.settings.pauseWeekends !== false;
    for (const el of ['#pauseWeekends', '#vacationOn', '#btnAddHoliday']) { const n = $(el); if (n) n.disabled = !cal; }
    $('#vacationOn').checked = !!state.settings.vacation;
    const v = state.settings.vacation;
    $('#calInfo').textContent = (cal ? '' : '학사일정을 켜면 주말·공휴일·방학에 시간이 멈춥니다. ')
      + `🧊 돌봄 프리즈 ${state.freezes}개 남음` + (v ? ` · 🏖️ 방학 ${v.from}~${v.to}` : '')
      + ((state.settings.holidays || []).length ? ` · 🗓️ 쉬는 날 ${state.settings.holidays.length}일` : '');
      $$('[data-size]').forEach((b) => b.classList.toggle('primary', +b.dataset.size === state.settings.size));
      }
  $('#btnAdv').addEventListener('click', () => {
    const hid = $('#advBox').classList.toggle('hidden');
    $('#btnAdv').textContent = hid ? '⋯ 자세한 설정' : '⋯ 접기';
  });
  $('#btnPrivacy2').addEventListener('click', () => { if (api.openExternal) api.openExternal(location.origin + location.pathname + 'privacy.html'); else location.href = 'privacy.html'; });
  $('#btnWipe2').addEventListener('click', () => { const b = document.querySelector('#wbWipe'); if (b) b.click(); else toast('데스크톱 버전에서는 설정 폴더를 지워 주세요', false, 7000); });
  $('#btnExport2').addEventListener('click', () => { if (window.__tpExport) { state.lastBackup = today(); markDirty(); window.__tpExport(); } else toast('웹 버전에서만 됩니다', false, 5000); });
  $('#btnImport2').addEventListener('click', () => { const f = document.querySelector('#wbFile'); if (f) f.click(); else toast('웹 버전에서만 됩니다', false, 5000); });
  $('#btnViewReset').addEventListener('click', () => { state.settings.zoom = 1; state.settings.elev = 16.5; world.view.tx = 0; world.view.tz = world.zMin * 0.42; markDirty(); resize(); toast('화면을 처음 시점으로 되돌렸어요'); });
  // 카메라로 찍으면 바로 열리도록 QR 에는 주소를 담는다.
  // '#' 뒤는 서버로 전송되지 않는다 — 그래서 닭 이름이 우리 서버에도, 남의 서버에도 남지 않는다.
  function codeUrl(code) {
    if (!/^https?:$/.test(location.protocol)) return code;   // 데스크톱(file://)은 글자 그대로
    return location.origin + location.pathname + '#f=' + code.replace(/^농장-/, '');
  }
  // 우리 반 — 숫자만 남는다 (weather.cleanClass). 기기 안에만 있고 어디로도 보내지 않는다.
  $('#classCode').addEventListener('change', (e) => {
    const v = WX.cleanClass(e.target.value);
    e.target.value = v;                      // 정리된 모습을 그대로 보여 준다
    if (v === state.classCode) return;
    state.classCode = v; markDirty(); applyWeather();
    toast(v ? `${v}반 날씨로 맞췄어요 — ${wx.icon} ${wx.name}` : `전국 공통 날씨로 돌렸어요 — ${wx.icon} ${wx.name}`, false, 5000);
  });

  // 오늘 자랑 글 — 이름도 학교도 반도 들어가지 않는다. 숫자와 날씨뿐이다.
  function bragText() {
    const chicks = birds.filter((b) => b.d.stage === 'chick').length;
    const days = birds.length ? Math.max(...birds.map((b) => daysCared(b))) : 0;
    const out = [`🐔 우리 농장 ${days}일차`, `${wx.icon} 오늘은 ${wx.name}`];
    if (chicks) out.push(`🐤 병아리 ${chicks}마리 무사해요`);
    else if (birds.length) out.push(`🐓 닭 ${birds.length}마리와 지내요`);
    const last = (state.journal || []).slice(-1)[0];
    if (last && last.text) out.push(`📔 ${last.text}`);
    return out.join('\n');
  }
  $('#btnBrag').addEventListener('click', () => {
    if (!birds.length) { toast('아직 자랑할 닭이 없어요', false, 5000); return; }
    const t = bragText();
    const done = () => toast('📋 자랑 글을 복사했어요');
    const fail = () => grannySay('복사가 안 되네요. 아래 내용을 그대로 옮겨 적어 보세요.',
      [{ label: '알겠어요', primary: true, fn: grannyHide }], 'think', { code: t });
    try {
      const p = navigator.clipboard && navigator.clipboard.writeText(t);
      if (p && p.then) p.then(done, fail); else fail();
    } catch (e) { fail(); }
  });

  // ---- 할머니의 가게 ----
  let shopKind = 'hat', shopBird = null;      // shopBird = 모자를 씌울 닭
  const owned = (kind, id) => SHOP.free(kind, id) || (state.owned[kind] || []).includes(id);
  function equipped(kind, id) {
    if (kind === 'coop') return state.farm.coopSkin === id;
    if (kind === 'ground') return state.farm.ground === id;
    if (kind === 'hat') return !!shopBird && shopBird.d.hat === id;
    return false;                              // 장식물은 '입는' 것이 아니라 놓는 것
  }
  function openShop(kind, bird) {
    shopKind = kind || 'hat';
    // 닭을 고르지 않고 열어도 모자를 바로 씌울 수 있게 — 첫 닭을 골라 두고, 위에서 바꿀 수 있다
    shopBird = bird || (shopBird && birds.includes(shopBird) ? shopBird : null) || birds.find((b) => b.d.stage !== 'egg' && !b.visitor) || null;
    $$('.stab').forEach((t) => t.classList.toggle('on', t.dataset.kind === shopKind));
    renderShop(); closePanel();
    $('#shopModal').classList.remove('hidden');
  }
  const DECO_MAX = 16;                     // 마당에 한 번에 놓을 수 있는 장식
  const placedOf = (id) => state.farm.decos.filter((q) => q.kind === id).length;
  const storedOf = (id) => (state.farm.stored || {})[id] || 0;
  // '지금 아니면 못 산다'가 되지 않게 — 해마다 돌아온다는 것을 먼저 말한다
  const seasonLabel = (it) => { const S = SHOP.SEASONS[it.season]; return S ? `${S.icon} 해마다 ${S.name}에 돌아와요 (${S.from.replace('-', '/')}~${S.to.replace('-', '/')})` : ''; };
  function renderShop() {
    $('#shopCoins').textContent = '🪙 ' + state.coins;
    // 모자 칸: 누구에게 씌울지 위에서 고른다
    const who = $('#shopBirds');
    const flock = birds.filter((b) => b.d.stage !== 'egg' && !b.visitor);
    who.innerHTML = '';
    who.classList.toggle('hidden', shopKind !== 'hat' || !flock.length);
    for (const b of flock) {
      const el = document.createElement('button');
      el.className = 'small' + (b === shopBird ? ' primary' : '');
      el.textContent = `${b.d.hat ? (SHOP.get('hat', b.d.hat) || {}).icon || '🧢' : '🐤'} ${b.d.name}`;
      el.addEventListener('click', () => { shopBird = b; renderShop(); });
      who.appendChild(el);
    }
    const hint = {
      hat: shopBird ? `${shopBird.d.name}에게 씌울 모자예요. 같은 모자를 한 번 더 누르면 벗어요.` : '아직 모자를 씌울 닭이 없어요.',
      coop: '닭장 지붕 색을 고르세요.',
      deco: `사면 마당에 놓여요. 끌어서 옮기고, [보관]을 누르면 보관함에 들어가요 (마당에 ${state.farm.decos.length}/${DECO_MAX}).`,
      ground: '마당 바닥을 고르세요.',
    }[shopKind];
    $('#shopHint').textContent = hint + ' 꾸미기는 겉모습만 바꿔요.';
    const grid = $('#shopGrid');
    grid.innerHTML = '';
    const day = today();
    // 모자 벗기기 칸
    if (shopKind === 'hat' && shopBird && shopBird.d.hat) {
      const off = document.createElement('button');
      off.className = 'shopItem own'; off.dataset.act = 'hatoff';
      off.innerHTML = '<span class="si">🚫</span><span class="sn">모자 벗기기</span><span class="sp">공짜</span>';
      off.addEventListener('click', () => { shopBird.d.hat = null; applyHat(shopBird); markDirty(); renderShop(); renderCoop(); toast(`${shopBird.d.name}의 모자를 벗겼어요`); });
      grid.appendChild(off);
    }
    // 지금 철에 파는 계절 물건을 맨 앞에, 나머지는 값 순서로. 철이 지난 것은 맨 뒤에 흐리게.
    const list = SHOP.of(shopKind).slice().sort((a, b) => {
      const ra = a.season ? (SHOP.inSeason(a, day) ? 0 : 2) : 1, rb = b.season ? (SHOP.inSeason(b, day) ? 0 : 2) : 1;
      return ra - rb || a.price - b.price;
    });
    for (const it of list) {
      const has = owned(shopKind, it.id), on = equipped(shopKind, it.id);
      const sell = SHOP.inSeason(it, day);
      const deco = shopKind === 'deco';
      const st = deco ? storedOf(it.id) : 0, pl = deco ? placedOf(it.id) : 0;
      const poor = !has && state.coins < it.price;
      const el = document.createElement('button');
      el.className = 'shopItem' + (on ? ' on' : has ? ' own' : '') + ((poor && !st) || (!sell && !has && !st) ? ' cant' : '') + (it.season && sell ? ' season' : '');
      let sp;
      if (on) sp = '쓰고 있어요';
      else if (deco && st) sp = `보관함 ${st}개 · 누르면 놓기`;
      else if (!sell && !(has && !deco)) sp = seasonLabel(it);
      else if (has && !deco) sp = '가지고 있어요';
      else sp = '🪙 ' + it.price;
      el.innerHTML = `${it.season && sell ? `<span class="sbadge">${esc((SHOP.SEASONS[it.season] || {}).name || '')}</span>` : ''}<span class="si">${esc(it.icon)}</span><span class="sn">${esc(it.name)}</span><span class="sp">${esc(sp)}</span>`
        + (deco && pl ? `<span class="sput">마당에 ${pl}개 <span class="sstore" data-store="${esc(it.id)}">보관</span></span>` : '');
      el.addEventListener('click', (e) => {
        if (e.target.dataset && e.target.dataset.store) { storeDeco(e.target.dataset.store); return; }
        pickShop(it, has);
      });
      grid.appendChild(el);
    }
  }
  // 마당의 장식 하나를 보관함으로 (가장 나중에 놓은 것부터). 코인은 그대로 — 다시 놓을 때 공짜다.
  function storeDeco(kind, uidOf) {
    const i = uidOf ? state.farm.decos.findIndex((q) => q.uid === uidOf) : state.farm.decos.map((q) => q.kind).lastIndexOf(kind);
    if (i < 0) return false;
    const [d] = state.farm.decos.splice(i, 1);
    state.farm.stored[d.kind] = (state.farm.stored[d.kind] || 0) + 1;
    world.setDecos(state.farm.decos); markDirty(); renderShop();
    const it = SHOP.get('deco', d.kind);
    toast(`📦 ${it ? it.icon + ' ' + it.name : '장식'}을(를) 보관함에 넣었어요. 가게에서 언제든 다시 놓을 수 있어요`, false, 5000);
    return true;
  }
  function pickShop(it, has) {
    // 장식물은 살 때마다 하나씩 더 놓인다. 나머지는 한 번 사면 계속 쓴다.
    const fromStore = it.kind === 'deco' && storedOf(it.id) > 0;          // 보관함에 있으면 꺼내 놓는다 (공짜)
    if (it.kind === 'deco' && state.farm.decos.length >= DECO_MAX) { toast(`마당이 꽉 찼어요 (${DECO_MAX}개). 장식 하나를 [보관]하고 다시 놓아 주세요`, false, 6000); return; }
    if (!fromStore && (!has || it.kind === 'deco') && !SHOP.inSeason(it, today())) { toast(`🗓️ ${seasonLabel(it)}`, false, 5000); return; }
    if (fromStore) state.farm.stored[it.id] -= 1;
    else if (!has || it.kind === 'deco') {
      if (state.coins < it.price) { coinShort(it.price); return; }
      state.coins -= it.price;
      if (!has) (state.owned[it.kind] = state.owned[it.kind] || []).push(it.id);
    }
    if (it.kind === 'coop') state.farm.coopSkin = it.id;
    else if (it.kind === 'ground') state.farm.ground = it.id;
    else if (it.kind === 'deco') {
      const spot = { x: rand(world.xMin + 4, world.xMax - 4), z: clampZ(rand(world.zMin + 5, world.zMax - 3)) };
      state.farm.decos.push({ uid: uid(), kind: it.id, x: spot.x, z: spot.z });
      toast(`${it.icon} ${it.name}을(를) 마당에 놓았어요${fromStore ? ' (보관함에서)' : ''}. 끌어서 옮겨 보세요`, false, 6000);
    } else if (it.kind === 'hat') {
      if (!shopBird) { toast('먼저 닭을 고르세요', false, 5000); return; }
      shopBird.d.hat = shopBird.d.hat === it.id ? null : it.id;
      applyHat(shopBird);
    }
    markDirty(); applyDecor(); renderShop(); renderCoop();
  }
  $$('.stab').forEach((t) => t.addEventListener('click', () => openShop(t.dataset.kind, shopBird)));
  $('#closeShop').addEventListener('click', () => $('#shopModal').classList.add('hidden'));
  $('#shopModal').addEventListener('click', (e) => { if (e.target.id === 'shopModal') $('#shopModal').classList.add('hidden'); });
  $('#btnShop').addEventListener('click', () => openShop('hat', null));

  $('#btnMyCode').addEventListener('click', () => { closePanel(); showMyCode(); });
  $('#btnCodeMake').addEventListener('click', () => showMyCode());
  function showMyCode() {
    const code = FC.make(state);
    if (!code) { toast('아직 데려갈 닭이 없어요', false, 5000); return; }
    const qr = QR.svg(codeUrl(code), 168);
    const shorts = birds.filter((b) => !b.visitor && FC.short(b.d)).map((b) => `  ${b.d.name}  →  ${FC.short(b.d)}`).join('\n');
    grannySay(`친구 마당에 놀러 보내려면 이 짧은 코드를 알려 주세요.\n${shorts}\n\n다른 기기(학교↔집)로 옮길 때는 아래 긴 코드나 그림을 쓰면 돼요.`,
      [{ label: '복사하기',
         primary: true,
         // 복사는 약속(Promise)으로 끝난다. try/catch 로만 감싸면 실패가 새어 나가
         // "복사했어요" 라고 거짓말을 하게 된다. 성공한 뒤에만 알린다.
         fn: () => {
           const done = () => toast('📋 농장 코드를 복사했어요');
           const fail = () => toast('복사가 안 돼요. 코드를 손으로 적어 주세요', false, 6000);
           try {
             const p = navigator.clipboard && navigator.clipboard.writeText(code);
             if (p && p.then) p.then(done, fail); else fail();
           } catch (e) { fail(); }
         } },
       { label: '닫기', fn: grannyHide }], 'think', { code, qr });
  }
  // 코드를 실제로 받아들이는 곳 — 손으로 넣든 QR 로 들어오든 여기 하나를 지난다
  function applyFarmCode(r) {
    state.flock = r.birds.map((b) => newBird(b.stage, b));
    state.coins = r.coins;
    for (const id of (r.dex || [])) if (!state.dex[id]) state.dex[id] = { day: today(), by: '' };   // 도감은 합친다 — 잃을 이유가 없다
    // 돼지 가족도 함께 온다. 학교에서 선생님이 켠 돼지를 집으로 옮기면 집에서도 켜진다 (2026-12-04)
    if (r.pigs) pigSys.adopt(r.pigs);
    const guests = birds.filter((b) => b.visitor);
    for (const b of birds) if (!b.visitor) disposeRuntime(b);
    birds = state.flock.map(makeRuntime);
    for (const b of birds) { b.x = rand(world.xMin + 4, world.xMax - 4); b.z = clampZ(rand(world.zMin + 4, world.zMax - 2)); decide(b); }
    birds.push(...guests);
    markDirty(); renderCoop();
  }
  // ── 친구 닭 놀러 오기 ──
  // 친구의 '내 닭 코드'를 넣으면 그 닭이 그날 하루 우리 마당에 놀러 온다.
  // 예전에는 코드를 넣으면 우리 닭이 전부 친구 닭으로 '바뀌었다' — 초대인 줄 알고 넣은 아이가 농장을 잃을 수 있었다.
  const VISIT_MAX = 3;
  function makeVisitor(v) {
    const d = newBird(v.stage, { id: v.id || uid(), name: v.name, sex: v.sex, trait: v.trait, visitor: true, care: {}, hunger: 90, thirst: 90, aff: 60, momId: null });
    const rt = makeRuntime(d);
    rt.visitor = true;
    return rt;
  }
  function loadVisitors() {
    const day = today();
    const stay = [], gone = [];
    for (const v of state.visitors) (v.until >= day ? stay : gone).push(v);
    for (const b of birds.filter((q) => q.visitor && !stay.some((v) => v.id === q.d.id))) { disposeRuntime(b); birds.splice(birds.indexOf(b), 1); }
    for (const v of stay) if (!birds.some((q) => q.d.id === v.id)) { const rt = makeVisitor(v); rt.x = rand(world.xMin + 4, world.xMax - 4); rt.z = clampZ(rand(world.zMin + 5, world.zMax - 3)); birds.push(rt); }
    if (gone.length) { state.visitors = stay; markDirty(); later0(() => toast(`🏠 ${gone.map((v) => v.name).join(', ')}(이)가 친구네 집으로 돌아갔어요`, false, 7000), 3000); }
    renderCoop();
  }
  function inviteVisitors(list) {
    const room = VISIT_MAX - state.visitors.length;
    if (room <= 0) { toast(`놀러 온 닭이 벌써 ${VISIT_MAX}마리예요. 한 마리를 집으로 보내고 다시 불러 주세요`, false, 7000); return 0; }
    const come = list.slice(0, room);
    const lk = lookSpot();
    for (const v of come) {
      const rec = { id: uid(), name: v.name, stage: v.stage, sex: v.sex, trait: v.trait, until: today() };
      state.visitors.push(rec);
      const rt = makeVisitor(rec);
      rt.x = clamp(lk.x + rand(-3, 3), world.xMin + XMARGIN, world.xMax - XMARGIN); rt.z = clampZ(lk.z + rand(-2, 2));
      birds.push(rt); jump(rt, 260); showIcon(rt, '👋', 2500);
      // 놀러 온 수탉이 머무는 동안은 우리 알에서 병아리가 태어난다 (예전 '씨알 코드'가 하던 일)
      if (v.stage === 'rooster') state.borrowed = { name: v.name, trait: v.trait, until: U.addDays(today(), 2), code: 'visit' };
    }
    markDirty(); renderCoop();
    for (const b of birds) if (!b.visitor && eligible(b)) decide(b);
    return come.length;
  }
  function sendHome(b) {
    state.visitors = state.visitors.filter((v) => v.id !== b.d.id);
    disposeRuntime(b); birds.splice(birds.indexOf(b), 1);
    markDirty(); renderCoop(); toast(`🏠 ${b.d.name}(이)가 친구네 집으로 돌아갔어요`, false, 5000);
  }
  // 코드를 받았을 때 — 놀러 오기가 먼저다 (안전한 쪽)
  function receiveCode(r) {
    const names = r.birds.map((b) => b.name).join(', ');
    const pigLine = r.pigs ? `\n돼지 가족 ${r.pigs.list.length}마리도 있구나 (옮겨 오면 돼지도 함께 와요).` : '';
    grannySay(`코드 속에 ${r.birds.length}마리가 있어요.\n${names}${pigLine}\n\n친구 닭을 놀러 오게 할까요?\n아니면 이 기기로 옮겨 올까요?`,
      [{ label: '🐔 놀러 오게 하기', primary: true, fn: () => chooseGuests(r) },
       { label: '📦 내 닭 옮겨 오기', fn: () => confirmMove(r) },
       { label: '그만둘래요', fn: grannyHide }], 'think');
  }
  function chooseGuests(r) {
    if (r.birds.length === 1) { grannyHide(); const n = inviteVisitors(r.birds); if (n) toast(`👋 ${r.birds[0].name}(이)가 놀러 왔어요! 오늘 하루 함께 놀아요`, true, 7000); return; }
    grannySay('누구를 부를까?', r.birds.map((b) => ({ label: `${b.name} (${STAGE_KO[b.stage] || ''})`, fn: () => { grannyHide(); const n = inviteVisitors([b]); if (n) toast(`👋 ${b.name}(이)가 놀러 왔어요!`, true, 6000); } }))
      .concat([{ label: '모두 부르기', primary: true, fn: () => { grannyHide(); const n = inviteVisitors(r.birds); if (n) toast(`👋 친구 닭 ${n}마리가 놀러 왔어요!`, true, 6000); } }]), 'smile');
  }
  function confirmMove(r) {
    const mine = birds.filter((b) => !b.visitor).length;
    if (!mine) { grannyHide(); applyFarmCode(r); toast('📦 닭들을 이 기기로 옮겨 왔어요', true, 6000); return; }
    // 되돌릴 수 없는 일이라 한 번 더 묻는다 — confirm() 은 내장 브라우저에서 막히면 '아니요'가 된다
    grannySay(`지금 마당에 있는 닭 ${mine}마리 대신 코드 속 ${r.birds.length}마리로 바뀝니다.\n되돌릴 수 없어요. 그래도 옮길까요?\n(친구 닭을 부르려면 [놀러 오게 하기]를 골라 주세요)`,
      [{ label: '아니요, 놀러 오게 할래요', primary: true, fn: () => chooseGuests(r) },
       { label: '네, 옮겨 올래요', fn: () => { grannyHide(); applyFarmCode(r); toast('📦 닭들을 이 기기로 옮겨 왔어요', true, 6000); } }], 'worry');
  }
  // 받은 코드를 읽는다 — 긴 농장 코드면 놀러 오기/옮겨 오기를 묻고, 짧은 놀러 가기 코드면 바로 놀러 온다
  function takeCode(inp) {
    const t = String(inp || '').trim();
    if (t.startsWith('농장-')) { const r = FC.read(t); if (r.error) { toast(r.error, false, 7000); return 'error'; } receiveCode(r); return 'farm'; }
    const v = FC.readShort(t);
    if (!v) { toast('코드가 조금 다른 것 같아요. 한 글자씩 다시 확인해 볼까요? (예: 초코-3F7K)', false, 7000); return 'error'; }
    const n = inviteVisitors([v]);
    if (n) grannySay(`친구네 ${v.name}(이)가 놀러 왔어요! (${STAGE_KO[v.stage] || ''} · ${v.trait})\n오늘 하루 함께 놀다가 내일 돌아가요.${v.stage === 'rooster' ? '\n이 수탉이 머무는 동안은 우리 알에서 병아리가 태어나요.' : ''}`,
      [{ label: '반가워!', primary: true, fn: grannyHide }], 'smile');
    return 'visit';
  }
  async function codeIn() {
    const inp = await askText('친구에게 받은 코드를 넣어 주세요\n(짧은 코드 예: 초코-3F7K · 긴 코드는 "농장-" 으로 시작해요)', '');
    if (!inp) return;
    takeCode(inp);
  }
  $('#btnCodeUse').addEventListener('click', codeIn);
  $('#btnCodeIn').addEventListener('click', () => { closePanel(); codeIn(); });
  $('#btnMore').addEventListener('click', () => {
    const hidden = $('#moreBox').classList.toggle('hidden');
    $('#btnMore').textContent = hidden ? '⋯ 더 보기' : '⋯ 접기';
  });
  $('#btnLetter').addEventListener('click', () => {
    const url = C.LETTER_FORM;
    if (!url) { toast('편지함이 아직 준비되지 않았어요', false, 6000); return; }
    grannySay('고치고 싶은 점이나 전하고 싶은 말이 있으면 적어 주세요.\n\n새 창이 열려요. 작성한 글은 개발 선생님께 전달되니,\n이름이나 학교는 적지 마세요.',
      [{ label: '편지 쓰러 가기', primary: true, fn: () => { grannyHide(); if (api.openExternal) api.openExternal(url); else window.open(url, '_blank', 'noopener'); } },
       { label: '다음에요', fn: grannyHide }], 'smile');
  });
  // (씨알 코드는 '친구 닭 놀러 오기'로 합쳤다 — 놀러 온 수탉이 같은 일을 한다)
  $('#gAsk').addEventListener('click', () => { if ($('#granny').classList.contains('hidden')) askGranny(); else grannyHide(); });
  $('#btnResetProps').addEventListener('click', () => { state.farm.placements = {}; markDirty(); layoutHome(); toast('소품 배치를 처음으로 되돌렸어요'); });
  $('#useCalendar').addEventListener('change', (e) => {
    state.settings.useCalendar = e.target.checked; markDirty(); renderSettings();
    toast(e.target.checked ? '🗓️ 학사일정을 씁니다 — 주말·공휴일·방학엔 시간이 멈춰요' : '🗓️ 학사일정을 끕니다 — 매일 시간이 흘러요', false, 7000);
  });
  $('#pauseWeekends').addEventListener('change', (e) => { state.settings.pauseWeekends = e.target.checked; markDirty(); });
  $('#vacationOn').addEventListener('change', async (e) => {
    if (e.target.checked) {
      const from = await askText('방학 시작일 (예: 2026-12-24)', today());
      const to = from ? await askText('방학 끝나는 날 (예: 2027-02-28)', from) : null;
      if (from && to) { state.settings.vacation = { from, to }; toast(`🏖️ ${from} ~ ${to} 은 시간이 멈춰요`, true, 8000); }
      else e.target.checked = false;
    } else state.settings.vacation = null;
    markDirty(); renderSettings();
  });
  $('#btnAddHoliday').addEventListener('click', async () => {
    const d = await askText('쉬는 날을 추가해요 (예: 2026-10-05)', today());
    if (!d) return;
    state.settings.holidays = (state.settings.holidays || []).concat([d]);
    markDirty(); renderSettings(); toast(`🗓️ ${d} 을(를) 쉬는 날로 저장했어요`, false, 6000);
  });
  $('#soundOn').addEventListener('change', (e) => { state.settings.sound = e.target.checked; markDirty(); if (e.target.checked) chime(); });
  $('#fastGrow').addEventListener('change', (e) => {
    state.settings.fast = e.target.checked; C.setFast(e.target.checked); markDirty(); renderCoop();
    for (const b of birds) if (!b.visitor) growCheck(b);
    toast(e.target.checked ? '🐣 수업용 빠르게 — 알 2 · 병아리 4 · 어린닭 6 돌본 날이면 자라요' : '🐢 원래 빠르기 — 알 7 · 병아리 14 · 어린닭 28 돌본 날', false, 7000);
  });
  $('#plainCursor').addEventListener('change', (e) => { state.settings.plainCursor = e.target.checked; markDirty(); setCur(curKind, true); });
  $('#autostart').addEventListener('change', (e) => api.setAutostart(e.target.checked));
  $('#btnQuit').addEventListener('click', async () => { await persist(); api.quit(); });

  let dayMark = today();
  setInterval(() => {
    if (today() !== dayMark) { dayMark = today(); SCH.markOpened(state); checkNeglect(); tryReturn(); loadVisitors(); }
    if (!panel.classList.contains('hidden')) renderCoop();
  }, 1200);
  api.on('ui:toggle-menu', togglePanel);
  api.on('ui:toggle-lowpower', () => { state.settings.lowPower = !state.settings.lowPower; markDirty(); applyPerfMode(); toast(state.settings.lowPower ? '⚡ 저사양 모드를 켰어요' : '✨ 일반 3D 모드로 돌아왔어요', false, 3500); });
  api.on('pet:size', (s) => { state.settings.zoom = clamp(s / 4, 0.55, 2.2); markDirty(); resize(); });
  $('#chkDetail').checked = detailOn();
  $('#chkDetail').addEventListener('change', (e) => { state.settings.detail = e.target.checked; markDirty(); renderCoop(); });
  api.on('pet:toggle-visible', () => { visible = !visible; canvas.style.display = visible ? '' : 'none'; overlay.style.display = visible ? '' : 'none'; });
  api.on('work-area', () => setTimeout(resize, 50));

  // ---- 시작 ----
  // 링크의 ?fast=1 / ?fast=0 을 읽는다 (없으면 null — 아이가 정한 것을 그대로 둔다)
  function fastParam(search) {
    try { const q = new URLSearchParams(search || '').get('fast'); return q === '1' ? true : q === '0' ? false : null; } catch (e) { return null; }
  }
  async function init() {
    await C.loadPrices(api);
    const saved = await api.loadState();
    const migrated = ST.migrate(saved);
    if (migrated) state = migrated;
    if (state.lampPower > 0) state.lampPower = snapLamp(state.lampPower);   // 3칸(0.35·0.65) 시절 저장값을 5칸 중 가까운 칸으로
    else if (saved) toast('저장 데이터를 읽지 못해 새로 시작합니다', true, 9000);
    // 수업용 빠르게 — 선생님이 클래스룸에 올린 링크 끝의 ?fast=1 로 켠다 (학생 화면과 선생님 화면은 연결돼 있지 않다)
    const fastFromLink = fastParam(location.search);
    if (fastFromLink !== null && !!state.settings.fast !== fastFromLink) {
      state.settings.fast = fastFromLink; markDirty();
      later0(() => toast(fastFromLink ? '🐣 선생님이 「수업용 빠르게」를 켜셨어요 — 며칠이면 한살이를 다 볼 수 있어요' : '🐢 「수업용 빠르게」를 껐어요', true, 8000), 2500);
    }
    C.setFast(!!state.settings.fast);
    try {
      const qs = new URLSearchParams(location.search);
      if (qs.get('low') === '1') state.settings.lowPower = true;
      else if (qs.get('low') === '0') state.settings.lowPower = false;
      if (qs.get('2d') === '1') state.settings.mode2d = true;
      else if (qs.get('2d') === '0') state.settings.mode2d = false;
      if (CLS) {
        const cp = CLS.parseClassParam(location.search);
        if (cp.hasClass) {
          state.settings.classLock = Array.isArray(cp.schedule) && cp.schedule.length > 0;
          state.settings.classSchedule = state.settings.classLock ? cp.schedule : null;
          markDirty();
        }
        if (cp.observe) classObserveTemp = true;
      }
    } catch (e) {}
    if (GDN) GDN.ensure(state);
    applyPerfMode();
    // 자리 비운 시간만큼 배고픔·목마름 (시간당 4, 최대 40)
    // 주말·방학은 시간이 흐르지 않는다. 그리고 한 번에 12시간을 넘겨 흐르지 않는다.
    const awayH = SCH.effectiveAwayHours(state.lastSeen, now(), state);
    const loss = Math.min(40, awayH * 4);
    state.feed = clamp(state.feed - awayH * 4, 0, 100);
    state.water = clamp(state.water - awayH * 5, 0, 100);
    state.bedding = clamp(state.bedding - awayH * 1.2, 0, 100);
    for (const d of state.flock) { ST.ensureBird(d); d.hunger = clamp(d.hunger - loss, 15, 100); d.thirst = clamp(d.thirst - loss, 15, 100); d.energy = clamp(d.energy + loss * 1.5, 0, 100); d.stress = 0; }
    resize();
    birds = state.flock.map(makeRuntime);
    loadVisitors();
    pigSys.load();
    // 선생님 링크의 ?pig=1 — 돼지 식구를 들인다 (?pig=0 이면 이웃 농장에 보낸다)
    const pigLink = (() => { try { const q = new URLSearchParams(location.search).get('pig'); return q === '1' ? true : q === '0' ? false : null; } catch (e) { return null; } })();
    if (pigLink !== null && pigLink !== pigSys.on()) pigSys.enable(pigLink, !state.onboarded);
    checkNeglect();        // 지난 등교일을 먼저 정산한 뒤 오늘을 시작한다
    SCH.markOpened(state); markDirty();
    tryReturn();
    syncSupplies();
    HYG.restore(state.poops);
    const info = await api.info();
    $('#version').textContent = 'v' + info.version; $('#autostart').checked = !!info.openAtLogin;
    // 환영 카드가 떠 있는 동안에는 할머니가 끼어들면 안 된다.
    // (카드 뒤에서 말이 시작돼 버튼이 화면 밖으로 삐져나가던 문제)
    const afterWelcome = (fn, delay) => {
      let done = false;
      const go = () => { if (done) return; done = true; later0(fn, delay || 0); };
      if (!document.querySelector('#welcome')) go();
      else api.on('ui:begin', go);
    };

    // QR 을 찍고 들어온 경우 — 주소의 '#' 뒤에 코드가 실려 온다.
    // 주소는 먼저 지운다. 남겨 두면 새로고침할 때마다 같은 닭이 또 들어온다.
    let incoming = null;
    const hash = (location.hash || '').match(/^#f=([A-Za-z0-9_-]+-[A-Z0-9]{3})$/);
    if (hash) {
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { location.hash = ''; }
      const r = FC.read('농장-' + hash[1]);
      if (r.error) toast(r.error, false, 7000); else incoming = r;
    }
    if (incoming) afterWelcome(() => receiveCode(incoming), 700);   // QR 로 들어와도 같은 길 — 놀러 오기가 먼저

    // 할머니 용돈 — 모이·물을 다 챙긴 날에만. 기다리면 쌓이는 게 아니라 돌봐야 쌓인다.
    // 연속으로 챙기면 조금 더 준다 (최대 +3).
    const ALLOWANCE = 4;
    function payAllowance() {
      if (!birds.length || !state.onboarded) return;
      const day = today();
      if (state.allowance.day === day) return;
      if (!birds.every((b) => b.visitor || b.d.stage === 'egg' || ST.caredToday(b.d))) return;
      if (!pigSys.caredToday()) return;              // 돼지 가족도 여물을 먹어야 오늘 돌봄이 끝난다
      // 매일 똑같이. '연속 N일' 보너스는 빠진 날을 손해로 만든다 — 매일 접속하게 만드는 압박이라 뺐다.
      const pay = ALLOWANCE;
      state.allowance.day = day; state.allowance.streak = 0; state.coins += pay; markDirty(); renderCoop();
      dayDone(pay);
    }
    payAllowanceRef = payAllowance;
    payAllowance();

    // 오늘 날씨를 하루 한 번 알려 준다. 날씨가 바뀌는 건 아이가 어쩔 수 없는 일이니,
    // 혼내는 말이 아니라 '오늘은 이런 날이니 이걸 보아라' 하는 말로 한다.
    applyDecor();
    applyWeather();
    let toldWeather = false;
    if (birds.length && state.onboarded && state.wxTold !== today() && !incoming) {
      state.wxTold = today(); markDirty(); toldWeather = true;
      afterWelcome(() => grannySay(`${wx.icon} ${wx.name}.\n${wx.say}`,
        [{ label: '알겠어요', primary: true, fn: grannyHide }],
        wx.key === 'clear' ? 'smile' : (wx.key === 'rain' || wx.key === 'cold' || wx.key === 'hot') ? 'worry' : 'think'), 2200);
    }

    // 오래 안 챙겼으면 한 번 일러 준다. 기기 저장은 언젠가 반드시 날아간다.
    if (birds.length && state.onboarded && !incoming && !toldWeather) {
      const last = state.lastBackup || '';
      const days = last ? U.daysBetween(last, today()) : 99;
      if (days >= 7 && state.backupNagged !== today()) {
        state.backupNagged = today(); markDirty();
        // 앞말과 뒷말을 따로 만든다. 삼항연산자에 문자열을 바로 이어 붙이면
        // 뒷말이 '한 번도 안 챙긴 경우'에만 붙어서, 날짜가 있는 쪽은 이유 없이 한 줄만 뜬다.
        const head = last ? `저장해 둔 지 ${days}일이 지났어요.` : '우리 숲마당을 아직 한 번도 백업하지 않았어요.';
        const tail = '\n\n기기를 바꾸거나 인터넷 기록을 지우면 기록이 사라질 수 있어요.\n설정에서 [파일로 저장]을 눌러 안전하게 보관하세요.';
        afterWelcome(() => grannySay(head + tail,
          [{ label: '지금 저장할게요', primary: true, fn: () => { grannyHide(); openPanel('settings'); } },
           { label: '나중에요', fn: grannyHide }], 'worry'), 5000);
      }
    }
    if (!state.settings.guide) {
      // 웹은 환영 카드가 사라진 뒤(ui:begin), 데스크톱은 바로 시작한다.
      afterWelcome(startIntro, 250);
    } else { $('#gAsk').classList.remove('hidden'); if (!birds.length) openPanel('coop'); }
    if (state.lastAttend !== today()) { state.lastAttend = today(); markDirty(); }
    if (GDN) syncGarden();
      if (state.migratedFromV7) { state.migratedFromV7 = false; markDirty(); afterWelcome(() => grannySay('우리 반 친구들이 돌보던 닭과 돼지들이 학교 뒤 숲마당으로 무사히 이사 왔어요!\n앞으로 수업 종이 울리면 솔바람 종탑과 함께 조용히 쉴 거예요.', [{ label: '반가워요!', primary: true, fn: grannyHide }], 'smile'), 1800); }
    tickRest();
    if (state.lastWormGift !== today()) { state.lastWormGift = today(); state.worms = Math.min(9, (state.worms || 0) + 3); world.setWormCount(state.worms); markDirty(); if (birds.length) setTimeout(() => toast('🪱 오늘의 벌레 3마리가 벌레통에 도착했어요'), 4000); }
    for (const b of birds) decide(b);

    // 돌아온 걸 반기는 인사 — 벌점 화면이 아니라 선물로
    if (birds.length && awayH > 0.5) {
      const gained = state.basket;
      later(birds[0], 1200, () => {
        const parts = [];
        if (gained) parts.push(`달걀 ${gained}개`);
        if (state.worms) parts.push(`벌레 ${state.worms}마리`);
        toast(`👋 다시 오셨네요! ${parts.length ? parts.join(' · ') + '가 기다리고 있어요' : '닭들이 기다렸어요'}`, true, 9000);
      });
    }

    setTimeout(morningCrow, 2500);
    setTimeout(() => { const fans = birds.filter((b) => eligible(b) && b.d.aff >= 70); if (fans.length) { const lk = lookSpot(); for (const b of fans) { b.callTarget = { x: clamp(lk.x + rand(-2, 2), world.xMin + XMARGIN, world.xMax - XMARGIN), z: clampZ(lk.z + rand(-1, 1)) }; setAnim(b, 'chase', 30); } toast('❤️ 닭들이 선생님을 반기러 달려와요'); } }, 1800);
    setCur('open', true);
    requestAnimationFrame(loop);
  }
  // 디버그 훅 (자동 캡처용)
  // 자동 검증(scripts/check.js)에서 쓰는 훅
  window.__tpTest = {
    place(name, x, z) { const b = birds.find((q) => q.d.name === name); if (!b) return null; b.x = x; b.z = z; b.targetX = null; b.targetZ = null; b.y = 0; return { x: b.x, z: b.z }; },
    stateOf(name) { const b = birds.find((q) => q.d.name === name); if (!b) return null;
      return { x: +b.x.toFixed(3), z: +b.z.toFixed(3), y: +b.y.toFixed(3), anim: b.anim, stage: b.d.stage, trait: b.d.trait, head: b.heading === undefined ? null : +b.heading.toFixed(3), dir: b.dir, comfort: b.comfort ? b.comfort.state : null }; },
    pickAt(px, py) { return world.pick(px, py); },
    screenOfBird(name) { const b = birds.find((q) => q.d.name === name); if (!b) return null; const s = world.project(b.x, height(b) * 0.5, b.z); return { x: Math.round(s.x), y: Math.round(s.y) }; },
    screenOfPoint(x, y, z) { const s = world.project(x, y, z); return { x: Math.round(s.x), y: Math.round(s.y) }; },
    poopsRaw() { return HYG.serialize(); },
    wormState() { return worm ? { x: +worm.x.toFixed(2), y: +worm.y.toFixed(2), z: +worm.z.toFixed(2), held: !!worm.held, carrier: worm.carrier || null, escapes: worm.escapes || 0 } : null; },
    dropWormAt(x, z) {
      if (worm) removeWorm();
      state.worms = Math.max(1, state.worms);
      const sp = world.project(x, 0, z);
      if (!spawnWorm(sp.x, sp.y)) return null;
      worm.held = false; worm.y = 0; worm.vy = 0; worm.x = x; worm.z = clampZ(z);
      return { x: worm.x, z: worm.z };
    },
    props() { const out = {}; for (const k of PROP_NAMES) { const p = world.props[k]; if (p) out[k] = { x: +p.position.x.toFixed(3), z: +p.position.z.toFixed(3) }; } return out; },
    view() { return { zoom: +world.view.zoom.toFixed(3), elev: +world.view.elev.toFixed(2), tx: +world.view.tx.toFixed(3), tz: +world.view.tz.toFixed(3) }; },
    setView(zoom, elev) { if (zoom !== undefined) state.settings.zoom = zoom; if (elev !== undefined) state.settings.elev = elev; resize(); },
    giveChick() { giveFirstChick(); return birds.length; },
    dropPoopAt(x, z) { return HYG.dropPoop(x, z, false); },
    farmCode() { return FC.make(state); },
    readFarmCode(code) { return FC.read(code); },
    fixBird(raw) { const d = ST.ensureBird(Object.assign({ id: 'x', name: '테스트', stage: 'chick' }, raw)); return { x: d.x, z: d.z }; },
    qr(text, mask) { const q = QR.make(text, mask); return q ? { n: q.n, rows: q.rows } : null; },
    wipeReady() { return typeof window.__tpWipe === 'function'; },
    weather() { return { key: wx.key, name: wx.name, room: wx.room, dust: wx.dust, indoor: wx.indoor }; },
    weatherOn(day, klass) { const w = WX.of(day, klass); return w.key; },
    setClass(v) { state.classCode = WX.cleanClass(v); applyWeather(); return { code: state.classCode, wx: wx.key }; },
    setSeason(sv) { state.settings.seasonOverride = sv || 'auto'; applySeason(); return detectSeason(); },
    openEcoNotebook(tab) { openEcoNotebook(tab || 'journal'); return { open: !$('#journalModal').classList.contains('hidden'), tab: ecoTab, tabs: $$('#journalModal .etab').length, notice: ($('#journalModal .ecoNotice')?.textContent || '').trim() }; },
    setDaramFace(mood) { setFace(mood); return $('#gImg')?.getAttribute('src') || ''; },
    getVersion() { return state.version; },
    worldview() { return state.worldview || ''; },
    setWeather(key) {
      const k = WX.KINDS[key];
      if (!k) return null;
      applyWeather(key);                        // 배지·하늘·구름까지 함께 바뀌어야 화면과 규칙이 어긋나지 않는다
      return { key: wx.key, room: HLT.roomC() };
    },
    roomC() { return HLT.roomC(); },
    cleanClass(v) { return WX.cleanClass(v); },
    brag() { return bragText(); },
    coins(n) { if (n !== undefined) { state.coins = n; renderCoop(); } return state.coins; },
    buy(kind, id) { const it = SHOP.get(kind, id); if (!it) return 'no-item'; pickShop(it, owned(kind, id)); return { coins: state.coins, owned: state.owned[kind], farm: { coop: state.farm.coopSkin, ground: state.farm.ground, decos: state.farm.decos.length } }; },
    hatOn(name, id) { const b = birds.find((q) => q.d.name === name); if (!b) return null; shopBird = b; const it = SHOP.get('hat', id); if (it) pickShop(it, owned('hat', id)); return b.d.hat; },
    birdStats(name) { const b = birds.find((q) => q.d.name === name); if (!b) return null;
      return { health: b.d.health, hunger: b.d.hunger, thirst: b.d.thirst, happy: b.d.happy, energy: b.d.energy, clean: b.d.clean, stress: b.d.stress, aff: b.d.aff }; },
    placements() { return JSON.parse(JSON.stringify(state.farm.placements)); },
    scenery() { return world.scenery; },
    sceneryToggle(name, on) { const p = world.scenery.parts[name]; if (p) p.visible = on; return p ? p.visible : null; },
    askGuide() { askGuide(); return true; },
    grannyButtons() { return [...document.querySelectorAll('#gBtns button')].map((b) => b.textContent); },
    clickGranny(i) { const b = document.querySelectorAll('#gBtns button')[i || 0]; if (!b) return false; b.click(); return true; },
    dexTry(name, anim) { const b = birds.find((q) => q.d.name === name); if (!b) return null; setAnim(b, anim, 5); b.animT = 0; return dexSpot(b); },
    dexClick(name) { const b = birds.find((q) => q.d.name === name); if (!b) return null; touch(b); return dexCount(); },
    dexState() { return { count: dexCount(), total: dexList().length, ids: Object.keys(state.dex) }; },
    digAt(x, z, force) { return digAt(x, z, force); },
    digState() { return Object.assign({}, digToday(), { max: DIG_MAX, holding: !!digging, worm: !!worm, bucket: state.worms }); },
    clearWorm() { if (worm) removeWorm(); return !worm; },
    coinWays() { return coinWays(); },
    quizReady() { return QUIZ.READY; },
    quizAsk() { return askQuiz(true); },
    quizState() { return Object.assign({}, quizToday(), { done: quizToday().done.length }); },
    told() { return Object.assign({}, state.told); },
    flowers() { const f = world.scenery.parts.flowers; return { on: f.visible, n: f.children[0].count }; },
    tellOnceNow(k) { if (k) delete state.told[k]; tellOnce(); return this.grannyText(); },
    tellOnce() { tellOnce(); return Object.assign({}, state.told); },
        cursor() { return { kind: curKind, css: canvas.style.cursor }; },
    setCursorKind(k) { setCur(k, true); return canvas.style.cursor; },
    peckHand() { handPecked(null, 0); return true; },
    plainCursor(on) { state.settings.plainCursor = !!on; setCur(curKind, true); return canvas.style.cursor; },
    callTargetOf(name) { const b = birds.find((q) => q.d.name === name); return b && b.callTarget ? { x: +b.callTarget.x.toFixed(2), z: +b.callTarget.z.toFixed(2) } : null; },
    lookSpot() { return lookSpot(); },
    shopItems() { return SHOP.ITEMS.map((it) => ({ kind: it.kind, id: it.id, price: it.price, season: it.season || null })); },
    decoKinds() { return world.decoKinds.slice(); },
    tryAllHats(name) {
      const b = birds.find((q) => q.d.name === name); if (!b) return ['no-bird'];
      const bad = [];
      for (const it of SHOP.of('hat')) { try { b.d.hat = it.id; applyHat(b); } catch (e) { bad.push(it.id + ':' + e.message); } }
      b.d.hat = null; applyHat(b); return bad;
    },
    tryAllDecos() {
      const bad = []; const keep = state.farm.decos.slice();
      for (const k of SHOP.of('deco')) { try { world.setDecos([{ uid: 't-' + k.id, kind: k.id, x: 0, z: -10 }]); if (!world.decos.get('t-' + k.id)) bad.push(k.id + ':없음'); } catch (e) { bad.push(k.id + ':' + e.message); } }
      world.setDecos(keep); return bad;
    },
    setDecosRaw(list) { state.farm.decos = list.map((d, i) => Object.assign({ uid: 'raw' + i }, d)); world.setDecos(state.farm.decos); return state.farm.decos.length; },
    hatRaw(name, id) { const b = birds.find((q) => q.d.name === name); if (!b) return null; b.d.hat = id; applyHat(b); return id; },
    decoState() { return { placed: state.farm.decos.map((d) => d.kind), stored: Object.assign({}, state.farm.stored) }; },
    shopPick(kind, id) { const it = SHOP.get(kind, id); if (!it) return 'no-item'; pickShop(it, owned(kind, id)); return { coins: state.coins, placed: state.farm.decos.length }; },
    storeDeco(kind) { return storeDeco(kind); },
    openShopUi(kind) { openShop(kind || 'hat', null); return shopBird ? shopBird.d.name : null; },
    visitors() { return birds.filter((b) => b.visitor).map((b) => ({ name: b.d.name, stage: b.d.stage })); },
    invite(list) { return inviteVisitors(list); },
    receive(code) { const r = FC.read(code); if (r.error) return r.error; receiveCode(r); return r.birds.length; },
    takeCode(code) { return takeCode(code); },
    shortOf(name) { const b = birds.find((q) => q.d.name === name); return b ? FC.short(b.d) : null; },
    readShort(code) { return FC.readShort(code); },
    sendHomeByName(name) { const b = birds.find((q) => q.visitor && q.d.name === name); if (!b) return false; sendHome(b); return true; },
    visitorsReload() { loadVisitors(); return state.visitors.length; },
    ageVisitors() { for (const v of state.visitors) v.until = U.addDays(today(), -1); loadVisitors(); return birds.filter((b) => b.visitor).length; },
    ownCount() { return birds.filter((b) => !b.visitor).length; },
    newsState() { return { seen: state.newsSeen, latest: TP.news.latest() }; },
    setNewsSeen(v) { state.newsSeen = v; return v; },
    selectedName(clear) { const b = birds.find((q) => q.d.id === selectedId); if (clear) selectedId = null; return b ? b.d.name : null; },
    petsOf(name) { const b = birds.find((q) => q.d.name === name); return b ? { pets: b.d.pets, lastPet: b.lastPet || 0, selected: selectedId === b.d.id } : null; },
    feedTypes() { return { a: state.feedType || 'starter', b: state.feedType2 || 'grower' }; },
    grannyClose() { grannyHide(); return true; },
    setOnboarded(v) { state.onboarded = !!v; return state.onboarded; },
    talkState() { return { talking, open: !$('#granny').classList.contains('hidden'), onboarded: state.onboarded, seen: state.newsSeen, grown: birds.some((b) => b.d.stage !== 'egg') }; },
    idleSleepMin(m) { IDLE_SLEEP = m * 60000; return m; },
    idleFor(minAgo) { lastInput = now() - minAgo * 60000; tickRest(); return { resting: resting(), sleeping: sleepingNow }; },
    poke() { activity(); return { resting: resting(), sleeping: sleepingNow }; },
    restState(name) { const b = birds.find((q) => q.d.name === name); return { resting: resting(), sleeping: sleepingNow, anim: b ? b.anim : null, inCoop: b ? !!b.inCoop : null, zzz: coopZzz.style.display !== 'none', icon: b && now() < b.iconUntil ? b.icon : null }; },
    allowanceNow() { if (payAllowanceRef) payAllowanceRef(); return state.coins; },
    setAllowanceDay(d) { state.allowance.day = d; state.allowance.streak = 2; return d; },
    seasonLabelOf(kind, id) { const it = SHOP.get(kind, id); return it ? seasonLabel(it) : null; },
    farSupplies() { return farSupplies().map((f) => f.key); },
    tellFar() { return tellFarSupplies(true); },
    distFromLamp(k) { const ws = warmSpot(), L = home()[k]; return ws && L ? +Math.hypot(L.x - ws.x, L.z - ws.z).toFixed(2) : null; },
    lampR() { return HLT.LAMP_R; },
    pigs() { return pigSys.summary(); },
    lookAt(x, z, zoom, elev) { if (zoom) state.settings.zoom = zoom; if (elev) state.settings.elev = elev; resize(); world.view.tx = x; world.view.tz = z; world.fit(W, H); return { x, z }; },
    trough() { const h = home(); return { x: h.trough.x, z: h.trough.z }; },
    pigEnable(v) { pigSys.enable(v, true); layoutHome(); syncZoneTabs(); return pigSys.on(); },
    saveNow() { persistSync(); return true; },
    closeUi() { closePanel(); grannyHide(); if ($('#toasts')) $('#toasts').innerHTML = ''; return true; },
    pigFamilyCount() { return pigSys && pigSys.list ? pigSys.list().length : 0; },
    setZone(z) { return setZone(z); },
    getZone() { return currentZone; },
    zoneDots() { return zoneDots(); },
    pigstyVisible() { return !!(world.props.pigsty && world.props.pigsty.visible); },
    classStatus() { return Object.assign({}, classStatus(), { bannerShown: !!($('#classBanner') && !$('#classBanner').classList.contains('hidden')), sleepingNow, coopZzz: coopZzz.style.display !== 'none', pigZzz: pigZzz.style.display !== 'none' }); },
    setClassTime(hhmm) { if (CLS) CLS.setTestTime(hhmm); tickRest(); tickZzz(); return classStatus(); },
    setClassSchedule(on, raw) { state.settings.classLock = !!on; state.settings.classSchedule = raw && CLS ? CLS.parseSchedule(raw) : null; classObserveTemp = false; markDirty(); persistSync(); tickRest(); tickZzz(); return classStatus(); },
    setObserve(v) { classObserveTemp = !!v; tickRest(); tickZzz(); return classStatus(); },
    setPin(pin) { state.settings.teacherPinHash = CLS ? CLS.hashPin(pin) : ''; return !!state.settings.teacherPinHash; },
    verifyPin(pin) { return !!(CLS && CLS.verifyPin(pin, state.settings.teacherPinHash)); },
    calmRestActive() { return state.settings.calmRest !== false && allCaredToday(); },
    gardenState() { return GDN ? GDN.summary(state, today()) : null; },
    gardenCompost(n) { if (!GDN) return null; GDN.addCompost(state, n); markDirty(); persistSync(); syncGarden(); return GDN.summary(state, today()); },
    gardenTend(ignoreCap) { if (!GDN) return null; const r = GDN.tend(state, today(), !!ignoreCap); syncGarden(); return r; },
    gardenHarvest() { if (!GDN) return null; const r = GDN.harvest(state); syncGarden(); return r; },
    gardenFeed() { if (!GDN) return null; const r = GDN.feedVeggie(state, today()); syncGarden(); return r; },
    classQr(opts) { const u = CLS.buildShareUrl(location.href, opts); return { url: u, svg: QR && QR.svg ? QR.svg(u, 128) : '' }; },
    playCount() { const d = dailyPlayState(); return { count: d.count, max: RULE.maxPlayPerDay || 3 }; },
    tryToy() { const ok = toyStart(); if (ok) toyStop(); return ok; },
    propSources() { const o = {}; for (const [k, v] of Object.entries(world.props || {})) o[k] = (v.userData && v.userData.source) || 'none'; return o; },
    setCamera(zoom, elev, tx, tz) { world.view.zoom = zoom; world.view.elev = elev; world.view.tx = tx; world.view.tz = tz; world.fit(W, H); layoutHome(); return world.view; },
    nursePigs(dur, snap) { return pigSys ? pigSys._nurse(dur || 25, !!snap) : false; },
    // 2026-10-03 편지 — 공중부양·보온등·여물통·이름·흙 속 퀴즈
    // 느린 화면(초당 10장)에서 착지 출렁임이 가라앉는가 — 병아리 모형을 0.1초씩 100번 돌려 몸 크기를 잰다
    slowLand(name) {
      const b = birds.find((q) => q.d.name === name); if (!b || !b.b3.model || !b.b3.model.land) return null;
      const m = b.b3.model; m.land();
      for (let i = 0; i < 100; i++) m.update(0.1, { anim: 'idle', moving: false, dir: b.dir, heading: b.heading, jumpY: 0, lookTarget: b.look });
      const sz = new THREE.Box3().setFromObject(m.group).getSize(new THREE.Vector3());
      return +Math.max(sz.x, sz.y, sz.z).toFixed(2);
    },
    jumpBird(name) { const b = birds.find((q) => q.d.name === name); if (!b) return null; jump(b); return +b.vy.toFixed(2); },
    birdY(name) { const b = birds.find((q) => q.d.name === name); return b ? +b.y.toFixed(3) : null; },
    lampPop(n) { for (let i = 0; i < (n || 1); i++) lampEffect(state.lampPower || 0.6); },
    lampScale() { const p = world.props.lamp; return p ? +p.scale.x.toFixed(3) : null; },
    lampLabels() { return $$('[data-lamp]').map((x) => x.textContent); },
    comfortSpot(name) { const b = birds.find((q) => q.d.name === name); if (!b) return null; const sp = comfortSpot(b), ws = warmSpot(); if (!sp || !ws) return null; return { t: +HLT.tempAt(sp.x, sp.z, ws, state.lampPower).toFixed(1), need: +HLT.needC(b.d, daysCared(b)).toFixed(1), r: +Math.hypot(sp.x - ws.x, sp.z - ws.z).toFixed(2) }; },
    pigPut(name, x, z) { const rt = pigSys._rt(name); if (!rt) return null; rt.x = x; rt.z = z; rt.tx = null; pushOutPig(rt, rt.m.model.height * 0.28); return { x: +rt.x.toFixed(2), z: +rt.z.toFixed(2) }; },
    troughAt() { const t = home().trough; return t ? { x: t.x, z: t.z } : null; },
    pigRename(name, nm) { const q = pigSys.summary().list.find((x) => x.name === name); return q ? pigSys.rename(q.id, nm) : false; },
    soilQuiz(x, z) { return soilQuiz(x, z); },
    // 그 화면 자리를 누르면 땅 파기가 시작되는가 — 마우스 처리(mousedown)와 같은 순서로 본다
    digSpotOk(px, py) { return this.digSpotWhy(px, py) === 'ok'; },
    digSpotWhy(px, py) {
      const pg = world.pick(px, py);
      if (pg && pg.type === 'bird') {        // 어느 닭이 화면을 가리는지 (CI 에서만 모든 자리가 '닭'으로 잡혔다 — 원인 확인용)
        const b = birds.find((q) => q.d.id === pg.id), h = b && b.b3 && b.b3.holder;
        return b ? `bird:${b.d.name}/${b.d.stage}/${b.anim}@${b.x.toFixed(1)},${(b.y || 0).toFixed(1)},${b.z.toFixed(1)}${h ? ' s' + h.scale.x.toFixed(2) : ''}${b.visitor ? ' 손님' : ''}${b.tucked ? ' 품' : ''}` : 'bird:?' + pg.id;
      }
      if (pg && pg.type !== 'ground') return pg.type + (pg.name ? ':' + pg.name : '');
      const g = world.screenToGround(px, py); if (!g) return 'noground';
      return inYard(g.x, g.z) ? 'ok' : `out(${g.x.toFixed(1)},${g.z.toFixed(1)})`;
    },
    pigHide(x, z) { return pigSys.hideFood(x, z); },
    // 옮겨 오기 중 돼지 몫만 (닭까지 바꾸면 뒤 검사가 흔들린다) — applyFarmCode 가 부르는 것과 같은 함수
    pigAdoptCode(code) { const r = FC.read(code); return r.error || pigSys.adopt(r.pigs); },
    pigHold(name) { const rt = pigSys._rt(name); return rt ? pigSys.hold(rt.d.id) : false; },
    pigMoveHeld(x, z) { pigSys.moveHeld(x, z); return pigSys.holding(); },
    pigDrop() { return pigSys.drop(); },
    pigHeld(name) { const rt = pigSys._rt(name); return rt ? { held: !!rt.held, y: +rt.y.toFixed(2), x: +rt.x.toFixed(2), z: +rt.z.toFixed(2), anim: rt.anim } : null; },
    pigHideState() { return pigSys._hide(); },
    pigHideReset() { pigSys._hideReset(); return true; },
    pigHidePick() { startHidePick(); return !!hidePick; },
    pigHideTap(px, py) { return tryHideAt(px, py); },
    digReset() { state.dig = { day: today(), found: 0, tries: 0, miss: 0 }; markDirty(); return true; },
    pigFeed() { return pigSys.fillTrough(); },
    pigWallow() { return pigSys.waterWallow(); },
    pigTouch(name) { const rt = pigSys._rt(name); return rt ? pigSys.touch(rt.d.id) : null; },
    pigState(name) { const rt = pigSys._rt(name); return rt ? { anim: rt.anim, x: +rt.x.toFixed(2), z: +rt.z.toFixed(2), mud: +(rt.d.mud || 0).toFixed(2), stage: rt.d.stage, pregnant: !!rt.d.pregnant, hunger: Math.round(rt.d.hunger) } : null; },
    pigDays(n) { pigSys._forceDays(n); return pigSys.summary(); },
    pigSetAnim(name, a) { const rt = pigSys._rt(name); if (!rt) return null; rt.tx = null; rt.anim = a; rt.animT = 0; rt.animDur = 6; return a; },
    pigScreen(name) { const rt = pigSys._rt(name); if (!rt) return null; const p = world.project(rt.x, rt.m.model.height * 0.5, rt.z); return { x: Math.round(p.x), y: Math.round(p.y) }; },
    pigCaredToday() { return pigSys.caredToday(); },
    pigNurse(dur) { return pigSys._nurse(dur); },
    toyStart() { return toyStart(); },
    toyState(name) { const b = birds.find((q) => q.d.name === name); return { on: !!toy, anim: b && b.anim, target: !!(b && b.callTarget && b.callTarget.toy), tired: b ? now() < (b.toyTiredUntil || 0) : null }; },
    toyTire(name) { const b = birds.find((q) => q.d.name === name); if (b) b.toyPlay = TOY_PLAY + 1; return true; },
    toyStop() { toyStop(); return !toy; },
    askListNow() { askList(); return GR.ASK.length; },
    stepButtons(i) { stepIdx = i; showStep(); return true; },
    coopLabel() { return propLabel('coop'); },
    fastParam(q) { return fastParam(q); },
    josa(w) { return josa(w, '이라고', '라고'); },
    showStepAt(i) { stepIdx = i; showStep(); return GR.STEPS[i] ? GR.STEPS[i].id : null; },
    stepNow() { return stepIdx; },
    lampNow() { return state.lampPower; },
    questNow() { questTick(); const c = $('#quest'); return { shown: !c.classList.contains('hidden'), title: $('#qTitle').textContent, count: $('#qCount').textContent }; },
    chalStart() { chalStart(); return !!chal; },
    chalEnd() { if (chal) chal.t = Math.max(chal.t, 1); chalEnd(); return !$('#chalModal').classList.contains('hidden'); },
    chalOn() { return chal ? { wx: wx.key, lamp: state.lampPower } : null; },
    wxKey() { return wx.key; },
    fastState() { return { setting: !!state.settings.fast, cfg: C.fast, daysChick: RULE.daysChick }; },
    openMenu(tab) { openPanel(tab || 'coop'); return !document.querySelector('#panel').classList.contains('hidden'); },
    closeMenu() { closePanel(); return true; },
    grannyOpen() { return !document.querySelector('#granny').classList.contains('hidden'); },
    grannyText() { const e = document.querySelector('#gSay'); return e ? e.textContent.trim() : ''; },
    onboarded() { return !!state.onboarded; },
    showProp(k, on) { state.settings.propHidden = Object.assign({}, state.settings.propHidden, { [k]: !on }); layoutHome(); return propVisible(k); },
    perchUp(name) { const b = birds.find((q) => q.d.name === name); if (!b) return null; jumpToPerch(b); return true; },
    // 부리 끝이 화면 어디에 찍히는가 — 커서와 얼마나 떨어졌는지 재려고
    beakScreen(name) {
      const b = birds.find((q) => q.d.name === name); if (!b) return null;
      const m = b.b3 && b.b3.model; if (!m || !m.beakTip) return null;
      const w = m.beakTip(); const s2 = world.project(w.x, w.y, w.z);
      // tall = 그 닭의 키. 부리를 '얼마나 치켜들었나'는 키에 견주어야 뜻이 있다.
      return { x: Math.round(s2.x), y: Math.round(s2.y), wy: +w.y.toFixed(2), tall: +height(b).toFixed(2) };
    },
    dropFrom(name, h) { const b = birds.find((q) => q.d.name === name); if (!b) return null; b.y = h; b.vy = 0; b.carrying = false; setAnim(b, 'fall', 99); return true; },
    hurtOf(name) { const b = birds.find((q) => q.d.name === name); return b ? !!b.d.hurt : null; },
    clickProp(k) { propClick(k); return true; },
    // 품기 검사용
    addBird(stage, name) {
      const d = newBird(stage || 'hen', { name: name || ('검사' + birds.length) });
      state.flock.push(d);
      const rt = makeRuntime(d);
      rt.x = rand(world.xMin + 4, world.xMax - 4); rt.z = clampZ(rand(world.zMin + 5, world.zMax - 3));
      birds.push(rt); renderCoop();
      return d.name;
    },
    makeMom(momName, kidName) {
      const m = birds.find((q) => q.d.name === momName), k = birds.find((q) => q.d.name === kidName);
      if (!m || !k) return null;
      k.d.momId = m.d.id; m.d.children = (m.d.children || 0) + 1;
      return true;
    },
    hoverNow(name) { const b = birds.find((q) => q.d.name === name); if (!b) return null; startHover(b); return !!b.hovering; },
    hoverState(name) {
      const b = birds.find((q) => q.d.name === name); if (!b) return null;
      return { hovering: !!b.hovering, tucked: !!b.tucked, anim: b.anim, comfort: b.comfort ? b.comfort.state : null };
    },
    feedAmounts() { return { a: Math.round(state.feed ?? 0), b: Math.round(state.feed2 ?? 0) }; },
    setFeedAmounts(a, b2) { state.feed = a; state.feed2 = b2; state.lastFeedRefill = 0; state.lastFeedRefill2 = 0; syncSupplies(); renderCoop(); return { a: Math.round(state.feed ?? 0), b: Math.round(state.feed2 ?? 0) }; },
    fillFeeder(k) { return fillFeeder(k); },
    cycleFeed(k) { cycleFeed(k); return { a: state.feedType, b: state.feedType2 }; },
    eggs() { return { basket: state.basket, coins: state.coins }; },
    setEggs(n) { state.basket = n; renderCoop(); return state.basket; },
    sellEggs() { return sellEggs(); },
    decideNow(name) { const b = birds.find((q) => q.d.name === name); if (!b) return null; b.animT = 999; decide(b); return b.anim; },
    whistleAt(px, py) { return whistleAt(px, py); },
    cursorBored() { return CURSOR_BORED; },
    setFeed(a, b2) { state.feedType = a; if (b2) state.feedType2 = b2; renderCoop(); return { a: state.feedType, b: state.feedType2 }; },
    feederFor(name) { const b = birds.find((q) => q.d.name === name); if (!b) return null; const f = feederFor(b); return f ? f.key : null; },
    // 먹는 순간만 떼어 내 부른다 (걸어가는 시간을 기다리지 않고 사료 판정을 보려고)
    feedNow(name) {
      const b = birds.find((q) => q.d.name === name); if (!b) return null;
      const f = feederFor(b); b.feederKey = f ? f.key : null;
      state.feed = 100; b.goal = 'eat'; setAnim(b, 'eat', 3);
      eatTick(b);
      return true;
    },
    // 제자리에 붙잡아 둔다 — 밀려나는지만 보려면 스스로 걸어가면 안 된다
    // 커서를 쪼려면 닭이 어디에 서야 하는가 (바닥 그림자가 아니라 그보다 앞)
    standFor(name) {
      const b = birds.find((q) => q.d.name === name); if (!b) return null;
      const st = cursorStand();
      const gp2 = cursorSpot;
      if (!st || !gp2) return null;
      return { stand: { x: +st.x.toFixed(2), z: +st.z.toFixed(2) }, ground: { x: +gp2.x.toFixed(2), z: +gp2.z.toFixed(2) } };
    },
    holdStill(name, secs) {
      const b = birds.find((q) => q.d.name === name); if (!b) return null;
      b.targetX = null; b.targetZ = null; b.callTarget = null; b.goal = null;
      setAnim(b, 'idle', secs || 6);
      return true;
    },
    // 닭이 소품 속에 박혀 있는가 — '통과한다'를 숫자로 재려고
    insideProp(name) {
      const b = birds.find((q) => q.d.name === name); if (!b) return null;
      const hm2 = home(); let worst = 0, which = '';
      for (const k of PROP_NAMES) {
        const r = PROP_SOLID[k]; if (!r || !propVisible(k)) continue;
        const L = hm2[k]; if (!L) continue;
        const d = Math.hypot(b.x - L.x, (b.z - L.z) * 1.35);
        const over = (r + height(b) * 0.16) - d;
        if (over > worst) { worst = over; which = k; }
      }
      return { over: +worst.toFixed(2), prop: which };
    },
    insideDeco(name) {
      const b = birds.find((q) => q.d.name === name); if (!b) return null;
      let worst = 0, which = '';
      for (const sh of decoShapes()) { const over = (sh.r + height(b) * 0.16) - decoGap(sh, b.x, b.z).d; if (over > worst) { worst = over; which = sh.kind; } }
      return { over: +worst.toFixed(2), deco: which };
    },
    walkTo(name, x, z) { const b = birds.find((q) => q.d.name === name); if (!b) return null; goTo(b, x, 'walk', z); return { x: b.targetX, z: b.targetZ }; },
    warmSpot() { const w = warmSpot(); return w ? { x: +w.x.toFixed(2), z: +w.z.toFixed(2) } : null; },
    setMouse(px, py) { mouse.x = px; mouse.y = py; mouse.movedAt = now(); return { x: mouse.x, y: mouse.y }; },
    peckNow(name) {
      const b = birds.find((q) => q.d.name === name); if (!b) return null;
      const st = cursorStand() || cursorSpot;
      if (st) faceDir(b, st.x > b.x ? 1 : -1);          // 게임에서도 쪼기 전에 커서 쪽으로 돌아선다
      setAnim(b, 'peckat', 6);
      return true;
    },
    perchState(name) { const b = birds.find((q) => q.d.name === name); if (!b) return null;
      return { onPerch: !!b.onPerch, y: +b.y.toFixed(2), anim: b.anim, perchY: window.TP_WORLD.PERCH_Y }; },
    gpuName() {
      try {
        const gl = world.renderer.getContext();
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        return String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || '');
      } catch (e) { return ''; }
    },
    movePropTo(k, x, z) { state.farm.placements[k] = { x, z }; layoutHome(); const p = world.props[k]; return p ? { x: +p.position.x.toFixed(2), z: +p.position.z.toFixed(2) } : null; },
  };
  window.__tp = { runNeglect: () => { checkNeglect(); return birds.length; }, frozen: (n) => { const b = birds.find((q) => q.d.name === n); return b ? b.d.frozen : null; }, freezes: () => state.freezes, away: () => state.away.map((a) => a.name + ':' + (a.progress || 0)), album: () => state.album.length, journal: () => (state.journal || []).map((e) => e.kind + ':' + e.text + (e.photo ? ' [사진]' : '')), neglect: (name) => { const b = birds.find((q) => q.d.name === name); return b ? SCH.neglectedDays(b.d, state) : null; }, why: (n) => { const b = birds.find((q) => q.d.name === n); if (!b) return null; decide(b); return { choice: b.lastChoice, cands: b.lastCands }; }, lamp: (v) => { if (v !== undefined) { state.lampPower = v; world.setLamp(v); } return state.lampPower; }, comfort: () => birds.filter((q) => q.d.stage === 'chick').map((q) => ({ name: q.d.name, days: daysCared(q), st: q.comfort && q.comfort.state, need: q.comfort && +q.comfort.need.toFixed(1), act: q.comfort && +q.comfort.actual.toFixed(1) })), sickOf: (n) => { const b = birds.find((q) => q.d.name === n); return b ? b.d.sick : null; }, makeSick: (n, k) => { const b = birds.find((q) => q.d.name === n); if (b) { HLT.fallSick(b.d, k); return b.d.sick; } return null; }, poop: (n) => { for (let i = 0; i < (n || 1); i++) HYG.dropPoop(rand(world.xMin + 2, world.xMax - 2), rand(world.zMin + 2, world.zMax - 2), Math.random() < 0.15); markDirty(); return HYG.count(); }, poopCount: () => HYG.count(), amm: () => +(state.ammonia || 0).toFixed(1), setAmm: (v) => { state.ammonia = v; }, care: (name, what) => { const b = birds.find((q) => q.d.name === name); if (b) { careTick(b, what); return JSON.stringify(b.d.care); } return null; }, careOf: (name) => { const b = birds.find((q) => q.d.name === name); return b ? { care: b.d.care, days: daysCared(b), stage: b.d.stage } : null; }, at: (name) => { const b = birds.find((q) => q.d.name === name); if (!b) return null; const pt = world.project(b.x, 1, b.z); return { x: Math.round(pt.x), y: Math.round(pt.y) }; }, center: (name) => { const b = birds.find((q) => q.d.name === name); if (b) { b.x = (world.xMin + world.xMax) / 2; b.z = 0.5; } return !!b; }, hatch: (name) => { const b = birds.find((q) => q.d.name === name && q.d.stage === 'egg'); if (b) startHatching(b); return !!b; }, roof: () => { const r = birds.find((q) => q.d.stage === 'rooster'); if (r) { r.x = home().coop.x + 2.2; r.z = 1; goTo(r, home().coop.x, 'goroof'); return r.d.name; } return null; }, leave: () => { const r = birds.find((q) => q.d.onRoof); if (r) { leaveRoof(r); return r.d.name; } return null; }, set: (name, k, v) => { const b = birds.find((q) => q.d.name === name); if (b) b.d[k] = v; }, choices: () => birds.map((b) => b.d.name + ':' + (b.lastChoice || '-') + '/' + b.anim + ' v' + moodOf(b).valence.toFixed(2)), pick: (x, y) => world.pick(x, y), propPos: (k) => { const p = world.props[k]; return p ? { x: +p.position.x.toFixed(2), z: +p.position.z.toFixed(2), vis: p.visible } : null; }, settings: () => state.settings, spawnWorm: (px, py) => spawnWorm(px, py), moveWorm: (px, py) => { if (worm) { const sp = wormSpot(px, py); if (sp) { worm.x = sp.x; worm.z = sp.z; worm.y = HOLD_Y; } } }, releaseWorm: () => { if (worm) worm.held = false; }, whistle: () => $('#btnWhistle').click(), birds: () => birds.map((b) => ({ name: b.d.name, anim: b.anim, x: +b.x.toFixed(2), z: +b.z.toFixed(2), head: b.heading === undefined ? null : +b.heading.toFixed(2) })), fast: (n) => { const b = birds.find((q) => q.d.name === n) || birds[0]; if (!b) return null; const need = { egg: RULE.daysEgg, chick: RULE.daysChick, young: RULE.daysYoung, hen: RULE.daysToOld, rooster: RULE.daysToOld }[b.d.stage]; if (!need) return b.d.stage; const base = new Date((b.d.stageSince || today()) + 'T00:00:00'); b.d.care = b.d.care || {}; for (let i = 0; i < need; i++) { const t = new Date(base.getTime() + i * 86400000); const k = t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); b.d.care[k] = { ate: true, drank: true, brooded: true }; } forgetCare(b); growCheck(b); return b.d.stage; }, grow: (n, s) => { const b = birds.find((q) => q.d.name === n); if (b) advance(b, s); return !!b; }, world: () => ({ xMin: +world.xMin.toFixed(2), xMax: +world.xMax.toFixed(2), zMin: +world.zMin.toFixed(2), zMax: +world.zMax.toFixed(2), roamTop: world.roamTop, px: world.pxPerUnit, W: world.W, H: world.H }), screenOf: (k) => { const p = world.props[k]; if (!p) return null; const s = world.project(p.position.x, 0.5, p.position.z); return { x: Math.round(s.x), y: Math.round(s.y), pctY: +(s.y / world.H * 100).toFixed(1) }; }, gpu: () => ({ geo: world.renderer.info.memory.geometries, tex: world.renderer.info.memory.textures, calls: world.renderer.info.render.calls }) };
  init();
})();
