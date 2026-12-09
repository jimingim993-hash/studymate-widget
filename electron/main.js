'use strict';

const { app, BrowserWindow, ipcMain, Tray, Menu, screen, nativeImage, Notification, net } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const APP_VERSION = '1.6.0';

const WIN_W = 400;
const WIN_H = 740;
const MINI_W = 64;
const MINI_H = 246;
const MINI_HW = 172;              // 위·아래에 붙인 가로 막대의 폭 (v1.4.14)

/* ── 데이터 폴더 세대 분리 (v1.2.0) ─────────────────────────────
   구버전(1.0.x·1.1.x)은 %APPDATA%\StudyMate 를 썼다. 같은 폴더를 그대로 쓰면
   ① 구버전이 트레이에 살아 있을 때 그 프로세스가 단일 인스턴스 락을 쥐고 있어서
      새 exe가 자기 창을 못 띄우고 구버전 창만 다시 보여 주고,
   ② 그 폴더의 서비스 워커·HTTP 캐시를 물려받아 예전 화면이 계속 뜬다.
   그래서 1.2.0부터는 'StudyMate-gen2' 폴더를 따로 쓴다. 구버전 기록은
   첫 실행 때 한 번만 복사해 와서 이어 쓴다. */
const DATA_DIR = path.join(app.getPath('appData'), 'StudyMate-gen2');
try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch (err) { console.error('[studymate] data dir', err); }
app.setPath('userData', DATA_DIR);

const DATA_FILE = path.join(DATA_DIR, 'studymate-data.json');
const STATE_FILE = path.join(DATA_DIR, 'window-state.json');
/* 동기화 코드 (v1.4.4) — 화면의 localStorage 는 출처마다 따로라(내장 file:// ↔ 웹 https://)
   한쪽에서 연결한 코드가 다른 쪽에서는 '미연결'로 보였다. PC 앱에서는 이 파일 하나를 함께 쓴다. */
const SYNC_FILE = path.join(DATA_DIR, 'sync-config.json');

/* 구버전이 기록을 두던 자리들 (productName/name 어느 쪽을 따라도 잡히게) */
const LEGACY_DATA_FILES = [
  path.join(app.getPath('appData'), 'StudyMate', 'studymate-data.json'),
  path.join(app.getPath('appData'), 'StudyMate-Widget', 'studymate-data.json'),
  path.join(app.getPath('appData'), 'studymate-widget', 'studymate-data.json')
];

/* 실행할 때 최신 웹 버전도 확인한다 — app/만 새로 배포하면 exe를 다시 받지 않아도
   다음 실행부터 새 화면이 뜬다. 다만 첫 화면은 항상 내장 app/으로 띄운다. */
const REMOTE_URL = 'https://jimingim993-hash.github.io/studymate-widget/';
const LOCAL_INDEX = path.join(__dirname, '..', 'app', 'index.html');
const UPDATE_CHECK_TIMEOUT = 8000;              // 웹 버전 확인 기다리는 시간 (느린 회선·GitHub Pages 대비)
const AUTO_UPDATE_MS = 5 * 60 * 1000;          // 켜 둔 동안 5분마다 새 버전 확인 (v1.4.2)

let win = null;
let tray = null;
let quitting = false;
let collapsed = false;
let pinned = false;
/* 접었을 때 항상 맨 위 (v1.4.6) — true 켬 / false 끔 / null 아직 안 고름(처음 접을 때 화면에서 물어본다).
   기기마다 다를 수 있어 동기화하지 않고 window-state.json 에만 둔다. 안 골랐으면 1.4.4 처럼 켬으로 동작. */
let miniOnTop = null;
const miniTopOn = () => miniOnTop !== false;
let normalBounds = null;
/* 접은 상자를 놓은 자리·모양 (v1.4.14) — right / left / top / bottom / float */
let miniDock = 'right';
let miniPos = null;               // { x, y, dock } — 다시 접을 때 그 자리·모양으로
let usingLocalBuild = false;      // 내장 버전으로 실행 중인지
let loadedRemoteVersion = '';     // 웹 화면으로 실행 중이면 그 버전 (같은 버전으로 또 새로고침하지 않게)
let checkingRemote = false;       // 웹 버전 확인이 진행 중인지 (5분 주기·F5가 겹치지 않게)
let windowShown = false;
let versionNoticeShown = false;
let saveTimer = null;             // 공부 기록 저장 디바운스 (종료 시 비운다)
let pendingData = null;

/* ── 파일 유틸 ─────────────────────────────── */
function readText(file) {
  try { return fs.readFileSync(file, 'utf8'); } catch { return ''; }
}
function readJSON(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
function writeJSON(file, value) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(value, null, 2), 'utf8');
  } catch (err) {
    console.error('[studymate] save failed', err);
  }
}

/* 구버전 공부 기록을 새 폴더로 한 번만 가져온다 (원본은 그대로 둔다) */
function importLegacyData() {
  if (fs.existsSync(DATA_FILE)) return false;
  for (const src of LEGACY_DATA_FILES) {
    try {
      if (!fs.existsSync(src)) continue;
      const text = fs.readFileSync(src, 'utf8');
      if (!text.trim()) continue;
      JSON.parse(text);                       // 깨진 파일은 가져오지 않는다
      fs.writeFileSync(DATA_FILE, text, 'utf8');
      console.log('[studymate] 구버전 공부 기록 가져옴:', src);
      return true;
    } catch (err) {
      console.error('[studymate] 구버전 기록 가져오기 실패', src, err);
    }
  }
  return false;
}

/* 1.4.3 이하에서 웹 화면(https)으로 연결해 둔 동기화 코드를 한 번만 찾아 온다.
   그 코드는 웹 출처의 localStorage(LevelDB)에만 있어 내장 화면에서는 읽을 수 없으므로,
   sync-config.json 이 아직 없을 때만 LevelDB 파일에서 가장 최근 값을 골라 옮긴다.
   (연결 해제 후에는 파일이 이미 있으므로 되살아나지 않는다) */
