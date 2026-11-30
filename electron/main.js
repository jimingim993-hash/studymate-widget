'use strict';

const { app, BrowserWindow, ipcMain, Tray, Menu, screen, nativeImage, Notification, net } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const APP_VERSION = '1.4.1';

const WIN_W = 400;
const WIN_H = 740;
const MINI_W = 64;
const MINI_H = 246;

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
const UPDATE_CHECK_TIMEOUT = 4000;

let win = null;
let tray = null;
let quitting = false;
let collapsed = false;
let pinned = false;
let normalBounds = null;
let trayHintShown = false;
let usingLocalBuild = false;      // 내장 버전으로 실행 중인지
let windowShown = false;
let versionNoticeShown = false;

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

function saveState() {
  if (!win) return;
  const b = collapsed ? (normalBounds || defaultBounds()) : win.getBounds();
  writeJSON(STATE_FILE, { bounds: b, pinned, collapsed, versionSeen: APP_VERSION });
}

/* ── 창 ───────────────────────────────────── */
function createWindow() {
  const st = readJSON(STATE_FILE, {});
  const b = Object.assign(defaultBounds(), st.bounds || {});
  pinned = !!st.pinned;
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

  /* 네트워크가 느려 첫 화면이 늦어도 창은 일정 시간 뒤에 무조건 보여 준다 */
  const showTimer = setTimeout(() => showWindow(), 8000);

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
     하나라도 어긋나면 내장 v1.4.1 화면으로 되돌린다 (예전 캐시·예전 배포 방지). */
  win.webContents.on('did-finish-load', async () => {
    if (!win || win.isDestroyed()) return;
    /* 화면이 뜬 직후 키보드 입력을 바로 받을 수 있게 포커스를 다시 잡는다 */
    if (win.isVisible()) focusWindow();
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
    if (quitting) return;
    e.preventDefault();
    hideToTray();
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

  win.on('moved', () => { if (!collapsed) saveState(); });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) require('electron').shell.openExternal(url);
    return { action: 'deny' };
  });
}

function setCollapsed(next) {
  if (!win || next === collapsed) return;
  if (next) {
    normalBounds = win.getBounds();
    const d = screen.getDisplayMatching(normalBounds).workArea;
    win.setBounds({
      x: d.x + d.width - MINI_W,
      y: Math.round(d.y + d.height / 2 - MINI_H / 2),
      width: MINI_W,
      height: MINI_H
    });
  } else {
    const b = normalBounds || defaultBounds();
    win.setBounds(b);
  }
  collapsed = next;
  if (win.webContents) win.webContents.send('collapsed', collapsed);
  saveState();
}

