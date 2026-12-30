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

  function grass(THREE, repeatX, repeatY) {
    const rx = repeatX || 1, ry = repeatY || rx;
    const k = `grass_${rx}_${ry}`;
    return makeTex(THREE, k, 256, (ctx, w, h) => {
      const r = rng(104729);
      ctx.fillStyle = '#F7FBF1';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 65; i++) {
        ctx.fillStyle = r() > 0.45 ? 'rgba(220, 238, 198, 0.17)' : 'rgba(252, 252, 236, 0.15)';
        ctx.beginPath();
        ctx.ellipse(r() * w, r() * h, 14 + r() * 26, 10 + r() * 18, r() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 95; i++) {
        const x = r() * w, y = r() * h;
        ctx.strokeStyle = r() > 0.5 ? 'rgba(130, 178, 102, 0.16)' : 'rgba(205, 232, 165, 0.18)';
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + (r() - 0.5) * 8, y - 7, x + (r() - 0.5) * 10, y - 12);
        ctx.stroke();
      }
    }, rx, ry, false);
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
    const fy = (t) => h * (t * 0.855);
    if (zName === 'coop') {
      paintDirtStroke(ctx, () => { ctx.beginPath(); ctx.moveTo(w * 0.50, h * 1.02); ctx.bezierCurveTo(w * 0.50, h * 0.82, w * 0.47, fy(0.72), w * 0.30, fy(0.56)); ctx.bezierCurveTo(w * 0.20, fy(0.49), w * 0.16, fy(0.36), w * 0.16, fy(0.24)); }, 64, '#E5C694', '#CAA370');
      paintDirtStroke(ctx, () => { ctx.beginPath(); ctx.moveTo(w * 0.38, fy(0.62)); ctx.quadraticCurveTo(w * 0.60, fy(0.60), w * 0.80, fy(0.44)); }, 40, '#E5C694', '#CAA370');
      paintDirtPatch(ctx, { cx: w * 0.18, cy: fy(0.24), rx: 96, ry: 53, rot: -0.18 });
      paintDirtPatch(ctx, { cx: w * 0.34, cy: fy(0.56), rx: 76, ry: 45, rot: 0.12 });
    } else if (zName === 'pig') {
      paintDirtStroke(ctx, () => { ctx.beginPath(); ctx.moveTo(w * 0.50, h * 1.02); ctx.bezierCurveTo(w * 0.50, h * 0.86, w * 0.50, fy(0.74), w * 0.48, fy(0.54)); }, 76, '#DFBF8C', '#C49B66');
      paintDirtPatch(ctx, { cx: w * 0.48, cy: fy(0.50), rx: 175, ry: 101, rot: 0 });
      paintDirtPatch(ctx, { cx: w * 0.68, cy: fy(0.64), rx: 95, ry: 58, rot: -0.2 });
    } else {
      paintDirtStroke(ctx, () => { ctx.beginPath(); ctx.moveTo(w * 0.50, h * 1.02); ctx.bezierCurveTo(w * 0.50, h * 0.88, w * 0.48, fy(0.80), w * 0.50, fy(0.68)); }, 56, '#E4C28E', '#C69D68');
      paintDirtPatch(ctx, { cx: w * 0.50, cy: fy(0.52), rx: 144, ry: 82, rot: -0.05 });
      paintDirtPatch(ctx, { cx: w * 0.35, cy: fy(0.49), rx: 92, ry: 58, rot: 0.16 });
      paintDirtPatch(ctx, { cx: w * 0.66, cy: fy(0.50), rx: 94, ry: 60, rot: -0.18 });
      paintDirtPatch(ctx, { cx: w * 0.50, cy: fy(0.61), rx: 88, ry: 48, rot: 0.08 });
      for (let k = 0; k < 28; k++) {
        const a = (k / 28) * Math.PI * 2 + (r() - 0.5) * 0.25;
        const px = w * 0.50 + Math.cos(a) * w * (0.28 + r() * 0.07);
        const py = fy(0.52) + Math.sin(a) * h * (0.14 + r() * 0.05);
        ctx.fillStyle = r() > 0.5 ? 'rgba(220, 190, 142, 0.32)' : 'rgba(136, 198, 94, 0.26)';
        ctx.beginPath(); ctx.ellipse(px, py, 6 + r() * 12, 4 + r() * 8, r() * Math.PI, 0, Math.PI * 2); ctx.fill();
      }
      for (const [sx, sy, sr] of [[0.50, 0.88, 8], [0.47, 0.79, 7], [0.53, 0.73, 7.5]]) {
        ctx.fillStyle = 'rgba(196, 182, 158, 0.48)';
        ctx.beginPath(); ctx.ellipse(w * sx, fy(sy), sr * 1.05, sr * 0.58, (r() - 0.5) * 0.3, 0, Math.PI * 2); ctx.fill();
      }
    }
    // 문 밖 전경 끝단을 자연스러운 흙 알갱이·수채 점묘로 서서히 풀어 줌 (단차·타원 경계 0)
    for (let i = 0; i < 42; i++) {
      const t = r();
      const px = w * 0.50 + (r() - 0.5) * w * (0.14 + t * 0.10);
      const py = h * (0.84 + t * 0.15);
      const rad = 4 + r() * 11;
      ctx.fillStyle = r() > 0.45 ? `rgba(218, 186, 138, ${(0.28 * (1 - t)).toFixed(2)})` : `rgba(146, 202, 102, ${(0.24 * t).toFixed(2)})`;
      ctx.beginPath(); ctx.ellipse(px, py, rad * 1.3, rad * 0.85, r() * Math.PI, 0, Math.PI * 2); ctx.fill();
    }
  }
  function paintYardDetails(...a) {
    const [ctx, w, h, r, zName] = a;
    for (let i = 0; i < 120; i++) {
      ctx.fillStyle = r() > 0.5 ? 'rgba(168, 140, 102, 0.24)' : 'rgba(255, 248, 228, 0.30)';
      ctx.beginPath(); ctx.arc(r() * w, r() * h, 1.4 + r() * 2.4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.lineWidth = 1.8;
    for (let i = 0; i < 150; i++) {
      const x = r() * w, y = r() * h;
      if (zName === 'garden' && Math.hypot((x - w * 0.50) / (w * 0.35), (y - h * 0.445) / (h * 0.25)) < 1.0) continue;
      if (Math.abs(x - w * 0.50) < w * 0.11 && y > h * 0.58) continue;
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
      paintZonePaths(ctx, zName, w, h, r);
      paintYardDetails(ctx, w, h, r, zName);
      // 하단·외곽을 부드럽게 알파 페더링해 원경 풀밭과 직선 경계 없이 융합
      ctx.save();
      ctx.globalCompositeOperation = 'destination-in';
      const mg = ctx.createLinearGradient(0, 0, 0, h);
      mg.addColorStop(0, 'rgba(0,0,0,0.92)'); mg.addColorStop(0.80, 'rgba(0,0,0,1)'); mg.addColorStop(0.94, 'rgba(0,0,0,0.42)'); mg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = mg; ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }, 1, 1, true);
  }

  function mudSheen(THREE) {
    return makeTex(THREE, 'mudSheen', 256, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      const r = rng(7721);
      const cx = w * 0.5, cy = h * 0.5;
      // 비정형 수채화 젖은 진흙 가장자리 (균일 RingGeometry 대체 → 드로우콜 -1)
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + (r() - 0.5) * 0.35;
        const ox = cx + Math.cos(a) * w * (0.12 + r() * 0.07);
        const oy = cy + Math.sin(a) * h * (0.11 + r() * 0.06);
        const rad = w * (0.24 + r() * 0.09);
        const eg = ctx.createRadialGradient(ox, oy, rad * 0.2, ox, oy, rad);
        eg.addColorStop(0, 'rgba(84, 56, 34, 0.34)');
        eg.addColorStop(0.7, 'rgba(98, 68, 42, 0.16)');
        eg.addColorStop(1, 'rgba(98, 68, 42, 0)');
        ctx.fillStyle = eg; ctx.beginPath(); ctx.arc(ox, oy, rad, 0, Math.PI * 2); ctx.fill();
      }
      // 웅덩이 안쪽 깊은 음영 테두리(침강감) + 수채화 파스텔 하늘 반사광
      const rim = ctx.createRadialGradient(cx, cy, w * 0.14, cx, cy, w * 0.44);
      rim.addColorStop(0, 'rgba(36, 20, 9, 0.22)');
      rim.addColorStop(0.68, 'rgba(30, 16, 7, 0.52)');
      rim.addColorStop(0.80, 'rgba(24, 12, 4, 0.86)');
      rim.addColorStop(0.92, 'rgba(68, 42, 22, 0.42)');
      rim.addColorStop(1, 'rgba(68, 42, 22, 0)');
      ctx.fillStyle = rim; ctx.fillRect(0, 0, w, h);
      const gl = ctx.createRadialGradient(cx - w * 0.09, cy - h * 0.08, 3, cx - w * 0.07, cy - h * 0.06, w * 0.27);
      gl.addColorStop(0, 'rgba(232, 246, 255, 0.80)');
      gl.addColorStop(0.38, 'rgba(196, 228, 250, 0.42)');
      gl.addColorStop(0.75, 'rgba(168, 206, 234, 0.14)');
      gl.addColorStop(1, 'rgba(168, 206, 234, 0)');
      ctx.fillStyle = gl; ctx.beginPath(); ctx.ellipse(cx - w * 0.06, cy - h * 0.05, w * 0.27, h * 0.16, -0.18, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(226, 244, 255, 0.48)'; ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.ellipse(cx + w * 0.04, cy + h * 0.04, w * 0.22, h * 0.13, 0.10, 0.3, 2.6); ctx.stroke();
      ctx.strokeStyle = 'rgba(226, 244, 255, 0.34)'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.ellipse(cx - w * 0.08, cy - h * 0.04, w * 0.14, h * 0.08, -0.15, 3.4, 5.5); ctx.stroke();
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