function migrateSyncCode() {
  if (fs.existsSync(SYNC_FILE)) return readJSON(SYNC_FILE, null);
  let best = null;
  try {
    const dir = path.join(DATA_DIR, 'Local Storage', 'leveldb');
    const files = fs.readdirSync(dir).filter((f) => /\.(log|ldb)$/i.test(f));
    const re = /\{"code":"([a-z0-9가-힣._-]{4,64})","lastOkAt":(\d{1,16})\}/g;
    for (const f of files) {
      const text = fs.readFileSync(path.join(dir, f)).toString('latin1');
      let m;
      while ((m = re.exec(text))) {
        const at = Number(m[2]) || 0;
        if (!best || at > best.lastOkAt) best = { code: m[1], lastOkAt: at };
      }
    }
  } catch (err) { /* 예전 저장소가 없으면 새로 연결하면 된다 */ }
  if (best) {
    writeJSON(SYNC_FILE, { code: best.code, lastOkAt: best.lastOkAt, savedAt: Date.now() });
    console.log('[studymate] 예전 웹 화면의 동기화 코드를 가져옴');
  }
  return best;
}

/* 버전 비교: 1.2.0 < 1.2.1 < 1.3.0 < 1.3.1 */
function compareVersion(a, b) {
  const pa = String(a || '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '').split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

function defaultBounds() {
  const area = screen.getPrimaryDisplay().workArea;
  return {
    width: WIN_W,
    height: Math.min(WIN_H, area.height - 40),
    x: area.x + area.width - WIN_W - 28,
    y: area.y + Math.max(0, Math.round((area.height - Math.min(WIN_H, area.height - 40)) / 2))
  };
}

/* 저장된 창 위치가 '지금 연결된 모니터' 안에 보이는가 (v1.4.2)
   — 모니터를 바꾸거나 해상도·배율이 달라지면 예전 좌표가 화면 밖이 되어,
     창은 만들어지지만 눈에 안 보이는 '안 뜨는 앱'이 되었다. */
function isBoundsVisible(b) {
  if (!b) return false;
  const x = Number(b.x);
  const y = Number(b.y);
  const w = Number(b.width) || WIN_W;
  const h = Number(b.height) || WIN_H;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  let displays = [];
  try { displays = screen.getAllDisplays() || []; } catch { displays = []; }
  if (!displays.length) {
    try { displays = [screen.getPrimaryDisplay()]; } catch { displays = []; }
  }
  if (!displays.length) return true;
  return displays.some((d) => {
    const a = d.workArea;
    const ix = Math.min(x + w, a.x + a.width) - Math.max(x, a.x);
    const iy = Math.min(y + h, a.y + a.height) - Math.max(y, a.y);
    return ix >= 60 && iy >= 60;      // 최소 60px는 보여야 사람이 찾을 수 있다
  });
}

/* 저장된 위치 → 실제로 쓸 위치 (화면 밖이면 기본 자리, 화면보다 크면 화면 안으로) */
function resolveBounds(st) {
  const raw = st && st.bounds;
  if (!raw || !isBoundsVisible(raw)) {
    if (raw) console.log('[studymate] 저장된 창 위치가 화면 밖 — 기본 위치로 복구', JSON.stringify(raw));
    return defaultBounds();
  }
  const w = Math.min(Math.max(240, Number(raw.width) || WIN_W), WIN_W);
  const h = Math.min(Math.max(240, Number(raw.height) || WIN_H), WIN_H);
  let area = null;
  try { area = screen.getDisplayMatching({ x: raw.x, y: raw.y, width: w, height: h }).workArea; } catch { area = null; }
  if (!area) area = screen.getPrimaryDisplay().workArea;
  const width = Math.min(w, area.width);
  const height = Math.min(h, area.height);
  return {
    width,
    height,
    x: Math.min(Math.max(Math.round(raw.x), area.x), area.x + area.width - width),
    y: Math.min(Math.max(Math.round(raw.y), area.y), area.y + area.height - height)
  };
}

function saveState() {
  if (!win) return;
  const b = collapsed ? (normalBounds || defaultBounds()) : win.getBounds();
  writeJSON(STATE_FILE, { bounds: b, pinned, collapsed, miniOnTop, mini: miniPos, versionSeen: APP_VERSION });
}

/* ── 창 ───────────────────────────────────── */
function createWindow() {
  const st = readJSON(STATE_FILE, {});
  const b = resolveBounds(st);
  pinned = !!st.pinned;
  miniOnTop = typeof st.miniOnTop === 'boolean' ? st.miniOnTop : null;
  miniPos = st.mini && Number.isFinite(st.mini.x) && Number.isFinite(st.mini.y) && MINI_DOCKS.includes(st.mini.dock) ? st.mini : null;
  collapsed = false;

  win = new BrowserWindow({
    width: b.width,
    height: b.height,
    x: b.x,
    y: b.y,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    hasShadow: true,
    show: false,
    /* transparent + frame:false 창은 포커스를 잃은 뒤 클릭해도 키보드 입력이
       씹히는 경우가 있다. 포커스를 받을 수 있는 창으로 명시한다. */
    focusable: true,
    acceptFirstMouse: true,
    title: `공부메이트 v${APP_VERSION}`,
    icon: path.join(__dirname, '..', 'app', 'icons', 'icon-192.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      backgroundThrottling: false
    }
  });

  win.setAlwaysOnTop(pinned, 'floating');
  loadLatest();

  /* 화면이 늦어도 창은 무조건 보이게 (v1.4.2)
     — ready-to-show 가 안 오는 경우(투명 창·느린 첫 로드)에도 1.5초 뒤에 띄우고,
       4초 뒤에도 안 보이면 한 번 더 띄우고 위치까지 확인한다. */
  const showTimer = setTimeout(() => showWindow(), 1500);
  const showCheck = setTimeout(() => {
    if (!win || win.isDestroyed()) return;
    if (!win.isVisible()) showWindow();
    else if (!isBoundsVisible(win.getBounds())) { win.setBounds(defaultBounds()); focusWindow(); }
  }, 4000);
  if (showTimer.unref) showTimer.unref();
  if (showCheck.unref) showCheck.unref();

  win.once('ready-to-show', () => {
    clearTimeout(showTimer);
    showWindow();
    focusWindow();
    if (st.collapsed) setCollapsed(true);
    if (pinned) win.webContents.send('pin-changed', true);
    if (st.versionSeen !== APP_VERSION && !versionNoticeShown) {
      versionNoticeShown = true;
      saveState();
      if (Notification.isSupported()) {
        new Notification({
          title: `공부메이트 v${APP_VERSION}`,
          body: '입력칸·과목 추가가 확실하게 동작하는 새 버전이에요.'
        }).show();
      }
    }
  });

  /* 로드 실패(오프라인·서버 오류) → 내장 버전으로 폴백 */
  win.webContents.on('did-fail-load', (_e, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (!isMainFrame) return;
    if (errorCode === -3) return; // ERR_ABORTED: 새 로드로 대체된 경우
    if (!validatedURL || validatedURL.startsWith('file://')) return;
    loadLocalBuild(`${errorCode} ${errorDescription}`);
  });

  /* 위젯 밖의 페이지로 이동하지는 않게 */
  win.webContents.on('will-navigate', (e, url) => {
    if (url.startsWith(REMOTE_URL) || url.startsWith('file://')) return;
    e.preventDefault();
  });

  /* 웹 화면을 받아 왔을 때: preload 브리지와 버전 표시를 확인한다.
     하나라도 어긋나면 내장 v1.4.2 화면으로 되돌린다 (예전 캐시·예전 배포 방지). */
  win.webContents.on('did-finish-load', async () => {
    if (!win || win.isDestroyed()) return;
    /* 화면이 뜬 직후 키보드 입력을 바로 받을 수 있게 포커스를 다시 잡는다 */
    if (win.isVisible()) focusWindow(); else showWindow();
    if (!win.webContents.getURL().startsWith('http')) return;
    let info = null;
    try {
      info = await win.webContents.executeJavaScript(`(() => {
        const v = document.documentElement.getAttribute('data-app-version') || window.STUDYMATE_VERSION || '';
        return {
          bridge: !!(window.studymate && window.studymate.load && window.studymate.save),
          version: String(v || ''),
          subjects: !!document.getElementById('scardList')
        };
      })()`);
    } catch (err) {
      return loadLocalBuild('preload 확인 실패');
    }
    if (!info || !info.bridge) return loadLocalBuild('preload 브리지가 연결되지 않음');
    if (!info.subjects || compareVersion(info.version, APP_VERSION) < 0) {
      return loadLocalBuild(`웹 화면이 낡음 (${info.version || '버전 표시 없음'})`);
    }
  });

  /* F5 / Ctrl+R 로 강제 새로고침 (캐시·서비스 워커까지 비우고 다시) */
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    const key = String(input.key || '').toLowerCase();
    if (key === 'f5' || (input.control && key === 'r')) {
      e.preventDefault();
      hardReload();
    }
  });

  win.on('close', (e) => {
    /* ×(닫기)·Alt+F4 → 트레이로 숨기지 않고 완전히 끝난다 (v1.4.2)
       — 예전엔 숨기만 해서, 트레이 아이콘을 못 찾으면 '아예 안 뜨는 앱'이 되었다.
         기록은 이미 자동 저장되므로 바로 끝내도 안전하다. */
    if (quitting) return;
    e.preventDefault();
    quitApp();
  });

  /* 창이 포커스를 받을 때마다 웹 콘텐츠에도 포커스를 넣어 준다.
     (Windows에서 transparent 창은 창은 활성인데 webContents가 비활성으로 남아
     클릭해도 입력칸에 키가 안 들어가는 현상 방지) */
  win.on('focus', () => {
    if (win && !win.isDestroyed() && win.webContents) {
      win.webContents.focus();
    }
  });
  win.on('show', () => { focusWindow(); });

  /* 접힌 위젯은 다른 창으로 넘어가도 사라지지 않게 (v1.4.4)
     — 전체 화면 앱이 켜지며 맨 위 순서를 가져가면 다시 올리고, 최소화(Win+D 등)되면 되살린다 */
  win.on('blur', () => { if (collapsed && miniTopOn()) setTimeout(applyOnTop, 150); });
  win.on('minimize', () => {
    if (!collapsed || !miniTopOn()) return;
    setTimeout(() => { if (win && !win.isDestroyed()) { win.restore(); applyOnTop(); } }, 50);
  });

  win.on('moved', () => {
    if (collapsed) { keepMiniOnScreen(); return; }
    saveState();
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    /* http(s) 링크와 오류 제보의 메일(mailto:)은 기본 브라우저·메일 앱으로 연다 (v1.4.3) */
    if (/^(https?|mailto):/.test(url)) require('electron').shell.openExternal(url);
    return { action: 'deny' };
  });
}

