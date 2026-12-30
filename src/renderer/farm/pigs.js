// 돼지 가족 — 2편 확장 (2026-09-27)
//
// 닭과 따로 산다. 닭 코드(app.js 의 birds)는 건드리지 않는다 — 아이들 저장이 옮겨지는 위험을 만들지 않으려고.
// 선생님이 켜면(설정 스위치 또는 링크 ?pig=1) 숲지기 다람이 새끼를 밴 어미 돼지를 데려온다.
//
// 배우는 것 (로드맵 2편 · docs/기획_2편_확장팩_후보.md 안 A)
//   · 닭은 알, 돼지는 새끼를 낳아 젖을 먹인다 — 과학 [4과04-03] 한살이 유형이 다양하다
//   · 돼지는 땀을 거의 못 흘려 진흙으로 몸을 식힌다
//   · 돼지는 똥 누는 곳을 한쪽 구석으로 가린다 — '더럽다'는 오해
//   · 돼지는 한살이를 되풀이한다 — 새끼들이 다 자라 이사 가면 어미가 또 새끼를 밴다 (2026-10-03)
//   · 돼지 코는 냄새를 아주 잘 맡는다 — 흙 속에 숨긴 고구마를 코로 찾는다 (하루 한 번, 2026-10-03)
//
// 붙잡아 두지 않는다 (로드맵 부록 C)
//   · 돼지 가족의 하루 돌봄은 여물통 한 번 채우기뿐이다. 새끼는 어미 젖을 먹는다(따로 먹이지 않는다).
//   · 도축·판매 없음. 다 자란 돼지는 '큰 농장으로 이사'한다.
(function (g) {
  const TP = (g.TP = g.TP || {});

  // 돌본 날 — 어미가 여물을 먹은 날. [보통, 수업용 빠르게]
  const DAYS = { pregnant: [5, 2], piglet: [10, 3], grower: [20, 5] };
  const litterSize = () => 3 + Math.floor(Math.random() * 3);
  const NTH = ['', '첫', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열'];
  const nth = (n) => (NTH[n] ? NTH[n] + ' 번째' : n + '번째');
  const SPEED = { sow: 1.1, grower: 1.5, piglet: 1.9 };
  const SPOTS = [0xD99A8F, 0xB98A7A, 0xF2D2C0, 0x9C7B6E];
  const NAMES = ['꿀꿀이', '분홍이', '콩떡이', '말랑이', '동글이', '호빵이', '두부', '보리떡', '감자', '고구마', '도토리', '찹쌀이'];
  const TROUGH_COOLDOWN = 60 * 60000, WALLOW_COOLDOWN = 30 * 60000;

  function create(ctx) {
    const { world, now, today, rand, clamp, clampZ, pick, toast, markDirty } = ctx;
    const S = () => ctx.state();
    let pigs = [];                              // 런타임 { d, m, x, z, ... }
    const fast = () => !!(S().settings && S().settings.fast);
    const need = (k) => DAYS[k][fast() ? 1 : 0];

    // ── 저장 ──
    function P() {
      const s = S();
      if (!s.pigs || typeof s.pigs !== 'object') s.pigs = {};
      const p = s.pigs;
      if (!Array.isArray(p.list)) p.list = [];
      for (const k of ['trough', 'wallow', 'lastTrough', 'lastWallow']) if (typeof p[k] !== 'number') p[k] = 0;
      if (!Array.isArray(p.album)) p.album = [];
      // 지금까지 낳은 횟수 — 이 칸이 생기기 전(첫판) 저장은 이미 낳았으면 1
      if (typeof p.litters !== 'number') p.litters = (p.album.length || p.list.some((d) => d.stage !== 'sow' || !d.pregnant)) ? 1 : 0;
      return p;
    }
    const on = () => !!P().on;
    const caredOn = (d, day) => !!((d.care || {})[day || today()] || {}).ate;
    const caredSince = (d) => Object.keys(d.care || {}).filter((day) => day >= (d.stageSince || '') && caredOn(d, day)).length;
    const sow = () => pigs.find((q) => q.d.stage === 'sow');

    function newRec(stage, extra) {
      const used = new Set(P().list.map((d) => d.name));
      const free = NAMES.filter((n) => !used.has(n));
      return Object.assign({ id: 'pig' + Math.random().toString(36).slice(2, 9), name: pick(free.length ? free : NAMES), stage, born: now(), stageSince: today(), care: {}, hunger: 80, mud: 0, x: 0, z: 0, spot: pick(SPOTS) }, extra || {});
    }
    function spawn(d) {
      const m = world.addPig(d.id, d.stage, d.stage === 'sow' ? null : d.spot);
      const rt = { d, m, x: d.x, z: d.z, y: 0, vy: 0, dir: 1, heading: 0, anim: 'idle', animT: 0, animDur: 2, tx: null, tz: null, goal: null, icon: null, iconUntil: 0, iconEl: null, tagEl: null };
      pigs.push(rt); return rt;
    }
    function despawn(rt) { world.removePig(rt.d.id); if (rt.iconEl) rt.iconEl.remove(); if (rt.tagEl) rt.tagEl.remove(); pigs = pigs.filter((q) => q !== rt); }

    // ── 켜기·끄기 ──
    function load() {
      for (const rt of pigs.slice()) despawn(rt);
      world.setMound(on() && P().hide ? P().hide : null);
      if (!on()) return;
      for (const d of P().list) {
        if (typeof d.x !== 'number' || !isFinite(d.x)) { const h = ctx.home(); d.x = h.trough.x + rand(-2, 2); d.z = h.trough.z + rand(-1, 2); }
        spawn(d);
      }
    }
    function enable(v, quiet) {
      const p = P();
      if (!!p.on === !!v) return;
      p.on = !!v; markDirty();
      ctx.layout();
      if (v && !p.list.length) {
        const h = ctx.home();
        p.list.push(newRec('sow', { name: '복순이', pregnant: true, x: h.trough.x + 1.5, z: h.trough.z + 1.2 }));
        p.trough = 60; p.wallow = 40;
        ctx.later(() => { const s0 = pigs.find((q) => q.d.stage === 'sow'); if (s0) ctx.note('pigArrive', s0); }, 300);
        if (!quiet) ctx.later(() => ctx.say('이웃 숲 농장에서 어미 돼지가 왔어요. 이름은 복순이에요.\n곧 새끼를 낳을 거예요. 닭은 알을 낳지만, 돼지는 새끼를 낳아 젖을 먹여요.\n여물통을 하루에 한 번 채워 줄까요?', 'proud'), 1200);
      } else if (!v && !quiet) toast('🐷 돼지 가족은 이웃 농장에 잠시 놀러 갔어요. 다시 켜면 돌아와요', false, 6000);
      load();
      ctx.refresh();
    }

    // ── 돌봄 ──
    function fillTrough() {
      const p = P();
      const left = TROUGH_COOLDOWN - (now() - p.lastTrough);
      if (left > 0 && p.trough > 50) { toast(`🐷 여물이 아직 넉넉해요 (${Math.ceil(left / 60000)}분 뒤에 다시 채울 수 있어요)`, false, 5000); return false; }
      p.trough = 100; p.lastTrough = now(); markDirty(); world.setTrough(p.trough);
      toast('🐷 여물통을 채웠어요. 돼지들이 몰려와요', false, 4000);
      for (const rt of pigs) if (rt.d.stage !== 'piglet') rt.d.hunger = Math.min(rt.d.hunger, 55);   // 여물 냄새에 몰려온다
      for (const rt of pigs) decide(rt);
      ctx.refresh();
      return true;
    }
    function waterWallow() {
      const p = P();
      const left = WALLOW_COOLDOWN - (now() - p.lastWallow);
      if (left > 0 && p.wallow > 60) { toast(`🟤 진흙탕이 아직 촉촉해요 (${Math.ceil(left / 60000)}분 뒤에 다시)`, false, 5000); return false; }
      p.wallow = 100; p.lastWallow = now(); markDirty(); world.setWallow(p.wallow);
      toast(ctx.hot() ? '🟤 진흙탕에 물을 부었어요. 더운 날엔 돼지가 뒹굴러 와요' : '🟤 진흙탕에 물을 부었어요. 더운 날 돼지가 좋아해요', false, 5000);
      for (const rt of pigs) decide(rt);
      ctx.refresh();
      return true;
    }
    function markAte(rt) {
      const day = today();
      rt.d.care = rt.d.care || {};
      rt.d.care[day] = Object.assign({}, rt.d.care[day], { ate: true });
      // 새끼는 어미 젖을 먹는다 — 어미가 먹은 날은 젖먹이 새끼도 돌본 날이다
      if (rt.d.stage === 'sow') for (const q of pigs) if (q.d.stage === 'piglet') q.d.care[day] = Object.assign({}, q.d.care[day], { ate: true });
      markDirty(); grow(); ctx.cared();
    }
    const caredToday = () => !on() || !pigs.length || pigs.every((rt) => caredOn(rt.d));

    // ── 자라기 ──
    function grow() {
      const p = P();
      const s0 = sow();
      if (s0 && s0.d.pregnant && caredSince(s0.d) >= need('pregnant')) {
        s0.d.pregnant = false; s0.d.stageSince = today();
        const n = litterSize();
        p.litters += 1;
        for (let i = 0; i < n; i++) {
          const d = newRec('piglet', { x: s0.x + rand(-1, 1), z: s0.z + rand(-0.8, 0.8), mom: s0.d.id, litter: p.litters });
          p.list.push(d); const rt = spawn(d); rt.anim = 'pile';
        }
        markDirty();
        ctx.note('pigBirth', s0);
        ctx.later(() => ctx.say(`${s0.d.name}(이)가 ${p.litters > 1 ? nth(p.litters) + ' ' : ''}새끼 ${n}마리를 낳았어요!\n닭은 알을 품어 깨어나지만, 돼지는 이렇게 새끼로 태어나요.\n한동안 엄마 젖을 먹고 자라요. 추위를 많이 타니 따뜻하게 살펴 주세요.`, 'proud'), 800);
      }
      for (const rt of pigs.slice()) {
        const d = rt.d;
        if (d.stage === 'piglet' && caredSince(d) >= need('piglet')) {
          d.stage = 'grower'; d.stageSince = today(); world.setPigStage(rt.m, 'grower'); markDirty();
          toast(`🐷 ${d.name}(이)가 젖을 떼고 어린 돼지가 됐어요. 이제 여물을 먹어요`, true, 7000);
        } else if (d.stage === 'grower' && caredSince(d) >= need('grower')) {
          p.album.push({ name: d.name, born: TP.util.ymd(new Date(d.born)), left: today() });
          p.list = p.list.filter((x) => x.id !== d.id); despawn(rt); markDirty();
          ctx.say(`${d.name}(이)가 다 자랐어요! 우리 쉼터는 좁아서 넓은 숲 농장으로 이사 가요.\n거기엔 친구 돼지들이 많아요. 그동안 잘 돌봐 줘서 고마워요.`, 'smile');
        }
      }
      // 새끼들이 모두 이사 가면 어미가 또 새끼를 밴다 — 한살이는 되풀이된다.
      // (실제로는 젖을 떼고 1주쯤 뒤에 다시 배지만, 그러면 마당에 돼지가 아홉까지 늘어 느린 크롬북이 버거워한다)
      const s1 = sow();
      if (s1 && !s1.d.pregnant && p.litters >= 1 && !pigs.some((q) => q.d.stage !== 'sow')) {
        s1.d.pregnant = true; s1.d.stageSince = today(); markDirty();
        ctx.note('pigAgain', s1);
        ctx.later(() => ctx.say(`${s1.d.name}(이)가 또 새끼를 뱄어요! 이번이 ${nth(p.litters + 1)} 새끼예요.\n돼지도 닭처럼 한살이를 이어 가요.\n여물을 꾸준히 챙겨 주면 곧 만날 수 있어요.`, 'smile'), 2500);
      }
      ctx.refresh();
    }

    // ── 행동 ──
    function goTo(...a) {
      const [rt, x, z, arrive, goal] = a; rt.tx = clamp(x, world.xMin + 1.5, world.xMax - 1.5); rt.tz = clampZ(z); rt.arrive = arrive; rt.goal = goal || null; setAnim(rt, 'walk', 30); }
    function setAnim(rt, a, dur) { rt.anim = a; rt.animT = 0; rt.animDur = dur; }
    // 젖 먹는 자리 — 어미 배 쪽에 새끼마다 제 자리가 있다 (진짜 새끼 돼지도 자기 젖꼭지 자리가 정해져 있다)
    // 어미는 오른쪽 옆구리를 대고 누우므로 배는 몸의 +x 쪽을 향한다
    function teat(s0, rt) {
      const kids = pigs.filter((q) => q.d.stage === 'piglet');
      const i = Math.max(0, kids.indexOf(rt)), n = Math.max(1, kids.length);
      const h = s0.heading || 0;
      const bx = Math.cos(h), bz = -Math.sin(h);                 // 배 쪽 (몸의 +x)
      const fx = Math.sin(h), fz = Math.cos(h);                  // 머리 쪽 (몸의 +z)
      const idxOff = i - (n - 1) / 2;
      const along = idxOff * 1.24;                                // 수유 시 minD(1.10)보다 넓고 어미 배 길이에 꼭 맞음
      const out = 1.84 + Math.abs(idxOff) * 0.08;                 // 어미-새끼 minD(1.68)보다 넓고 웅덩이 침범 0
      return { x: s0.x + bx * out + fx * along, z: s0.z + bz * out + fz * along };
    }
    // 여물통에서 먹는 자리 — 가까운 쪽 긴 변 앞. 여물통은 단단해서 뚫고 지나가지 않는다 (ctx.keepOut).
    // 예전에는 늘 앞쪽 자리로 가서, 뒤에 있던 돼지가 여물통을 통과해 와서 먹었다 (아이 편지, 2026-10-03).
    function eatSpot(rt) {
      const h = ctx.home(), side = rt.z < h.trough.z ? -1 : 1;
      const off = 0.45 + rt.m.model.height * 0.28 + 0.05;          // 여물통 반폭 + 돼지 몸 반지름
      return { x: h.trough.x + rand(-0.8, 0.8), z: h.trough.z + side * off, side };
    }
    // 젖을 줄 때는 배를 화면 쪽(+z)으로 두고 눕는다 — 새끼들이 어미 등 뒤에 가려지지 않게.
    // 배는 몸의 +x 쪽이므로 머리를 왼쪽(-x)으로 두면 배가 앞을 본다.
    function faceBellyToView(rt) { rt.heading = -Math.PI / 2 + 0.28 + rand(-0.06, 0.06); }   // 옆으로 기대 누운 3/4 구도 — 새끼 4마리가 나란히 배를 향함
    function toilet() { const h = ctx.home(); return { x: h.wallow.x + (h.flip ? -3.2 : 3.2), z: h.wallow.z + 2.2 }; }
    function decide(rt) {
      if (rt.held) return;                       // 아이 손에 들려 있는 동안은 스스로 움직이지 않는다
      const d = rt.d, h = ctx.home(), p = P(), s0 = sow();
      rt.tx = null; rt.tz = null; rt.goal = null;
      // 아무도 안 볼 때는 잔다 (닭과 같다)
      if (ctx.resting()) {
        if (rt.anim === 'sleep' && ctx.sleeping()) { setAnim(rt, 'sleep', 3600); return; }
        if (d.stage === 'piglet' && s0) { goTo(rt, s0.x + rand(-1.7, 1.7), clampZ(s0.z + rand(1.4, 2.0)), 'pile'); return; }
        setAnim(rt, 'sleep', rand(20, 40)); return;
      }
      if (d.stage === 'piglet') {
        // 어미가 젖을 주면 달려간다 · 어미가 자면 곁에 붙어 잔다 · 아니면 따라다니며 논다
        if (s0 && s0.anim === 'nurse') { const t = teat(s0, rt); goTo(rt, t.x, t.z, 'suckle'); return; }
        if (s0 && s0.anim === 'sleep') { goTo(rt, s0.x + rand(-1, 1), s0.z + rand(-1, 1), 'pile'); return; }
        const cold = ctx.cold();
        const ws = ctx.warmSpot();
        const r = Math.random();
        if (cold && ws && r < 0.5) { goTo(rt, ws.x + rand(-0.8, 0.8), ws.z + rand(-0.6, 0.6), 'pile'); return; }
        if (r < 0.25) { setAnim(rt, 'zoom', rand(2.5, 4)); rt.zoomDir = rand(0, Math.PI * 2); return; }
        if (r < 0.45) { goTo(rt, rt.x + rand(-2.5, 2.5), rt.z + rand(-1.5, 1.5), 'root'); return; }
        if (s0) { goTo(rt, s0.x + rand(-2, 2), s0.z + rand(-1.5, 1.5), 'idle'); return; }
        setAnim(rt, 'idle', rand(2, 4)); return;
      }
      // 어미·어린 돼지
      const kids = pigs.filter((q) => q.d.stage === 'piglet');
      // 흙 속에 고구마가 있으면 냄새를 따라 찾으러 간다 (돼지는 먹이 찾기를 무엇보다 좋아한다)
      if (p.hide && now() - p.hide.at > 1500 && rt.anim !== 'nurse') { seek(rt, p.hide); return; }
      if (d.stage === 'sow' && kids.length && Math.random() < 0.35) { faceBellyToView(rt); setAnim(rt, 'nurse', rand(8, 14)); for (const q of kids) decide(q); return; }
      if (d.hunger < 60 && p.trough > 5) { const e = eatSpot(rt); goTo(rt, e.x, e.z, 'eat', 'trough'); return; }
      // 더운 날은 꼭, 아니어도 진흙이 촉촉하면 가끔 뒹군다 (돼지는 진흙을 좋아한다)
      if (p.wallow > 20 && (d.mud || 0) < 0.5 && (ctx.hot() || (p.wallow > 40 && Math.random() < 0.18))) { goTo(rt, h.wallow.x + rand(-1, 1), h.wallow.z + rand(-0.5, 0.5), 'mud', 'wallow'); return; }
      const r = Math.random();
      if (r < 0.08) { const t = toilet(); goTo(rt, t.x + rand(-0.5, 0.5), t.z + rand(-0.4, 0.4), 'toilet'); return; }
      if (r < 0.35) { goTo(rt, rt.x + rand(-4, 4), rt.z + rand(-3, 3), 'root'); return; }
      if (r < 0.5) { setAnim(rt, 'sleep', rand(10, 20)); return; }
      if (r < 0.75) { goTo(rt, h.trough.x + rand(-5, 5), h.trough.z + rand(-3, 4), 'sniff'); return; }
      setAnim(rt, 'idle', rand(2, 5));
    }
    // 냄새를 따라 지그재그로 다가간다 — 곧장 가면 '코로 찾는' 모습이 안 보인다. 멀리 숨길수록 오래 걸린다.
    function seek(rt, hd) {
      const dx = hd.x - rt.x, dz = hd.z - rt.z, dist = Math.hypot(dx, dz);
      if (dist < 1.1) { rt.heading = Math.atan2(dx, dz); setAnim(rt, 'dig', 3.2); return; }
      const ux = dx / dist, uz = dz / dist, step = Math.min(Math.max(0.5, dist - 0.7), rand(1.6, 2.6));
      const side = rand(-1, 1) * Math.min(1.3, dist * 0.35);
      goTo(rt, rt.x + ux * step - uz * side, rt.z + uz * step + ux * side, 'seek');
    }
    // 하루 한 번 — 흙 속에 고구마를 묻는다. 돌봄 점수·코인과는 상관없는 놀이다.
    function hideFood(x, z) {
      const p = P();
      if (!on()) return false;
      if (p.hideDay === today()) { toast('🥔 고구마는 하루에 한 번 숨길 수 있어요. 내일 또 해 봐요', false, 5000); return false; }
      if (!pigs.some((q) => q.d.stage !== 'piglet')) return false;
      p.hideDay = today(); p.hide = { x, z, at: now() }; markDirty();
      world.setMound(p.hide); world.puff(x, z, 8, 0.5, 0x8B6B47);
      toast('🥔 고구마를 흙 속에 묻었어요. 돼지들이 냄새로 찾아낼까요?', false, 5000);
      for (const rt of pigs) if (rt.d.stage !== 'piglet' && rt.anim !== 'nurse' && !rt.eating) ctx.later(() => { if (rt.anim !== 'nurse' && !rt.eating) decide(rt); }, 1600 + Math.random() * 1500);
      ctx.refresh();
      return true;
    }
    function found(rt) {
      const p = P();
      p.hide = null; p.found = (p.found || 0) + 1; markDirty();
      world.setMound(null); world.puff(rt.x + Math.sin(rt.heading) * 0.8, rt.z + Math.cos(rt.heading) * 0.8, 10, 0.5, 0x8B6B47);
      showIcon(rt, '😋', 2200);
      if (p.found === 1) ctx.note('pigFind', rt);   // 관찰일지에는 처음 한 번만
      if (!p.toldFind) {
        p.toldFind = now();
        ctx.later(() => ctx.say(`${rt.d.name}(이)가 찾아냈어요!\n돼지 코는 냄새를 아주 잘 맡아요. 땅속 버섯(송로버섯)을 찾는 돼지도 있답니다.\n가끔 이렇게 찾는 놀이를 하면 돼지도 즐거워해요.`, 'proud'), 1200);
      } else toast(`🥔 ${rt.d.name}(이)가 코로 고구마를 찾아냈어요!`, false, 5000);
      for (const q of pigs) if (q !== rt && (q.arrive === 'seek' || q.anim === 'seek')) decide(q);
      ctx.refresh();
    }
    function arrived(rt) {
      const p = P(), a = rt.arrive || 'idle';
      rt.tx = null; rt.tz = null;
      if (a === 'eat') {
        const h = ctx.home(), near = Math.hypot(rt.x - h.trough.x, rt.z - h.trough.z) < 3.2;
        if (p.trough > 5 && near) { rt.heading = rt.z < h.trough.z ? 0 : Math.PI; setAnim(rt, 'eat', 4); rt.eating = true; }   // 여물통 쪽을 본다
        else { setAnim(rt, 'sniff', 2); showIcon(rt, '❓', 1500); }
      } else if (a === 'mud') { setAnim(rt, 'mud', rand(5, 8)); p.wallow = Math.max(0, p.wallow - 6); world.setWallow(p.wallow); markDirty(); }
      else if (a === 'toilet') { setAnim(rt, 'toilet', 2); ctx.poop(rt.x, rt.z); }
      else if (a === 'root') { setAnim(rt, 'root', rand(3, 5)); }
      else if (a === 'suckle') { const s0 = sow(); if (s0 && s0.anim === 'nurse') { const sh = s0.heading || 0; rt.heading = Math.atan2(-Math.cos(sh), Math.sin(sh)); setAnim(rt, 'suckle', Math.max(1.5, s0.animDur - s0.animT)); } else decide(rt); }
      else if (a === 'pile') { setAnim(rt, 'pile', rand(12, 25)); }
      else if (a === 'seek') { const hd = P().hide; if (hd) { rt.heading = Math.atan2(hd.x - rt.x, hd.z - rt.z); setAnim(rt, 'seek', rand(0.9, 1.7)); } else decide(rt); }   // 멈춰서 킁킁
      else setAnim(rt, a, rand(2, 4));
    }
    function finished(rt) {
      if (rt.anim === 'eat' && rt.eating) {
        rt.eating = false; const p = P();
        p.trough = Math.max(0, p.trough - (rt.d.stage === 'sow' ? 12 : 7)); world.setTrough(p.trough);
        rt.d.hunger = 100; showIcon(rt, '😋', 1500); markAte(rt);
      }
      if (rt.anim === 'mud') { rt.d.mud = 1; showIcon(rt, '😌', 1500); markDirty(); }
      if (rt.anim === 'dig') { const hd = P().hide; if (hd && Math.hypot(hd.x - rt.x, hd.z - rt.z) < 1.8) found(rt); }
      decide(rt);
    }
    function showIcon(rt, icon, ms) { rt.icon = icon; rt.iconUntil = now() + (ms || 2000); }

    // ── 쓰다듬기 ──
    function touch(id) {
      const rt = pigs.find((q) => q.d.id === id); if (!rt) return null;
      ctx.dex(rt);                                   // 그 순간의 행동이 도감에 오를 수 있다
      rt.tx = null;
      if (rt.d.stage === 'piglet') { rt.vy = 3.4; setAnim(rt, 'happy', 1.2); showIcon(rt, '💗', 1500); }
      else if (rt.anim !== 'nurse' && rt.anim !== 'eat') { setAnim(rt, 'flop', 3.5); showIcon(rt, '🥰', 2000); }
      else showIcon(rt, '💗', 1200);
      return rt.anim;
    }

    // ── 새끼 돼지 들어 옮기기 (2026-12-04) ──
    // 젖먹이 새끼만 든다(어미·어린 돼지는 무겁다). 들면 버둥거리고, 어미가 걱정하며 다가온다.
    // 내려놓으면 어미에게 달려가고, 추운 날 보온등 밑에 내려놓으면 거기서 뭉쳐 잔다.
    let held = null, lifts = [];
    function hold(id) {
      const rt = pigs.find((q) => q.d.id === id);
      if (!rt || rt.d.stage !== 'piglet') return false;
      held = rt; rt.held = true; rt.tx = null; rt.vy = 0; setAnim(rt, 'held', 9999); showIcon(rt, '🐽', 1500);
      const s0 = sow();
      if (s0 && s0.anim !== 'nurse') { showIcon(s0, '😟', 2500); goTo(s0, rt.x + rand(-1, 1), rt.z + rand(0.5, 1.2), 'idle'); }
      lifts = lifts.filter((t) => now() - t < 60000).concat(now());
      const p = P();
      if (lifts.length >= 4 && !p.toldLift) { p.toldLift = now(); markDirty(); ctx.say('새끼는 엄마 곁이 제일 편안해요.\n자주 들면 놀랄 수 있어요. 가끔씩만 살살 안아 주세요.', 'worry'); }
      return true;
    }
    function moveHeld(x, z) {
      if (!held) return;
      held.x = clamp(x, world.xMin + 1.5, world.xMax - 1.5); held.z = clampZ(z); held.y = 1.1;
    }
    function drop() {
      const rt = held; if (!rt) return null;
      held = null; rt.held = false; rt.vy = 0;
      // 진흙탕 위에 놓으면 바로 옆 빈 땅으로 (여물통은 매 프레임 밀어내기가 맡는다)
      const h = ctx.home(), dw = Math.hypot(rt.x - h.wallow.x, rt.z - h.wallow.z);
      if (dw < 2.6) { const k = 2.7 / Math.max(0.01, dw); rt.x = clamp(h.wallow.x + (rt.x - h.wallow.x) * k, world.xMin + 1.5, world.xMax - 1.5); rt.z = clampZ(h.wallow.z + (rt.z - h.wallow.z) * k); }
      const ws = ctx.warmSpot();
      if (ctx.cold() && ws && Math.hypot(rt.x - ws.x, rt.z - ws.z) < 2.2) { setAnim(rt, 'pile', rand(12, 25)); showIcon(rt, '😌', 1800); return 'warm'; }
      const s0 = sow();
      if (s0) { goTo(rt, s0.x + rand(-0.9, 0.9), s0.z + rand(-0.8, 0.8), 'idle'); showIcon(rt, '💨', 1000); return 'mom'; }
      decide(rt); return 'free';
    }

    // ── 다른 기기에서 데려오기 (농장 코드) ──
    function adopt(fam) {
      if (!fam || !fam.list || !fam.list.length) return 0;
      for (const rt of pigs.slice()) despawn(rt);
      const p = P(), h = ctx.home();
      p.list = [];
      for (const d of fam.list) p.list.push(newRec(d.stage, { name: d.name, care: d.care, stageSince: d.stageSince, pregnant: !!d.pregnant, spot: d.spot ?? pick(SPOTS), x: h.trough.x + rand(-3, 3), z: h.trough.z + rand(0.9, 2.6) }));
      const s0 = p.list.find((d) => d.stage === 'sow');
      for (const d of p.list) if (d.stage === 'piglet' && s0) d.mom = s0.id;
      p.litters = fam.litters; p.album = Array.from({ length: fam.album }, () => ({ name: '', born: '', left: today() }));
      p.trough = 60; p.wallow = 40; p.lastTrough = 0; p.lastWallow = 0; p.hide = null;
      p.on = true; markDirty();
      ctx.layout(); load(); ctx.refresh();
      return p.list.length;
    }

    // ── 매 프레임 ──
    function tick(dt) {
      if (!on()) return;
      const p = P();
      // 진흙탕은 마르고, 돼지 몸의 진흙도 마른다
      p.wallow = Math.max(0, p.wallow - dt * (ctx.hot() ? 0.03 : 0.012));
      world.setWallow(p.wallow); world.setTrough(p.trough);
      for (const rt of pigs) {
        const d = rt.d;
        d.hunger = Math.max(0, d.hunger - dt * (100 / (8 * 3600)));
        d.mud = Math.max(0, (d.mud || 0) - dt / 900);
        const sp = SPEED[d.stage] || 1.2;
        let moving = false;
        if (rt.held) {                           // 들려 있으면 버둥거린다
          rt.heading += Math.sin(now() / 90) * 0.06;
        } else if (rt.tx !== null) {
          const dx = rt.tx - rt.x, dz = rt.tz - rt.z, dist = Math.hypot(dx, dz);
          // 막혀서 1.5초 동안 거의 못 가면(장식·기구가 길을 막음) 거기서 멈춘다 — 닿지 못할 곳을 향해 제자리걸음하지 않게
          if (!rt.prog || Math.hypot(rt.x - rt.prog.x, rt.z - rt.prog.z) > 0.3) rt.prog = { x: rt.x, z: rt.z, t: now() };
          const stuck = now() - rt.prog.t > 1500;
          if (dist < 0.15 || (stuck && dist < 2.5)) { rt.prog = null; arrived(rt); }
          else if (stuck) { rt.prog = null; rt.tx = null; decide(rt); }
          else { const st = Math.min(dist, sp * dt); rt.x += dx / dist * st; rt.z = clampZ(rt.z + dz / dist * st); rt.heading = Math.atan2(dx, dz); moving = true; }
        } else if (rt.anim === 'zoom') {
          rt.zoomDir += rand(-2, 2) * dt;
          rt.x = clamp(rt.x + Math.sin(rt.zoomDir) * sp * 1.6 * dt, world.xMin + 1.5, world.xMax - 1.5);
          rt.z = clampZ(rt.z + Math.cos(rt.zoomDir) * sp * 1.6 * dt);
          rt.heading = rt.zoomDir; moving = true;
          if (rt.y === 0 && Math.random() < dt * 2.5) rt.vy = 2.6;
        }
        if ((rt.anim === 'root' || rt.anim === 'dig') && Math.random() < dt * (rt.anim === 'dig' ? 4 : 2)) world.puff(rt.x + Math.sin(rt.heading) * 0.7, rt.z + Math.cos(rt.heading) * 0.7, 2, 0.25, 0x8B6B47);
        // 뛰기
        if (!rt.held && (rt.y > 0 || rt.vy > 0)) { rt.vy -= 14 * dt; rt.y = Math.max(0, rt.y + rt.vy * dt); if (rt.y === 0) rt.vy = 0; }
        if (!rt.held) ctx.keepOut(rt, rt.m.model.height * 0.28);
        rt.animT += dt;
        if (rt.tx === null && rt.animT > rt.animDur) finished(rt);
        // 개체 간 최소 분리 반경 유지 (깨어 있을 때 아기돼지가 어미 앞가슴/다리를 뚫고 들어가지 않도록!)
        if (!rt.held && !ctx.sleeping()) {
          const nursing = rt.anim === 'suckle' || rt.arrive === 'suckle' || rt.anim === 'nurse';
          const rA = d.stage === 'sow' ? 1.04 : d.stage === 'grower' ? 0.76 : (nursing ? 0.46 : 0.60);
          for (const o of pigs) {
            if (o === rt || o.held) continue;
            const suckPair = nursing || o.anim === 'suckle' || o.arrive === 'suckle' || o.anim === 'nurse';
            const rB = o.d.stage === 'sow' ? 1.04 : o.d.stage === 'grower' ? 0.76 : (suckPair ? 0.46 : 0.60);
            const dx2 = rt.x - o.x, dz2 = rt.z - o.z;
            const dist2 = Math.hypot(dx2, dz2);
            const minD = rA + rB + (suckPair ? 0.18 : 0.40);
            if (dist2 < minD) {
              const nx = dist2 > 0.001 ? dx2 / dist2 : 1, nz = dist2 > 0.001 ? dz2 / dist2 : 0;
              const push = (minD - dist2) * (d.stage === 'sow' ? 0.12 : 0.68);
              rt.x = clamp(rt.x + nx * push, world.xMin + 1.5, world.xMax - 1.5);
              rt.z = clampZ(rt.z + nz * push);
            }
          }
        }
        d.x = rt.x; d.z = rt.z;
        // 그리기
        rt.m.holder.position.set(rt.x, 0, rt.z);
        rt.m.holder.rotation.y = rt.heading;
        rt.m.model.update(dt, { anim: ({ pile: 'sleep', toilet: 'idle', seek: 'sniff', dig: 'root', held: 'happy' })[rt.anim] || rt.anim, moving, speed: rt.anim === 'zoom' ? 1.8 : 1, mud: d.mud, jumpY: rt.y });
        const top = world.project(rt.x, rt.m.model.height + 0.3 + rt.y, rt.z);
        const inPigZone = !world.zone || world.zone === 'pig';
        const showI = inPigZone && rt.icon && now() < rt.iconUntil;
        if (showI) { if (!rt.iconEl) { rt.iconEl = document.createElement('div'); rt.iconEl.className = 'icon'; ctx.overlay.appendChild(rt.iconEl); } rt.iconEl.textContent = rt.icon; rt.iconEl.style.left = top.x + 'px'; rt.iconEl.style.top = top.y + 'px'; rt.iconEl.style.display = ''; }
        else if (rt.iconEl) rt.iconEl.style.display = 'none';
        // 수업 중 집단 낮잠 시 쉼터 지붕 위의 단일 파스텔 Zzz만 표시 (중복 겹침 방지)
        const tag = inPigZone && ctx.hoverPig() === d.id;
        if (tag) { if (!rt.tagEl) { rt.tagEl = document.createElement('div'); rt.tagEl.className = 'tag'; ctx.overlay.appendChild(rt.tagEl); } rt.tagEl.textContent = `${d.name} · ${KO[d.stage]}${d.pregnant ? ' · 새끼 밴 어미' : ''}`; rt.tagEl.style.left = top.x + 'px'; rt.tagEl.style.top = (top.y - (showI ? 30 : 0)) + 'px'; rt.tagEl.style.display = ''; }
        else if (rt.tagEl) rt.tagEl.style.display = 'none';
      }
    }
    setInterval(() => { if (on()) for (const rt of pigs) if (rt.tx === null && rt.anim === 'idle' && rt.animT > rt.animDur) decide(rt); }, 1000);

    const KO = { sow: '어미 돼지', piglet: '새끼 돼지', grower: '어린 돼지' };
    // 닭장 메뉴에 들어갈 요약
    function summary() {
      const p = P();
      return {
        on: on(), trough: Math.round(p.trough), wallow: Math.round(p.wallow),
        list: pigs.map((rt) => {
          const d = rt.d;
          const key = d.stage === 'sow' ? (d.pregnant ? 'pregnant' : null) : d.stage;
          const left = key ? Math.max(0, need(key) - caredSince(d)) : null;
          return { id: d.id, name: d.name, stage: d.stage, ko: KO[d.stage], pregnant: !!d.pregnant, left, caredToday: caredOn(d), anim: rt.anim };
        }),
        album: p.album.length,
        litters: p.litters,
        hideToday: p.hideDay === today(), hiding: !!p.hide,
        canHide: on() && p.hideDay !== today() && pigs.some((q) => q.d.stage !== 'piglet'),
      };
    }

    return {
      load, enable, on, tick, touch, fillTrough, waterWallow, caredToday, summary, hideFood, hold, moveHeld, drop, adopt, decide: () => pigs.forEach(decide),
      holding: () => (held ? held.d.id : null),
      rename: (id, nm) => { const d = P().list.find((q) => q.id === id); if (!d || !nm) return false; d.name = nm; markDirty(); return true; },
      list: () => pigs, wakeAll: () => pigs.forEach(decide),
      _nurse: (dur, snap) => {
        const s0 = sow(); if (!s0) return false;
        s0.tx = null; s0.tz = null;
        if (snap) {
          const h = ctx.home();
          if (h && h.pigsty) { s0.x = h.pigsty.x + 0.55; s0.z = h.pigsty.z + 0.35; }
        }
        faceBellyToView(s0); setAnim(s0, 'nurse', dur || 25);
        for (const q of pigs) {
          if (q.d.stage !== 'piglet') continue;
          if (snap) {
            const t = teat(s0, q);
            q.x = clamp(t.x, world.xMin + 1.5, world.xMax - 1.5); q.z = clampZ(t.z);
            q.tx = null; q.tz = null;
            const sh = s0.heading || 0;
            q.heading = Math.atan2(-Math.cos(sh), Math.sin(sh));
            setAnim(q, 'suckle', dur || 25);
          } else decide(q);
        }
        return true;
      },
      // 검사용
      _hide: () => { const p = P(); return { hide: p.hide ? { x: +p.hide.x.toFixed(2), z: +p.hide.z.toFixed(2) } : null, day: p.hideDay || null, found: p.found || 0 }; },
      _hideReset: () => { const p = P(); p.hideDay = null; p.hide = null; world.setMound(null); markDirty(); },
      _grow: grow, _rt: (name) => pigs.find((q) => q.d.name === name), _feedAll: () => { for (const rt of pigs) markAte(rt); },
      _forceDays: (n) => { for (const rt of pigs) { for (let i = 1; i <= n; i++) { const day = ctx.addDays(today(), -i); rt.d.care[day] = { ate: true }; } rt.d.stageSince = ctx.addDays(today(), -n - 1); } grow(); },
    };
  }

  TP.pigs = { create, DAYS, SPOTS };
})(typeof window !== 'undefined' ? window : module.exports);
