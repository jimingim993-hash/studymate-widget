/* Electron 없이 electron/main.js 의 화면 로드 흐름을 검증한다 (1.3.3).
   A) 기본: 웹 버전 확인 전에 내장 app/ 화면을 먼저 띄운다 (과목·할 일·명언 무조건 표시)
   B) 웹에 더 새 버전이 있으면 웹 화면으로 전환
   C) 웹이 같은/낡은 버전이면 내장 화면 유지
   D) 웹 화면에 과목 카드·버전 표시가 없으면 내장으로 폴백 (예전 캐시 방지)
   E) preload 브리지가 없으면 내장으로 폴백
   F) 구버전(%APPDATA%\StudyMate) 공부 기록을 새 폴더로 한 번 가져온다
   I) 저장된 창 위치가 모니터 밖이면 기본 위치로 복구한다 (v1.4.2 — '안 뜨는 앱')
   J) 화면 안 위치는 그대로 쓴다
   K) ×(닫기) → 트레이로 숨기지 않고 앱을 완전히 종료한다 (v1.4.2)
   L) 두 번째 실행(second-instance) → 숨김·최소화를 풀고 창을 다시 띄운다
   M) 켜 둔 동안 5분마다 확인 → 웹에 새 버전이 생기면 자동 전환 (v1.4.2)
   N) 5분 확인에서 같은 버전이면 새로고침하지 않는다
   O) 이미 웹 화면이면 같은 버전 재확인은 건너뛴다
   P) F5(강제 새로고침) → 캐시를 비우고 새 버전 화면으로
   실행: node tools/test-main-load.mjs
*/
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import Module from 'node:module';
import os from 'node:os';
import path from 'node:path';

const MAIN = path.resolve(import.meta.dirname, '..', 'electron', 'main.js');
const REMOTE = 'https://jimingim993-hash.github.io/studymate-widget/';
const APP_VERSION = '1.4.30';
/* '더 새 웹 버전' 표본 — 버전을 올릴 때마다 손대지 않게 APP_VERSION 다음 패치로 만든다 */
const NEWER = APP_VERSION.replace(/^(\d+)\.(\d+)\.(\d+)$/, (m, a, b, c) => `${a}.${b}.${Number(c) + 1}`);

const wait = (ms = 30) => new Promise((r) => setTimeout(r, ms));

