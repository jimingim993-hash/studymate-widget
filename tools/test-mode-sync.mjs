/* v1.5.0 — 모드별 자료가 기기 간 합치기에서 사라지지 않는지 (창 없이, app.js 의 실제 함수로 확인)
   · 기기 A 가 대학생 시간표를 고치고, 기기 B 가 직장인 업무를 고쳤다면 둘 다 남아야 한다.
   · 같은 모드를 양쪽에서 고쳤으면 '더 나중에 고친 쪽(at)'이 이긴다.
   node tools/test-mode-sync.mjs */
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

const names = ['normModeData', 'defaultModeData', 'defaultPeriods', 'uid', 'semNameFor', 'semNextName', 'newSemester',
  'normDeleted', 'mergeDeleted', 'dropDeletedTodos', 'isDeletedSubject',
  'unionTodos', 'mergeTodoLog', 'unionList', 'mergeSessions', 'unionStates', 'normPomo',
  'normAlert', 'normAlerts', 'normAlertDel', 'mergeAlertDel', 'mergeAlerts'];
const code = [
  constLine('GRADE_POINTS'), constLine('TODO_TOMB_MS'),
  constLine('POMO_FOCUS_MAX'), constLine('POMO_BREAK_MAX'),
  "const MODES = { general: 1, college: 1, high: 1, job: 1, exam: 1, worker: 1 };",
  "const SUBJECT_ALL = '__all__';",
  "const str = (v, n) => String(v == null ? '' : v).slice(0, n || 300);",
  "const num = (v) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };",
  "const dateStr = (v) => (/^\\d{4}-\\d{2}-\\d{2}$/.test(String(v || '')) ? String(v) : '');",
  "const timeStr = (v) => (/^\\d{1,2}:\\d{2}$/.test(String(v || '')) ? String(v).padStart(5, '0') : '');",
  "function studyKey() { return '2026-12-07'; }",
  ...names.map(grab),
  'this.api = { unionStates, defaultModeData, normModeData };'
].join('\n');
const ctx = {};
vm.runInNewContext(code, ctx);
const { unionStates, defaultModeData } = ctx.api;

let ok = true;
const check = (label, cond, extra = '') => { console.log((cond ? 'PASS' : 'FAIL') + ' — ' + label + (extra ? ' ' + extra : '')); if (!cond) ok = false; };

const a = { terms: {}, settingsAt: 1000, settings: { mode: 'college', modeChosen: true, accentPreset: true }, modeData: defaultModeData() };
const b = { terms: {}, settingsAt: 2000, settings: { mode: 'college', modeChosen: true, accentPreset: true }, modeData: defaultModeData() };
a.modeData.college.at = 1000;
a.modeData.college.semesters[0].classes.push({ id: 'c1', name: '청소년문제론', day: 1, start: '09:00', end: '10:30', room: '302' });
b.modeData.worker.at = 2000;
b.modeData.worker.tasks.push({ id: 't1', text: '보고서', done: false, created: 1 });
b.settings.mode = 'worker';

const m = unionStates(a, b);
check('기기 A 의 대학생 시간표가 남음',
  m.modeData.college.semesters.some(s => s.classes.some(c => c.name === '청소년문제론')));
check('기기 B 의 직장인 업무가 남음', m.modeData.worker.tasks.some(t => t.text === '보고서'));
check('모드 선택은 더 나중에 바꾼 기기(B=직장인)', m.settings.mode === 'worker', m.settings.mode);

// 같은 모드를 양쪽에서 고치면 at 이 더 나중인 쪽
const a2 = { terms: {}, modeData: defaultModeData() };
const b2 = { terms: {}, modeData: defaultModeData() };
a2.modeData.exam.at = 5000;
a2.modeData.exam.exams.push({ id: 'e1', name: 'A 시험', kind: '필기', date: '2026-12-20' });
b2.modeData.exam.at = 3000;
b2.modeData.exam.exams.push({ id: 'e2', name: 'B 시험', kind: '필기', date: '2026-12-21' });
const m2 = unionStates(b2, a2);
check('같은 모드는 at 이 더 나중인 쪽(A)', m2.modeData.exam.exams.map(x => x.name).join() === 'A 시험', m2.modeData.exam.exams.map(x => x.name).join());

// 예전 저장(modeData 없음)과 합쳐도 기본값으로 채워진다
const old = { terms: {} };
const m3 = unionStates(old, a);
check('예전 저장과 합쳐도 모드 자료가 생김', m3.modeData && ['college', 'high', 'job', 'exam', 'worker'].every(k => m3.modeData[k]));
check('모드 자료 기본값(고등학생 교시)이 있음', Array.isArray(m3.modeData.high.periods) && m3.modeData.high.periods.length > 0);

/* v1.5.1 — 예전 저장(단일 배열)은 첫 학기로 옮겨지고, 학기 두 개는 따로 남는다 */
const legacy = { terms: {}, modeData: {
  college: { at: 900, classes: [{ id: 'c9', name: '평생교육방법론', day: 2, start: '11:00', end: '12:30', room: '105' }],
             assignments: [{ id: 'a9', title: '발표자료', kind: '과제', due: '2026-12-11' }],
             grades: [{ id: 'g9', name: '평생교육방법론', credits: 3, grade: 'B+' }] } } };
const m4 = unionStates(legacy, old);
const sem4 = m4.modeData.college.semesters[0];
check('예전 저장 — 첫 학기로 옮겨짐',
  m4.modeData.college.semesters.length === 1 && sem4.classes.length === 1 && sem4.grades.length === 1,
  JSON.stringify(m4.modeData.college).slice(0, 120));
