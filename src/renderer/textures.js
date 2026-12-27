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

  function makeTex(THREE, key, size, drawFn, repeatX, repeatY, clampEdge) {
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

  // 구역별 512x512 손그림 수채 마당 지면 (자연스럽게 번진 흙길·자갈·잔디)
  function yardGround(THREE, zone) {
    const zName = (zone === 'pig' || zone === 'garden') ? zone : 'coop';
    return makeTex(THREE, `yard_${zName}`, 512, (ctx, w, h) => {
      const r = rng(zName === 'coop' ? 1111 : zName === 'pig' ? 2222 : 3333);
      // 진짜 수채 잔디 베이스 (흰색 머티리얼과 곱해 흙길의 따뜻한 황토색 보존!)
      ctx.fillStyle = zName === 'pig' ? '#95CF70' : zName === 'garden' ? '#8BD068' : '#90D16B';
      ctx.fillRect(0, 0, w, h);

      // 수채 명암 얼룩 (햇살 밝은 연두 + 부드러운 녹색 그늘)
      for (let i = 0; i < 110; i++) {
        const cx = r() * w, cy = r() * h;
        const rad = 26 + r() * 58;
        const gr = ctx.createRadialGradient(cx, cy, 4, cx, cy, rad);
        const warm = r() > 0.46;
        gr.addColorStop(0, warm ? 'rgba(180, 226, 128, 0.44)' : 'rgba(112, 178, 86, 0.30)');
        gr.addColorStop(1, 'rgba(144, 209, 107, 0)');
        ctx.fillStyle = gr;
        ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.fill();
      }

      // 흙길 그리기 헬퍼 (페더 경계 + 흙색 얼룩 + 작은 자갈)
      function paintDirtStroke(drawPath, width, colorA, colorB) {
        ctx.save();
        ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.strokeStyle = colorB; ctx.lineWidth = width + 32;
        ctx.globalAlpha = 0.26; drawPath(); ctx.stroke();
        ctx.strokeStyle = colorB; ctx.lineWidth = width + 14;
        ctx.globalAlpha = 0.48; drawPath(); ctx.stroke();
        ctx.strokeStyle = colorA; ctx.lineWidth = width;
        ctx.globalAlpha = 0.90; drawPath(); ctx.stroke();
        ctx.restore();
      }
      function paintDirtPatch(cx, cy, rx, ry, rot) {
        ctx.save();
        ctx.translate(cx, cy); ctx.rotate(rot || 0);
        const gr = ctx.createRadialGradient(0, 0, Math.min(rx, ry) * 0.2, 0, 0, Math.max(rx, ry));
        gr.addColorStop(0, 'rgba(222, 194, 152, 0.92)');
        gr.addColorStop(0.68, 'rgba(216, 186, 144, 0.72)');
        gr.addColorStop(1, 'rgba(216, 186, 144, 0)');
        ctx.fillStyle = gr;
        ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }

      if (zName === 'coop') {
        // 앞문 → 닭장·보온등·모이통·모래밭으로 자연스럽게 흐르는 곡선 흙길
        paintDirtStroke(() => {
          ctx.beginPath(); ctx.moveTo(w * 0.50, h * 1.0);
          ctx.bezierCurveTo(w * 0.50, h * 0.78, w * 0.44, h * 0.66, w * 0.30, h * 0.56);
          ctx.bezierCurveTo(w * 0.20, h * 0.49, w * 0.16, h * 0.36, w * 0.16, h * 0.24);
        }, 66, '#E5C694', '#CAA370');
        paintDirtStroke(() => {
          ctx.beginPath(); ctx.moveTo(w * 0.38, h * 0.62);
          ctx.quadraticCurveTo(w * 0.60, h * 0.60, w * 0.80, h * 0.44);
        }, 42, '#E5C694', '#CAA370');
        paintDirtPatch(w * 0.18, h * 0.24, 96, 62, -0.18);
        paintDirtPatch(w * 0.34, h * 0.56, 76, 52, 0.12);
      } else if (zName === 'pig') {
        // 돼지 우리 전용 — 앞문에서 우리 중앙·여물통·진흙탕으로 넓게 열린 흙마당
        paintDirtStroke(() => {
          ctx.beginPath(); ctx.moveTo(w * 0.50, h * 1.0);
          ctx.quadraticCurveTo(w * 0.50, h * 0.76, w * 0.48, h * 0.54);
        }, 80, '#DFBF8C', '#C49B66');
        paintDirtPatch(w * 0.48, h * 0.50, 175, 118, 0);
        paintDirtPatch(w * 0.68, h * 0.64, 95, 68, -0.2);
      } else {
        // 퇴비 텃밭 전용 — 정원 중앙 상자 주변을 빙 둘러싼 아기자기한 오솔길
        paintDirtStroke(() => {
          ctx.beginPath(); ctx.moveTo(w * 0.50, h * 1.0);
          ctx.quadraticCurveTo(w * 0.48, h * 0.82, w * 0.50, h * 0.68);
        }, 64, '#E5C694', '#CAA370');
        paintDirtPatch(w * 0.50, h * 0.52, 185, 128, 0);
        // 작은 천연 디딤돌(둥글고 부드러운 톤)
        ctx.fillStyle = 'rgba(202, 196, 182, 0.72)';
        for (const [sx, sy, sr] of [[0.50, 0.90, 18], [0.47, 0.80, 16], [0.52, 0.72, 17], [0.38, 0.70, 14], [0.62, 0.70, 15]]) {
          ctx.beginPath(); ctx.ellipse(w * sx, h * sy, sr * 1.2, sr * 0.78, (r() - 0.5) * 0.4, 0, Math.PI * 2); ctx.fill();
        }
      }

      // 미세한 흙 자갈 & 잔디 붓터치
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
      // 가장자리 작은 클로버·데이지 물감 점 (드로우콜 0!)
      for (let i = 0; i < 34; i++) {
        const x = r() * w, y = r() * h;
        const edgeDist = Math.hypot((x - w * 0.5) / (w * 0.5), (y - h * 0.5) / (h * 0.5));
        if (edgeDist < 0.55) continue;
        ctx.fillStyle = r() > 0.35 ? 'rgba(255, 253, 240, 0.78)' : 'rgba(255, 224, 118, 0.72)';
        ctx.beginPath(); ctx.arc(x, y, 2.2 + r() * 1.8, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(242, 180, 56, 0.85)';
        ctx.beginPath(); ctx.arc(x, y, 1.0, 0, Math.PI * 2); ctx.fill();
      }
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

  global.TP_TEX = { grass, shadowSoft, shadowRect, yardGround, wood, roofTiles, straw, dirt };
})(typeof window !== 'undefined' ? window : globalThis);