function makeFake({ appData, remoteVersion = null, loadURLRejects = false, page = null }) {
  let currentRemote = remoteVersion;
  const calls = { loadURL: [], loadFile: [], shown: 0, focused: 0, wcFocused: 0, moveTop: 0, cleared: [], setPath: [], quit: 0, created: null, trayTemplates: [], loginSet: [], loginOpen: false, handles: {}, events: {} };
  const wcHandlers = {};
  const winHandlers = {};

  class WC {
    constructor() {
      this.currentURL = '';
      this.bridged = true;
      this.page = page;
      this.session = {
        clearCache: () => { calls.cleared.push('cache'); return Promise.resolve(true); },
        clearStorageData: (o) => { calls.cleared.push('storage:' + (o && o.storages ? o.storages.join(',') : '')); return Promise.resolve(true); },
        clearHostResolverCache: () => { calls.cleared.push('dns'); return Promise.resolve(true); }
      };
      this.sent = [];
    }
    on(ev, cb) { wcHandlers[ev] = cb; }
    once(ev, cb) { wcHandlers['once:' + ev] = cb; }
    send(ch, ...a) { this.sent.push([ch, ...a]); }
    setWindowOpenHandler() {}
    focus() { calls.wcFocused++; }
    getURL() { return this.currentURL; }
    executeJavaScript() { return Promise.resolve(this.bridged); }
  }

  class BW {
    constructor(opts) {
      this.opts = opts;
      this.bounds = { x: opts.x, y: opts.y, width: opts.width, height: opts.height };
      this.visible = true;
      this.minimized = false;
      calls.created = { ...this.bounds };
      calls.bw = this;
      this.webContents = new WC();
      this.webContents.bridged = page === null
        ? { bridge: true, version: APP_VERSION, subjects: true }
        : page;
    }
    setAlwaysOnTop() {}
    loadURL(url) {
      calls.loadURL.push([url]);
      this.webContents.currentURL = url;
      return loadURLRejects ? Promise.reject(new Error('net::ERR_INTERNET_DISCONNECTED')) : Promise.resolve();
    }
    loadFile(file) {
      calls.loadFile.push(file);
      this.webContents.currentURL = 'file://' + file;
      return Promise.resolve();
    }
    once(ev, cb) { winHandlers['once:' + ev] = cb; }
    on(ev, cb) { winHandlers[ev] = cb; }
    show() { calls.shown++; this.visible = true; }
    focus() { calls.focused++; }
    moveTop() { calls.moveTop++; }
    isFocusable() { return true; }
    hide() { this.visible = false; }
    isVisible() { return this.visible; }
    isMinimized() { return this.minimized; }
    restore() { this.minimized = false; }
    getBounds() { return { ...this.bounds }; }
    setBounds(b) { this.bounds = { ...this.bounds, ...b }; calls.setBounds = this.bounds; }
    isDestroyed() { return false; }
  }

  const appHandlers = {};
  const displays = [{ workArea: { x: 0, y: 0, width: 1920, height: 1040 } }];

  const electron = {
    app: {
      getPath: (name) => (name === 'appData' ? appData : path.join(appData, 'userdata')),
      setPath: (name, p) => { calls.setPath.push([name, p]); },
      requestSingleInstanceLock: () => true,
      whenReady: () => Promise.resolve(),
      on(ev, cb) { appHandlers[ev] = cb; },
      quit() { calls.quit++; },
      setAppUserModelId() {},
      isPackaged: true,
      /* 컴퓨터 켜면 자동 실행 (v1.4.20) — 실제 레지스트리 대신 기억만 한다 */
      getLoginItemSettings: () => ({ openAtLogin: calls.loginOpen }),
      setLoginItemSettings: (o) => { calls.loginSet.push({ ...o }); calls.loginOpen = !!o.openAtLogin; }
    },
    BrowserWindow: BW,
    ipcMain: {
      handle(ch, fn) { calls.handles[ch] = fn; },
      on(ch, fn) { calls.events[ch] = fn; }
    },
    Tray: class {
      setToolTip() {}
      setContextMenu(menu) { calls.trayTemplates.push(menu && menu.template ? menu.template : []); }
      on() {}
    },
    Menu: { buildFromTemplate: (tpl) => ({ template: tpl }) },
    screen: {
      getPrimaryDisplay: () => displays[0],
      getAllDisplays: () => displays,
      getDisplayMatching: () => displays[0]
    },
    nativeImage: { createFromPath: () => ({ isEmpty: () => true, resize: () => ({}) }), createEmpty: () => ({}) },
    Notification: class { static isSupported() { return false; } show() {} },
    shell: { openExternal() {} }
  };

  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    if (!currentRemote) throw new Error('offline');
    return { ok: true, text: async () => `<html data-app-version="${currentRemote}">` };
  };

  return {
    electron, calls, wcHandlers, winHandlers, appHandlers, displays,
    get window() { return calls.bw || null; },
    setRemote: (v) => { currentRemote = v; },
    restoreFetch: () => { globalThis.fetch = origFetch; }
  };
}