/* 접은 상자를 끌어 모서리·가장자리 밖으로 걸쳐 놓으면 화면 안으로 다 보이게 되돌린다 (v1.4.7)
   - 상자 가운데가 놓인 모니터(없으면 가장 가까운 모니터)의 작업 영역 안으로 맞춘다
   - 가장자리에서 SNAP_PX 안쪽이면 그 가장자리에 딱 붙인다 */
const SNAP_PX = 16;
function fitMiniBounds(b) {
  const center = { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) };
  let area;
  try { area = screen.getDisplayNearestPoint(center).workArea; } catch { area = null; }
  if (!area) return b;
  const w = Math.min(b.width, area.width), h = Math.min(b.height, area.height);
  let x = Math.min(Math.max(b.x, area.x), area.x + area.width - w);
  let y = Math.min(Math.max(b.y, area.y), area.y + area.height - h);
  if (x - area.x <= SNAP_PX) x = area.x;
  if (area.x + area.width - (x + w) <= SNAP_PX) x = area.x + area.width - w;
  if (y - area.y <= SNAP_PX) y = area.y;
  if (area.y + area.height - (y + h) <= SNAP_PX) y = area.y + area.height - h;
  return { x, y, width: w, height: h };
}
/* ── 놓는 방향에 따라 모양 바꾸기 (v1.4.14) ──
   오른쪽·왼쪽 가장자리 → 세로 막대(붙은 쪽은 각지게), 위·아래 가장자리 → 가로 막대,
   가장자리에 안 붙으면 네 모서리가 둥근 떠 있는 카드. 모서리(두 변에 붙음)에서는 지금 모양을 유지하는 쪽. */
