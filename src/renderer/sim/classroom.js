// 티처펫 v2 — 수업 시간 집중 보호(무서버·개인정보 0 수집).
// URL 파라미터(?class=elem 또는 ?class=0900-0940,0950-1030...)와 ?observe=1 을 해석한다.
// 외부 통신 없이 브라우저 시계와 로컬 PIN 해시만 사용한다.
(function (g) {
  const TP = (g.TP = g.TP || {});

  // 대한민국 초등학교 기본 시간표 (1~6교시 40분 수업·10분 휴식, 점심 12:10~13:00 개방)
  const PRESET_ELEM = [
    [9 * 60, 9 * 60 + 40],
    [9 * 60 + 50, 10 * 60 + 30],
    [10 * 60 + 40, 11 * 60 + 20],
    [11 * 60 + 30, 12 * 60 + 10],
    [13 * 60, 13 * 60 + 40],
    [13 * 60 + 50, 14 * 60 + 30],
  ];

  let testTimeMin = null; // 테스트 훅 전용 (예: '09:15')

  function parseHHMM(s) {
    const m = /^(\d{2}):?(\d{2})$/.exec(String(s || '').trim());
    if (!m) return null;
    const h = +m[1], mm = +m[2];
    if (h < 0 || h > 23 || mm < 0 || mm > 59) return null;
    return h * 60 + mm;
  }

  function fmtMin(total) {
    const t = ((Math.round(total) % 1440) + 1440) % 1440;
    const h = String(Math.floor(t / 60)).padStart(2, '0');
    const m = String(t % 60).padStart(2, '0');
    return `${h}:${m}`;
  }

  function parseSchedule(raw) {
    if (!raw || typeof raw !== 'string') return null;
    const v = raw.trim().toLowerCase();
    if (!v || v === '0' || v === 'off') return [];
    if (v === 'elem' || v === '1' || v === 'on') return PRESET_ELEM.map((r) => [r[0], r[1]]);
    const out = [];
    for (const part of v.split(',')) {
      const pair = part.trim().split('-');
      if (pair.length !== 2) continue;
      const a = parseHHMM(pair[0]), b = parseHHMM(pair[1]);
      if (a !== null && b !== null && b > a) out.push([a, b]);
    }
    return out.length ? out : null;
  }

  function parseClassParam(search) {
    try {
      const qs = new URLSearchParams(search || '');
      const raw = qs.get('class');
      const observe = qs.get('observe') === '1';
      return {
        hasClass: raw !== null,
        raw: raw || '',
        schedule: raw !== null ? parseSchedule(raw) : null,
        observe,
      };
    } catch (e) {
      return { hasClass: false, raw: '', schedule: null, observe: false };
    }
  }

  function setTestTime(hhmm) {
    if (hhmm === null || hhmm === undefined || hhmm === '') { testTimeMin = null; return null; }
    const p = parseHHMM(hhmm);
    testTimeMin = p;
    return testTimeMin;
  }

  function getNowMin(nowDate) {
    if (testTimeMin !== null) return testTimeMin;
    const d = nowDate instanceof Date ? nowDate : new Date();
    return d.getHours() * 60 + d.getMinutes();
  }

  // 수업 잠금 상태 계산. 반환: { enabled, locked, observed, period, nextBreak, nowMin }
  function status(nowDate, cfg) {
    const c = cfg || {};
    const enabled = !!c.enabled;
    const observed = !!c.observeOverride;
    const nowMin = getNowMin(nowDate);
    if (!enabled) return { enabled: false, locked: false, observed, period: 0, nextBreak: null, nowMin };
    const list = Array.isArray(c.schedule) && c.schedule.length ? c.schedule : PRESET_ELEM;
    for (let i = 0; i < list.length; i++) {
      const [s, e] = list[i];
      if (nowMin >= s && nowMin < e) {
        return {
          enabled: true,
          locked: !observed,
          observed,
          period: i + 1,
          nextBreak: fmtMin(e),
          nowMin,
        };
      }
    }
    return { enabled: true, locked: false, observed, period: 0, nextBreak: null, nowMin };
  }

  // 경량 로컬 해시 (외부 라이브러리·통신 없음, 기기 내 교사 관찰 열기용 4자리 PIN)
  function hashPin(pin) {
    const clean = String(pin || '').trim();
    if (!/^\d{4}$/.test(clean)) return '';
    let h = 2166136261 >>> 0;
    const salted = 'tp-v2-pin:' + clean;
    for (let i = 0; i < salted.length; i++) {
      h ^= salted.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h.toString(16).padStart(8, '0');
  }

  function verifyPin(pin, storedHash) {
    if (!storedHash) return false;
    return hashPin(pin) === storedHash;
  }

  function buildShareUrl(baseHref, opts) {
    const o = opts || {};
    try {
      const u = new URL(baseHref || 'https://teacherpet.kangt.kr/');
      u.search = '';
      u.hash = '';
      if (o.fast) u.searchParams.set('fast', '1');
      if (o.pig) u.searchParams.set('pig', '1');
      if (o.classMode) u.searchParams.set('class', o.classMode);
      if (o.low) u.searchParams.set('low', '1');
      if (o.observe) u.searchParams.set('observe', '1');
      return u.toString();
    } catch (e) {
      return baseHref || 'https://teacherpet.kangt.kr/';
    }
  }

  TP.classroom = {
    PRESET_ELEM,
    parseSchedule,
    parseClassParam,
    setTestTime,
    status,
    hashPin,
    verifyPin,
    buildShareUrl,
    fmtMin,
  };
})(typeof window !== 'undefined' ? window : globalThis);
