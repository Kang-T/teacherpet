// 티처펫 v2.5 — 0 KB 절차적 손그림 텍스처 (CanvasTexture, 최대 512x512).
// 외부 이미지·CDN 없이 브라우저 캔버스에 한 번만 그려 공유한다 (userData.shared = true).
(function (global) {
  const cache = new Map();

  function rng(seed) {
    let s = seed | 0;
    return () => {
      s = (s * 1664525 + 1013904223) | 0;
      return ((s >>> 0) % 10000) / 10000;
    };
  }

  function makeTex(...a) {
    const [THREE, key, size, drawFn, repeatX, repeatY, clampEdge] = a;
    if (cache.has(key)) return cache.get(key);
    const c = document.createElement('canvas');
    c.width = size; c.height = size;
    const ctx = c.getContext('2d');
    drawFn(ctx, size, size);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = clampEdge ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    tex.wrapT = clampEdge ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    if (repeatX || repeatY) tex.repeat.set(repeatX || 1, repeatY || 1);
    tex.userData.shared = true;
    cache.set(key, tex);
    return tex;
  }

  function grass(THREE, repeat) {
    const k = `grass_${repeat || 1}`;
    return makeTex(THREE, k, 256, (ctx, w, h) => {
      const r = rng(104729);
      ctx.fillStyle = '#F7FBF1';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 65; i++) {
        ctx.fillStyle = r() > 0.45 ? 'rgba(218, 238, 194, 0.46)' : 'rgba(255, 255, 238, 0.44)';
        ctx.beginPath();
        ctx.ellipse(r() * w, r() * h, 14 + r() * 26, 10 + r() * 18, r() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 95; i++) {
        const x = r() * w, y = r() * h;
        ctx.strokeStyle = r() > 0.5 ? 'rgba(130, 178, 102, 0.30)' : 'rgba(205, 232, 165, 0.34)';
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + (r() - 0.5) * 8, y - 7, x + (r() - 0.5) * 10, y - 12);
        ctx.stroke();
      }
    }, repeat || 1, repeat || 1, false);
  }

  // 부드러운 원형 그림자 데칼 (실시간 그림자 OFF 상태에서 접지감 확보)
  function shadowSoft(THREE) {
    return makeTex(THREE, 'shadowSoft', 256, (ctx, w, h) => {
      const g = ctx.createRadialGradient(w / 2, h / 2, w * 0.06, w / 2, h / 2, w * 0.48);
      g.addColorStop(0, 'rgba(34, 48, 22, 0.85)');
      g.addColorStop(0.52, 'rgba(42, 58, 28, 0.46)');
      g.addColorStop(0.82, 'rgba(48, 66, 30, 0.14)');
      g.addColorStop(1, 'rgba(48, 66, 30, 0.0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }, 1, 1, true);
  }

  // 건물용 부드러운 둥근 사각 그림자 데칼
  function shadowRect(THREE) {
    return makeTex(THREE, 'shadowRect', 256, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      const layers = [
        [24, 'rgba(38, 52, 24, 0.14)'],
        [38, 'rgba(38, 52, 24, 0.24)'],
        [54, 'rgba(34, 46, 22, 0.42)'],
        [68, 'rgba(30, 42, 18, 0.62)'],
      ];
      for (const [pad, col] of layers) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.roundRect(pad, pad, w - pad * 2, h - pad * 2, Math.max(18, 58 - pad * 0.5));
        ctx.fill();
      }
    }, 1, 1, true);
  }

  function paintDirtStroke(...a) {
    const [ctx, drawPath, width, colorA, colorB] = a;
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const [col, w, a] of [[colorB, width + 32, 0.26], [colorB, width + 14, 0.48], [colorA, width, 0.90]]) {
      ctx.strokeStyle = col; ctx.lineWidth = w; ctx.globalAlpha = a; drawPath(); ctx.stroke();
    }
    ctx.restore();
  }
  function paintDirtPatch(ctx, spec) {
    const { cx, cy, rx, ry, rot } = spec;
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot || 0);
    const gr = ctx.createRadialGradient(0, 0, Math.min(rx, ry) * 0.2, 0, 0, Math.max(rx, ry));
    gr.addColorStop(0, 'rgba(222, 194, 152, 0.92)'); gr.addColorStop(0.68, 'rgba(216, 186, 144, 0.72)'); gr.addColorStop(1, 'rgba(216, 186, 144, 0)');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }
  function paintZonePaths(...a) {
    const [ctx, zName, w, h, r] = a;
    if (zName === 'coop') {
      paintDirtStroke(ctx, () => { ctx.beginPath(); ctx.moveTo(w * 0.50, h * 1.0); ctx.bezierCurveTo(w * 0.50, h * 0.78, w * 0.44, h * 0.66, w * 0.30, h * 0.56); ctx.bezierCurveTo(w * 0.20, h * 0.49, w * 0.16, h * 0.36, w * 0.16, h * 0.24); }, 66, '#E5C694', '#CAA370');
      paintDirtStroke(ctx, () => { ctx.beginPath(); ctx.moveTo(w * 0.38, h * 0.62); ctx.quadraticCurveTo(w * 0.60, h * 0.60, w * 0.80, h * 0.44); }, 42, '#E5C694', '#CAA370');
      paintDirtPatch(ctx, { cx: w * 0.18, cy: h * 0.24, rx: 96, ry: 62, rot: -0.18 });
      paintDirtPatch(ctx, { cx: w * 0.34, cy: h * 0.56, rx: 76, ry: 52, rot: 0.12 });
    } else if (zName === 'pig') {
      paintDirtStroke(ctx, () => { ctx.beginPath(); ctx.moveTo(w * 0.50, h * 1.0); ctx.quadraticCurveTo(w * 0.50, h * 0.76, w * 0.48, h * 0.54); }, 80, '#DFBF8C', '#C49B66');
      paintDirtPatch(ctx, { cx: w * 0.48, cy: h * 0.50, rx: 175, ry: 118, rot: 0 });
      paintDirtPatch(ctx, { cx: w * 0.68, cy: h * 0.64, rx: 95, ry: 68, rot: -0.2 });
    } else {
      paintDirtStroke(ctx, () => { ctx.beginPath(); ctx.moveTo(w * 0.50, h * 1.0); ctx.quadraticCurveTo(w * 0.48, h * 0.82, w * 0.50, h * 0.68); }, 58, '#E4C28E', '#C69D68');
      paintDirtPatch(ctx, { cx: w * 0.50, cy: h * 0.52, rx: 162, ry: 108, rot: 0 });
      for (const [sx, sy, sr] of [[0.50, 0.88, 8], [0.47, 0.79, 7], [0.53, 0.73, 7.5]]) {
        ctx.fillStyle = 'rgba(196, 182, 158, 0.52)';
        ctx.beginPath(); ctx.ellipse(w * sx, h * sy, sr * 1.05, sr * 0.65, (r() - 0.5) * 0.3, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
  function paintYardDetails(ctx, w, h, r) {
    for (let i = 0; i < 120; i++) {
      ctx.fillStyle = r() > 0.5 ? 'rgba(168, 140, 102, 0.24)' : 'rgba(255, 248, 228, 0.30)';
      ctx.beginPath(); ctx.arc(r() * w, r() * h, 1.4 + r() * 2.4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.lineWidth = 1.8;
    for (let i = 0; i < 150; i++) {
      const x = r() * w, y = r() * h;
      ctx.strokeStyle = r() > 0.45 ? 'rgba(82, 144, 56, 0.36)' : 'rgba(138, 198, 92, 0.32)';
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (r() - 0.5) * 7, y - 8 - r() * 6); ctx.stroke();
    }
    for (let i = 0; i < 34; i++) {
      const x = r() * w, y = r() * h;
      if (Math.hypot((x - w * 0.5) / (w * 0.5), (y - h * 0.5) / (h * 0.5)) < 0.55) continue;
      ctx.fillStyle = r() > 0.35 ? 'rgba(255, 253, 240, 0.78)' : 'rgba(255, 224, 118, 0.72)';
      ctx.beginPath(); ctx.arc(x, y, 2.2 + r() * 1.8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(242, 180, 56, 0.85)'; ctx.beginPath(); ctx.arc(x, y, 1.0, 0, Math.PI * 2); ctx.fill();
    }
  }
  function paintYardBase(...a) {
    const [ctx, zName, w, h, r] = a;
    ctx.fillStyle = zName === 'pig' ? '#8ECA68' : zName === 'garden' ? '#84C960' : '#88CC64';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(66, 114, 48, 0.22)'; ctx.lineWidth = 18; ctx.strokeRect(18, 18, w - 36, h - 36);
    for (let i = 0; i < 110; i++) {
      const cx = r() * w, cy = r() * h, rad = 26 + r() * 58;
      const gr = ctx.createRadialGradient(cx, cy, 4, cx, cy, rad);
      gr.addColorStop(0, r() > 0.46 ? 'rgba(180, 226, 128, 0.44)' : 'rgba(112, 178, 86, 0.30)');
      gr.addColorStop(1, 'rgba(144, 209, 107, 0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.fill();
    }
  }
  function yardGround(THREE, zone) {
    const zName = (zone === 'pig' || zone === 'garden') ? zone : 'coop';
    return makeTex(THREE, `yard_${zName}`, 512, (ctx, w, h) => {
      const r = rng(zName === 'coop' ? 1111 : zName === 'pig' ? 2222 : 3333);
      paintYardBase(ctx, zName, w, h, r);
      ctx.save();
      ctx.scale(1, 0.855);
      paintZonePaths(ctx, zName, w, h, r);
      ctx.restore();
      // 앞 울타리 입구에서 전경 들판으로 자연스럽게 이어지는 페더링 흙길 꼬리
      const fg = ctx.createLinearGradient(0, h * 0.82, 0, h * 0.99);
      fg.addColorStop(0, zName === 'pig' ? 'rgba(223, 191, 140, 0.90)' : 'rgba(229, 198, 148, 0.90)');
      fg.addColorStop(0.55, zName === 'pig' ? 'rgba(210, 178, 128, 0.50)' : 'rgba(218, 188, 138, 0.50)');
      fg.addColorStop(1, 'rgba(218, 188, 138, 0)');
      ctx.fillStyle = fg;
      ctx.beginPath(); ctx.ellipse(w * 0.50, h * 0.89, w * 0.088, h * 0.105, 0, 0, Math.PI * 2); ctx.fill();
      paintYardDetails(ctx, w, h, r);
      // 하단·외곽을 부드럽게 알파 페더링해 원경 풀밭과 직선 경계 없이 융합
      ctx.save();
      ctx.globalCompositeOperation = 'destination-in';
      const mg = ctx.createLinearGradient(0, 0, 0, h);
      mg.addColorStop(0, 'rgba(0,0,0,0.92)'); mg.addColorStop(0.84, 'rgba(0,0,0,1)'); mg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = mg; ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }, 1, 1, true);
  }

  function mudSheen(THREE) {
    return makeTex(THREE, 'mudSheen', 256, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      const cx = w * 0.5, cy = h * 0.5;
      // 부드러운 촉촉한 진흙 광택 중심 + 수채화 물결 반사
      const bg = ctx.createRadialGradient(cx, cy, w * 0.05, cx, cy, w * 0.46);
      bg.addColorStop(0, 'rgba(72, 46, 28, 0.52)');
      bg.addColorStop(0.65, 'rgba(92, 62, 38, 0.30)');
      bg.addColorStop(1, 'rgba(92, 62, 38, 0)');
      ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
      const gl = ctx.createRadialGradient(cx - w * 0.12, cy - h * 0.10, 4, cx - w * 0.10, cy - h * 0.08, w * 0.28);
      gl.addColorStop(0, 'rgba(225, 242, 255, 0.62)');
      gl.addColorStop(0.45, 'rgba(195, 224, 244, 0.24)');
      gl.addColorStop(1, 'rgba(195, 224, 244, 0)');
      ctx.fillStyle = gl; ctx.beginPath(); ctx.ellipse(cx - w * 0.08, cy - h * 0.06, w * 0.28, h * 0.16, -0.18, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(214, 236, 250, 0.28)'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.ellipse(cx + w * 0.04, cy + h * 0.04, w * 0.26, h * 0.15, 0.12, 0.2, 2.5); ctx.stroke();
    }, 1, 1, true);
  }

  function wood(THREE) {
    return makeTex(THREE, 'wood', 256, (ctx, w, h) => {
      const r = rng(4242);
      ctx.fillStyle = '#FBF4EA';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 48; i++) {
        const y = r() * h;
        ctx.strokeStyle = r() > 0.5 ? 'rgba(182, 144, 102, 0.16)' : 'rgba(255, 248, 236, 0.22)';
        ctx.lineWidth = 1.5 + r() * 2.6;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(w * 0.33, y + (r() - 0.5) * 5, w * 0.66, y + (r() - 0.5) * 5, w, y);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(130, 96, 62, 0.14)';
      ctx.lineWidth = 1.5;
      for (let p = 1; p < 4; p++) {
        const py = (h / 4) * p;
        ctx.beginPath(); ctx.moveTo(0, py); ctx.lineTo(w, py); ctx.stroke();
      }
    }, 1, 1, false);
  }

  function roofTiles(THREE) {
    return makeTex(THREE, 'roofTiles', 256, (ctx, w, h) => {
      ctx.fillStyle = '#FBF5F0';
      ctx.fillRect(0, 0, w, h);
      const rows = 6, cols = 6;
      const rw = w / cols, rh = h / rows;
      for (let ry = 0; ry < rows; ry++) {
        const ox = (ry % 2) * (rw * 0.5);
        for (let cx = -1; cx <= cols; cx++) {
          const x = cx * rw + ox, y = ry * rh;
          ctx.fillStyle = (ry + cx) % 2 === 0 ? 'rgba(255, 250, 244, 0.35)' : 'rgba(218, 198, 186, 0.24)';
          ctx.beginPath(); ctx.arc(x + rw / 2, y + rh * 0.55, rw * 0.5, 0, Math.PI); ctx.fill();
          ctx.strokeStyle = 'rgba(128, 86, 70, 0.18)';
          ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.arc(x + rw / 2, y + rh * 0.55, rw * 0.5, 0.12, Math.PI - 0.12); ctx.stroke();
        }
      }
    }, 2, 2, false);
  }

  function straw(THREE) {
    return makeTex(THREE, 'straw', 256, (ctx, w, h) => {
      const r = rng(99173);
      ctx.fillStyle = '#FCF3DC';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 140; i++) {
        const x = r() * w, y = r() * h;
        const ang = r() * Math.PI * 2;
        const len = 14 + r() * 24;
        ctx.strokeStyle = r() > 0.45 ? 'rgba(208, 166, 82, 0.34)' : 'rgba(255, 242, 194, 0.46)';
        ctx.lineWidth = 1.8 + r() * 1.4;
        ctx.beginPath();
        ctx.moveTo(x - Math.cos(ang) * len * 0.5, y - Math.sin(ang) * len * 0.5);
        ctx.lineTo(x + Math.cos(ang) * len * 0.5, y + Math.sin(ang) * len * 0.5);
        ctx.stroke();
      }
    }, 2, 2, false);
  }

  function dirt(THREE) {
    return makeTex(THREE, 'dirt', 256, (ctx, w, h) => {
      const r = rng(31337);
      ctx.fillStyle = '#F7EFE2';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 90; i++) {
        ctx.fillStyle = r() > 0.5 ? 'rgba(210, 182, 145, 0.30)' : 'rgba(255, 248, 232, 0.32)';
        ctx.beginPath(); ctx.arc(r() * w, r() * h, 6 + r() * 18, 0, Math.PI * 2); ctx.fill();
      }
    }, 2, 2, false);
  }

  global.TP_TEX = { grass, shadowSoft, shadowRect, yardGround, wood, roofTiles, straw, dirt , mudSheen };
})(typeof window !== 'undefined' ? window : globalThis);