const MINI_DOCKS = ['right', 'left', 'top', 'bottom', 'float'];
function miniSizeFor(dock) {
  /* 가로 막대는 내용(캐릭터·시간·돈·펼치기) 폭에 맞춰 — 남는 투명 칸이 뒤 창 클릭을 막지 않게 */
  return dock === 'top' || dock === 'bottom' ? { width: MINI_HW, height: MINI_W } : { width: MINI_W, height: MINI_H };
}
function dockOf(b, area, horizontalNow) {
  const L = b.x <= area.x, R = b.x + b.width >= area.x + area.width;
  const T = b.y <= area.y, B = b.y + b.height >= area.y + area.height;
  const side = L ? 'left' : R ? 'right' : '';
  const tb = T ? 'top' : B ? 'bottom' : '';
  if (side && tb) return horizontalNow ? tb : side;
  return side || tb || 'float';
}
/* 놓인 자리(b)를 보고 모양을 정해, 그 모양 크기로 가장자리에 맞춘 자리를 돌려준다 */
function placeMini(b, prefer) {
  const center = { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) };
  let area;
  try { area = screen.getDisplayNearestPoint(center).workArea; } catch { area = null; }
  if (!area) return { bounds: b, dock: prefer || miniDock };
  const fitted = fitMiniBounds(b);
  const dock = prefer || dockOf(fitted, area, b.width > b.height);
  const sz = miniSizeFor(dock);
  const clampX = (x) => Math.min(Math.max(x, area.x), area.x + area.width - sz.width);
  const clampY = (y) => Math.min(Math.max(y, area.y), area.y + area.height - sz.height);
  let x = clampX(Math.round(center.x - sz.width / 2)), y = clampY(Math.round(center.y - sz.height / 2));
  if (dock === 'left') x = area.x;
  if (dock === 'right') x = area.x + area.width - sz.width;
  if (dock === 'top') y = area.y;
  if (dock === 'bottom') y = area.y + area.height - sz.height;
  return { bounds: { x, y, width: sz.width, height: sz.height }, dock };
}
function setMiniDock(dock) {
  miniDock = dock;
  if (win && !win.isDestroyed() && win.webContents) win.webContents.send('mini-dock', dock);
}
function keepMiniOnScreen() {
  if (!win || win.isDestroyed() || !collapsed) return;
  const b = win.getBounds();
  const p = placeMini(b);
  const f = p.bounds;
  if (f.x !== b.x || f.y !== b.y || f.width !== b.width || f.height !== b.height) win.setBounds(f);
  if (p.dock !== miniDock) setMiniDock(p.dock);
  miniPos = { x: f.x, y: f.y, dock: p.dock };
  saveState();
}

let miniDrag = null, miniDragTimer = null;
function stopMiniDrag(fit) {
  clearInterval(miniDragTimer);
  miniDragTimer = null;
  const was = miniDrag;
  miniDrag = null;
  /* 놓은 자리에 맞춰 가장자리에 붙이고 모양을 바꾼다 (예전 'moved' 이벤트가 하던 일) */
  if (fit && was && collapsed) keepMiniOnScreen();
}

function setCollapsed(next) {
  if (!win || next === collapsed) return;
  if (next) {
    normalBounds = win.getBounds();
    const d = screen.getDisplayMatching(normalBounds).workArea;
    /* 마지막에 놓았던 자리·모양이 아직 화면 안이면 거기로, 아니면 오른쪽 가운데 */
    let placed = null;
    if (miniPos) {
      const sz = miniSizeFor(miniPos.dock);
      const cand = { x: miniPos.x, y: miniPos.y, width: sz.width, height: sz.height };
      if (isBoundsVisible(cand)) placed = placeMini(cand, miniPos.dock);
    }
    if (!placed) placed = { bounds: { x: d.x + d.width - MINI_W, y: Math.round(d.y + d.height / 2 - MINI_H / 2), width: MINI_W, height: MINI_H }, dock: 'right' };
    win.setBounds(placed.bounds);
    setMiniDock(placed.dock);
  } else {
    const b = normalBounds || defaultBounds();
    win.setBounds(b);
  }
  collapsed = next;
  applyOnTop();
  if (win.webContents) win.webContents.send('collapsed', collapsed);
  /* 펼친 직후 창 이동 영역을 다시 계산하게 한다 (예전 영역이 남아 버튼이 안 눌리는 일 방지) */
  if (!collapsed) [60, 300, 900].forEach(ms => setTimeout(() => {
    if (win && !win.isDestroyed() && win.webContents) win.webContents.send('regions-refresh');
  }, ms));
  saveState();
  refreshTrayMenu();     // 트레이의 '화면 끝에 넣기'가 지금 상태를 보여 준다 (v1.4.20)
}

/* 맨 위에 두기 (v1.4.4 · v1.4.6 설정)
   - 접힌 상태 + '접었을 때 항상 위에' 켬: '고정'과 상관없이 항상 맨 위 — 다른 창·전체 화면 앱으로
     넘어가도 오른쪽 끝에 계속 보인다. 'screen-saver' 레벨이라 작업 표시줄·전체 화면 창보다도 위.
   - 그 밖(펼친 상태, 또는 설정 끔): 사용자가 고른 '고정' 그대로 */
function applyOnTop() {
  if (!win || win.isDestroyed()) return;
  if (collapsed && miniTopOn()) {
    win.setAlwaysOnTop(true, 'screen-saver');
    try { win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true }); } catch (err) { /* Windows 에선 효과 없음 */ }
    win.moveTop();
  } else {
    try { win.setVisibleOnAllWorkspaces(false); } catch (err) { /* 무시 */ }
    win.setAlwaysOnTop(pinned, 'floating');
  }
}

function setPinned(next) {
  pinned = !!next;
  applyOnTop();
  if (win && win.webContents) win.webContents.send('pin-changed', pinned);
  saveState();
  refreshTrayMenu();
}

/* ── 세션 청소: 예전 서비스 워커·캐시가 화면을 붙잡지 못하게 ───────── */
async function resetSessionStorage() {
  if (!win || win.isDestroyed()) return;
  const ses = win.webContents.session;
  const jobs = [
    ses.clearStorageData({ storages: ['serviceworkers', 'cachestorage'] }),
    ses.clearCache()
  ];
  if (typeof ses.clearHostResolverCache === 'function') jobs.push(ses.clearHostResolverCache());
  const results = await Promise.allSettled(jobs);
  const failed = results.filter((r) => r.status === 'rejected');
  if (failed.length) console.error('[studymate] 캐시 정리 일부 실패', failed.map((f) => String(f.reason)));
}

/* ── 화면 로드: 내장 v1.4.2 먼저 → 웹에 더 새 버전 있으면 교체 ───────── */
async function loadLatest() {
  if (!win || win.isDestroyed()) return;
  await resetSessionStorage();
  if (!win || win.isDestroyed()) return;
  // ① 내장 app/ — 네트워크·캐시 상태와 무관하게 항상 과목·학기·명언 화면
  loadLocalBuild(`내장 v${APP_VERSION} 화면`);
  // ② 뒤에서 웹 배포본이 더 새 버전인지 확인 (있으면 그 화면으로)
  checkRemoteUpdate().catch((err) => console.log('[studymate] 웹 버전 확인 건너뜀', err && err.message));
}

