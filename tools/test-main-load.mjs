/* Electron 없이 electron/main.js 의 화면 로드 흐름을 검증한다.
   A) 웹 로드 성공 → loadURL 만 호출, 창 표시
   B) 웹 로드 실패(오프라인) → 내장 app/index.html 로 폴백
   C) did-fail-load(네트워크 오류) → 폴백 1회 (중복 호출 없음)
   실행: node tools/test-main-load.mjs
*/
import { readFileSync } from 'node:fs';
import Module from 'node:module';
import path from 'node:path';
import vm from 'node:vm';

const MAIN = path.resolve(import.meta.dirname, '..', 'electron', 'main.js');

function makeFake({ loadURLRejects, failEvent, bridged = true }) {
  const calls = { loadURL: [], loadFile: [], events: {}, shown: 0, focused: 0 };
  const wcHandlers = {};
  const winHandlers = {};

  class WC {
    constructor() {
      this.session = { clearCache: () => Promise.resolve(true) };
      this.sent = [];
    }
    on(ev, cb) { wcHandlers[ev] = cb; }
    send(ch, ...a) { this.sent.push([ch, ...a]); }
    setWindowOpenHandler() {}
    executeJavaScript() { return Promise.resolve(this.bridged); }
  }

  class BW {
    constructor(opts) {
      this.opts = opts;
      this.webContents = new WC();
      this.webContents.bridged = bridged;
      this.visible = true;
      calls.loadURL.length = 0;
      calls.loadFile.length = 0;
    }
    setAlwaysOnTop() {}
    loadURL(url, opts) {
      calls.loadURL.push([url, opts]);
      return loadURLRejects ? Promise.reject(new Error('net::ERR_INTERNET_DISCONNECTED')) : Promise.resolve();
    }
    loadFile(file) { calls.loadFile.push(file); return Promise.resolve(); }
    once(ev, cb) { winHandlers['once:' + ev] = cb; }
    on(ev, cb) { winHandlers[ev] = cb; }
    show() { calls.shown++; }
    focus() { calls.focused++; }
    isVisible() { return this.visible; }
    isMinimized() { return false; }
    restore() {}
    getBounds() { return { x: 0, y: 0, width: 400, height: 740 }; }
    setBounds() {}
    isDestroyed() { return false; }
  }

  const electron = {
    app: {
      getPath: () => '/tmp/studymate-test',
      requestSingleInstanceLock: () => true,
      whenReady: () => Promise.resolve(),
      on() {}, quit() {}, setAppUserModelId() {}
    },
    BrowserWindow: BW,
    ipcMain: { handle() {}, on() {} },
    Tray: class { setToolTip() {} setContextMenu() {} on() {} },
    Menu: { buildFromTemplate: () => ({}) },
    screen: {
      getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1040 } }),
      getDisplayMatching: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1040 } })
    },
    nativeImage: { createFromPath: () => ({ isEmpty: () => true, resize: () => ({}) }), createEmpty: () => ({}) },
    Notification: class { static isSupported() { return false; } show() {} },
    shell: { openExternal() {} }
  };

  return { electron, calls, wcHandlers, winHandlers, failEvent };
}

async function run(name, opts, check) {
  const fake = makeFake(opts);
  const origLoad = Module._load;
  Module._load = function (req, parent, isMain) {
    if (req === 'electron') return fake.electron;
    return origLoad.call(this, req, parent, isMain);
  };
  const src = readFileSync(MAIN, 'utf8');
  const mod = new Module(MAIN, null);
  mod.filename = MAIN;
  mod.paths = Module._nodeModulePaths(path.dirname(MAIN));
  mod._compile(src, MAIN); // app.whenReady().then(...) 실행

  await new Promise((r) => setTimeout(r, 30));
  if (opts.failEvent) {
    // did-fail-load 시뮬레이션
    fake.wcHandlers['did-fail-load']?.({}, -105, 'ERR_NAME_NOT_RESOLVED',
      'https://jimingim993-hash.github.io/studymate-widget/', true);
    await new Promise((r) => setTimeout(r, 20));
  }
  // 웹 페이지 로드 완료 → preload 브리지 확인
  fake.wcHandlers['did-finish-load']?.();
  await new Promise((r) => setTimeout(r, 30));
  // ready-to-show
  fake.winHandlers['once:ready-to-show']?.();
  Module._load = origLoad;
  const result = check(fake.calls, fake);
  console.log(`${result ? 'PASS' : 'FAIL'} — ${name}:`, JSON.stringify({
    loadURL: fake.calls.loadURL.map((x) => x[0]),
    loadFile: fake.calls.loadFile.map((x) => path.basename(x)),
    shown: fake.calls.shown, focused: fake.calls.focused
  }));
  return result;
}

const REMOTE = 'https://jimingim993-hash.github.io/studymate-widget/';
let ok = true;

ok = await run('A) 웹 로드 성공', { loadURLRejects: false }, (c) => {
  return c.loadURL.length === 1 && c.loadURL[0][0] === REMOTE && c.loadFile.length === 0 && (c.shown + c.focused) >= 1;
}) && ok;

ok = await run('B) 웹 로드 실패 → 내장 폴백', { loadURLRejects: true }, (c) => {
  return c.loadURL.length === 1 && c.loadFile.length === 1 && c.loadFile[0].endsWith(path.join('app', 'index.html'));
}) && ok;

ok = await run('C) did-fail-load → 폴백 1회', { loadURLRejects: false, failEvent: true }, (c) => {
  return c.loadFile.length === 1 && c.loadFile[0].endsWith(path.join('app', 'index.html'));
}) && ok;

ok = await run('D) 웹에 브리지가 없으면 내장으로 폴백', { loadURLRejects: false, bridged: false }, (c) => {
  return c.loadURL.length === 1 && c.loadFile.length === 1 && c.loadFile[0].endsWith(path.join('app', 'index.html'));
}) && ok;

ok = await run('E) 브리지 정상 → 웹 유지', { loadURLRejects: false, bridged: true }, (c) => {
  return c.loadURL.length === 1 && c.loadFile.length === 0;
}) && ok;

console.log(ok ? '\nALL PASS' : '\nSOME FAILED');
process.exit(ok ? 0 : 1);