async function run(name, opts, check) {
  const appData = mkdtempSync(path.join(os.tmpdir(), 'studymate-test-'));
  const legacyDir = path.join(appData, 'StudyMate');
  if (opts.legacyData) {
    mkdirSync(legacyDir, { recursive: true });
    writeFileSync(path.join(legacyDir, 'studymate-data.json'), opts.legacyData, 'utf8');
  }
  if (opts.windowState) {
    const dir = path.join(appData, 'StudyMate-gen2');
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, 'window-state.json'), JSON.stringify(opts.windowState), 'utf8');
  }

  const fake = makeFake({ ...opts, appData });
  const intervals = [];
  const origSetInterval = globalThis.setInterval;
  globalThis.setInterval = (fn, ms, ...a) => {
    intervals.push({ fn, ms });
    return { unref() {}, ref() {} };          // 테스트가 실제 5분을 기다리지 않게
  };
  fake.intervals = intervals;
  fake.tickAuto = async () => {
    const it = intervals.find((x) => x.ms >= 5 * 60 * 1000);
    if (!it) return false;
    it.fn();
    await wait(160);
    return true;
  };
  const origLoad = Module._load;
  Module._load = function (req, parent, isMain) {
    if (req === 'electron') return fake.electron;
    return origLoad.call(this, req, parent, isMain);
  };
  /* 자동 실행은 Windows·macOS 전용이라, 어느 CI/PC 에서 돌려도 같은 길을 타도록 잠깐 win32 로 */
  const origPlatform = Object.getOwnPropertyDescriptor(process, 'platform');
  try { Object.defineProperty(process, 'platform', { value: 'win32', configurable: true }); } catch (e) {}
  const src = readFileSync(MAIN, 'utf8');
  const mod = new Module(MAIN, null);
  mod.filename = MAIN;
  mod.paths = Module._nodeModulePaths(path.dirname(MAIN));
  try { mod._compile(src, MAIN); } catch (e) { throw e; }

  await wait(60);                       // loadLatest(): 세션 청소 → 내장 로드 → 웹 버전 확인
  fake.wcHandlers['did-finish-load']?.();  // 웹 화면(전환된 경우) 로드 완료
  await wait(40);
  fake.winHandlers['once:ready-to-show']?.();
  if (opts.after) await opts.after(fake);
  globalThis.setInterval = origSetInterval;
  Module._load = origLoad;
  try { Object.defineProperty(process, 'platform', origPlatform); } catch (e) {}
  fake.restoreFetch();

  const result = check(fake.calls, { appData });
  console.log(`${result ? 'PASS' : 'FAIL'} — ${name}:`, JSON.stringify({
    loadURL: fake.calls.loadURL.map((x) => x[0]),
    loadFile: fake.calls.loadFile.map((x) => path.basename(x)),
    cleared: fake.calls.cleared,
    shown: fake.calls.shown
  }));
  return result;
}

const dataDirOf = (appData) => path.join(appData, 'StudyMate-gen2', 'studymate-data.json');
const loadedLocalLast = (c) => c.loadFile.length > 0 && c.loadFile[c.loadFile.length - 1].endsWith(path.join('app', 'index.html'));

let ok = true;

ok = await run('A) 기본 → 내장 먼저 · 웹 버전 같으면 내장 유지', { remoteVersion: APP_VERSION }, (c) => {
  return c.loadFile.length === 1 && loadedLocalLast(c) && c.loadURL.length === 0 && (c.shown + c.focused) >= 1
    && c.cleared.some((x) => x.includes('serviceworkers'));
}) && ok;

ok = await run('B) 웹에 더 새 버전 → 웹 화면으로 전환', { remoteVersion: NEWER }, (c) => {
  return c.loadFile.length === 1 && c.loadURL.length === 1 && c.loadURL[0][0] === REMOTE;
}) && ok;

ok = await run('C) 웹이 낡은 버전(1.0.3) → 내장 유지', { remoteVersion: '1.0.3' }, (c) => {
  return c.loadFile.length === 1 && c.loadURL.length === 0;
}) && ok;

ok = await run('D) 웹 화면에 과목 카드·버전 표시 없음 → 내장으로 폴백', {
  remoteVersion: NEWER,
  page: { bridge: true, version: '1.0.3', subjects: false }
}, (c) => {
  return c.loadURL.length === 1 && c.loadFile.length === 2 && loadedLocalLast(c);
}) && ok;

ok = await run('E) preload 브리지 없음 → 내장으로 폴백', {
  remoteVersion: NEWER,
  page: { bridge: false, version: NEWER, subjects: true }
}, (c) => {
  return c.loadURL.length === 1 && c.loadFile.length === 2 && loadedLocalLast(c);
}) && ok;

