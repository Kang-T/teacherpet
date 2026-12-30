#!/usr/bin/env node
// 독립 검수자 A용 100점 정량 채점 하네스 (scripts/audit-score.js)
// 사용: node scripts/audit-score.js --round 2
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

const ROOT = path.join(__dirname, '..');
const WEB = path.join(ROOT, 'web');
const SHOT_DIR = '/tmp/tp-audit-shots';
const REPORT_PATH = '/tmp/tp-audit-report.json';
const roundIdx = process.argv.indexOf('--round');
const ROUND = roundIdx >= 0 ? String(process.argv[roundIdx + 1] || '1') : '1';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon',
};

function r2(n) { return Math.round(n * 100) / 100; }
function lin(v, good, bad, maxPts) {
  if (v <= good) return maxPts;
  if (v >= bad) return 0;
  return r2(maxPts * (bad - v) / (bad - good));
}
function runCmd(cmd, args, timeout) {
  return spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8', timeout: timeout || 180000 });
}
function chromePath() {
  const list = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
  ].filter(Boolean);
  for (const p of list) if (fs.existsSync(p)) return p;
  return null;
}
function serve(dir) {
  return new Promise((res) => {
    const srv = http.createServer((req, rep) => {
      const u = decodeURIComponent((req.url || '/').split('?')[0]);
      let f = path.join(dir, u === '/' ? 'index.html' : u);
      if (!f.startsWith(dir)) { rep.writeHead(403).end(); return; }
      if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(dir, 'index.html');
      rep.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
      fs.createReadStream(f).pipe(rep);
    });
    srv.listen(0, '127.0.0.1', () => res({ srv, port: srv.address().port }));
  });
}
function dirBytes(dir) {
  let bytes = 0; let files = 0; let glbs = 0; const bad = [];
  const walk = (d) => {
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, ent.name);
      if (ent.name === '__pycache__' || ent.name.startsWith('.env')) bad.push(path.relative(ROOT, p));
      if (ent.isDirectory()) walk(p);
      else {
        files++;
        if (ent.name.endsWith('.glb')) glbs++;
        bytes += fs.statSync(p).size;
      }
    }
  };
  if (fs.existsSync(dir)) walk(dir);
  return { bytes, sizeMB: r2(bytes / (1024 * 1024)), files, glbs, bad };
}
function scanRendererSecurity() {
  const dir = path.join(ROOT, 'src', 'renderer');
  const banned = []; const innerHtmlAudit = []; const violenceHits = [];
  const banRe = /(?<![.\w$])(?:alert|confirm|prompt|eval)\s*\(|new\s+Function\s*\(/;
  const vioRe = /(폭력|살인|칼로|총으로|죽여|피가\s*나|무기|전투|때려죽|학대해)/;
  const walk = (d) => {
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, ent.name);
      if (ent.isDirectory()) { if (ent.name !== 'vendor' && ent.name !== 'models') walk(p); continue; }
      if (!/\.(js|html)$/.test(ent.name)) continue;
      const lines = fs.readFileSync(p, 'utf8').split('\n');
      const rel = path.relative(ROOT, p);
      lines.forEach((ln, i) => {
        const stripped = ln.replace(/\/\/.*$/, '');
        if (!/^\s*\*/.test(ln) && banRe.test(stripped)) banned.push(`${rel}:${i + 1}: ${ln.trim().slice(0, 80)}`);
        if (/\.innerHTML\s*=\s*/.test(stripped) && !/=\s*['"]{2}/.test(stripped)) {
          innerHtmlAudit.push(`${rel}:${i + 1}: ${ln.trim()}`);
        }
        if (vioRe.test(ln)) violenceHits.push(`${rel}:${i + 1}: ${ln.trim().slice(0, 80)}`);
      });
    }
  };
  walk(dir);
  return { banned, innerHtmlAudit, violenceHits };
}
function parseCsp(htmlPath) {
  const html = fs.readFileSync(htmlPath, 'utf8');
  const m = html.match(/Content-Security-Policy"\s+content="([^"]+)"/i);
  const csp = m ? m[1] : '';
  return {
    csp,
    connectNone: csp.includes("connect-src 'none'"),
    formNone: csp.includes("form-action 'none'"),
    frameNone: csp.includes("frame-src 'none'"),
    objectNone: csp.includes("object-src 'none'"),
  };
}
function connectCdp(url) {
  return new Promise((res, rej) => {
    const sock = new WebSocket(url);
    let id = 0; const waiting = new Map();
    const pageErrors = []; const consoleErrors = []; const extReqs = [];
    sock.addEventListener('message', (e) => {
      const m = JSON.parse(e.data);
      if (m.id && waiting.has(m.id)) {
        const w = waiting.get(m.id); waiting.delete(m.id);
        if (m.error) w.rej(new Error(JSON.stringify(m.error))); else w.res(m.result);
        return;
      }
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params && m.params.exceptionDetails;
        pageErrors.push(String((d && d.exception && d.exception.description) || (d && d.text) || 'err'));
      }
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
        consoleErrors.push((m.params.args || []).map((a) => a.description || a.value).join(' '));
      }
      if (m.method === 'Network.requestWillBeSent') {
        const u = m.params && m.params.request && m.params.request.url;
        if (u && !u.startsWith('http://127.0.0.1') && !u.startsWith('data:') && !u.startsWith('blob:') && u !== 'about:blank') {
          extReqs.push(u);
        }
      }
    });
    sock.addEventListener('error', rej);
    sock.addEventListener('open', () => res({
      pageErrors, consoleErrors, extReqs,
      send: (method, params, sessionId) => new Promise((r2, j2) => {
        const n = ++id; waiting.set(n, { res: r2, rej: j2 });
        sock.send(JSON.stringify({ id: n, method, params: params || {}, sessionId }));
      }),
      close: () => sock.close(),
    }));
  });
}
async function launchChrome(port) {
  const exe = chromePath();
  if (!exe) throw new Error('Chrome not found');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-audit-chrome-'));
  const args = [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check',
    '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding', '--window-size=1280,720',
    '--autoplay-policy=no-user-gesture-required', 'about:blank',
  ];
  const child = spawn(exe, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  const portFile = path.join(profile, 'DevToolsActivePort');
  let wsUrl = null;
  for (let i = 0; i < 400; i++) {
    await new Promise((r) => setTimeout(r, 50));
    if (fs.existsSync(portFile)) {
      const [p, sub] = fs.readFileSync(portFile, 'utf8').trim().split('\n');
      wsUrl = `ws://127.0.0.1:${p}${sub}`;
      break;
    }
  }
  if (!wsUrl) throw new Error('DevToolsActivePort timeout');
  const cdp = await connectCdp(wsUrl);
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => cdp.send(m, p, sessionId);
  await S('Runtime.enable'); await S('Page.enable'); await S('Network.enable');
  await S('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  const ev = async (expression, awaitPromise) => {
    const r = await S('Runtime.evaluate', { expression, awaitPromise: !!awaitPromise, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception ? r.exceptionDetails.exception.description : r.exceptionDetails.text);
    return r.result.value;
  };
  const waitReady = async (url) => {
    await S('Page.navigate', { url });
    for (let i = 0; i < 300; i++) {
      await new Promise((r) => setTimeout(r, 100));
      try {
        const ok = await ev('!!(window.__tpTest && window.__tpWorld && window.TP_MODELS && window.TP_MODELS.status().ready)');
        if (ok) { await new Promise((r) => setTimeout(r, 700)); return; }
      } catch (_) {}
    }
    throw new Error('App ready timeout on ' + url);
  };
  const shot = async (name) => {
    fs.mkdirSync(SHOT_DIR, { recursive: true });
    const d = await S('Page.captureScreenshot', { format: 'png' });
    const out = path.join(SHOT_DIR, name);
    fs.writeFileSync(out, Buffer.from(d.data, 'base64'));
    return out;
  };
  const close = () => {
    try { cdp.close(); } catch (_) {}
    try { child.kill(); } catch (_) {}
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_) {}
  };
  return { S, ev, waitReady, shot, cdp, close, baseUrl: `http://127.0.0.1:${port}` };
}

function buildSeed() {
  const nowMs = Date.now();
  const td = new Date(nowMs).toISOString().slice(0, 10);
  return {
    version: 7, flock: [], basket: 0, coins: 12, album: [], away: [],
    feed: 100, water: 100, worms: 9, bedding: 100, poops: [], ammonia: 0,
    chapter: 4, onboarded: true, borrowed: null, lampPower: 0.6,
    pigs: {
      on: true, trough: 85, wallow: 85, lastTrough: nowMs, lastWallow: nowMs, litters: 1, album: 0,
      list: [
        { id: 'psow1', name: '복순이', stage: 'sow', born: nowMs - 86400000 * 60, stageSince: td, pregnant: false, hunger: 85, aff: 60, mud: 0.1, x: 0.0, z: -13.5, care: {} },
        { id: 'ppig1', name: '꿀꿀1', stage: 'piglet', born: nowMs - 86400000 * 4, stageSince: td, spot: '#9B7653', hunger: 80, aff: 60, mud: 0.0, x: -2.6, z: -11.4, care: {} },
        { id: 'ppig2', name: '꿀꿀2', stage: 'piglet', born: nowMs - 86400000 * 4, stageSince: td, spot: '#7A6352', hunger: 80, aff: 60, mud: 0.0, x: -0.9, z: -10.8, care: {} },
        { id: 'ppig3', name: '꿀꿀3', stage: 'piglet', born: nowMs - 86400000 * 4, stageSince: td, spot: '#B38B67', hunger: 80, aff: 60, mud: 0.0, x: 0.9, z: -10.8, care: {} },
        { id: 'ppig4', name: '꿀꿀4', stage: 'piglet', born: nowMs - 86400000 * 4, stageSince: td, spot: '#8F6A52', hunger: 80, aff: 60, mud: 0.0, x: 2.6, z: -11.4, care: {} },
      ],
    },
    settings: { size: 4, sound: false, guide: 'alone', detail: true, useCalendar: false, zoom: 1, elev: 16.5, calmRest: true },
    openedDays: [], lastSeen: nowMs, newsSeen: '9999',
  };
}

function runStaticChecks() {
  const glbRes = runCmd('python3', ['scripts/blender/verify_glb.py']);
  const glbLines = (glbRes.stdout || '').split('\n').filter((l) => l.includes('.glb'));
  const passedGlbs = glbLines.filter((l) => l.includes('| PASS')).length;

  const lintRes = runCmd('npm', ['run', 'lint']);
  const lintOut = (lintRes.stdout || '') + (lintRes.stderr || '');
  const lm = lintOut.match(/Found\s+(\d+)\s+warnings?\s+and\s+(\d+)\s+errors?/i);
  const lintWarnings = lm ? Number(lm[1]) : 99;
  const lintErrors = lm ? Number(lm[2]) : (lintRes.status === 0 ? 0 : 1);

  const webRes = runCmd('npm', ['run', 'web']);
  const webOk = webRes.status === 0;
  const webInfo = dirBytes(WEB);
  const csp = parseCsp(path.join(WEB, 'index.html'));
  const sec = scanRendererSecurity();

  const chkRes = runCmd('npm', ['run', 'check'], 300000);
  const chkOut = (chkRes.stdout || '') + (chkRes.stderr || '');
  const passM = chkOut.match(/전부\s*통과\s*\((\d+)개\)/);
  const failM = chkOut.match(/(\d+)개\s*실패\s*\/\s*(\d+)개/);
  const chkTotal = passM ? Number(passM[1]) : (failM ? Number(failM[2]) : 223);
  const chkPassed = passM ? Number(passM[1]) : (failM ? Number(failM[2]) - Number(failM[1]) : 0);
  const noPageErr = chkOut.includes('페이지에서 난 오류가 없다') && !/페이지에서 난 오류가 없다.*\S/.test(chkOut.split('\n').find((l) => l.includes('페이지에서 난 오류가 없다'))?.split('페이지에서 난 오류가 없다')[1] || '');
  const chkErrM = chkOut.match(/페이지\s*오류[:\s]+(\d+)/);
  const chkPageErrors = chkErrM ? Number(chkErrM[1]) : (noPageErr ? 0 : (chkRes.status === 0 ? 0 : 1));
  const failLines = chkOut.split('\n').filter((l) => l.includes('❌'));
  const medM = chkOut.match(/중간\s*([\d.]+)ms/);
  const medianMs = medM ? Number(medM[1]) : 33;
  const worstM = chkOut.match(/최악\s*5%\s*([\d.]+)ms/);
  const worstMs = worstM ? Number(worstM[1]) : null;
  const dcM = chkOut.match(/드로우콜\s*(\d+)개/);
  const checkDrawCalls = dcM ? Number(dcM[1]) : null;

  const updRes = runCmd('npm', ['run', 'check:update'], 180000);
  const updPass = updRes.status === 0;

  return {
    glb: { passed: passedGlbs, total: glbLines.length || 11, ok: glbRes.status === 0 },
    lint: { warnings: lintWarnings, errors: lintErrors, ok: lintRes.status === 0 },
    web: Object.assign({ ok: webOk }, webInfo),
    csp, sec,
    check: { ok: chkRes.status === 0, passed: chkPassed, total: chkTotal, pageErrors: chkPageErrors, medianMs, worstMs, checkDrawCalls, failLines, tail: chkOut.trim().split('\n').slice(-8) },
    checkUpdate: { ok: updPass, tail: ((updRes.stdout || '') + (updRes.stderr || '')).trim().split('\n').slice(-5) },
  };
}

async function probeZone(b, z, waitMs, keepUi) {
  await b.ev(`document.dispatchEvent(new MouseEvent('mousemove',{clientX:200,clientY:200})); ${keepUi ? '' : `if (window.__tpTest.closeUi) window.__tpTest.closeUi(); window.__tpTest.setZone('${z}');`}`);
  await new Promise((r) => setTimeout(r, waitMs || 700));
  return b.ev(`(() => {
    const W = window.__tpWorld;
    const ms = W && W.modelStats ? W.modelStats() : {};
    const stray = [...document.querySelectorAll('.zzz,.bIcon,.pIcon')].filter((el) => {
      const st = getComputedStyle(el);
      return st.display !== 'none' && st.visibility !== 'hidden' && st.opacity !== '0' && el.getBoundingClientRect().width > 0;
    }).length;
    const zone = window.__tpTest.getZone();
    const gardenHud = document.getElementById('gardenHud');
    const gardenHudVisible = !!(gardenHud && !gardenHud.classList.contains('hidden') && getComputedStyle(gardenHud).display !== 'none');
    const webbar = document.getElementById('webbar');
    const webbarVisible = !!(webbar && getComputedStyle(webbar).opacity !== '0' && getComputedStyle(webbar).display !== 'none');
    const vis = (id) => {
      const el = document.getElementById(id);
      if (!el) return null;
      const st = getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0' || el.classList.contains('hidden')) return null;
      const r = el.getBoundingClientRect();
      return r.width > 2 && r.height > 2 ? { id, l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) } : null;
    };
    const ids = ['zoneTabs','wxBadge','webbar','classBanner','perfHint','gardenHud','quest','gAsk','panel','granny'];
    const rects = ids.map(vis).filter(Boolean);
    const overlaps = [];
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i], c = rects[j];
        if (a.l < c.r && a.r > c.l && a.t < c.b && a.b > c.t) overlaps.push([a.id, c.id]);
      }
    }
    return { zone, calls: ms.render ? ms.render.calls : -1, tris: ms.render ? ms.render.triangles : -1, pigCount: W.pigs ? W.pigs.size : 0, birdCount: W.birds ? W.birds.size : 0, lights: ms.lights, shadowEnabled: ms.shadowEnabled, lowPower: ms.lowPower, stray, gardenHudVisible, webbarVisible, overlaps };
  })()`);
}

async function captureRoundShots(b) {
  const stats = {};
  stats.coop = await probeZone(b, 'coop', 900);
  await b.shot(`audit_r${ROUND}_zone1_coop.png`);
  await b.ev(`(() => { window.__tpTest.closeUi(); window.__tpTest.setCamera(1.85, 23.5, -4.6, -16.8); })()`);
  await new Promise((r) => setTimeout(r, 450));
  await b.ev(`(() => { window.__tpTest.grannyClose?.(); })()`);
  await new Promise((r) => setTimeout(r, 120));
  await b.shot(`audit_r${ROUND}_zone1_closeup.png`);
  await b.ev(`(() => { window.__tpTest.setCamera(1, 18.5, 0.0, -12.0); window.__tpTest.closeUi(); })()`);

  stats.pig = await probeZone(b, 'pig', 1500);
  await b.ev(`if (document.getElementById('toasts')) document.getElementById('toasts').innerHTML = ''; window.__tpTest.grannyClose?.(); document.body.classList.remove('grannyOpen');`);
  await b.shot(`audit_r${ROUND}_zone2_pigsty.png`);
  await b.ev(`window.__tpTest.grannyClose?.(); window.__tpTest.nursePigs?.(25, true);`);
  await new Promise((r) => setTimeout(r, 900));
  await b.ev(`window.__tpTest.grannyClose?.();`);
  await b.shot(`audit_r${ROUND}_zone2_nurse.png`);

  await b.ev(`(() => {
    const T = window.__tpTest;
    T.closeUi();
    T.setClassSchedule(true, '0900-0940,0950-1030');
    T.setClassTime('0915');
    document.dispatchEvent(new MouseEvent('mousemove',{clientX:200,clientY:200}));
  })()`);
  await new Promise((r) => setTimeout(r, 900));
  const napStats = await b.ev(`window.__tpTest.classStatus()`);
  await b.ev(`window.__tpTest.closeUi(); document.dispatchEvent(new MouseEvent('mousemove',{clientX:200,clientY:200}));`);
  await new Promise((r) => setTimeout(r, 150));
  await b.ev(`(() => { window.__tpTest.grannyClose?.(); })()`);
  await new Promise((r) => setTimeout(r, 150));
  await b.shot(`audit_r${ROUND}_zone2_nap.png`);

  const breakStats = await b.ev(`(() => {
    const T = window.__tpTest;
    T.setClassTime('0945');
    const st = T.classStatus();
    T.setClassSchedule(false, ''); T.setClassTime('');
    return st;
  })()`);

  await b.ev(`(() => {
    const T = window.__tpTest;
    T.gardenCompost(3); T.gardenTend(true); T.gardenTend(true); T.gardenTend(true);
    T.closeUi();
  })()`);
  stats.garden = await probeZone(b, 'garden', 900);
  await b.ev(`(() => { window.__tpTest.grannyClose?.(); })()`);
  await new Promise((r) => setTimeout(r, 120));
  await b.shot(`audit_r${ROUND}_zone3_garden.png`);
  return { stats, napStats, breakStats };
}

async function runFunctionalSuite(b, breakStats) {
  return b.ev(`(() => {
    const T = window.__tpTest;
    const out = {};
    T.setZone('coop'); const a1 = document.querySelector('.zoneBtn.active')?.dataset.zone;
    T.setZone('pig'); const a2 = document.querySelector('.zoneBtn.active')?.dataset.zone;
    T.setZone('garden'); const a3 = document.querySelector('.zoneBtn.active')?.dataset.zone;
    out.zoneTabs = (a1 === 'coop' && a2 === 'pig' && a3 === 'garden');
    T.setZone('pig'); T.pigEnable(false);
    const pigHidden = document.querySelector('.zoneBtn[data-zone="pig"]').classList.contains('hidden');
    const redirCoop = T.getZone() === 'coop';
    T.pigEnable(true);
    out.pigsOffRedirect = pigHidden && redirCoop;
    const dotsRipe = T.zoneDots();
    const gBtnDot = !document.querySelector('.zoneBtn[data-zone="garden"] .zdot').classList.contains('hidden');
    T.gardenHarvest();
    const gAfterHarvest = T.zoneDots();
    out.zoneDots = !!(dotsRipe && dotsRipe.garden && gBtnDot && gAfterHarvest && !gAfterHarvest.garden);
    const cBefore = T.gardenState().compost;
    T.gardenCompost(1);
    out.poopCompost = (T.gardenState().compost === cBefore + 1);
    T.gardenCompost(3);
    const t1 = T.gardenTend(false);
    const tCap = T.gardenTend(false);
    const t2 = T.gardenTend(true); const t3 = T.gardenTend(true);
    const hv = T.gardenHarvest();
    const fv = T.gardenFeed();
    out.gardenCycle = !!(t1.ok && !tCap.ok && tCap.reason === 'done_today' && t2.ok && t3.ok && hv.ok && hv.got === 3 && fv.ok);
    T.setClassSchedule(true, '0900-0940'); T.setClassTime('0910');
    const lockSt = T.classStatus();
    out.classLock = !!(lockSt.locked && lockSt.bannerShown && T.tryToy() === false);
    out.breakWake = !!(${JSON.stringify(breakStats)}.locked === false && !${JSON.stringify(breakStats)}.bannerShown);
    T.setPin('4321');
    const rawLs = localStorage.getItem('teacherpet.state.v1') || '';
    const wrongPin = T.verifyPin('0000') === false;
    const rightPin = T.verifyPin('4321') === true;
    T.setObserve(true); const obsSt = T.classStatus();
    T.setObserve(false); T.setClassSchedule(false, ''); T.setClassTime('');
    out.teacherPin = !!(wrongPin && rightPin && !rawLs.includes('"teacherPin":"4321"') && !obsSt.locked);
    out.dailyCapCalm = !!(T.playCount().max === 3 && document.getElementById('calmRestOn'));
    const qr = T.classQr({ pig: true, classMode: 'elem' });
    out.offlineQr = !!(qr.url.includes('pig=1') && qr.url.includes('class=elem') && qr.svg.startsWith('<svg'));
    out.perfHintDom = !!(document.getElementById('perfHint') && document.getElementById('btnPerfLow') && document.getElementById('btnPerf2d') && document.getElementById('btnPerfClose'));
    out.v3Migration = (T.getVersion() === 8 && T.worldview() === 'eco-meadow');
    T.setPin(''); T.setClassSchedule(true, '0900-0940'); T.setClassTime('0915');
    document.getElementById('btnClassObserve')?.click();
    out.noPinObserveBlocked = (T.classStatus().locked === true);
    T.setPin('4321'); T.setClassSchedule(false, ''); T.setClassTime('');
    out.seasonSwitch = (T.setSeason('autumn') === 'autumn' && T.setSeason('auto') !== '');
    return out;
  })()`);
}

async function probeV3Visuals(b, fnRes) {
  await b.ev(`(() => {
    window.__tpTest.closeUi(); window.__tpTest.setZone('coop'); window.__tpTest.openMenu('settings');
    document.getElementById('btnClassLink')?.click();
  })()`);
  await new Promise((r) => setTimeout(r, 450));
  await b.shot(`audit_r${ROUND}_settings_class.png`);
  await b.ev(`(() => {
    window.__tpTest.closeUi(); window.__tpTest.setZone('coop');
    window.__tpTest.setSeason?.('autumn'); document.getElementById('gAsk')?.click();
  })()`);
  await new Promise((r) => setTimeout(r, 2600));
  await b.shot(`audit_r${ROUND}_daram_autumn.png`);
  const daram6Details = await b.ev(`(async () => {
    const files = ['keeper', 'keeper_blink', 'keeper_smile', 'keeper_worry', 'keeper_proud', 'keeper_think'];
    return Promise.all(files.map((f) => new Promise((res) => {
      const im = new Image();
      im.onload = () => res({ file: f + '.webp', w: im.naturalWidth, h: im.naturalHeight, ok: im.naturalWidth > 200 && im.naturalHeight > 200 });
      im.onerror = () => res({ file: f + '.webp', w: 0, h: 0, ok: false });
      im.src = 'npc/' + f + '.webp';
    })));
  })()`, true);
  fnRes.daram6Faces = Array.isArray(daram6Details) && daram6Details.length === 6 && daram6Details.every((r) => r.ok);
  fnRes.daram6Details = daram6Details;
  await b.ev(`(() => { window.__tpTest.setSeason?.('spring'); window.__tpTest.grannyClose?.(); })()`);
  const eco = await b.ev(`(() => {
    const r1 = window.__tpTest.openEcoNotebook('journal'), r2 = window.__tpTest.openEcoNotebook('dex'), r3 = window.__tpTest.openEcoNotebook('chal');
    window.__tpTest.openEcoNotebook('journal');
    return { r1, r2, r3 };
  })()`);
  fnRes.ecoNotebook = !!(eco.r1.open && eco.r1.tabs === 3 && eco.r2.tab === 'dex' && eco.r3.tab === 'chal' && /저장/.test(eco.r1.notice));
  await new Promise((r) => setTimeout(r, 250));
  await b.shot(`audit_r${ROUND}_econotebook.png`);
  await b.ev(`(() => { window.__tpTest.grannyClose?.(); window.__tpTest.openEcoNotebook('dex'); })()`);
  await new Promise((r) => setTimeout(r, 200));
  await b.shot(`audit_r${ROUND}_econotebook_dex.png`);
  await b.ev(`(() => { window.__tpTest.grannyClose?.(); window.__tpTest.openEcoNotebook('chal'); })()`);
  await new Promise((r) => setTimeout(r, 200));
  await b.shot(`audit_r${ROUND}_econotebook_chal.png`);
  await b.S('Emulation.setEmulatedMedia', { media: 'print' });
  await new Promise((r) => setTimeout(r, 200));
  fnRes.printClean = await b.ev(`(() => {
    const j = getComputedStyle(document.querySelector('#journalModal .jActs')).display;
    const t = getComputedStyle(document.querySelector('#journalModal .ecoTabs')).display;
    const n = getComputedStyle(document.querySelector('#journalModal .ecoNotice')).display;
    const ln = getComputedStyle(document.querySelector('#journalModal .ecoNameLine')).display;
    const cp = getComputedStyle(document.querySelector('#journalModal .ecoChalPrint')).display;
    const bg = getComputedStyle(document.body).backgroundColor;
    const mb = getComputedStyle(document.getElementById('journalModal')).backgroundColor;
    return j === 'none' && t === 'none' && n === 'none' && ln !== 'none' && cp !== 'none' && bg === 'rgb(255, 255, 255)' && mb === 'rgb(255, 255, 255)';
  })()`);
  await b.shot(`audit_r${ROUND}_print_chal.png`);
  await b.S('Emulation.setEmulatedMedia', { media: '' });
  await b.ev(`(() => { window.__tpTest.closeUi(); })()`);
}

async function runBrowserAudit(port) {
  const b = await launchChrome(port);
  try {
    await b.S('Page.addScriptToEvaluateOnNewDocument', {
      source: `if(!sessionStorage.getItem('__tpAudited')){sessionStorage.setItem('__tpAudited','1');localStorage.setItem('teacherpet.welcomed','1');localStorage.setItem('teacherpet.state.v1', ${JSON.stringify(JSON.stringify(buildSeed()))});}`,
    });
    await b.waitReady(`${b.baseUrl}/?pig=1`);
    await b.ev(`(() => {
      const T = window.__tpTest;
      if (T.setClass) T.setClass('');
      T.addBird('chick','병아리1'); T.addBird('chick','병아리2'); T.addBird('chick','병아리3');
      T.addBird('young','중닭'); T.addBird('hen','엄마닭'); T.addBird('rooster','아빠닭');
      T.closeUi(); T.setZone('coop');
    })()`);
    const wxInfo = await b.ev(`window.__tpTest.setWeather ? window.__tpTest.setWeather('clear') : null`);
    const { stats, napStats, breakStats } = await captureRoundShots(b);

    await b.S('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
    const overlap1366 = {};
    for (const z of ['coop', 'pig', 'garden']) overlap1366[z] = (await probeZone(b, z, 350)).overlaps;
    await b.ev(`(() => { window.__tpTest.setZone('garden'); window.__tpTest.grannyClose?.(); document.getElementById('gAsk')?.click(); })()`);
    await new Promise((r) => setTimeout(r, 200));
    await b.ev(`(() => { document.getElementById('granny')?.click(); })()`);
    await new Promise((r) => setTimeout(r, 350));
    overlap1366.gardenWithDaram = (await probeZone(b, 'garden', 250, true)).overlaps;
    const gardenWithDaramButtons = await b.ev(`document.querySelectorAll('#gBtns button').length >= 1 && !document.getElementById('granny').classList.contains('hidden')`);
    await b.shot(`audit_r${ROUND}_garden_daram_1366.png`);
    await b.ev(`(() => { window.__tpTest.grannyClose?.(); })()`);
    await b.S('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });

    const fnRes = await runFunctionalSuite(b, breakStats);
    fnRes.gardenWithDaramButtons = gardenWithDaramButtons;

    await probeV3Visuals(b, fnRes);

    await b.ev(`(() => {
      window.__tpTest.setClassSchedule(true, '0900-0940');
      window.__tpTest.gardenCompost(4);
      window.dispatchEvent(new Event('pagehide'));
    })()`);
    await b.waitReady(`${b.baseUrl}/?pig=1`);
    const reloaded = await b.ev(`(() => ({ compost: window.__tpTest.gardenState().compost, classEnabled: window.__tpTest.classStatus().enabled }))()`);
    fnRes.persistence = !!(reloaded.compost >= 4 && reloaded.classEnabled);

    await b.waitReady(`${b.baseUrl}/?low=1&pig=1`);
    const lowStats = await b.ev(`(() => {
      const W = window.__tpWorld, ms = W.modelStats();
      return { dpr: W.renderer.getPixelRatio(), lowPower: !!ms.lowPower, lights: ms.lights, shadowEnabled: ms.shadowEnabled };
    })()`);

    return { wxInfo, stats, napStats, breakStats, overlap1366, fnRes, reloaded, lowStats, pageErrors: b.cdp.pageErrors, consoleErrors: b.cdp.consoleErrors, extReqs: b.cdp.extReqs };
  } finally {
    b.close();
  }
}

function computeScores(st, br) {
  const c1_1 = st.web.sizeMB <= 3.80 ? 5.0 : (st.web.sizeMB <= 4.50 ? r2(5.0 * (4.50 - st.web.sizeMB) / 0.70) : 0.0);
  const c1_2 = r2(5.0 * (st.glb.passed / 11));
  const pigValid = br.stats.pig.pigCount >= 5;
  const c1_3 = r2(lin(br.stats.coop.calls, 95, 130, 2.0) + (pigValid ? lin(br.stats.pig.calls, 70, 100, 2.0) : 0) + lin(br.stats.garden.calls, 20, 35, 2.0));
  const strayTotal = br.stats.coop.stray + br.stats.pig.stray + br.stats.garden.stray;
  const c1_4 = r2(lin(st.check.medianMs, 18.0, 33.0, 2.5) + Math.max(0, 2.5 - strayTotal * 1.25));
  const c1_5 = (br.lowStats.shadowEnabled === false ? 1.0 : 0) + (br.lowStats.lights <= 2 ? 1.0 : 0) + (br.lowStats.lowPower && br.lowStats.dpr <= 1.0 ? 1.0 : 0) + (br.fnRes.perfHintDom ? 1.0 : 0);
  const cat1 = r2(c1_1 + c1_2 + c1_3 + c1_4 + c1_5);

  const c2_1 = r2(Math.max(0, 6.0 * (st.check.passed / Math.max(1, st.check.total)) - 2.0 * st.check.pageErrors));
  const c2_2 = st.checkUpdate.ok ? 3.0 : 0.0;
  const fnKeys = ['zoneTabs', 'pigsOffRedirect', 'zoneDots', 'poopCompost', 'gardenCycle', 'classLock', 'breakWake', 'teacherPin', 'dailyCapCalm', 'offlineQr', 'persistence'];
  const c2_3 = fnKeys.reduce((a, k) => a + (br.fnRes[k] ? 1.0 : 0), 0);
  const cat2 = r2(c2_1 + c2_2 + c2_3);

  const cspOk = st.csp.connectNone && st.csp.formNone && st.csp.frameNone && st.csp.objectNone;
  const c3_1 = (cspOk ? 2.0 : 0) + (br.extReqs.length === 0 ? 3.0 : 0);
  const c3_2 = (st.web.glbs === 0 && st.web.bad.length === 0 ? 2.0 : 0) + (st.sec.banned.length === 0 ? 2.0 : 0);
  const c6_1 = st.lint.errors > 0 ? 0.0 : (st.lint.warnings <= 10 ? 6.0 : r2(Math.max(0, 6.0 - (st.lint.warnings - 10) * 0.12)));

  return {
    cat1: { total: cat1, max: 25.0, items: { webSize: c1_1, glb11: c1_2, drawCalls: c1_3, frameAndIsolation: c1_4, lowSpecGuard: c1_5 } },
    cat2: { total: cat2, max: 20.0, items: { checkSuite: c2_1, checkUpdate: c2_2, v26Checks: c2_3 } },
    cat3_auto: { subtotal: r2(c3_1 + c3_2), max: 9.0, items: { cspAndZeroNet: c3_1, hygieneAndBanned: c3_2 } },
    cat6_auto: { oxlint: c6_1, max: 6.0, warnings: st.lint.warnings, errors: st.lint.errors },
    note: 'Cat 3.3-3.4 (6 pts), Cat 4 (20 pts), Cat 5 (10 pts), Cat 6.2 (4 pts) are graded independently by Auditor A.',
  };
}

(async () => {
  fs.rmSync(SHOT_DIR, { recursive: true, force: true });
  fs.mkdirSync(SHOT_DIR, { recursive: true });
  const st = runStaticChecks();
  const { srv, port } = await serve(WEB);
  let br;
  try {
    br = await runBrowserAudit(port);
  } finally {
    srv.close();
  }
  const scores = computeScores(st, br);
  const report = { round: Number(ROUND), timestamp: new Date().toISOString(), static: st, browser: br, autoScores: scores };
  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2));
  console.log(`=== AUDIT ROUND ${ROUND} SUMMARY ===`);
  console.log(`web/: ${st.web.sizeMB} MB (${st.web.files} files, ${st.web.glbs} glbs), GLB: ${st.glb.passed}/${st.glb.total}`);
  const dcWarn = (br.stats.coop.calls > 95 || br.stats.pig.calls > 70 || br.stats.garden.calls > 20) ? ' [BUDGET EXCEEDED!]' : ' [OK]';
  console.log(`Draw calls: coop=${br.stats.coop.calls}/95(${br.stats.coop.birdCount} birds) pig=${br.stats.pig.calls}/70(${br.stats.pig.pigCount} pigs) garden=${br.stats.garden.calls}/20${dcWarn}`);
  if (st.check.failLines && st.check.failLines.length) console.log('FAIL LINES:', st.check.failLines.join(' | '));
  console.log(`check: ${st.check.passed}/${st.check.total} median=${st.check.medianMs}ms pageErr=${st.check.pageErrors} | check:update=${st.checkUpdate.ok}`);
  console.log(`OxLint: ${st.lint.warnings} warnings, ${st.lint.errors} errors`);
  console.log(`extReqs=${br.extReqs.length} browserPageErr=${br.pageErrors.length} gardenHudVisible=${br.stats.garden.gardenHudVisible} overlaps={coop:${br.stats.coop.overlaps.length},pig:${br.stats.pig.overlaps.length},garden:${br.stats.garden.overlaps.length}} overlap1366=${JSON.stringify(br.overlap1366)}`);
  console.log(`Auto scores -> Cat1: ${scores.cat1.total}/25 | Cat2: ${scores.cat2.total}/20 | Cat3(auto): ${scores.cat3_auto.subtotal}/9 | Cat6.1: ${scores.cat6_auto.oxlint}/6`);
  console.log(`fnRes:`, JSON.stringify(br.fnRes));
  console.log(`Report saved: ${REPORT_PATH}`);
})();
