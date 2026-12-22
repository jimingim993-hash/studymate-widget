/* v1.6.2 — 알림(alerts)이 기기 간 합치기에서 사라지거나 되살아나지 않는지 (창 없이, app.js 의 실제 함수로 확인)
   · 두 기기의 알림은 합쳐지고, 같은 알림은 더 나중에 고친 쪽(updatedAt)이 이긴다.
   · 지운 알림은 alertsDel 기록으로 막아 다른 기기의 예전 자료에서 되살아나지 않는다.
   · 구버전 앱(알림을 모르는 자료)과 합쳐도 이 기기의 알림이 살아남는다.
   · 잘못된 알림은 버리고, 같은 id 는 하나만, 30개까지만 둔다.
   node tools/test-alerts-sync.mjs */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const src = fs.readFileSync(path.resolve(import.meta.dirname, '..', 'app', 'app.js'), 'utf8');
function grab(name) {
  const i = src.indexOf(`function ${name}(`);
  if (i < 0) throw new Error('함수 없음: ' + name);
  let depth = 0;
  for (let k = src.indexOf('{', i); k < src.length; k++) {
    if (src[k] === '{') depth++;
    else if (src[k] === '}') { depth--; if (depth === 0) return src.slice(i, k + 1); }
  }
  throw new Error('괄호 안 맞음: ' + name);
}
const constLine = (name) => (src.match(new RegExp(`const ${name} = [^;]+;`)) || [])[0] || '';

const names = ['normDeleted', 'mergeDeleted', 'dropDeletedTodos', 'dropDeletedRecs', 'isDeletedSubject', 'unionTodos',
  'mergeTodoLog', 'unionList', 'creditedSec', 'mergeSessions', 'normPomo', 'unionStates',
  'normAlert', 'normAlerts', 'normAlertDel', 'mergeAlertDel', 'mergeAlerts'];
const code = [
  constLine('TODO_TOMB_MS'), constLine('SESSION_TOMB_MS'), constLine('SESSION_GAP_MS'),
  constLine('SESSION_MAX'), constLine('legacySessionId'), constLine('sessionIdOf'),
  constLine('POMO_FOCUS_MAX'), constLine('POMO_BREAK_MAX'),
  "const SUBJECT_ALL = '__all__';",
  ...names.map(grab),
  'this.api = { normAlerts, normAlert, mergeAlerts, mergeAlertDel, unionStates };'
].join('\n');
const ctx = {};
vm.runInNewContext(code, ctx);
const { normAlerts, normAlert, mergeAlerts, mergeAlertDel, unionStates } = ctx.api;

let ok = true;
const check = (label, cond, extra = '') => { console.log((cond ? 'PASS' : 'FAIL') + ' — ' + label + (extra ? '  ' + extra : '')); if (!cond) ok = false; };
const T = Date.now() - 60000;   // 지움 기록 정리(90일)에 걸리지 않도록 지금에 가까운 시각
const A = (id, time, text, rep, extra = {}) => Object.assign(
  { id, time, text, rep: rep || 'daily', on: true, done: false, created: T, updatedAt: T, lastFired: '' }, extra);

/* 1) 정리 — 잘못된 값은 버린다 */
check('1 잘못된 시간·빈 문구·id 없음은 버린다',
  normAlerts([
    A('a1', '25:00', 'bad time'), A('a2', '09:00', '   '), A('', '09:00', 'no id'),
    A('a3', '09:00', 'ok'), A('a3', '10:00', 'dup id'), { id: 'a4', time: '18:00', text: 'x'.repeat(80) }
  ]).length === 2,
  JSON.stringify(normAlerts([A('a3', '09:00', 'ok'), A('a3', '10:00', 'dup'), { id: 'a4', time: '18:00', text: 'x'.repeat(80) }]).map(a => [a.id, a.time, a.text.length])));
check('2 문구는 60자·시각은 HH:MM 모양만', normAlert({ id: 'b', time: '7:5', text: 'x' }) === null
  && normAlert({ id: 'b', time: '07:05', text: '  hi  ' }).time === '07:05'
  && normAlert({ id: 'b', time: '07:05', text: '  hi  ' }).text === 'hi'
  && normAlert({ id: 'b', time: '07:05', text: 'y'.repeat(90) }).text.length === 60);