/* F5 · Ctrl+R · 트레이 '화면 새로고침' (v1.4.2)
   — 캐시·서비스워커를 비우고, 웹에 더 새 버전이 있으면 바로 그 화면으로 간다.
     새 버전이 없으면 최신 내장 화면으로 다시 그린다. */
async function hardReload() {
  if (!win || win.isDestroyed() || checkingRemote) return;
  loadedRemoteVersion = '';
  usingLocalBuild = false;
  await resetSessionStorage();
  if (!win || win.isDestroyed()) return;
  flushPendingData();
  saveState();
  let switched = false;
  try { switched = await checkRemoteUpdate({ force: true }); } catch (err) { switched = false; }
  if (!switched && win && !win.isDestroyed()) loadLocalBuild('강제 새로고침 — 내장 화면');
}

function loadLocalBuild(reason) {
  if (!win || win.isDestroyed() || usingLocalBuild) return;
  usingLocalBuild = true;
  loadedRemoteVersion = '';
  console.log('[studymate] 내장 화면으로 실행:', reason);
  win.loadFile(LOCAL_INDEX).catch((err) => console.error('[studymate] 내장 버전 로드 실패', err));
}

/* 웹 배포본의 버전 표시(data-app-version)를 읽는다. 실패하면 '' */
async function fetchRemoteVersion() {
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = setTimeout(() => { if (ctrl) ctrl.abort(); }, UPDATE_CHECK_TIMEOUT);
  let version = '';
  try {
    // Chromium 네트워크 스택(net.fetch)을 쓰면 PC의 프록시 설정도 그대로 따른다
    const doFetch = (net && typeof net.fetch === 'function') ? net.fetch.bind(net) : fetch;
    const res = await doFetch(`${REMOTE_URL}index.html?ts=${Date.now()}`, {
      cache: 'no-store',
      signal: ctrl ? ctrl.signal : undefined
    });
    if (res && res.ok) {
      const html = await res.text();
      const m = html.match(/data-app-version="([0-9]+(?:\.[0-9]+)*)"/);
      if (m) version = m[1];
    }
  } finally {
    clearTimeout(timer);
  }
  return version;
}

/* 웹 배포본이 내장·지금 화면보다 새로울 때만 넘어간다.
   - 시작할 때: 내장보다 새 버전이면 교체
   - 5분 주기(auto): 켜 둔 동안에도 최신 웹 화면으로 — 다운로드를 다시 받지 않아도 된다
   - F5(force): 웹에 같은 버전이어도 웹 화면으로 맞춘다
   전환 전에 지금 기록을 비우고(flushPendingData) 창 상태도 저장한다. */
async function checkRemoteUpdate(opts) {
  if (!win || win.isDestroyed()) return false;
  if (checkingRemote) return false;
  checkingRemote = true;
  const auto = !!(opts && opts.auto);
  const force = !!(opts && opts.force);
  try {
    const version = await fetchRemoteVersion();
    if (!version) return false;
    if (usingLocalBuild && compareVersion(version, APP_VERSION) <= 0) {
      console.log(`[studymate] 웹 버전 ${version} ≤ 내장 ${APP_VERSION} — 내장 화면 유지`);
      return false;
    }
    /* 이미 그 버전 웹 화면이면 새로고침하지 않는다 — 깜빡임·기록 손실 방지 */
    if (!usingLocalBuild && !force &&
        compareVersion(version, loadedRemoteVersion || APP_VERSION) <= 0) return false;
    if (!win || win.isDestroyed()) return false;
    console.log(`[studymate] 웹에 더 새 버전 ${version} 있음 — 웹 화면으로 전환`);
    if (auto || force) {
      flushPendingData();
      saveState();
      try { await resetSessionStorage(); } catch (err) { /* 캐시 정리 실패해도 새 화면은 띄운다 */ }
      if (!win || win.isDestroyed()) return false;
    }
    usingLocalBuild = false;
    loadedRemoteVersion = version;
    await win.loadURL(REMOTE_URL, { extraHeaders: 'pragma: no-cache\r\ncache-control: no-cache\r\n' })
      .catch((err) => {
        loadedRemoteVersion = '';
        usingLocalBuild = false;
        loadLocalBuild(`웹 버전 로드 실패: ${(err && err.message) || ''}`);
      });
    return true;
  } finally {
    checkingRemote = false;
  }
}

/* 창을 보여 주고, 창·웹 콘텐츠 양쪽에 키보드 포커스를 확실히 준다 */
let focusingWindow = false;
function focusWindow() {
  if (!win || win.isDestroyed()) return;
  /* win.show() 가 'show' 이벤트 → focusWindow() 를 다시 부르는 무한 재귀 방지 */
  if (focusingWindow) return;
  focusingWindow = true;
  try {
    if (win.isMinimized()) win.restore();
    win.show();
    win.moveTop();
    win.focus();
    if (win.webContents) win.webContents.focus();
  } catch (err) {
    console.error('[studymate] focus failed', err);
  } finally {
    focusingWindow = false;
  }
}

function showWindow() {
  if (!win || win.isDestroyed()) {
    createWindow();
    return;
  }
  /* 화면 밖에 있는 창은 아무리 show() 해도 안 보인다 — 자리부터 되살린다 */
  try {
    if (!isBoundsVisible(win.getBounds())) {
      const d = defaultBounds();
      normalBounds = d;
      if (collapsed) { collapsed = false; if (win.webContents) win.webContents.send('collapsed', false); }
      win.setBounds(d);
      console.log('[studymate] 창이 화면 밖에 있어 기본 위치로 옮김');
    }
  } catch (err) { console.error('[studymate] bounds 복구 실패', err); }
  if (collapsed) setCollapsed(false);
  if (win.isMinimized()) win.restore();
  if (!win.isVisible()) win.show();
  if (!windowShown) windowShown = true;
  focusWindow();
}

