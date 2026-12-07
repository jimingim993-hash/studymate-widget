/* v1.5.2 — exe 업데이트 도우미(PowerShell) 점검
   main.js 의 psQuote·buildInstallerScript 를 그대로 꺼내 스크립트를 만들고,
   Windows 에서는 가짜 설치 파일(where.exe)로 실제로 돌려 '기다림→설치 2회 시도→로그'가 되는지 본다. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';

const src = fs.readFileSync(new URL('../electron/main.js', import.meta.url), 'utf8');
const grab = (name) => {
  const i = src.indexOf(`function ${name}(`);
  if (i < 0) throw new Error(name + ' 없음');
  let depth = 0, j = src.indexOf('{', i);
  for (; j < src.length; j++) { if (src[j] === '{') depth++; else if (src[j] === '}' && --depth === 0) break; }
  return src.slice(i, j + 1);
};
const ctx = {};
vm.runInNewContext(grab('psQuote') + '\n' + grab('buildInstallerScript') + '\nthis.b = buildInstallerScript; this.q = psQuote;', ctx);
let fail = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };

ok(ctx.q("a'b") === "'a''b'", '작은따옴표 이스케이프');
const s = ctx.b('C:\t\Setup.exe', 'C:\p\StudyMate.exe', true, 'C:\t\log.txt');
ok(s.includes("'/S','/currentuser'") && !s.includes('--force-run'), '조용히 설치, --force-run 없음(중복 실행 방지)');
ok(/Mine\)/.test(s) && s.includes('Start-Sleep -Milliseconds 500'), '앱이 다 꺼질 때까지 기다림');
ok(s.includes("Start-Process -FilePath $exe"), 'relaunch=true 면 다시 켬');
ok(!ctx.b('a', 'b', false, 'c').includes('Start-Process -FilePath $exe'), 'relaunch=false 면 안 켬');
ok(/runInstallerAfterExit\(file, true\);\s*quitApp\(\);/.test(src), '지금 업데이트 → 도우미 먼저 띄우고 종료');
ok(src.includes('installPendingOnQuit();') && /before-quit[^\n]*installPendingOnQuit/.test(src), '끌 때 업데이트 연결');

if (process.platform === 'win32') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-upd-'));
  const log = path.join(dir, "lo'g.txt");
  const script = ctx.b('C:\Windows\System32\where.exe', path.join(dir, 'NoSuch', 'StudyMate.exe'), false, log);
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
    '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { timeout: 60000 });
  const out = fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '';
  ok(r.status === 0, 'PowerShell 도우미 실행 (exit ' + r.status + ')');
  ok((out.match(/install exit=/g) || []).length === 2, '설치 실패 시 한 번 더 시도');
  ok(out.includes('no relaunch'), '로그 기록');
  fs.rmSync(dir, { recursive: true, force: true });
}
if (fail) { console.error(fail + ' FAIL'); process.exit(1); }
console.log('exe updater ALL PASS');