function setPinned(next) {
  pinned = !!next;
  if (win) win.setAlwaysOnTop(pinned, 'floating');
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

/* ── 화면 로드: 내장(1.3.3) 먼저 → 웹에 더 새 버전 있으면 교체 ───────── */
async function loadLatest() {
  if (!win || win.isDestroyed()) return;
  await resetSessionStorage();
  if (!win || win.isDestroyed()) return;
  // ① 내장 app/ — 네트워크·캐시 상태와 무관하게 항상 과목·학기·명언 화면
  loadLocalBuild(`내장 v${APP_VERSION} 화면`);
  // ② 뒤에서 웹 배포본이 더 새 버전인지 확인 (있으면 그 화면으로)
  checkRemoteUpdate().catch((err) => console.log('[studymate] 웹 버전 확인 건너뜀', err && err.message));
}

async function hardReload() {
  if (!win || win.isDestroyed()) return;
  usingLocalBuild = false;
  await loadLatest();
}

function loadLocalBuild(reason) {
  if (!win || win.isDestroyed() || usingLocalBuild) return;
  usingLocalBuild = true;
  console.log('[studymate] 내장 화면으로 실행:', reason);
  win.loadFile(LOCAL_INDEX).catch((err) => console.error('[studymate] 내장 버전 로드 실패', err));
}

/* 웹 배포본의 버전 표시(data-app-version)를 읽어 내장보다 새로울 때만 넘어간다 */
async function checkRemoteUpdate() {
  if (!win || win.isDestroyed()) return;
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
  if (!version) return;
  if (compareVersion(version, APP_VERSION) <= 0) {
    console.log(`[studymate] 웹 버전 ${version} ≤ 내장 ${APP_VERSION} — 내장 화면 유지`);
    return;
  }
  if (!win || win.isDestroyed()) return;
  console.log(`[studymate] 웹에 더 새 버전 ${version} 있음 — 웹 화면으로 전환`);
  usingLocalBuild = false;
  win.loadURL(REMOTE_URL, { extraHeaders: 'pragma: no-cache\r\ncache-control: no-cache\r\n' })
    .catch((err) => loadLocalBuild(`웹 버전 로드 실패: ${(err && err.message) || ''}`));
}

/* 창을 보여 주고, 창·웹 콘텐츠 양쪽에 키보드 포커스를 확실히 준다 */
function focusWindow() {
  if (!win || win.isDestroyed()) return;
  try {
    if (win.isMinimized()) win.restore();
    win.show();
    win.moveTop();
    win.focus();
    if (win.webContents) win.webContents.focus();
  } catch (err) {
    console.error('[studymate] focus failed', err);
  }
}

function showWindow() {
  if (!win) {
    createWindow();
    return;
  }
  if (collapsed) setCollapsed(false);
  if (win.isMinimized()) win.restore();
  if (!win.isVisible()) win.show();
  if (!windowShown) windowShown = true;
  focusWindow();
}

function hideToTray() {
  if (!win) return;
  win.hide();
  if (!trayHintShown && Notification.isSupported()) {
    trayHintShown = true;
    new Notification({
      title: '공부메이트는 트레이에 있어요',
      body: '오른쪽 아래 트레이 아이콘을 눌러 다시 열 수 있어요. 타이머는 계속 흐릅니다.'
    }).show();
  }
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

function refreshTrayMenu() {
  if (!tray) return;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: `공부메이트 v${APP_VERSION} 열기`, click: () => showWindow() },
    { label: collapsed ? '펼치기' : '오른쪽 끝에 접기', click: () => { showWindow(); setCollapsed(!collapsed); } },
    { type: 'separator' },
    { label: '항상 위에 고정', type: 'checkbox', checked: pinned, click: (item) => setPinned(item.checked) },
    { label: '화면 새로고침 (F5)', click: () => hardReload() },
    { type: 'separator' },
    { label: '종료', click: () => { quitting = true; app.quit(); } }
  ]));
}

function createTray() {
  tray = new Tray(trayImage());
  tray.setToolTip(`공부메이트 · StudyMate v${APP_VERSION}`);
  refreshTrayMenu();
  tray.on('click', () => {
    if (!win) return createWindow();
    if (win.isVisible() && !collapsed) win.hide();
    else showWindow();
  });
  tray.on('double-click', () => showWindow());
}

/* ── IPC ──────────────────────────────────── */
function bindIpc() {
  ipcMain.handle('data:load', () => readText(DATA_FILE));

  let saveTimer = null;
  let pending = null;
  ipcMain.on('data:save', (_e, json) => {
    pending = json;
    if (saveTimer) return;
    saveTimer = setTimeout(() => {
      saveTimer = null;
      if (typeof pending === 'string') {
        try { writeJSON(DATA_FILE, JSON.parse(pending || '{}')); }
        catch (err) { console.error('[studymate] bad data', err); }
      }
      pending = null;
    }, 250);
  });

  ipcMain.on('win:collapse', (_e, v) => setCollapsed(!!v));
  ipcMain.handle('win:isCollapsed', () => collapsed);
  ipcMain.handle('win:togglePin', () => { setPinned(!pinned); return pinned; });
  ipcMain.handle('win:isPinned', () => pinned);
  ipcMain.on('win:hide', () => hideToTray());
  ipcMain.on('app:quit', () => { quitting = true; app.quit(); });
  ipcMain.handle('app:dataPath', () => DATA_DIR);
  ipcMain.handle('app:version', () => APP_VERSION);
}

/* ── 앱 ───────────────────────────────────── */
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => showWindow());

  app.whenReady().then(() => {
    if (process.platform === 'win32') app.setAppUserModelId('app.studymate.widget.v141');
    importLegacyData();
    bindIpc();
    createWindow();
    createTray();

    app.on('activate', () => { if (!win) createWindow(); else showWindow(); });
  });

  app.on('before-quit', () => { quitting = true; saveState(); });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
}