/* 앱을 완전히 끝낸다 (×·트레이 종료·Alt+F4) — 저장 안 된 기록을 먼저 비운다 */
/* ── 설치한 앱(exe) 업데이트 (v1.4.7) ─────────────────────────
   화면(app/)은 웹 배포로 5분 안에 바뀌지만, 창·동기화 파일 같은 PC 쪽 코드는 exe 안에 있다.
   GitHub 최신 릴리스가 더 새 버전이면 한 번 묻고, 설치형은 받아서 조용히 덮어 설치한 뒤 다시 켠다
   (설치 위치·공부 기록은 그대로). portable 은 설치 위치가 없으므로 다운로드 페이지를 연다.
   '나중에'를 고르면 이번 실행 동안은 다시 묻지 않는다. */
const RELEASE_API = 'https://api.github.com/repos/jimingim993-hash/studymate-widget/releases/latest';
const EXE_UPDATE_MS = 6 * 60 * 60 * 1000;
let exeUpdateState = 'idle';      // idle | downloading | asking | ready | later
let pendingSetup = null;          // 받아 둔 설치 파일 — '끌 때 업데이트'를 고르면 앱이 꺼질 때 설치한다

/* v1.5.3 — 설치 파일은 앱이 '완전히' 꺼진 뒤에 돌려야 한다.
   예전에는 끄자마자 설치를 시작해서, 아직 남아 있던 StudyMate 프로세스 때문에 설치가 실패(코드 2)하고
   새 버전도 안 켜지는 일이 있었다. 이제 숨긴 PowerShell 도우미가
   ① 이 앱의 StudyMate.exe 가 모두 끝날 때까지 기다리고(최대 60초, 남으면 강제 종료)
   ② 조용히 설치하고(실패하면 3초 뒤 한 번 더)
   ③ relaunch 면 설치가 실패해도 앱을 다시 켠다(새 버전 또는 기존 버전). 로그: %TEMP%\StudyMate-update.log */
function psQuote(v) { return "'" + String(v).replace(/'/g, "''") + "'"; }
function buildInstallerScript(setupFile, exePath, relaunch, logFile) {
  return [
    "$ErrorActionPreference = 'SilentlyContinue'",
    `$setup = ${psQuote(setupFile)}`,
    `$exe = ${psQuote(exePath)}`,
    `$log = ${psQuote(logFile)}`,
    "function L($m) { Add-Content -LiteralPath $log -Value ((Get-Date -Format s) + ' ' + $m) }",
    "L 'start'",
    "function Mine { Get-Process -Name StudyMate | Where-Object { $_.Path -eq $exe -or -not $_.Path } }",
    "for ($i = 0; $i -lt 120 -and (Mine); $i++) { Start-Sleep -Milliseconds 500 }",
    "if (Mine) { L 'force-stop'; Mine | Stop-Process -Force; Start-Sleep 2 }",
    "$code = -1",
    "for ($t = 0; $t -lt 2; $t++) {",
    "  $p = Start-Process -FilePath $setup -ArgumentList '/S','/currentuser' -Wait -PassThru",
    "  if ($p) { $code = $p.ExitCode }; L ('install exit=' + $code)",
    "  if ($code -eq 0) { break }",
    "  Start-Sleep 3; if (Mine) { Mine | Stop-Process -Force; Start-Sleep 2 }",
    "}",
    relaunch ? "Start-Process -FilePath $exe; L 'relaunched'" : "L 'no relaunch'",
    "if ($code -eq 0) { Remove-Item -LiteralPath $setup -Force }"
  ].join('\r\n');
}
function runInstallerAfterExit(setupFile, relaunch) {
  const { spawn } = require('node:child_process');
  const logFile = path.join(app.getPath('temp'), 'StudyMate-update.log');
  const script = buildInstallerScript(setupFile, process.execPath, relaunch, logFile);
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
    '-WindowStyle', 'Hidden', '-EncodedCommand', encoded], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
}

/* v1.5.3 — 새 버전이 나오면 묻지 않고 뒤에서 미리 받아 두고, 다 받은 뒤에 한 번만 묻는다.
   '지금 업데이트' → 잠깐 꺼졌다가 새 버전으로 다시 켜진다.
   '끌 때 업데이트' → 공부를 방해하지 않고, 앱을 끌 때 조용히 설치한다(다음에 켜면 새 버전). */
async function checkExeUpdate() {
  if (!app.isPackaged || (exeUpdateState !== 'idle' && exeUpdateState !== 'later')) return;
  const res = await net.fetch(RELEASE_API, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'StudyMate-Updater' } });
  if (!res.ok) return;
  const rel = await res.json();
  const latest = String((rel && rel.tag_name) || '').replace(/^v/, '');
  if (!/^\d+\.\d+\.\d+$/.test(latest) || compareVersion(latest, APP_VERSION) <= 0) return;
  if (pendingSetup && pendingSetup.version === latest) return;   // 이미 받아 두고 끌 때 설치 대기 중
  const portable = !!process.env.PORTABLE_EXECUTABLE_FILE;
  const setup = (rel.assets || []).find((a) => a && a.name === `StudyMate-Setup-${latest}.exe`);
  const { dialog, shell } = require('electron');
  const parent = () => (win && !win.isDestroyed() ? win : undefined);
  if (portable || !setup) {
    if (exeUpdateState === 'later') return;
    exeUpdateState = 'asking';
    const r = await dialog.showMessageBox(parent(), {
      type: 'info', title: '공부메이트 업데이트', message: `새 버전 v${latest} 이 나왔어요`,
      detail: `지금 쓰는 버전은 v${APP_VERSION} 이에요. 다운로드 페이지를 열까요?`,
      buttons: ['다운로드 페이지 열기', '나중에'], defaultId: 0, cancelId: 1, noLink: true
    });
    if (r.response === 0) shell.openExternal(rel.html_url || 'https://github.com/jimingim993-hash/studymate-widget/releases/latest');
    exeUpdateState = 'later';
    return;
  }
  exeUpdateState = 'downloading';
  const file = path.join(app.getPath('temp'), `StudyMate-Setup-${latest}.exe`);
  try {
    const have = setup.size && fs.existsSync(file) && fs.statSync(file).size === setup.size;
    if (!have) {
      const dl = await net.fetch(setup.browser_download_url, { headers: { 'User-Agent': 'StudyMate-Updater' } });
      if (!dl.ok) throw new Error('HTTP ' + dl.status);
      const buf = Buffer.from(await dl.arrayBuffer());
      if (setup.size && buf.length !== setup.size) throw new Error('크기가 맞지 않아요');
      fs.writeFileSync(file, buf);
    }
  } catch (err) {
    exeUpdateState = 'idle';
    console.error('[studymate] exe 업데이트 받기 실패 — 다음 확인 때 다시 시도', err);
    return;
  }
  pendingSetup = { version: latest, file };
  exeUpdateState = 'asking';
  const r = await dialog.showMessageBox(parent(), {
    type: 'info', title: '공부메이트 업데이트', message: `새 버전 v${latest} 준비 완료`,
    detail: `지금 쓰는 버전은 v${APP_VERSION} 이에요. 공부 기록은 그대로예요.\n` +
      '지금 업데이트하면 잠깐 꺼졌다가 새 버전으로 다시 켜져요.\n' +
      "'끌 때 업데이트'를 누르면 앱을 끌 때 조용히 설치돼요.",
    buttons: ['지금 업데이트', '끌 때 업데이트'], defaultId: 0, cancelId: 1, noLink: true
  });
  if (r.response === 0) {
    pendingSetup = null;
    exeUpdateState = 'ready';
    runInstallerAfterExit(file, true);
    quitApp();
  } else {
    exeUpdateState = 'later';
  }
}

