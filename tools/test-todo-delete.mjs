/* v1.4.27 — 지운 할 일이 동기화로 되살아나지 않는지 (창 없이, app.js 의 실제 함수로 확인)
   node tools/test-todo-delete.mjs */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const src = fs.readFileSync(path.resolve(import.meta.dirname, '..', 'app', 'app.js'), 'utf8');

function grab(name) {
  const i = src.indexOf(`function ${name}(`);
  if (i < 0) throw new Error('함수 없음: ' + name);
  let depth = 0, j = src.indexOf('{', i);
  for (let k = j; k < src.length; k++) {
    if (src[k] === '{') depth++;
    else if (src[k] === '}') { depth--; if (depth === 0) return src.slice(i, k + 1); }
  }
  throw new Error('괄호 안 맞음: ' + name);
}
const constLine = (name) => (src.match(new RegExp(`const ${name} = [^;]+;`)) || [])[0] || '';

const names = ['normDeleted', 'mergeDeleted', 'dropDeletedTodos', 'dropDeletedRecs', 'isDeletedSubject', 'unionTodos',
  'mergeTodoLog', 'unionList', 'creditedSec', 'mergeSessions', 'unionStates', 'normPomo',
  'normAlert', 'normAlerts', 'normAlertDel', 'mergeAlertDel', 'mergeAlerts'];
const code = [constLine('TODO_TOMB_MS'), constLine('SESSION_TOMB_MS'), constLine('SESSION_GAP_MS'),
  constLine('SESSION_MAX'), constLine('legacySessionId'), constLine('sessionIdOf'),
  constLine('POMO_FOCUS_MAX'), constLine('POMO_BREAK_MAX'), "const SUBJECT_ALL = '__all__';",
  ...names.map(grab), 'this.api = { normDeleted, unionStates, mergeSessions };'].join('\n');
const ctx = {};
vm.runInNewContext(code, ctx);
const { unionStates } = ctx.api;

let ok = true;
const check = (label, cond) => { console.log((cond ? 'PASS' : 'FAIL') + ' — ' + label); if (!cond) ok = false; };

const now = Date.now();
const todo = (id, text) => ({ id, text, done: false, created: now - 1000 });
const termWith = (todos, deleted, log) => ({
  t1: { id: 't1', name: '2026-2학기', subjects: [{ id: 's1', name: '청소년문화론', created: 1, todos }],
    freeTodos: [], days: { '2026-12-05': { seconds: 0, earned: 0, todoLog: log } }, total: {}, deleted }
});

// 이 기기: a 를 지움 / 상대(클라우드·옛 버전 폰): a 가 그대로 남아 있음
const mine = { terms: termWith([todo('b', '3회독')], { ids: {}, names: {}, todos: { a: now } },
  [{ id: 'b', t: '3회독' }]) };
const theirs = { terms: termWith([todo('a', '어제 틀린 오답'), todo('b', '3회독')], undefined,
  [{ id: 'a', t: '어제 틀린 오답' }, { id: 'b', t: '3회독' }]) };

const m1 = unionStates(mine, theirs).terms.t1;
check('내 기기에서 지운 할 일이 상대에서 다시 들어오지 않음', m1.subjects[0].todos.map(x => x.id).join() === 'b');
check('플래너(그날 기록)에서도 다시 안 생김', m1.days['2026-12-05'].todoLog.map(x => x.id).join() === 'b');

const m2 = unionStates(theirs, mine).terms.t1;
check('상대 기기에서 지운 기록을 받으면 내 쪽에서도 사라짐', m2.subjects[0].todos.map(x => x.id).join() === 'b');
check('지운 기록이 합친 결과에 남음(다음 동기화에도 유지)', !!(m2.deleted && m2.deleted.todos && m2.deleted.todos.a));

const keep = unionStates({ terms: termWith([todo('c', '새 할 일')], undefined, []) }, mine).terms.t1;
check('지우지 않은 다른 할 일은 그대로 합쳐짐', keep.subjects[0].todos.map(x => x.id).sort().join() === 'b,c');

const old = ctx.api.normDeleted({ todos: { z: now - 100 * 24 * 3600 * 1000, y: now } });
check('90일 지난 지움 기록은 정리됨', !old.todos.z && !!old.todos.y);

console.log(ok ? '\nALL PASS' : '\nSOME FAILED');
process.exit(ok ? 0 : 1);