check('예전 저장 — 학기 이름이 지금 학기', /^\d{4}-[12]학기$/.test(sem4.name), sem4.name);

const two = { terms: {}, modeData: defaultModeData() };
two.modeData.college.currentSemesterId = 'smA';
two.modeData.college.semesters = [
  { id: 'smA', name: '2026-2학기', classes: [], assignments: [], grades: [{ id: 'g1', name: '수어', credits: 2, grade: 'A' }] },
  { id: 'smB', name: '2027-1학기', classes: [], assignments: [], grades: [{ id: 'g2', name: '청소년상담', credits: 3, grade: 'B' }] }
];
two.modeData.college.at = 7000;
const m5 = unionStates(a, two);
check('학기 두 개가 합치기 뒤에도 남음', m5.modeData.college.semesters.length === 2,
  m5.modeData.college.semesters.map(s => s.name).join(','));
check('지금 학기 표시도 따라옴', m5.modeData.college.currentSemesterId === 'smA', String(m5.modeData.college.currentSemesterId));

/* v1.7.0 — 내 방(저금통 소품·배치·방 선택) 합치기 */
const ra = { terms: {}, settingsAt: 1000, settings: { mode: 'general' }, room: {
  setupDone: true, followMode: true, roomByMode: { general: 'general' }, customRoom: '',
  purchased: { mug: 100, rug: 100 }, placed: { mug: true, rug: true }, at: 1000 } };
const rb = { terms: {}, settingsAt: 500, settings: { mode: 'general' }, room: {
  setupDone: true, followMode: false, roomByMode: { college: 'exam' }, customRoom: 'exam',
  purchased: { catbed: 200, mug: 150 }, placed: { catbed: true, mug: false }, at: 2000 } };
const rm = unionStates(ra, rb);
check('산 소품은 두 기기 합집합(mug·rug·catbed)',
  ['mug', 'rug', 'catbed'].every(k => rm.room.purchased[k]), Object.keys(rm.room.purchased).join(','));
check('방 선택·배치는 더 나중에 바꾼 기기(B, at 2000)를 따른다',
  rm.room.followMode === false && rm.room.customRoom === 'exam' && rm.room.placed.mug === false && rm.room.placed.rug === true,
  JSON.stringify(rm.room));
check('모드별 방 선택은 둘 다 남는다(general=general · college=exam)',
  rm.room.roomByMode.general === 'general' && rm.room.roomByMode.college === 'exam', JSON.stringify(rm.room.roomByMode));
const rmOld = unionStates({ terms: {} }, { terms: {} });
check('예전 저장(room 없음)과 합쳐도 기본 내 방이 생김',
  rmOld.room && rmOld.room.followMode === true && Object.keys(rmOld.room.purchased).length === 0);

/* v1.7.1 — 소품 자유 배치(layout) 합치기: 방별·소품별, 더 나중에 바꾼 기기가 소품마다 이긴다 */
const la = { terms: {}, room: { at: 1000, purchased: { mug: 1, rug: 1, laptop: 1 }, placed: { mug: true, rug: true, laptop: true },
  layout: { general: { mug: { x: 40, y: 30, s: 1.2, f: true, z: 5 },
                       rug: { x: 20, y: 70, s: 1, f: false, z: 1 } } } } };
const lb = { terms: {}, room: { at: 2000, purchased: { mug: 1 }, placed: { mug: true },
  layout: { general: { mug: { x: 55, y: 60, s: 1.5, f: false, z: 7 },
                       laptop: { x: 44, y: 43, s: 1, f: false, z: 5 } },
            exam: { mug: { x: 900, y: -50, s: 99, f: 1, z: -3 } } } } };
const lm = unionStates(la, lb);
check('자유 배치 — 소품마다 더 나중에 바꾼 기기(B)가 이긴다 (mug)',
  lm.room.layout.general.mug.x === 55 && lm.room.layout.general.mug.y === 60 && lm.room.layout.general.mug.s === 1.5 && lm.room.layout.general.mug.z === 7,
  JSON.stringify(lm.room.layout.general.mug));
check('자유 배치 — B 가 안 바꾼 소품(rug)은 A 의 배치가 남는다',
  lm.room.layout.general.rug && lm.room.layout.general.rug.x === 20 && lm.room.layout.general.rug.f === false);
check('자유 배치 — B 라면에만 있는 소품(laptop)·방(exam) 도 합쳐진다',
  !!lm.room.layout.general.laptop && !!lm.room.layout.exam);
check('자유 배치 — 이상한 값은 범위 안으로 다듬는다 (x≤100 · y≥0 · s≤2.2 · z≥0)',
  lm.room.layout.exam.mug.x === 100 && lm.room.layout.exam.mug.y === 0 && lm.room.layout.exam.mug.s <= 2.2 && lm.room.layout.exam.mug.z === 0,
  JSON.stringify(lm.room.layout.exam.mug));
const lmOld = unionStates({ terms: {} }, { terms: {} });
check('예전 저장(layout 없음)과 합쳐도 layout 이 빈 객체로 생김',
  lmOld.room && lmOld.room.layout && typeof lmOld.room.layout === 'object' && Object.keys(lmOld.room.layout).length === 0);

console.log(ok ? '\nALL PASS' : '\nSOME FAILED');
process.exit(ok ? 0 : 1);
