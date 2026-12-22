/* v1.5.4 — 달력 아래 플래너에서 고친 공부기록(지우기·시간 조정·과목 변경)이
   기기 간 동기화로 되살아나거나 두 번 세어지지 않는지 (창 없이, app.js 의 실제 함수로 확인)
   node tools/test-session-edit.mjs */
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

const names = ['normDeleted', 'mergeDeleted', 'dropDeletedTodos', 'dropDeletedRecs', 'isDeletedSubject',
  'unionTodos', 'mergeTodoLog', 'unionList', 'creditedSec', 'mergeSessions', 'unionStates',
  'normPomo', 'normAlert', 'normAlerts', 'normAlertDel', 'mergeAlertDel', 'mergeAlerts'];
const code = [constLine('TODO_TOMB_MS'), constLine('SESSION_TOMB_MS'), constLine('SESSION_GAP_MS'),
  constLine('SESSION_MAX'), constLine('legacySessionId'), constLine('sessionIdOf'),
  constLine('POMO_FOCUS_MAX'), constLine('POMO_BREAK_MAX'),
  "const SUBJECT_ALL = '__all__';",
  ...names.map(grab), 'this.api = { mergeSessions, unionStates };'].join('\n');
const ctx = {};
vm.runInNewContext(code, ctx);
const { mergeSessions, unionStates } = ctx.api;

let ok = true;
const check = (label, cond, detail) => {
  console.log((cond ? 'PASS' : 'FAIL') + ' — ' + label + (cond ? '' : '  ' + (detail === undefined ? '' : JSON.stringify(detail))));
  if (!cond) ok = false;
};

const now = Date.now();
const H = 3600000;
const day0 = new Date('2026-12-05T00:00:00+09:00').getTime();
const rec = (rid, from, to) => ({ s: day0 + from * H, e: day0 + to * H, sec: (to - from) * 3600, sid: 's1', n: '청소년문제론', rid });

/* 그날 하나(초·번 돈·과목·구간)를 가진 학기 */
const termWith = (day) => ({
  t1: {
    id: 't1', name: '2026-2학기', created: 1, total: day.total || { seconds: 7200, earned: 20640 },
    totalAt: day.totalAt || 0, deleted: day.deleted || { ids: {}, names: {}, todos: {}, recs: {} },
    subjects: [{ id: 's1', name: '청소년문제론', created: 1, todos: [] },
               { id: 's2', name: '수어', created: 1, todos: [] }],
    freeTodos: [],
    days: {
      '2026-12-05': {
        seconds: day.seconds, earned: day.earned, subjects: day.subjects || {},
        sessions: day.sessions, aggAt: day.aggAt || 0
      }
    }
  }
});
const base = { terms: termWith({
  seconds: 7200, earned: 20640,
  subjects: { s1: { name: '청소년문제론', seconds: 7200, earned: 20640 } },
  sessions: [rec('rA', 9, 10), rec('rB', 13, 14)]
}), activeTerm: 't1', memos: [], goals: [], settings: {}, timer: {} };

const dayOf = (st) => st.terms.t1.days['2026-12-05'];
const sumSec = (list) => list.reduce((n, r) => n + r.sec, 0);

/* ── 1) 같은 기록 id 는 하나로 — 더 나중에 고친 쪽(at)이 이긴다 ── */
{
  const a = [rec('rA', 9, 10)];
  const b = [{ ...rec('rA', 9, 10), s: day0 + 9 * H, e: day0 + 9.5 * H, sec: 1800, at: now }];
  const out = mergeSessions(a, b, null);
  check('같은 기록 id 는 한 줄로 합쳐진다', out.length === 1, out);
  check('더 나중에 고친 쪽(10:00 → 09:30)을 쓴다', out[0].sec === 1800, out[0]);
}

/* ── 2) 어느 기기에서든 지운 기록은 합쳐도 살아나지 않는다 ── */
{
  const tomb = { rA: now };
  const out = mergeSessions([rec('rA', 9, 10), rec('rB', 13, 14)], [rec('rA', 9, 10)], tomb);
  check('지운 기록은 합친 결과에서 빠진다', out.length === 1 && out[0].rid === 'rB', out);
  const edited = [{ ...rec('rA', 9, 10), at: now + 1000 }];
  const keep = mergeSessions(edited, [], tomb);
  check('지운 뒤에 더 나중에 고친 기록은 살린다', keep.length === 1, keep);
}

/* ── 3) 예전 기록(rid 없음)도 기기마다 같은 id — 두 줄로 늘지 않는다 ── */
{
  const legacy = { s: day0 + 9 * H, e: day0 + 10 * H, sid: 's1', n: '청소년문제론' };
  const a = mergeSessions([legacy], [], null);
  const b = mergeSessions([{ ...legacy }], [], null);
  check('예전 기록의 id 가 기기마다 같다', a[0].rid === b[0].rid && !!a[0].rid, [a[0].rid, b[0].rid]);
  check('같은 예전 기록은 두 번 세지 않는다', mergeSessions(a, b, null).length === 1 && sumSec(mergeSessions(a, b, null)) === 3600);
}