/* '끌 때 업데이트'로 받아 둔 설치 파일 — 앱이 꺼질 때 한 번만 돌린다(다시 켜지는 않음) */
function installPendingOnQuit() {
  if (!pendingSetup || process.platform !== 'win32') return;
  const { file } = pendingSetup;
  pendingSetup = null;
  try { if (fs.existsSync(file)) runInstallerAfterExit(file, false); }
  catch (err) { console.error('[studymate] 끌 때 업데이트 실패', err); }
}

function quitApp() {
  quitting = true;
  flushPendingData();
  saveState();
  try { app.quit(); } catch (err) { console.error('[studymate] quit failed', err); }
}

/* ── 컴퓨터 켜면 자동 실행 (v1.4.20) ─────────────────
   Windows·macOS 의 로그인 항목에 이 앱을 등록/해제한다. portable exe 는 실행할 때마다
   임시 폴더에 풀리므로 process.execPath 가 아니라 내려받은 exe(PORTABLE_EXECUTABLE_FILE)를
   등록해야 다음 부팅에서도 제대로 켜진다. */
function autoStartTarget() {
  return process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
}
function getAutoStart() {
  const supported = process.platform === 'win32' || process.platform === 'darwin';
  if (!supported) return { openAtLogin: false, supported: false };
  let on = false;
  try { on = !!app.getLoginItemSettings({ path: autoStartTarget() }).openAtLogin; } catch (err) {
    console.error('[studymate] 자동 실행 상태를 읽지 못함', err);
  }
  return { openAtLogin: on, supported };
}
function setAutoStart(next) {
  const on = !!next;
  const supported = process.platform === 'win32' || process.platform === 'darwin';
  if (supported) {
    try {
      app.setLoginItemSettings({ openAtLogin: on, path: autoStartTarget(), args: [] });
    } catch (err) {
      console.error('[studymate] 자동 실행 설정 실패', err);
    }
  }
  const state = getAutoStart();
  refreshTrayMenu();
  if (win && !win.isDestroyed() && win.webContents) win.webContents.send('autostart-changed', state.openAtLogin);
  return state;
}

/* ── 트레이 ───────────────────────────────── */
function trayImage() {
  const candidates = [
    path.join(__dirname, '..', 'build', 'tray.png'),
    path.join(__dirname, '..', 'app', 'icons', 'icon-192.png'),
    path.join(__dirname, '..', 'app', 'icons', 'icon-512.png')
  ];
  for (const file of candidates) {
    const img = nativeImage.createFromPath(file);
    if (!img.isEmpty()) return img.resize({ width: 16, height: 16, quality: 'best' });
  }
  return nativeImage.createEmpty();
}

/* 트레이 우클릭 메뉴 (v1.4.20) — 처음 쓰는 사람도 바로 알아보게 정리
   꺼내기 / 화면 끝에 넣기 / 자동 실행 · 항상 위 / 새로고침 / 완전히 끄기 */
function refreshTrayMenu() {
  if (!tray) return;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: '꺼내기', click: () => { showWindow(); if (collapsed) setCollapsed(false); } },
    {
      /* 접혀 있을 때는 '꺼내기'와 같은 일을 하지 않도록 상태만 보여 준다 */
      label: collapsed ? '화면 끝에 넣음' : '화면 끝에 넣기',
      enabled: !collapsed,
      click: () => { if (!collapsed) setCollapsed(true); }
    },
    { type: 'separator' },
    {
      label: '컴퓨터 켜면 자동 실행', type: 'checkbox', checked: getAutoStart().openAtLogin,
      click: (item) => setAutoStart(item.checked)
    },
    { label: '항상 위에 고정', type: 'checkbox', checked: pinned, click: (item) => setPinned(item.checked) },
    { label: '화면 새로고침 (F5)', click: () => hardReload() },
    { type: 'separator' },
    { label: '완전히 끄기', click: () => quitApp() }
  ]));
}

function createTray() {
  tray = new Tray(trayImage());
  tray.setToolTip(`공부메이트 · StudyMate v${APP_VERSION}`);
  refreshTrayMenu();
  /* 트레이 클릭은 '다시 열기'로 통일한다 (v1.4.2) — 클릭할 때마다 숨었다 켜졌다 하면
     트레이 아이콘을 못 찾는 환경에서 또 '사라진 앱'이 된다. 숨기기는 접기(›)로. */
  tray.on('click', () => showWindow());
  tray.on('double-click', () => showWindow());
}