check('3 기본값 — 반복은 daily · 켜짐', normAlerts([{ id: 'c', time: '09:00', text: 't' }])[0].rep === 'daily'
  && normAlerts([{ id: 'c', time: '09:00', text: 't' }])[0].on === true);

/* 2) 두 기기 합치기 */
const a = { alerts: [A('a1', '09:00', '아침', 'daily'), A('a2', '18:00', '저녁', 'once')], alertsDel: {} };
const b = { alerts: [A('a2', '18:00', '저녁', 'once'), A('a3', '22:00', '마무리', 'daily')], alertsDel: {} };
const m1 = unionStates(a, b);
check('4 두 기기의 알림이 모두 남는다', m1.alerts.map(x => x.id).join(',') === 'a1,a2,a3', m1.alerts.map(x => x.id).join(','));
const m2 = unionStates(b, a);
check('5 반대 순서로 합쳐도 같다', m2.alerts.map(x => x.id).join(',') === 'a1,a2,a3');

/* 같은 알림은 더 나중에 고친 쪽 */
const a2 = { alerts: [A('a1', '09:00', '아침 (고침)', 'daily', { updatedAt: T + 200 })], alertsDel: {} };
const b2 = { alerts: [A('a1', '09:00', '아침', 'daily', { updatedAt: T + 100 })], alertsDel: {} };
check('6 같은 알림은 updatedAt 이 더 나중인 쪽', unionStates(a2, b2).alerts[0].text === '아침 (고침)'
  && unionStates(b2, a2).alerts[0].text === '아침 (고침)');

/* 발동 기록(lastFired) */
const a3 = { alerts: [A('a1', '09:00', '아침', 'daily', { updatedAt: T + 400, lastFired: '2026-12-22T09:00' })], alertsDel: {} };
const b3 = { alerts: [A('a1', '09:00', '아침', 'daily', { updatedAt: T + 100, lastFired: '' })], alertsDel: {} };
check('7 울린 기록이 있는 쪽이 남는다', unionStates(a3, b3).alerts[0].lastFired === '2026-12-22T09:00'
  && unionStates(b3, a3).alerts[0].lastFired === '2026-12-22T09:00');

/* 3) 지운 알림은 되살아나지 않는다 */
const del = { alerts: [], alertsDel: { a1: T + 300 } };
const old = { alerts: [A('a1', '09:00', '아침', 'daily', { updatedAt: T + 100 })], alertsDel: {} };
check('8 지운 알림은 다른 기기의 예전 자료에서 안 되살아난다',
  unionStates(del, old).alerts.length === 0 && unionStates(old, del).alerts.length === 0
  && unionStates(del, old).alertsDel.a1 === T + 300 && unionStates(old, del).alertsDel.a1 === T + 300);
check('9 지운 뒤 다시 만든 알림(updatedAt 이 더 나중)은 남는다',
  unionStates(del, { alerts: [A('a1', '09:00', '아침 다시', 'daily', { updatedAt: T + 500 })], alertsDel: {} }).alerts.length === 1);

/* 4) 구버전 앱(알림을 모르는 자료)과 합쳐도 살아남는다 */
const legacy = { terms: {}, settingsAt: 1, settings: { mode: 'general' } };
check('10 구버전 자료를 기준으로 합쳐도 내 알림이 살아남는다',
  unionStates(legacy, a).alerts.length === 2 && unionStates(a, legacy).alerts.length === 2);

/* 5) 오래된 지움 기록은 정리 */
const oldDel = { alerts: [], alertsDel: { old1: Date.now() - 120 * 24 * 3600 * 1000, new1: Date.now() } };
const md = mergeAlertDel(oldDel.alertsDel, {});
check('11 90일 지난 지움 기록은 정리된다', !('old1' in md) && 'new1' in md);
check('12 mergeAlerts 는 30개까지만 둔다',
  mergeAlerts(Array.from({ length: 40 }, (_, i) => A('x' + i, '09:' + String(i).slice(-2).padStart(2, '0'), 't' + i)), [], {}, {}).length === 30);

console.log('\n' + (ok ? 'ALERTS SYNC ALL PASS' : 'SOME FAILED'));
process.exit(ok ? 0 : 1);