const legacy = JSON.stringify({ settings: { wage: 10320 }, terms: {}, memos: ['옛 기록'] });
ok = await run('F) 구버전 기록을 새 폴더로 가져옴', { remoteVersion: null, legacyData: legacy }, (c, { appData }) => {
  const dest = dataDirOf(appData);
  return existsSync(dest) && readFileSync(dest, 'utf8') === legacy
    && c.setPath.some(([n, p]) => n === 'userData' && p.endsWith('StudyMate-gen2'));
}) && ok;

ok = await run('G) 웹 확인 실패(offline) → 내장 화면 그대로', { remoteVersion: null }, (c) => {
  return c.loadFile.length === 1 && c.loadURL.length === 0;
}) && ok;

ok = await run('H) 창이 뜰 때 창·웹 콘텐츠 포커스 (v1.3.2 입력 보장)', { remoteVersion: APP_VERSION }, (c) => {
  return c.focused >= 1 && c.wcFocused >= 1 && c.shown >= 1;
}) && ok;

/* v1.4.2 — 저장된 창 위치가 화면 밖이면 기본 위치로 (지민 님 '아예 안 뜬다' 대응) */
ok = await run('I) 저장된 창 위치가 모니터 밖 → 기본 위치로 복구', {
  remoteVersion: APP_VERSION,
  windowState: { bounds: { x: 9000, y: 4200, width: 400, height: 740 }, pinned: false }
}, (c) => {
  return !!c.created && c.created.x >= 0 && c.created.x + c.created.width <= 1920
    && c.created.y >= 0 && c.created.y + c.created.height <= 1040;
}) && ok;

ok = await run('J) 화면 안 위치는 그대로 사용', {
  remoteVersion: APP_VERSION,
  windowState: { bounds: { x: 120, y: 160, width: 400, height: 740 }, pinned: true }
}, (c) => !!c.created && c.created.x === 120 && c.created.y === 160) && ok;

/* v1.4.2 — ×(닫기)는 트레이 숨김이 아니라 완전 종료 */
ok = await run('K) × 닫기 → 완전 종료(app.quit)', {
  remoteVersion: APP_VERSION,
  after: (fake) => {
    const ev = { prevented: 0, preventDefault() { this.prevented++; } };
    fake.winHandlers['close']?.(ev);
    fake.calls.closePrevented = ev.prevented;
  }
}, (c) => c.quit >= 1 && c.closePrevented === 1) && ok;

/* v1.4.2 — 두 번째 실행 = 숨김·최소화를 풀고 다시 띄운다 */
ok = await run('L) 두 번째 실행 → 숨긴 창을 다시 띄움', {
  remoteVersion: APP_VERSION,
  after: (fake) => {
    const w = fake.window;
    w.visible = false;
    w.minimized = true;
    fake.appHandlers['second-instance']?.();
  }
}, (c) => !!c.bw && c.bw.isVisible() === true && c.bw.isMinimized() === false) && ok;

/* v1.4.2 — 다운로드는 한 번, 그 뒤로는 웹에 올리면 자동 업데이트 */
ok = await run('M) 5분마다 확인 → 새 버전이 생기면 자동 전환', {
  remoteVersion: APP_VERSION,
  after: async (fake) => {
    fake.setRemote(NEWER);
    await fake.tickAuto();
  }
}, (c) => c.loadURL.length === 1 && c.loadURL[0][0] === REMOTE
   && c.cleared.filter((x) => x.includes('serviceworkers')).length >= 2) && ok;

ok = await run('N) 5분 확인에서 같은 버전이면 새로고침 없음', {
  remoteVersion: APP_VERSION,
  after: async (fake) => { await fake.tickAuto(); await fake.tickAuto(); }
}, (c) => c.loadURL.length === 0 && c.loadFile.length === 1) && ok;

ok = await run('O) 이미 웹 화면이면 같은 버전 재확인은 건너뜀', {
  remoteVersion: NEWER,
  after: async (fake) => { await fake.tickAuto(); await fake.tickAuto(); }
}, (c) => c.loadURL.length === 1) && ok;