/* ── IPC ──────────────────────────────────── */
function bindIpc() {
  ipcMain.handle('data:load', () => readText(DATA_FILE));

  /* 공부 리포트 → PDF 파일 (v1.4.9). 보이지 않는 창에 그려 printToPDF 로 만들고, 저장 위치를 묻는다 */
  ipcMain.handle('report:pdf', async (_e, html, name) => {
    const { dialog, shell } = require('electron');
    let pdfWin = null;
    try {
      const safe = String(name || '공부메이트-리포트.pdf').replace(/[\\/:*?"<>|]/g, '_');
      const pick = await dialog.showSaveDialog(win && !win.isDestroyed() ? win : undefined, {
        title: '공부 리포트 저장',
        defaultPath: path.join(app.getPath('documents'), safe),
        filters: [{ name: 'PDF', extensions: ['pdf'] }]
      });
      if (pick.canceled || !pick.filePath) return { saved: false };
      pdfWin = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true } });
      await pdfWin.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(String(html || '')));
      const pdf = await pdfWin.webContents.printToPDF({ pageSize: 'A4', landscape: true, preferCSSPageSize: true, printBackground: true });
      fs.writeFileSync(pick.filePath, pdf);
      shell.showItemInFolder(pick.filePath);
      return { saved: true, path: pick.filePath };
    } catch (err) {
      console.error('[studymate] PDF 만들기 실패', err);
      return { saved: false, error: String((err && err.message) || err) };
    } finally {
      if (pdfWin && !pdfWin.isDestroyed()) pdfWin.destroy();
    }
  });

  /* 동기화 코드 — 내장·웹 화면이 함께 쓰는 파일 (v1.4.4). 없으면 null */
  ipcMain.handle('sync:load', () => {
    const v = migrateSyncCode();
    return v && typeof v.code === 'string' ? { code: v.code.slice(0, 64), lastOkAt: Number(v.lastOkAt) || 0 } : null;
  });
  ipcMain.on('sync:save', (_e, v) => {
    if (!v || typeof v !== 'object') return;
    writeJSON(SYNC_FILE, {
      code: typeof v.code === 'string' ? v.code.slice(0, 64) : '',
      lastOkAt: Number(v.lastOkAt) || 0,
      savedAt: Date.now()
    });
  });

  ipcMain.on('data:save', (_e, json) => {
    pendingData = json;
    if (saveTimer) return;
    saveTimer = setTimeout(() => {
      saveTimer = null;
      flushPendingData();
    }, 250);
  });

  ipcMain.on('win:collapse', (_e, v) => setCollapsed(!!v));

  /* 접은 상자 끌어 옮기기 (v1.4.23) — 창 이동 영역(-webkit-app-region:drag) 대신 직접 옮긴다.
     Windows 에서 접었다 펼치면 상자의 이동 영역이 예전 자리에 남아 ‹(돌아가기) 같은 버튼 클릭을
     '창 끌기'로 먹어 버리는 일이 있었다. 이동 영역을 아예 쓰지 않으면 남을 것도 없다. */
  ipcMain.on('win:dragStart', () => {
    if (!win || win.isDestroyed() || !collapsed) return;
    const c = screen.getCursorScreenPoint();
    const b = win.getBounds();
    miniDrag = { cx: c.x, cy: c.y, x: b.x, y: b.y, t: Date.now() };
    clearInterval(miniDragTimer);
    miniDragTimer = setInterval(() => {
      if (!win || win.isDestroyed() || !miniDrag) return stopMiniDrag(false);
      if (Date.now() - miniDrag.t > 2 * 60 * 1000) return stopMiniDrag(true);   // 손을 놓친 경우 안전장치
      const p = screen.getCursorScreenPoint();
      win.setPosition(Math.round(miniDrag.x + p.x - miniDrag.cx), Math.round(miniDrag.y + p.y - miniDrag.cy));
    }, 16);
  });
  ipcMain.on('win:dragEnd', () => stopMiniDrag(true));
  ipcMain.handle('win:isCollapsed', () => collapsed);
  ipcMain.handle('win:togglePin', () => { setPinned(!pinned); return pinned; });
  ipcMain.handle('win:isPinned', () => pinned);
  ipcMain.handle('win:miniDock', () => miniDock);
  /* 접었을 때 항상 위에 — null(아직 안 고름) / true / false */
  ipcMain.handle('win:getMiniOnTop', () => miniOnTop);
  ipcMain.handle('win:setMiniOnTop', (_e, v) => {
    miniOnTop = !!v;
    applyOnTop();
    saveState();
    return miniOnTop;
  });
  /* v1.4.2 — ×는 '트레이로 숨기기'가 아니라 완전 종료 */
  ipcMain.on('win:hide', () => quitApp());
  ipcMain.on('app:quit', () => quitApp());
  ipcMain.handle('app:dataPath', () => DATA_DIR);
  ipcMain.handle('app:version', () => APP_VERSION);
  /* 컴퓨터 켜면 자동 실행 (v1.4.20) — 설정 화면·트레이가 같은 값을 본다 */
  ipcMain.handle('app:getAutoStart', () => getAutoStart());
  ipcMain.handle('app:setAutoStart', (_e, v) => setAutoStart(!!v));
}

/* 디바운스 중인 기록을 지금 바로 디스크에 쓴다 */
function flushPendingData() {
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
  if (typeof pendingData === 'string') {
    try { writeJSON(DATA_FILE, JSON.parse(pendingData || '{}')); }
    catch (err) { console.error('[studymate] bad data', err); }
  }
  pendingData = null;
}

/* ── 앱 ───────────────────────────────────── */
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  /* 두 번째 실행 = 이미 떠 있는 창을 확실히 앞으로 (접김·최소화·숨김·화면 밖 모두 풀기) */
  app.on('second-instance', () => {
    if (!win || win.isDestroyed()) createWindow();
    showWindow();
  });

  app.whenReady().then(() => {
    if (process.platform === 'win32') app.setAppUserModelId('app.studymate.widget.v142');
    importLegacyData();
    bindIpc();
    createWindow();
    createTray();

    /* 켜 둔 동안 5분마다 웹에 새 버전이 있는지 확인 (v1.4.2)
       — 웹에 새 화면을 올리면 앱을 끂다 켜지 않아도 5분 안에 저절로 바뀐다.
         다운로드(exe)는 다시 받지 않아도 된다. */
    const updateTimer = setInterval(() => {
      checkRemoteUpdate({ auto: true }).catch((err) =>
        console.log('[studymate] 자동 업데이트 확인 건너뜀', err && err.message));
    }, AUTO_UPDATE_MS);
    if (updateTimer.unref) updateTimer.unref();

    /* 설치한 앱(exe) 자체도 새 버전으로 (v1.4.7) — 켜고 20초 뒤, 그 뒤 6시간마다 GitHub 릴리스 확인 */
    const exeFirst = setTimeout(() => checkExeUpdate().catch(() => {}), 20 * 1000);
    const exeTimer = setInterval(() => checkExeUpdate().catch(() => {}), EXE_UPDATE_MS);
    if (exeFirst.unref) exeFirst.unref();
    if (exeTimer.unref) exeTimer.unref();

    app.on('activate', () => { if (!win) createWindow(); else showWindow(); });
  });

  app.on('before-quit', () => { quitting = true; flushPendingData(); saveState(); installPendingOnQuit(); });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') { quitting = true; app.quit(); } });
}