/* ── 4) 지운 기록이 다른 기기의 예전 자료에서 되살아나지 않는다 (unionStates) ── */
{
  const mine = JSON.parse(JSON.stringify(base));
  const d = dayOf(mine);
  d.sessions = [rec('rB', 13, 14)];
  d.seconds = 3600; d.earned = 10320;
  d.subjects = { s1: { name: '청소년문제론', seconds: 3600, earned: 10320 } };
  d.aggAt = now;
  mine.terms.t1.total = { seconds: 3600, earned: 10320 };
  mine.terms.t1.totalAt = now;
  mine.terms.t1.deleted.recs = { rA: now };

  /* 상대(폰·클라우드)는 아직 지우기 전 자료 */
  const remote = JSON.parse(JSON.stringify(base));

  const merged = unionStates(mine, remote);           // 내 기기 기준으로 올릴 때
  const md = merged.terms.t1.days['2026-12-05'];
  check('지운 기록이 상대 자료에서 되살아나지 않는다', !md.sessions.some(r => r.rid === 'rA'), md.sessions);
  check('그날 공부 시간도 줄어든 값 그대로 (2시간 → 1시간)', md.seconds === 3600, md.seconds);
  check('그날 번 돈도 줄어든 값 그대로', Math.round(md.earned) === 10320, md.earned);
  check('과목별 합계도 줄어든 값 그대로', md.subjects.s1.seconds === 3600, md.subjects);
  check('학기 누적도 줄어든 값 그대로', merged.terms.t1.total.seconds === 3600, merged.terms.t1.total);

  /* 반대 방향(상대 기준으로 합칠 때)도 같다 */
  const merged2 = unionStates(remote, mine);
  const md2 = merged2.terms.t1.days['2026-12-05'];
  check('반대 방향으로 합쳐도 지운 기록이 안 돌아온다', !md2.sessions.some(r => r.rid === 'rA'), md2.sessions);
  check('반대 방향도 그날 시간이 줄어든 값', md2.seconds === 3600, md2.seconds);
}

/* ── 5) 시간을 늘리거나 과목을 바꾼 기록도 상대 기기에 그대로 간다 ── */
{
  const mine = JSON.parse(JSON.stringify(base));
  const d = dayOf(mine);
  d.sessions = [rec('rA', 9, 9.5), { ...rec('rB', 13, 14), sid: 's2', n: '수어' }];
  d.sessions[0].sec = 1800; d.sessions[0].at = now;
  d.sessions[1].at = now;
  d.seconds = 5400; d.earned = 15480;
  d.subjects = { s1: { name: '청소년문제론', seconds: 1800, earned: 5160 }, s2: { name: '수어', seconds: 3600, earned: 10320 } };
  d.aggAt = now;
  mine.terms.t1.total = { seconds: 5400, earned: 15480 };
  mine.terms.t1.totalAt = now;

  const merged = unionStates(JSON.parse(JSON.stringify(base)), mine);
  const md = merged.terms.t1.days['2026-12-05'];
  check('줄인 시간(09:00~09:30)이 그대로', md.sessions.find(r => r.rid === 'rA').sec === 1800, md.sessions);
  check('바꾼 과목(수어)이 그대로', md.sessions.find(r => r.rid === 'rB').sid === 's2', md.sessions);
  check('그날 합계가 고친 값', md.seconds === 5400, md.seconds);
  check('과목별 합계가 고친 값', md.subjects.s2.seconds === 3600 && md.subjects.s1.seconds === 1800, md.subjects);
  check('학기 누적이 고친 값', merged.terms.t1.total.seconds === 5400, merged.terms.t1.total);
}

/* ── 6) 고치지 않은 날은 지금처럼 큰 쪽을 쓴다 (타이머가 도는 다른 기기 자료를 깎지 않게) ── */
{
  const mine = JSON.parse(JSON.stringify(base));
  const remote = JSON.parse(JSON.stringify(base));
  dayOf(remote).seconds = 9000; dayOf(remote).earned = 25800;
  const md = unionStates(mine, remote).terms.t1.days['2026-12-05'];
  check('고친 날이 아니면 큰 쪽(2시간 30분)을 유지', md.seconds === 9000, md.seconds);
}

/* ── 7) 한 줄로 묶인 기록의 원래 id 도 함께 모인다 (지울 때 다 같이) ── */
{
  const out = mergeSessions([rec('rA', 9, 9.5), rec('rC', 9.5, 10)], [], null, { rids: true });
  check('90초 안에 이어지는 같은 과목은 한 줄', out.length === 1, out);
  check('묶인 원래 기록 id 를 함께 모은다', out[0].rids.includes('rA') && out[0].rids.includes('rC'), out[0].rids);
}

console.log(ok ? '\nALL PASS' : '\nFAILED');
process.exit(ok ? 0 : 1);