ok = await run('P) F5 → 캐시 비우고 새 버전 화면으로', {
  remoteVersion: APP_VERSION,
  after: async (fake) => {
    fake.setRemote(NEWER);
    const ev = { prevented: 0, preventDefault() { this.prevented++; } };
    fake.wcHandlers['before-input-event'](ev, { type: 'keyDown', key: 'F5' });
    await wait(240);
  }
}, (c) => c.loadURL.length === 1 && c.loadURL[0][0] === REMOTE
   && c.cleared.filter((x) => x.includes('serviceworkers')).length >= 2) && ok;

/* v1.4.20 — 트레이 우클릭 메뉴 정리 */
ok = await run('Q) 트레이 메뉴 — 꺼내기·화면 끝에 넣기·자동 실행·항상 위·새로고침·완전히 끄기', {
  remoteVersion: APP_VERSION
}, (c) => {
  const tpl = c.trayTemplates[c.trayTemplates.length - 1] || [];
  const labels = tpl.filter((x) => x.label).map((x) => x.label);
  const seps = tpl.filter((x) => x.type === 'separator').length;
  return labels.join('|') === '꺼내기|화면 끝에 넣기|컴퓨터 켜면 자동 실행|항상 위에 고정|화면 새로고침 (F5)|완전히 끄기'
    && seps === 2
    && tpl.find((x) => x.label === '컴퓨터 켜면 자동 실행').type === 'checkbox'
    && tpl.find((x) => x.label === '항상 위에 고정').type === 'checkbox';
}) && ok;

/* v1.4.20 — 컴퓨터 켜면 자동 실행: IPC 로 켜고 끄면 트레이 체크도 따라온다 */
ok = await run('R) 자동 실행 IPC — 켬/끔 + 트레이 체크 상태 + 로그인 항목 등록', {
  remoteVersion: APP_VERSION,
  after: async (fake) => {
    const on = await fake.calls.handles['app:setAutoStart'](null, true);
    fake.calls.autoOn = on && on.openAtLogin;
    const tplOn = fake.calls.trayTemplates[fake.calls.trayTemplates.length - 1] || [];
    fake.calls.trayCheckedOn = (tplOn.find((x) => x.label === '컴퓨터 켜면 자동 실행') || {}).checked;
    const got = await fake.calls.handles['app:getAutoStart']();
    fake.calls.gotOn = got && got.openAtLogin;
    await fake.calls.handles['app:setAutoStart'](null, false);
    const tplOff = fake.calls.trayTemplates[fake.calls.trayTemplates.length - 1] || [];
    fake.calls.trayCheckedOff = (tplOff.find((x) => x.label === '컴퓨터 켜면 자동 실행') || {}).checked;
  }
}, (c) => c.autoOn === true && c.gotOn === true && c.trayCheckedOn === true && c.trayCheckedOff === false
   && c.loginSet.length === 2 && c.loginSet[0].openAtLogin === true && c.loginSet[1].openAtLogin === false
   && typeof c.loginSet[0].path === 'string' && c.loginSet[0].path.length > 0) && ok;

/* v1.4.20 — 접혀 있으면 트레이 메뉴가 '화면 끝에 넣음'으로 바뀌고 다시 넣을 수 없다 */
ok = await run('S) 접힌 상태 → 트레이 메뉴가 상태를 반영 (중복 동작 없음)', {
  remoteVersion: APP_VERSION,
  windowState: { bounds: { x: 120, y: 160, width: 400, height: 740 }, pinned: false, collapsed: true }
}, (c) => {
  const tpl = c.trayTemplates[c.trayTemplates.length - 1] || [];
  const item = tpl.find((x) => x.label === '화면 끝에 넣음');
  const na = tpl.find((x) => x.label === '화면 끝에 넣기');
  return !!item && item.enabled === false && !na;
}) && ok;

console.log(ok ? '\nALL PASS' : '\nSOME FAILED');
process.exit(ok ? 0 : 1);
