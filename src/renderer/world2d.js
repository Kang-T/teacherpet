// 티처펫 — 경량 2D 캔버스 폴백 렌더러.
// WebGL 초기화 실패, 컨텍스트 유실(webglcontextlost), 또는 사용자가 "2D 호환 모드"를 켰을 때
// 시뮬레이션(sim/)과 저장 데이터(localStorage)를 100% 공유한 채 2D Canvas로 그린다.
(function (global) {
  const PROP_ZONE = {
    coop: 'coop', nest: 'coop', lamp: 'coop', basket: 'coop', perch: 'coop',
    feeder: 'coop', feeder2: 'coop', waterer: 'coop', wormbucket: 'coop', dustpit: 'coop',
    pigsty: 'pig', trough: 'pig', wallow: 'pig',
    garden: 'garden',
  };
  function drawSkyAndYard(...a) {
    const [ctx, world, W, H, skyHex] = a;
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, skyHex);
    grad.addColorStop(0.42, '#DFF2FC');
    grad.addColorStop(0.45, '#92CF6D');
    grad.addColorStop(1, '#79B858');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // 마당 바닥 사각형 투영
    const p1 = world.project(-world.YARD.w / 2, 0, -world.YARD.d);
    const p2 = world.project(world.YARD.w / 2, 0, -world.YARD.d);
    const p3 = world.project(world.YARD.w / 2, 0, 0.8);
    const p4 = world.project(-world.YARD.w / 2, 0, 0.8);
    const zYardCol = world.zone === 'pig' ? 'rgba(164, 200, 126, 0.80)' : world.zone === 'garden' ? 'rgba(148, 208, 122, 0.82)' : 'rgba(154, 212, 120, 0.74)';
    ctx.fillStyle = zYardCol;
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.lineTo(p3.x, p3.y); ctx.lineTo(p4.x, p4.y);
    ctx.closePath();
    ctx.fill();

    // 울타리(뒤·좌·우)
    ctx.strokeStyle = world.zone === 'pig' ? '#A47145' : world.zone === 'garden' ? '#E4DFC8' : '#EAD8B6';
    ctx.lineWidth = Math.max(2, world.pxPerUnit * 0.08);
    ctx.beginPath();
    ctx.moveTo(p4.x, p4.y); ctx.lineTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.lineTo(p3.x, p3.y);
    ctx.stroke();
  }

  function drawBlob(...a) {
    const [ctx, x, y, rx, ry] = a;
    ctx.fillStyle = 'rgba(36, 66, 26, 0.22)';
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawGarden2D(...a) {
    const [ctx, obj, sx, sy, u] = a;
    drawBlob(ctx, sx - u * 0.3, sy + u * 0.2, u * 2.2, u * 0.75);
    ctx.fillStyle = '#8D6239'; ctx.fillRect(sx - u * 2.4, sy - u * 1.05, u * 0.95, u * 1.05);
    ctx.fillStyle = '#5A3B23'; ctx.fillRect(sx - u * 2.32, sy - u * 1.12, u * 0.79, u * 0.2);
    ctx.fillStyle = '#B98552'; ctx.fillRect(sx - u * 1.25, sy - u * 0.55, u * 2.5, u * 0.9);
    ctx.fillStyle = '#6B4A2E'; ctx.fillRect(sx - u * 1.1, sy - u * 0.45, u * 2.2, u * 0.68);
    const st = (obj.userData && obj.userData.stage) || 0;
    for (let r = -1; r <= 1; r++) for (let c = -1; c <= 1; c++) {
      const cx = sx + c * u * 0.62, cy = sy - u * 0.14 + r * u * 0.18;
      if (st === 1) { ctx.fillStyle = '#8AD15E'; ctx.beginPath(); ctx.arc(cx, cy, u * 0.11, 0, Math.PI * 2); ctx.fill(); }
      else if (st === 2) { ctx.fillStyle = '#58B24B'; ctx.beginPath(); ctx.arc(cx, cy - u * 0.05, u * 0.18, 0, Math.PI * 2); ctx.fill(); }
      else if (st >= 3) { ctx.fillStyle = r === 1 ? '#F28C38' : '#56B84D'; ctx.beginPath(); ctx.arc(cx, cy - u * 0.08, u * 0.23, 0, Math.PI * 2); ctx.fill(); }
    }
  }
  function drawPigsty2D(...a) {
    const [ctx, sx, sy, u] = a;
    ctx.strokeStyle = '#A97848'; ctx.lineWidth = Math.max(2, u * 0.14);
    ctx.strokeRect(sx - u * 2.6, sy - u * 1.9, u * 5.4, u * 2.3);
    ctx.fillStyle = '#E8C66D'; ctx.beginPath(); ctx.ellipse(sx, sy - u * 0.9, u * 1.65, u * 0.65, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#8E6139'; ctx.fillRect(sx - u * 2.2, sy - u * 2.45, u * 4.4, u * 1.1);
    ctx.fillStyle = '#C86D52'; ctx.beginPath();
    ctx.moveTo(sx - u * 2.45, sy - u * 2.2); ctx.lineTo(sx + u * 2.45, sy - u * 2.2);
    ctx.lineTo(sx + u * 2.15, sy - u * 3.05); ctx.lineTo(sx - u * 2.15, sy - u * 3.05); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#FFF4DF'; ctx.fillRect(sx + u * 2.0, sy - u * 0.9, u * 0.65, u * 0.42);
  }
  function drawProp2D(...a) {
    const [ctx, name, obj, sx, sy, u] = a;
    if (!obj || !obj.visible) return;
    if (name === 'coop') {
      drawBlob(ctx, sx, sy + u * 0.2, u * 2.2, u * 0.8);
      ctx.fillStyle = '#E3BF92'; ctx.fillRect(sx - u * 1.8, sy - u * 2.0, u * 3.6, u * 2.0);
      ctx.fillStyle = '#D9574F';
      ctx.beginPath();
      ctx.moveTo(sx - u * 2.1, sy - u * 1.9); ctx.lineTo(sx, sy - u * 3.2); ctx.lineTo(sx + u * 2.1, sy - u * 1.9);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#5B3A21';
      ctx.beginPath(); ctx.arc(sx, sy - u * 0.65, u * 0.45, Math.PI, 0); ctx.lineTo(sx + u * 0.45, sy); ctx.lineTo(sx - u * 0.45, sy); ctx.closePath(); ctx.fill();
    } else if (name === 'lamp') {
      const on = obj.userData && obj.userData.glow && obj.userData.glow.visible;
      if (on) {
        const rg = ctx.createRadialGradient(sx + u * 1.1, sy - u * 0.3, u * 0.2, sx + u * 1.1, sy - u * 0.3, u * 3.6);
        rg.addColorStop(0, 'rgba(255, 200, 110, 0.38)');
        rg.addColorStop(1, 'rgba(255, 200, 110, 0)');
        ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(sx + u * 1.1, sy - u * 0.3, u * 3.6, 0, Math.PI * 2); ctx.fill();
      }
      drawBlob(ctx, sx, sy, u * 0.7, u * 0.28);
      ctx.strokeStyle = '#6E7683'; ctx.lineWidth = Math.max(2, u * 0.14);
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx, sy - u * 3.1); ctx.lineTo(sx + u * 1.2, sy - u * 3.1); ctx.stroke();
      ctx.fillStyle = '#C0392B';
      ctx.beginPath(); ctx.moveTo(sx + u * 0.6, sy - u * 2.5); ctx.lineTo(sx + u * 1.2, sy - u * 3.1); ctx.lineTo(sx + u * 1.8, sy - u * 2.5); ctx.closePath(); ctx.fill();
      ctx.fillStyle = on ? '#FFE2A8' : '#BDB6AA';
      ctx.beginPath(); ctx.arc(sx + u * 1.2, sy - u * 2.45, u * 0.22, 0, Math.PI * 2); ctx.fill();
    } else if (name === 'feeder' || name === 'feeder2') {
      drawBlob(ctx, sx, sy, u * 0.9, u * 0.32);
      ctx.fillStyle = name === 'feeder2' ? '#6FA8DC' : '#E07A5F';
      ctx.beginPath(); ctx.ellipse(sx, sy - u * 0.12, u * 0.78, u * 0.34, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#E8C66D';
      ctx.beginPath(); ctx.ellipse(sx, sy - u * 0.22, u * 0.62, u * 0.25, 0, 0, Math.PI * 2); ctx.fill();
    } else if (name === 'waterer') {
      drawBlob(ctx, sx, sy, u * 0.85, u * 0.3);
      ctx.fillStyle = '#EEF4F8';
      ctx.beginPath(); ctx.ellipse(sx, sy - u * 0.12, u * 0.75, u * 0.32, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#7EC8FF';
      ctx.beginPath(); ctx.ellipse(sx, sy - u * 0.22, u * 0.58, u * 0.22, 0, 0, Math.PI * 2); ctx.fill();
    } else if (name === 'nest') {
      drawBlob(ctx, sx, sy, u * 1.05, u * 0.38);
      ctx.fillStyle = '#D9B26A'; ctx.beginPath(); ctx.ellipse(sx, sy - u * 0.15, u * 0.95, u * 0.42, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#B88D48'; ctx.beginPath(); ctx.ellipse(sx, sy - u * 0.18, u * 0.58, u * 0.25, 0, 0, Math.PI * 2); ctx.fill();
    } else if (name === 'basket') {
      drawBlob(ctx, sx, sy, u * 0.75, u * 0.28);
      ctx.fillStyle = '#C99655'; ctx.fillRect(sx - u * 0.55, sy - u * 0.7, u * 1.1, u * 0.7);
      ctx.fillStyle = '#FFF6E6'; ctx.beginPath(); ctx.arc(sx, sy - u * 0.72, u * 0.2, 0, Math.PI * 2); ctx.fill();
    } else if (name === 'dustpit' || name === 'wallow') {
      ctx.fillStyle = name === 'wallow' ? '#8B6846' : '#E8D5A8';
      ctx.beginPath(); ctx.ellipse(sx, sy, u * 2.0, u * 0.72, 0, 0, Math.PI * 2); ctx.fill();
    } else if (name === 'perch') {
      drawBlob(ctx, sx, sy, u * 1.7, u * 0.32);
      ctx.strokeStyle = '#9B7A50'; ctx.lineWidth = Math.max(2, u * 0.14);
      ctx.beginPath(); ctx.moveTo(sx - u * 1.3, sy); ctx.lineTo(sx - u * 1.3, sy - u * 0.95); ctx.moveTo(sx + u * 1.3, sy); ctx.lineTo(sx + u * 1.3, sy - u * 0.95); ctx.stroke();
      ctx.strokeStyle = '#C49A63'; ctx.lineWidth = Math.max(3, u * 0.2);
      ctx.beginPath(); ctx.moveTo(sx - u * 1.6, sy - u * 0.95); ctx.lineTo(sx + u * 1.6, sy - u * 0.95); ctx.stroke();
    } else if (name === 'wormbucket') {
      drawBlob(ctx, sx, sy, u * 0.65, u * 0.26);
      ctx.fillStyle = '#8FB8E8'; ctx.fillRect(sx - u * 0.48, sy - u * 0.72, u * 0.96, u * 0.72);
      ctx.fillStyle = '#6B4A2E'; ctx.beginPath(); ctx.ellipse(sx, sy - u * 0.72, u * 0.48, u * 0.18, 0, 0, Math.PI * 2); ctx.fill();
    } else if (name === 'trough') {
      drawBlob(ctx, sx, sy, u * 1.3, u * 0.38);
      ctx.fillStyle = '#A87C4F'; ctx.fillRect(sx - u * 1.15, sy - u * 0.55, u * 2.3, u * 0.55);
    } else if (name === 'pigsty') {
      drawPigsty2D(ctx, sx, sy, u);
    } else if (name === 'garden') {
      drawGarden2D(ctx, obj, sx, sy, u);
    }
  }

  const BIRD_COLORS = {
    chick: { body: '#FFE352', belly: '#FFF5C4', comb: 0, wattle: 0, tail: null, ruff: null, r: 0.62 },
    young: { body: '#FFE9A8', belly: '#FFF7DE', comb: 0.6, wattle: 0, tail: '#FFE9A8', ruff: null, r: 0.80 },
    hen: { body: '#FDF6EC', belly: '#FFFFFF', comb: 1.0, wattle: 1.0, tail: '#FDF6EC', ruff: null, r: 0.98 },
    rooster: { body: '#FBF3E4', belly: '#F7DFA8', comb: 1.5, wattle: 1.3, tail: '#2F6B4F', ruff: '#F3D48E', r: 1.10 },
  };

  function drawEgg2D(ctx, sx, sy, u) {
    drawBlob(ctx, sx, sy, u * 0.52, u * 0.2);
    ctx.fillStyle = '#FFF6E6';
    ctx.beginPath(); ctx.ellipse(sx, sy - u * 0.65, u * 0.48, u * 0.65, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(138, 106, 74, 0.25)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = '#F4B78F';
    ctx.beginPath(); ctx.arc(sx - u * 0.16, sy - u * 0.78, u * 0.08, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(sx + u * 0.18, sy - u * 0.52, u * 0.07, 0, Math.PI * 2); ctx.fill();
  }

  function drawBird2D(...a) {
    const [ctx, b, sx, sy, u] = a;
    if (b.stage === 'egg') { drawEgg2D(ctx, sx, sy, u); return; }
    const P = BIRD_COLORS[b.stage] || BIRD_COLORS.chick;
    const s = P.r * u;
    const dir = (b.holder && b.holder.rotation && b.holder.rotation.y < 0) ? -1 : 1;
    drawBlob(ctx, sx, sy, s * 0.85, s * 0.3);

    // Legs
    ctx.strokeStyle = '#F7A23A'; ctx.lineWidth = Math.max(2, s * 0.12);
    ctx.beginPath();
    ctx.moveTo(sx - s * 0.22, sy - s * 0.45); ctx.lineTo(sx - s * 0.22, sy);
    ctx.moveTo(sx + s * 0.22, sy - s * 0.45); ctx.lineTo(sx + s * 0.22, sy);
    ctx.stroke();

    // Tail
    if (P.tail) {
      ctx.fillStyle = P.tail;
      ctx.beginPath();
      ctx.ellipse(sx - dir * s * 0.82, sy - s * 1.15, s * (b.stage === 'rooster' ? 0.52 : 0.3), s * 0.26, -dir * 0.65, 0, Math.PI * 2);
      ctx.fill();
    }

    // Body + belly
    ctx.fillStyle = P.body;
    ctx.beginPath(); ctx.ellipse(sx, sy - s * 0.92, s * 0.86, s * 0.78, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = P.belly;
    ctx.beginPath(); ctx.ellipse(sx + dir * s * 0.14, sy - s * 0.72, s * 0.52, s * 0.44, 0, 0, Math.PI * 2); ctx.fill();

    // Rooster ruff
    if (P.ruff) {
      ctx.fillStyle = P.ruff;
      ctx.beginPath(); ctx.ellipse(sx + dir * s * 0.08, sy - s * 1.48, s * 0.62, s * 0.26, 0, 0, Math.PI * 2); ctx.fill();
    }

    // Head
    const hx = sx + dir * s * 0.16, hy = sy - s * 1.92;
    ctx.fillStyle = P.body;
    ctx.beginPath(); ctx.arc(hx, hy, s * 0.76, 0, Math.PI * 2); ctx.fill();

    // Comb / tuft
    if (P.comb) {
      ctx.fillStyle = '#E8323C';
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath(); ctx.arc(hx + i * s * 0.16, hy - s * (0.72 + P.comb * 0.12), s * (0.12 + P.comb * 0.06), 0, Math.PI * 2); ctx.fill();
      }
    } else {
      ctx.fillStyle = '#F2C230';
      ctx.beginPath(); ctx.moveTo(hx - s * 0.12, hy - s * 0.68); ctx.lineTo(hx, hy - s * 0.96); ctx.lineTo(hx + s * 0.12, hy - s * 0.68); ctx.closePath(); ctx.fill();
    }

    // Wattle + Beak + Eyes + Blush
    if (P.wattle) {
      ctx.fillStyle = '#E8323C';
      ctx.beginPath(); ctx.ellipse(hx + dir * s * 0.62, hy + s * 0.24, s * 0.1, s * 0.18, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#FF9438';
    ctx.beginPath();
    ctx.moveTo(hx + dir * s * 0.62, hy - s * 0.08);
    ctx.lineTo(hx + dir * s * 0.98, hy + s * 0.04);
    ctx.lineTo(hx + dir * s * 0.62, hy + s * 0.16);
    ctx.closePath(); ctx.fill();

    ctx.fillStyle = '#1E1410';
    ctx.beginPath(); ctx.arc(hx + dir * s * 0.34, hy - s * 0.08, s * 0.13, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath(); ctx.arc(hx + dir * s * 0.38, hy - s * 0.12, s * 0.045, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255, 157, 176, 0.55)';
    ctx.beginPath(); ctx.ellipse(hx + dir * s * 0.14, hy + s * 0.16, s * 0.15, s * 0.09, 0, 0, Math.PI * 2); ctx.fill();

    // Wing
    ctx.fillStyle = P.body;
    ctx.strokeStyle = 'rgba(130, 100, 40, 0.28)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.ellipse(sx - dir * s * 0.28, sy - s * 0.9, s * 0.34, s * 0.24, dir * 0.25, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

    // Hat indicator
    if (b._hat && b._hat.spec) {
      const col = '#' + Number(b._hat.spec.color || 0xF2D184).toString(16).padStart(6, '0');
      ctx.fillStyle = col;
      ctx.fillRect(hx - s * 0.55, hy - s * 0.85, s * 1.1, s * 0.22);
      ctx.fillRect(hx - s * 0.36, hy - s * 1.15, s * 0.72, s * 0.34);
    }
  }

  function drawPig2D(...a) {
    const [ctx, p, sx, sy, u] = a;
    const k = p.stage === 'sow' ? 1.0 : p.stage === 'grower' ? 0.68 : 0.42;
    const headK = p.stage === 'piglet' ? 1.22 : p.stage === 'grower' ? 1.1 : 1.0;
    const s = u * k;
    drawBlob(ctx, sx, sy, s * 1.38, s * 0.44);
    // 꼬불 꼬리
    ctx.strokeStyle = '#F6BFB8'; ctx.lineWidth = Math.max(2, s * 0.09);
    ctx.beginPath(); ctx.arc(sx - s * 1.34, sy - s * 1.12, s * 0.16, 0, Math.PI * 1.5); ctx.stroke();
    // 다리 + 발굽
    for (const lx of [-0.62, 0.58]) {
      ctx.fillStyle = '#F6BFB8'; ctx.fillRect(sx + s * lx - s * 0.16, sy - s * 0.62, s * 0.32, s * 0.50);
      ctx.fillStyle = '#5A3A30'; ctx.fillRect(sx + s * lx - s * 0.17, sy - s * 0.14, s * 0.34, s * 0.14);
    }
    // 몸통 + 연분홍 배
    ctx.fillStyle = '#F6BFB8';
    ctx.beginPath(); ctx.ellipse(sx, sy - s * 1.02, s * 1.34, s * 0.80, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#FBD9D3';
    ctx.beginPath(); ctx.ellipse(sx, sy - s * 0.78, s * 0.92, s * 0.44, 0, 0, Math.PI * 2); ctx.fill();
    // 머리 + 접힌 귀
    const hx = sx + s * 1.02, hy = sy - s * 1.24, hr = s * 0.54 * headK;
    ctx.fillStyle = '#F6BFB8';
    ctx.beginPath(); ctx.arc(hx, hy, hr, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(hx - hr * 0.45, hy - hr * 0.55); ctx.lineTo(hx - hr * 0.15, hy - hr * 1.18); ctx.lineTo(hx + hr * 0.25, hy - hr * 0.65); ctx.closePath(); ctx.fill();
    // 코 + 콧구멍
    ctx.fillStyle = '#F19C98';
    ctx.beginPath(); ctx.ellipse(hx + hr * 0.82, hy + hr * 0.14, hr * 0.36, hr * 0.42, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#7A3E3A';
    ctx.beginPath(); ctx.arc(hx + hr * 0.74, hy + hr * 0.14, hr * 0.08, 0, Math.PI * 2); ctx.arc(hx + hr * 0.92, hy + hr * 0.14, hr * 0.08, 0, Math.PI * 2); ctx.fill();
    // 눈 + 하이라이트 + 볼터치
    ctx.fillStyle = '#1E1410';
    ctx.beginPath(); ctx.arc(hx + hr * 0.32, hy - hr * 0.18, hr * 0.14, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath(); ctx.arc(hx + hr * 0.36, hy - hr * 0.22, hr * 0.05, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(245, 143, 160, 0.7)';
    ctx.beginPath(); ctx.ellipse(hx + hr * 0.12, hy + hr * 0.18, hr * 0.16, hr * 0.10, 0, 0, Math.PI * 2); ctx.fill();
  }

  function createOverlay(world, container) {
    const canvas = document.createElement('canvas');
    canvas.id = 'stage2d';
    canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;display:none;pointer-events:auto;';
    container.appendChild(canvas);
    const ctx = canvas.getContext('2d');
    let W = 1, H = 1;

    function fit(w, h) {
      W = Math.max(1, w); H = Math.max(1, h);
      canvas.width = W; canvas.height = H;
      canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    }

    function show(on) {
      canvas.style.display = on ? 'block' : 'none';
    }

    function render() {
      const sky = (world.scene && world.scene.fog && world.scene.fog.color)
        ? '#' + world.scene.fog.color.getHexString()
        : '#BFE0FA';
      drawSkyAndYard(ctx, world, W, H, sky);
      const items = [];
      const curZ = world.zone || 'coop';
      for (const [name, obj] of Object.entries(world.props || {})) {
        if (!obj || !obj.visible) continue;
        if ((PROP_ZONE[name] || 'coop') !== curZ) continue;
        items.push({ z: obj.position.z, draw: () => {
          if (name === 'garden' && world.gardenStage !== undefined) { obj.userData = obj.userData || {}; obj.userData.stage = world.gardenStage; }
          const s = world.project(obj.position.x, obj.position.y, obj.position.z);
          drawProp2D(ctx, name, obj, s.x, s.y, world.pxPerUnit);
        }});
      }
      if (curZ === 'coop') for (const b of world.birds.values()) {
        if (!b.holder || !b.holder.visible) continue;
        items.push({ z: b.holder.position.z, draw: () => {
          const s = world.project(b.holder.position.x, b.holder.position.y, b.holder.position.z);
          drawBird2D(ctx, b, s.x, s.y, world.pxPerUnit);
        }});
      }
      if (curZ === 'pig') for (const p of world.pigs.values()) {
        if (!p.holder || !p.holder.visible) continue;
        items.push({ z: p.holder.position.z, draw: () => {
          const s = world.project(p.holder.position.x, p.holder.position.y, p.holder.position.z);
          drawPig2D(ctx, p, s.x, s.y, world.pxPerUnit);
        }});
      }
      items.sort((a, b) => a.z - b.z);
      for (const it of items) it.draw();
    }

    function capture(cx, cy, outW, outH) {
      const c = document.createElement('canvas');
      c.width = outW; c.height = outH;
      const g2 = c.getContext('2d');
      g2.fillStyle = '#9CCB6B'; g2.fillRect(0, 0, outW, outH);
      const cw = outW * 1.5, ch = outH * 1.5;
      const sx = Math.max(0, Math.min(cx - cw / 2, W - cw));
      const sy = Math.max(0, Math.min(cy - ch / 2, H - ch));
      g2.drawImage(canvas, sx, sy, cw, ch, 0, 0, outW, outH);
      return c.toDataURL('image/jpeg', 0.62);
    }

    return { canvas, fit, show, render, capture };
  }

  // WebGL 아예 없는 환경용 독립 2D 월드 폴백
  function pick2D(world, px, py) {
      const curZ = world.zone || 'coop';
      if (curZ === 'coop') for (const b of world.birds.values()) {
        if (!b.holder.visible) continue;
        const s = world.project(b.holder.position.x, world.heightOf(b) * 0.5, b.holder.position.z);
        if (Math.hypot(px - s.x, py - s.y) < world.pxPerUnit * 1.1) return { type: 'bird', id: b.id };
      }
      for (const [k, obj] of Object.entries(world.props)) {
        if (!obj.visible || (PROP_ZONE[k] || 'coop') !== curZ) continue;
        const s = world.project(obj.position.x, 0.5, obj.position.z);
        if (Math.hypot(px - s.x, py - s.y) < world.pxPerUnit * 1.5) return { type: 'prop', name: k };
      }
      return null;
  }
  function setProps2D(world, layout, makeGroup) { for (const [k, v] of Object.entries(layout || {})) { if (!v) continue; if (!world.props[k]) world.props[k] = makeGroup(); if (typeof v.x === 'number') world.props[k].position.x = v.x; if (typeof v.z === 'number') world.props[k].position.z = v.z; world.props[k].visible = v.visible !== false; } }
  function create(container) {
    const YARD = { w: 32, d: 30 };
    const stubGroup = () => ({ position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } }, rotation: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } }, scale: { x: 1, y: 1, z: 1, setScalar(v) { this.x = this.y = this.z = v; } }, visible: true, userData: {}, add() {}, remove() {}, traverse() {} });
    const world = {
      YARD, W: 1, H: 1, pxPerUnit: 32,
      xMin: -YARD.w / 2, xMax: YARD.w / 2, zMin: -YARD.d, zMax: 0.6,
      view: { zoom: 1, elev: 24, tx: 0, tz: -YARD.d * 0.42 },
      birds: new Map(), pigs: new Map(), props: {}, decos: new Map(),
      scene: { fog: { color: { getHexString: () => 'bfe0fa' } } },
      renderer: { info: { render: { calls: 0, triangles: 0 } }, getPixelRatio: () => 1, shadowMap: { enabled: false } },
      scenery: { root: stubGroup(), parts: { flowers: { visible: false, children: [{ count: 0 }] }, front: stubGroup(), tufts: stubGroup() }, setGround() {}, setSkyTone() {}, setCamDist() {}, setWind() {}, setLowDetail() {}, tick() {} },
      decoKinds: [],
      renderMode: '2d',
    };
    const overlay = createOverlay(world, container);
    overlay.show(true);

    world.fit = (W, H) => {
      if (!(W > 1 && H > 1)) return;
      world.W = W; world.H = H;
      const elev = world.view.elev * Math.PI / 180;
      world.pxPerUnit = Math.min(W / (YARD.w + 3), H / (YARD.d * Math.sin(elev) + 9)) * world.view.zoom;
      overlay.fit(W, H);
    };
    world.project = (x, y, z) => {
      const k = world.pxPerUnit;
      const elev = world.view.elev * Math.PI / 180;
      const dx = x - world.view.tx, dz = z - world.view.tz;
      return { x: world.W / 2 + dx * k, y: world.H / 2 + (dz * Math.sin(elev) - y * Math.cos(elev)) * k };
    };
    world.screenToGround = (px, py) => {
      const k = Math.max(1, world.pxPerUnit);
      const elev = Math.max(0.2, world.view.elev * Math.PI / 180);
      return { x: world.view.tx + (px - world.W / 2) / k, z: world.view.tz + (py - world.H / 2) / (k * Math.sin(elev)) };
    };
    world.screenToPlaneZ = (px, py, z) => { const g = world.screenToGround(px, py); return { x: g.x, y: 0, z }; };
    world.pointAlongRay = (px, py) => world.screenToGround(px, py);
    world.addBird = (id, stage) => { const b = { id, stage, holder: stubGroup(), model: { group: stubGroup(), update() {}, land() {}, setHat(k, s) { b._hat = k ? { kind: k, spec: s } : null; }, beakTip() { return { x: b.holder.position.x, y: 1, z: b.holder.position.z }; }, state: {}, source: '2d' }, meshes: [] }; world.birds.set(id, b); return b; };
    world.setStage = (b, stage) => { b.stage = stage; };
    world.removeBird = (id) => { world.birds.delete(id); };
    world.heightOf = (b) => b.stage === 'egg' ? 1.3 : ({ chick: 1.7, young: 2.2, hen: 2.85, rooster: 3.3 }[b.stage] || 2);
    world.addPig = (id, stage) => { const p = { id, stage, holder: stubGroup(), model: { group: stubGroup(), update() {} }, meshes: [] }; world.pigs.set(id, p); return p; };
    world.setPigStage = (p, stage) => { p.stage = stage; };
    world.removePig = (id) => { world.pigs.delete(id); };
    world.setProps = (layout) => setProps2D(world, layout, stubGroup);
    world.setSupplies = () => {};
    world.setLamp = (p) => { if (world.props.lamp) world.props.lamp.userData.glow = { visible: p > 0.02 }; };
    world.setCoopSkin = () => {};
    world.setDecos = () => {};
    world.setTrough = () => {};
    world.setWallow = () => {};
    world.setMound = () => {};
    world.zone = 'coop';
    world.setZone = (z) => { world.zone = (z === 'pig' || z === 'garden') ? z : 'coop'; return world.zone; };
    world.gardenStage = 0; world.gardenCompost = 0;
    world.setGarden = (stage, compost) => {
      world.gardenStage = stage || 0; world.gardenCompost = compost || 0;
      if (world.props.garden) {
        world.props.garden.userData = world.props.garden.userData || {};
        world.props.garden.userData.stage = world.gardenStage;
      }
    };
    world.makeWorm = () => ({ group: stubGroup(), update() {} });
    world.setWormCount = () => {};
    world.addShells = () => stubGroup();
    world.puff = () => {};
    world.sparkle = () => {};
    world.makePoop = () => stubGroup();
    world.addPickable = () => {};
    world.removePickable = () => {};
    world.pick = (px, py) => pick2D(world, px, py);
    world.capture = (cx, cy, w, h) => Promise.resolve(overlay.capture(cx, cy, w, h));

    world.render = () => overlay.render();
    world.setLowPower = () => {};
    world.setRenderMode = () => '2d';
    world.modelStats = () => ({ models: { ready: true, loaded: [], failed: [] }, birds: [], render: { calls: 0, triangles: 0 }, mode: '2d', lights: 0, shadowEnabled: false, pixelRatio: 1 });
    global.__tpWorld = world;
    return world;
  }

  global.TP_WORLD2D = { create, createOverlay };
})(typeof window !== 'undefined' ? window : globalThis);
