'use strict';

const { app, BrowserWindow, ipcMain, Tray, Menu, screen, nativeImage, Notification } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const WIN_W = 400;
const WIN_H = 740;
const MINI_W = 64;
const MINI_H = 246;

/* 실행할 때마다 최신 웹 버전을 불러온다 — app/만 고쳐 배포해도 exe를 다시 받지 않아도 된다.
   인터넷이 없거나 로드에 실패하면 내장된 app/index.html 로 조용히 넘어간다. */
const REMOTE_URL = 'https://jimingim993-hash.github.io/studymate-widget/';
const LOCAL_INDEX = path.join(__dirname, '..', 'app', 'index.html');

let win = null;
let tray = null;
let quitting = false;
let collapsed = false;
let pinned = false;
let normalBounds = null;
let trayHintShown = false;
let usingLocalBuild = false;      // 내장 버전으로 실행 중인지
let windowShown = false;

const DATA_DIR = app.getPath('userData');
const DATA_FILE = path.join(DATA_DIR, 'studymate-data.json');
const STATE_FILE = path.join(DATA_DIR, 'window-state.json');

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
  writeJSON(STATE_FILE, { bounds: b, pinned, collapsed });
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
    title: '공부메이트',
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
    if (st.collapsed) setCollapsed(true);
    if (pinned) win.webContents.send('pin-changed', true);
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

  /* 웹 페이지에 preload 브리지(window.studymate)가 붙었는지 확인.
     붙지 않았다면 기록이 엉키지 않도록 내장 버전으로 넘어간다. */
  win.webContents.on('did-finish-load', async () => {
    if (usingLocalBuild || !win || win.isDestroyed()) return;
    try {
      const bridged = await win.webContents.executeJavaScript(
        '!!(window.studymate && window.studymate.load && window.studymate.save)'
      );
      if (!bridged) loadLocalBuild('preload 브리지가 연결되지 않음');
    } catch (err) {
      loadLocalBuild('preload 확인 실패');
    }
  });

  win.on('close', (e) => {
    if (quitting) return;
    e.preventDefault();
    hideToTray();
  });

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

/* ── 화면 로드: 웹(최신) 우선 · 실패하면 내장 ─────────────── */
function loadLatest() {
  if (!win || win.isDestroyed()) return;
  usingLocalBuild = false;
  const ses = win.webContents.session;
  // HTTP 캐시를 비워 새로 배포된 화면을 바로 받는다 (서비스 워커도 네트워크 우선)
  ses.clearCache().catch(() => {}).finally(() => {
    if (!win || win.isDestroyed()) return;
    win.loadURL(REMOTE_URL, { extraHeaders: 'pragma: no-cache\ncache-control: no-cache\n' })
      .catch((err) => loadLocalBuild((err && err.message) || 'loadURL 실패'));
  });
}

function loadLocalBuild(reason) {
  if (!win || win.isDestroyed() || usingLocalBuild) return;
  usingLocalBuild = true;
  console.log('[studymate] 오프라인 모드 — 내장 app/으로 실행:', reason);
  win.loadFile(LOCAL_INDEX).catch((err) => console.error('[studymate] 내장 버전 로드 실패', err));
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
  win.focus();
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
    { label: '공부메이트 열기', click: () => showWindow() },
    { label: collapsed ? '펼치기' : '오른쪽 끝에 접기', click: () => { showWindow(); setCollapsed(!collapsed); } },
    { type: 'separator' },
    { label: '항상 위에 고정', type: 'checkbox', checked: pinned, click: (item) => setPinned(item.checked) },
    { type: 'separator' },
    { label: '종료', click: () => { quitting = true; app.quit(); } }
  ]));
}

function createTray() {
  tray = new Tray(trayImage());
  tray.setToolTip('공부메이트 · StudyMate');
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
}

/* ── 앱 ───────────────────────────────────── */
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => showWindow());

  app.whenReady().then(() => {
    if (process.platform === 'win32') app.setAppUserModelId('app.studymate.widget');
    bindIpc();
    createWindow();
    createTray();

    app.on('activate', () => { if (!win) createWindow(); else showWindow(); });
  });

  app.on('before-quit', () => { quitting = true; saveState(); });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
}
