/* 빌드 전에 "exe 안에 들어갈 app/이 정말 최신(과목 탭·하위 할 일·학기·명언)인지" 확인한다.
   package.json 의 version 과 electron/main.js 의 APP_VERSION, app/index.html 의
   data-app-version 이 모두 같은지, 과목 칩·명언 요소가 있는지 검사하고
   다르면 빌드를 멈춘다. npm install 의 postinstall 로 자동 실행된다.
   실행: node tools/verify-embed.mjs  */
import { existsSync, statSync, readFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');

const pkg = JSON.parse(read('package.json'));
const version = String(pkg.version || '');
const main = read('electron/main.js');
const html = read('app/index.html');
const js = read('app/app.js');

const errors = [];
const need = (cond, message) => { if (!cond) errors.push(message); };

need(/^\d+\.\d+\.\d+$/.test(version), `package.json version 이 이상해요: "${version}"`);
need(main.includes(`const APP_VERSION = '${version}'`),
  `electron/main.js 의 APP_VERSION 이 package.json(${version}) 과 달라요`);
need(html.includes(`data-app-version="${version}"`),
  `app/index.html 의 data-app-version 이 ${version} 이 아니에요`);
need(html.includes('id="scardList"'), 'app/index.html 에 과목 카드 목록(#scardList)이 없어요');
need(html.includes('data-tab="subject"'), 'app/index.html 의 하단 탭에 과목 탭이 없어요');
need(html.includes('id="subjForm"'), 'app/index.html 에 과목 추가 입력(#subjForm)이 없어요');
need(html.includes('id="termBtn"'), 'app/index.html 에 학기 칩(#termBtn)이 없어요');
need(html.includes('id="quoteText"'), 'app/index.html 에 오늘의 명언(#quoteText)이 없어요');
need(js.includes('data-add-stodo'), 'app/app.js 에 과목별 할 일 추가 폼이 없어요');
need(js.includes('freeTodos'), 'app/app.js 에 자유공부 할 일(freeTodos)이 없어요');
need(js.includes('QUOTE_STEP'), 'app/app.js 에 명언 회전(QUOTE_STEP)이 없어요');
const quoteBlock = js.slice(js.indexOf('const QUOTES = ['), js.indexOf('const QUOTE_STEP'));
const quoteCount = (quoteBlock.match(/\n    \['/g) || []).length;
need(quoteCount === 366, `app/app.js 의 공부 명언이 ${quoteCount}개예요 (366개여야 해요)`);
need(/const QUOTE_STEP = 137;/.test(js), 'QUOTE_STEP 이 137(366과 서로소)이 아니에요');
need(js.includes('APP_VERSION'), 'app/app.js 에 버전 표시가 없어요');
need(js.includes('dayStart: 7,'), 'app/app.js DEFAULT().settings 에 dayStart: 7 이 없어요');
/* v1.4.0 — 모바일 앱(PWA) · 기기 간 자동 동기화 화면이 exe 안에도 들어가는지 */
const sw = read('app/sw.js');
need(html.includes('id="syncCode"') && html.includes('id="syncBox"'),
  'app/index.html 에 기기 간 동기화 칸(#syncBox/#syncCode)이 없어요');
need(html.includes('기기 간 자동 동기화'), 'app/index.html 에 ☁️ 기기 간 자동 동기화 섹션이 없어요');
need(html.includes('id="installBtn2"'), 'app/index.html 에 📲 앱으로 설치하기 버튼(#installBtn2)이 없어요');
need(js.includes("'beforeinstallprompt'"), 'app/app.js 가 beforeinstallprompt 를 잡지 않아요');
need(js.includes('studymate_push') && js.includes('studymate_pull'),
  'app/app.js 에 동기화 RPC(studymate_push/studymate_pull)가 없어요');
need(js.includes('SYNC_PULL_EVERY') || js.includes('SYNC_PULL_MS'), 'app/app.js 에 자동 내려받기 주기(SYNC_PULL_MS)가 없어요');
need(/const SYNC_PULL_MS = 5000;/.test(js), '동기화 내려받기 주기가 5초(SYNC_PULL_MS = 5000)가 아니에요');
/* v1.4.1 — 기기 간 타이머 시작/일시정지 연동 */
need(js.includes('DEVICE_KEY') && js.includes('MY_DEVICE'), 'app/app.js 에 기기 고유 ID(deviceId)가 없어요');
need(js.includes('runningChangedAt') && js.includes('ownerId'), 'app/app.js 의 timer 에 runningChangedAt/ownerId 가 없어요');
need(/function pickTimer\(/.test(js), 'app/app.js 에 타이머 상태 선택(pickTimer)이 없어요');
need(/function setRunning\(on(?:,\s*opts)?\)[\s\S]{0,1600}?syncPush\(\{ force: true \}\)/.test(js),
  'setRunning 이 시작/정지 직후 바로 올리지 않아요 (다른 기기가 몇 초 안에 따라와야 해요)');
need(js.includes('remoteActiveSubject'), 'app/app.js 가 타이머를 따라갈 때 선택 과목도 맞추지 않아요');
need(js.includes('unionStates'), 'app/app.js 에 기기 간 합치기(unionStates)가 없어요');
/* 캐시 이름은 app/sw.js 와 이 줄이 함께 올라가야 한다 (안 올리면 exe 에 예전 화면이 남는다) */
const CACHE_RE = /const CACHE = 'studymate-v(\d+)';/.exec(sw);
need(CACHE_RE, 'app/sw.js 에서 CACHE 이름을 찾지 못했어요');
need(CACHE_RE && Number(CACHE_RE[1]) >= 38, `app/sw.js 캐시가 v${CACHE_RE ? CACHE_RE[1] : '?'} 예요 (v38 이상이어야 해요)`);
need(read('app/manifest.webmanifest').includes('"standalone"'), 'manifest 의 display 가 standalone 이 아니에요');
need(/function syncCalendarDate\(\)\s*\{\s*const k = studyKey\(\);/.test(js),
  'syncCalendarDate 가 todayKey 기준이에요 (새벽에 달력이 하루 먼저 넘어가는 회귀)');
need(/function rollover\(\)[\s\S]{0,1400}?selectedKey = key;/.test(js),
  'rollover 가 달력 선택 날짜를 새 공부일(studyKey)로 맞추지 않아요');
need(main.includes("'serviceworkers', 'cachestorage'"), 'electron/main.js 가 서비스 워커·캐시를 비우지 않아요');
need(main.includes('StudyMate-gen2'), 'electron/main.js 가 새 데이터 폴더를 쓰지 않아요');
/* v1.4.1 — 시트 머리줄(‹·제목·✕)을 눌러 홈으로 돌아오는 길이 exe 안에도 들어가는지 */
const css = read('app/styles.css');
need(/\.sheet-head \.back\{[\s\S]{0,220}?min-width:38px/.test(css),
  'app/styles.css 의 돌아가기(‹) 클릭 영역이 넓어지지 않았어요 (v1.4.1 회귀)');
need(/\.sheet-head \.back\{[\s\S]{0,260}?-webkit-app-region:no-drag !important/.test(css),
  '.sheet-head .back 에 -webkit-app-region:no-drag !important 가 없어요');
need(/\.sheet-head b\{[\s\S]{0,200}?-webkit-app-region:no-drag !important/.test(css),
  '.sheet-head b(제목)이 드래그 영역에서 빠지지 않았어요');
need(/\.sheet-head \.spacer\{[^}]*?-webkit-app-region:drag/.test(css),
  '.sheet-head .spacer 가 창 이동(drag) 영역이 아니에요');
need((html.match(/<b data-close="1">/g) || []).length === 7,
  'app/index.html 의 7개 시트(학기·꾸미기·설정·사용법·오류 제보·모드·내 방) 제목(<b>)에 data-close="1" 이 붙지 않았어요');
need((html.match(/class="x" data-close="1"/g) || []).length === 7,
  'app/index.html 의 7개 시트(학기·꾸미기·설정·사용법·오류 제보·모드·내 방)에 닫기(✕) 버튼이 없어요');
need(/function sheetsOpen\(\)/.test(js) && js.includes("e.key === 'Escape'"),
  'app/app.js 에 Escape 로 시트 닫기가 없어요');
need(/closest\('\[data-close\]'\)/.test(js),
  'app/app.js 가 [data-close] 클릭을 위임으로 받지 않아요 (다시 그려진 요소도 닫혀야 해요)');
/* v1.4.2 — 폰의 시스템 다크 모드/브라우저 자동 다크가 라이트 화면을 덮어쓰지 않게 */
need(html.includes('name="color-scheme"') && html.includes('content="only light"'),
  'app/index.html 에 <meta name="color-scheme" content="only light"> 가 없어요 (강제 다크 차단)');
need(/:root\{color-scheme:only light\}/.test(css) && /html\{color-scheme:only light\}/.test(css),
  'app/styles.css 의 :root 에 color-scheme:only light 가 없어요 (브라우저가 라이트를 반전해요)');
need(/html\[data-theme="dark"\]\{[\s\S]{0,80}?color-scheme:dark/.test(css),
  'app/styles.css 의 다크 테마에 color-scheme:dark 가 없어요');
need(css.includes('forced-color-adjust:none'), 'app/styles.css 에 forced-color-adjust:none 이 없어요');
need(/function applyTheme\(\)[\s\S]{0,900}?colorSchemeMeta[\s\S]{0,400}?'only light'/.test(js),
  'applyTheme 이 <meta name="color-scheme"> 를 현재 테마(only light/dark)로 바꾸지 않아요');
need(/\$\('saveBtn'\)\.addEventListener\('click'[\s\S]{0,900}?syncPush\(\{ force: true \}\)/.test(js),
  '"오늘 저장" 버튼이 클릭 즉시 클라우드로 올리지 않아요 (2초 디바운스)');
/* v1.4.2 — exe 가 '아예 안 뜨는' 문제: 화면 밖 좌표 복구 · ×는 완전 종료 */
need(/function isBoundsVisible\(/.test(main) && main.includes('screen.getAllDisplays()'),
  'electron/main.js 가 저장된 창 위치가 모니터 밖인지 확인하지 않아요');
need(/function resolveBounds\(/.test(main) && /const b = resolveBounds\(st\)/.test(main),
  'electron/main.js 가 화면 밖 창 위치를 기본 위치로 복구하지 않아요');
need(/setTimeout\(\(\) => showWindow\(\), 1500\)/.test(main),
  'electron/main.js 의 창 표시 안전장치가 1.5초가 아니에요');
need(/ipcMain\.on\('win:hide', \(\) => quitApp\(\)\)/.test(main),
  'electron/main.js 의 ×(win:hide)가 완전 종료가 아니에요 (트레이로 숨김)');
need(/win\.on\('close',[\s\S]{0,400}?quitApp\(\)/.test(main),
  'electron/main.js 의 창 닫기가 완전 종료(app.quit)가 아니에요');
need(/app\.on\('second-instance',[\s\S]{0,200}?showWindow\(\)/.test(main),
  'electron/main.js 의 second-instance 가 창을 다시 띄우지 않아요');
/* v1.4.2 — 다운로드는 한 번, 그 뒤로는 웹에 올리면 자동 업데이트 */
need(/const UPDATE_CHECK_TIMEOUT = (\d+);/.test(main) &&
  Number(main.match(/const UPDATE_CHECK_TIMEOUT = (\d+);/)[1]) >= 5000,
  'electron/main.js 의 웹 버전 확인 시간(UPDATE_CHECK_TIMEOUT)이 5초보다 짧아요');
need(/const AUTO_UPDATE_MS = 5 \* 60 \* 1000;/.test(main), '자동 업데이트 주기(5분)가 없어요');
need(/setInterval\(\(\) => \{[\s\S]{0,200}?checkRemoteUpdate\(\{ auto: true \}\)/.test(main),
  'electron/main.js 가 켜 둔 동안 주기적으로 새 버전을 확인하지 않아요');
need(/async function hardReload\(\)[\s\S]{0,700}?resetSessionStorage\(\)[\s\S]{0,700}?checkRemoteUpdate\(\{ force: true \}\)/.test(main),
  'F5(강제 새로고침)가 캐시를 비우고 새 버전을 확인하지 않아요');
need(/loadedRemoteVersion/.test(main) && /checkingRemote/.test(main),
  'electron/main.js 가 지금 화면의 웹 버전을 추적하지 않아요 (같은 버전 새로고침 방지)');
need(js.includes('controllerchange') && /location\.reload\(\)/.test(js),
  'app/app.js 가 새 서비스워커(controllerchange)에서 새로고침하지 않아요');

/* v1.6.1 — 오류 제보: 시트·버튼·중계(Apps Script)·개인정보 마스킹 */
need(html.includes('id="sheet-bug"'), 'app/index.html 에 오류 제보 시트(#sheet-bug)가 없어요');
need((html.match(/data-open-bug="1"/g) || []).length === 2, '설정·사용법 맨 아래에 오류 제보 버튼이 둘 다 있어야 해요');
need(/BUG_RELAY_URL = 'https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec'/.test(js),
  'app/app.js 에 오류 제보 중계 주소(BUG_RELAY_URL, Apps Script /exec)가 없어요');
need(/async function sendBugToRelay\(p\)[\s\S]{0,900}?Content-Type': 'text\/plain;charset=utf-8'[\s\S]{0,900}?redirect: 'follow'/.test(js),
  'app/app.js 가 중계로 text/plain POST(프리플라이트 없음, redirect follow)를 보내지 않아요');
need(js.includes('await sendBugToRelay(p)') && !js.includes("rpc('bug_submit'"),
  'app/app.js 의 제보 전송이 아직 예전 Supabase RPC(bug_submit)를 써요');
need(/function bugCodeMasked\(\)[\s\S]{0,200}?c\.slice\(0, 2\)[\s\S]{0,40}?c\.slice\(-2\)/.test(js), '동기화 코드는 앞 2·뒤 2글자만 보내야 해요');
need(/\.bug-in\{[^}]*font-size:16px/.test(css), '오류 제보 입력칸 글자 크기가 16px 이상이 아니에요');

/* v1.4.20 — 컴퓨터 켜면 자동 실행 + 트레이 메뉴 정리 */
need(html.includes('id="autoStartSeg"') && html.includes('id="autoStartRow"'),
  'app/index.html 에 컴퓨터 켜면 자동 실행(#autoStartSeg)이 없어요');
need(read('electron/preload.js').includes('app:setAutoStart') && read('electron/preload.js').includes('app:getAutoStart'),
  'electron/preload.js 에 자동 실행 IPC(getAutoStart/setAutoStart)가 없어요');
need(main.includes("ipcMain.handle('app:setAutoStart'") && main.includes('setLoginItemSettings'),
  'electron/main.js 가 자동 실행을 로그인 항목에 등록하지 않아요');
need(main.includes('PORTABLE_EXECUTABLE_FILE'),
  'electron/main.js 가 portable exe 자리(PORTABLE_EXECUTABLE_FILE)를 자동 실행 대상으로 쓰지 않아요');
for (const label of ['꺼내기', '화면 끝에 넣기', '컴퓨터 켜면 자동 실행', '항상 위에 고정', '화면 새로고침 (F5)', '완전히 끄기']) {
  need(main.includes(`'${label}'`), `electron/main.js 트레이 메뉴에 '${label}' 이 없어요`);
}
/* v1.4.20 — 꾸미기에서 내 이미지(PNG/사진) 올리기 */
need(html.includes('id="charFile"') && html.includes('accept="image/*"'),
  'app/index.html 에 내 이미지 파일 선택(#charFile)이 없어요');
need(js.includes('data-char-upload') && js.includes('applyCustomCharFile') && js.includes('customChar'),
  'app/app.js 에 내 이미지 올리기·저장(customChar)이 없어요');
need(js.includes('CUSTOM_CHAR_MAX = 256') && js.includes("toDataURL('image/webp'"),
  'app/app.js 가 올린 사진을 256px WebP 로 줄이지 않아요');
need(css.includes('.char-photo'), 'app/styles.css 에 올린 사진(.char-photo) 모양이 없어요');
need(js.includes("customChar: ''"),
  'app/app.js DEFAULT().settings 에 customChar 기본값이 없어요');

/* v1.4.21 — 기본 캐릭터는 낙서 멍뭉이 하나 · 올린 사진은 배경을 자동으로 지운다 */
const charPng = path.join(root, 'app', 'assets', 'char-doodle-dog.png');
need(existsSync(charPng) && statSync(charPng).size > 4000,
  'app/assets/char-doodle-dog.png(멍뭉이 그림)이 없거나 너무 작아요');
need(js.includes("const CHARACTER_DEFAULT = 'doodleDog'"), "app/app.js 의 기본 캐릭터가 doodleDog 가 아니에요");
need(js.includes("'assets/char-doodle-dog.png'"), "app/app.js 가 멍뭉이 그림을 쓰지 않아요");
need(/name: '멍뭉이'/.test(js), "app/app.js 에 '멍뭉이' 캐릭터가 없어요");
need(!/\bhusky: \{/.test(js) && !/\brabbit: \{/.test(js),
  'app/app.js 에 예전 SVG 캐릭터(husky/rabbit)가 남아 있어요 (v1.4.21 에서 뺐어요)');
need(css.includes('img.char-art'), 'app/styles.css 에 그림 캐릭터(img.char-art) 모양이 없어요');
need(js.includes('function cutImageBackground(') && js.includes('function scanImageEdges('),
  'app/app.js 에 사진 배경 자동 지우기(cutImageBackground/scanImageEdges)가 없어요');
need(sw.includes('./assets/char-doodle-dog.png'), 'app/sw.js 오프라인 캐시 목록에 멍뭉이 그림이 없어요');

/* v1.4.23 — 기본 캐릭터 일곱(멍뭉이 + 미어캣·후드·학생·고양이·토끼·곰돌이)
   v1.4.25 — 주디(서류)·주디(노트북) 둘을 더해 아홉 */
const CHAR_LIST = [
  ['doodleDog', '멍뭉이', 'char-doodle-dog.png'],
  ['doodleMeerkat', '미어캣', 'char-doodle-meerkat.png'],
  ['doodleHoodie', '후드', 'char-doodle-hoodie.png'],
  ['doodleStudent', '학생', 'char-doodle-student.png'],
  ['doodleCat', '고양이', 'char-doodle-cat.png'],
  ['doodleRabbit', '토끼', 'char-doodle-rabbit.png'],
  ['doodleBear', '곰돌이', 'char-doodle-bear.png'],
  ['judyPapers', '주디(서류)', 'char-judy-papers.png'],
  ['judyLaptop', '주디(노트북)', 'char-judy-laptop.png'],
  /* v1.5.7 — 모드별로 그린 여섯 친구 + 공시생 시안 셋 */
  ['modeCollege', '캠퍼스', 'char-mode-college.png'],
  ['modeHigh', '교실', 'char-mode-high.png'],
  ['modeJob', '지원서', 'char-mode-job.png'],
  ['modeWorker', '사무실', 'char-mode-worker.png'],
  ['gongsiFocus', '열공', 'char-gongsi-focus.png'],
  ['modeCollegeFill', '필기', 'char-college-fill.png'],
  ['modeCollegeNight', '밤샘', 'char-college-night.png'],
  ['modeHighSleep', '야자', 'char-high-sleep.png'],
  ['modeHighPaper', '시험지', 'char-high-paper.png'],
  ['modeJobInterview', '면접', 'char-job-interview.png'],
  ['modeJobEssay', '자소서', 'char-job-essay.png'],
  ['modeExamStudy', '스터디', 'char-exam-study.png'],
  ['modeExamTicket', '수험표', 'char-exam-ticket.png'],
  ['modeWorkerMeeting', '회의', 'char-worker-meeting.png'],
  ['modeWorkerCommute', '퇴근', 'char-worker-commute.png'],
];
const charsBlock = (js.match(/const CHARACTERS = \{[\s\S]*?\n  \};/) || [''])[0];
for (const [key, label, file] of CHAR_LIST) {
  const png = path.join(root, 'app', 'assets', file);
  need(existsSync(png) && statSync(png).size > 4000,
    `app/assets/${file}(${label} 그림)이 없거나 너무 작아요`);
  const entry = (charsBlock.match(new RegExp(key + ": \\{[^}]*\\}")) || [''])[0];
  need(entry.includes(`name: '${label}'`) && entry.includes(`img: 'assets/${file}'`),
    `app/app.js 의 ${key} 는 name: '${label}' · img: 'assets/${file}' 여야 해요`);
  need(sw.includes(`./assets/${file}`), `app/sw.js 오프라인 캐시 목록에 ${label} 그림이 없어요`);
}
need((js.match(/img: 'assets\/char-[a-z-]+\.png'/g) || []).length === 24,
  'app/app.js 의 기본 캐릭터가 스물넷이 아니에요');


/* v1.5.0 — 공부 모드 6종 · 모드별 디자인 · 사진 두 장 · 내 글꼴 · 미니 탭 순공 */
for (const id of ['modeList', 'modeChip', 'modeNow', 'panel-school', 'panel-job', 'panel-exam', 'panel-work', 'charFile2', 'fontFile', 'miniInfo']) {
  need(html.includes(`id="${id}"`), `app/index.html 에 v1.5.0 요소 #${id} 가 없어요`);
}
for (const tab of ['school', 'job', 'exam', 'work']) {
  need(html.includes(`data-tab="${tab}"`), `app/index.html 의 탭에 ${tab} 이 없어요 (v1.5.0)`);
}
need(js.includes('const MODES = {') && js.includes('worker:') && js.includes("job: { name: '취준생'"),
  'app/app.js 에 6개 모드(MODES)가 없어요');
need(js.includes('function defaultModeData(') && js.includes('function normModeData('),
  'app/app.js 에 모드 자료 기본값/정리(defaultModeData·normModeData)가 없어요');
need(/modeData:\s*\(typeof defaultModeData/.test(js), 'app/app.js DEFAULT() 에 modeData 가 없어요');
need(js.includes('out.modeData = mergedM'), 'app/app.js 기기 간 합치기(unionStates)에 모드 자료가 빠졌어요');
need(js.includes("customChar: ''") && js.includes("customChar2: ''") && js.includes('applyCustomChar2File'),
  'app/app.js 에 사진 두 장(customChar2)이 없어요');
need(js.includes("key === 'custom2'") && css.includes('.char2'), 'app/app.js·styles.css 에 사진 두 장 애니메이션이 없어요');
need(js.includes('applyFontFile') && js.includes('loadStoredFont') && js.includes('indexedDB'),
  'app/app.js 에 내 글꼴 업로드(applyFontFile·IndexedDB)가 없어요');
need(js.includes('function streakDays(') && js.includes('연속 ${n}일'), 'app/app.js 에 연속 ○일 배지가 없어요');
need(js.includes('renderModeNow') && js.includes('miniInfo'), 'app/app.js 에 미니 탭 순공시간/수업 수가 없어요');
need(js.includes('open.neis.go.kr') && js.includes('mealServiceDietInfo') && js.includes('인증키'),
  'app/app.js 에 나이스 급식 연동(공개 API·키 안내)이 없어요');
need(js.includes('function modeTick(') && js.includes('면접'), 'app/app.js 에 면접 1시간 전 알림이 없어요');
need(js.includes('function renderExamPanel(') && js.includes('가장 약한 과목'),
  'app/app.js 에 모의고사 등락·약점 표시가 없어요');
need(js.includes('function renderWorkPanel(') && js.includes('퇴근까지'),
  'app/app.js 에 직장인 퇴근 카운트다운이 없어요');
for (const m of ['college', 'high', 'job', 'exam', 'worker']) {
  need(css.includes(`html[data-mode="${m}"]`), `app/styles.css 에 ${m} 모드 전용 디자인이 없어요`);
}
need(js.includes("const MODE_ACCENT =") && js.includes('accentPreset'),
  'app/app.js 에 모드별 기본 색 프리셋이 없어요');

/* v1.5.1 — 학기별 저장 · 내 색 컬러차트 · 추천 글꼴 · PC/웹 화면 나누기 · 상단·설정·사용법 정리 */
for (const id of ['palParts', 'palGrid', 'palReset', 'fontPresetSelect', 'foldTimeBody', 'termBtn']) {
  need(html.includes(`id="${id}"`), `app/index.html 에 v1.5.1 요소 #${id} 가 없어요`);
}
need(html.includes('class="set-fold-head"') && html.includes('data-fold="time"'),
  'app/index.html 설정에 시간·시급·D-day 접기 섹션이 없어요 (v1.5.1)');
need(js.includes('semesters') && js.includes('currentSemesterId') && js.includes('function collegeSems('),
  'app/app.js 에 학기별 저장(semesters·currentSemesterId·collegeSems)가 없어요');
need(js.includes('function collegeTotalGpa(') && js.includes('전체 누적'),
  'app/app.js 에 전체 학기 누적 평점이 없어요');
need(js.includes('const sp = sessionSpan(r);') && js.includes('const rs = sp.start, re = sp.end;'),
  'app/app.js 플래너 칸(plannerCells)이 sessionSpan 을 쓰지 않아 1분이 어긋날 수 있어요');
need(js.includes('const FONT_PRESETS =') && js.includes('function applyFontPreset(') && js.includes("fontPreset: 'default'"),
  'app/app.js 에 추천 글꼴(FONT_PRESETS·applyFontPreset)이 없어요');
need(js.includes('function accentColors(') && js.includes("setProperty('--accent-on'"),
  'app/app.js 에 내 색에서 파생하는 포인트 색(--accent-on)이 없어요');
need(css.includes('.pal-grid') && css.includes('.pal-tile') && css.includes('.font-select') && css.includes('--accent-on'),
  'app/styles.css 에 색 타일·추천 글꼴·포인트 글자색 스타일이 없어요');
need(js.includes('PALETTE_TILES') && js.includes('function setPaletteColor(') && js.includes('function applyPalette('),
  'app/app.js 에 색 직접 바꾸기(팔레트)가 없어요');
need(js.includes('function weekGridHtml(') && css.includes('.wk-blk'),
  'app/app.js 에 대학생 주간 시간표 격자가 없어요');
need(js.includes('function highWeekHtml(') && css.includes('.hg-cell'),
  'app/app.js 에 고등학생 주간 교시표가 없어요');
need(js.includes("is-desktop") && js.includes("'is-web'") && css.includes('.web-only') && css.includes('.desk-only'),
  'PC/웹 화면 나누기(is-desktop/is-web·desk-only/web-only)가 없어요');
need(!html.includes('id="modeBtn"') && !html.includes('id="themeBtn"'),
  'app/index.html 상단 메뉴에 모드·다크 버튼이 아직 있어요 (v1.5.1 에서 뺐어요)');
need(html.includes('id="panel-subject"') && html.indexOf('id="termBtn"') > html.indexOf('id="panel-subject"'),
  '학기 버튼(#termBtn)이 과목 탭 안으로 내려가지 않았어요');

/* v1.5.2 — 홈 복귀(시트가 상단 메뉴를 덮지 않음) · 꾸미기 다크 모드/테마 5종/8×7 컬러차트 */
const cssAll = read('app/styles.css');
need(cssAll.includes('top:var(--sheet-top)') && cssAll.includes('--sheet-top:36px'),
  'app/styles.css 의 .sheet 가 상단 메뉴 아래에서 열리지 않아요 (--sheet-top)');
need(cssAll.includes('position:relative;z-index:30'),
  'app/styles.css 의 .topbar 가 시트보다 위(z-index:30)에 있지 않아요');
need(js.includes('function syncSheetTop('), 'app/app.js 에 시트 높이 맞춤(syncSheetTop)이 없어요');
need(html.includes('id="decoDark"') && html.includes('role="switch"'),
  'app/index.html 꾸미기 시트에 다크 모드 스위치(#decoDark)가 없어요');
need(html.includes('id="themeList"') && js.includes('const THEMES = ['),
  'app/index.html/app.js 에 테마 5종 카드(#themeList·THEMES)가 없어요');
for (const t of ['모노 블랙', '세이지', '테라코타', '더스티 라벤더', '버터 브라운']) {
  need(js.includes(t), `app/app.js 에 '${t}' 테마가 없어요`);
}
need(cssAll.includes('repeat(8,1fr)') && cssAll.includes('.theme-chips'),
  'app/styles.css 에 8열 컬러차트·테마 3색 칩 스타일이 없어요');
const tileBlock = js.slice(js.indexOf('const PALETTE_TILES = ['), js.indexOf('];', js.indexOf('const PALETTE_TILES = [')));
need((tileBlock.match(/'#[0-9a-f]{6}'/g) || []).length === 56,
  'app/app.js 의 컬러차트가 8열×7행(56칸)이 아니에요');

/* v1.5.4 — 달력 아래 플래너에서 그날 공부기록 지우기 · 시간 조정 · 과목 변경 */
need(js.includes('function editSession(') && js.includes('function shiftDayTotals(') && js.includes('function parseDayTime('),
  'app/app.js 에 기록 고치기(editSession·shiftDayTotals·parseDayTime)가 없어요');
need(js.includes('SESSION_TOMB_MS') && js.includes('deleted.recs'),
  'app/app.js 에 지운 기록 기억(SESSION_TOMB_MS·deleted.recs)이 없어요');
need(js.includes('function sessionRowHtml(') && js.includes('function sessionEditorHtml(') && js.includes('data-ses-open'),
  'app/app.js 에 기록 줄·고치기 상자(sessionRowHtml·sessionEditorHtml)가 없어요');
need(css.includes('.ses-row{') && css.includes('.ses-edit{') && css.includes('.ses-del{'),
  'app/styles.css 에 기록 줄·고치기 상자 스타일이 없어요');
need(js.includes('aggAt') && js.includes('totalAt'),
  'app/app.js 기기 간 합치기에 고친 날 합계 표시(aggAt·totalAt)가 없어요');

/* v1.7.0 — 내 방 꾸미기 · 저금통 · 손그림 방 6종 · 소품 상점 14종 */
need(html.includes('id="panel-room"') && html.includes('data-tab="room"'),
  'app/index.html 에 내 방 탭(#panel-room · data-tab="room")이 없어요');
need(html.includes('id="piggyChip"') && html.includes('id="piggyLine"') && html.includes('id="totalLine"'),
  'app/index.html 에 저금통 칩(#piggyChip/#piggyLine)이나 #totalLine 이 없어요');
need(html.includes('id="sheet-room"') && html.includes('id="rsRooms"') && html.includes('id="rsDone"'),
  'app/index.html 에 내 방 시작하기 시트(#sheet-room)가 없어요');
need(js.includes('const ROOM_DEFS = {') && js.includes('const ROOM_ITEMS = ['),
  'app/app.js 에 내 방 정의(ROOM_DEFS · ROOM_ITEMS)가 없어요');
const roomItemsBlock = (js.match(/const ROOM_ITEMS = \[[\s\S]*?\n  \];/) || [''])[0];
const roomItemIds = [...roomItemsBlock.matchAll(/\{ id: '([a-z]+)', name: '/g)].map(m => m[1]);
need(roomItemIds.length >= 12, `소품 상점이 ${roomItemIds.length}종이에요 (12종 이상이어야 해요)`);
for (const id of roomItemIds) {
  const p = path.join(root, 'app', 'assets', 'items', `item-${id}.webp`);
  need(existsSync(p) && statSync(p).size > 3000, `app/assets/items/item-${id}.webp 소품 그림이 없거나 너무 작아요`);
  need(sw.includes(`./assets/items/item-${id}.webp`), `app/sw.js 오프라인 캐시 목록에 item-${id}.webp 가 없어요`);
}
for (const rid of ['general', 'college', 'high', 'job', 'exam', 'worker']) {
  const p = path.join(root, 'app', 'assets', 'rooms', `room-${rid}.webp`);
  need(existsSync(p) && statSync(p).size > 20000, `app/assets/rooms/room-${rid}.webp 방 배경이 없거나 너무 작아요`);
  need(sw.includes(`./assets/rooms/room-${rid}.webp`), `app/sw.js 오프라인 캐시 목록에 room-${rid}.webp 가 없어요`);
  need(js.includes(`assets/rooms/room-${rid}.webp`), `app/app.js 의 ROOM_DEFS 에 ${rid} 방 그림이 없어요`);
}
need((CACHE_RE ? Number(CACHE_RE[1]) : 0) >= 54, `app/sw.js 캐시가 v${CACHE_RE ? CACHE_RE[1] : '?'} 예요 (v1.7.1 은 v54 이상)`);
need(js.includes('function piggyBalance(') && js.includes('function buyRoomItem(') && js.includes('function toggleRoomItem('),
  'app/app.js 에 저금통 계산·소품 구매 함수(piggyBalance·buyRoomItem·toggleRoomItem)가 없어요');
need(js.includes('function renderRoom(') && js.includes('function currentRoomId(') && js.includes('function setRoomFollow('),
  'app/app.js 에 내 방 그리기·모드 연동(renderRoom·currentRoomId·setRoomFollow)이 없어요');
need(js.includes('base.room = normRoom(raw.room)') && js.includes('out.room = {'),
  'app/app.js 저장·기기 간 합치기에 내 방(room) 상태가 빠졌어요');

/* v1.7.1 — 소품 자유 배치(배치 꾸미기) · 빈 방·소품 23종 상점 */
need(roomItemIds.length >= 23, `소품 상점이 ${roomItemIds.length}종이에요 (v1.7.1 은 23종 이상이어야 해요)`);
need(html.includes('id="roomArrangeBtn"') && html.includes('id="roomArrangeBar"') && html.includes('id="roomArrangeSel"'),
  'app/index.html 에 배치 꾸미기 버튼·툴바(#roomArrangeBtn/#roomArrangeBar)가 없어요');
need(js.includes('function beginRoomDrag(') && js.includes('function moveRoomDrag(') && js.includes('function endRoomDrag(')
  && js.includes('function roomArrangeAction(') && js.includes('function normLayoutEntry(') && js.includes('function roomLayoutFor('),
  'app/app.js 에 소품 자유 배치(끌기·툴바·저장) 함수가 없어요');
need(js.includes('r.layout[rid] || 0') && js.includes('layout: rLayout') && js.includes('layout: lay'),
  'app/app.js 자유 배치 저장(layout)이 저장·합치기·동기화에 연결되지 않았어요');
need(css.includes('.room-arrange-btn') && css.includes('.room-arrange-bar') && css.includes('.room-stage.arranging .room-item'),
  'app/styles.css 에 배치 꾸미기 스타일(.room-arrange-btn/.room-arrange-bar/.arranging .room-item)이 없어요');

/* v1.7.2 — 달력 아래 10분 플래너: 색을 채운 칸(.pl-c.on) 위에도 1시간 경계선이 보이게 */
need(css.includes('--pl-hour-on:#A8926F;') && css.includes('--pl-hour-on:#554B3E;')
  && css.includes('.pl-c.on::after{content:\'\';position:absolute;left:0;right:-1px;bottom:0;height:1px;background:var(--pl-hour-on);pointer-events:none}')
  && css.includes('.pl-row:last-child .pl-c.on::after{display:none}'),
  'app/styles.css 에 플래너 채운 칸 1시간 경계선(--pl-hour-on · .pl-c.on::after)이 없어요');

/* v1.7.3 — 2027년 최저시급 10,700원 · 옛 기본값(10,320원) 한 번만 올리는 마이그레이션 */
need(js.includes('const WAGE_DEFAULT = 10700;') && js.includes('const WAGE_OLD_DEFAULT = 10320;')
  && js.includes('const WAGE_REV = 2027;') && js.includes('wageRev: WAGE_REV'),
  'app/app.js 에 2027년 최저시급 상수(WAGE_DEFAULT 10700 · WAGE_OLD_DEFAULT 10320 · WAGE_REV 2027)가 없어요');
need(js.includes("const rawSettings = raw.settings || {};")
  && js.includes("if (Number(rawSettings.wageRev) !== WAGE_REV) {")
  && js.includes("if (Number(rawSettings.wage) === WAGE_OLD_DEFAULT) base.settings.wage = WAGE_DEFAULT;")
  && js.includes("base.settings.wageRev = WAGE_REV;"),
  'app/app.js merge() 에 옛 기본 시급(10,320원)만 한 번 10,700원으로 올리는 마이그레이션이 없어요');
need(html.includes('2027년 최저시급은 10,700원이에요.') && js.includes("'2027년 최저시급은 10,700원이에요. '")
  && html.includes('id="wageLine">시급 ₩10,700<') && html.includes('오전 7시 초기화 · ₩10,700 · 기말'),
  'app/index.html·app/app.js 에 2027년 최저시급 10,700원 안내·표시가 없어요');
need(CACHE_RE && Number(CACHE_RE[1]) >= 56, `app/sw.js 캐시가 v${CACHE_RE ? CACHE_RE[1] : '?'} 예요 (v1.7.3 은 v56 이상)`);
need(js.includes('function submitTodoForm(form)') && js.includes("input.dataset.enterCompose") && js.includes("t.dataset.ime = '0';")
  && js.includes("cardList.addEventListener('keyup', (e) => {"),
  'app/app.js 에 갤탭·안드로이드 할 일 등록 수정(submitTodoForm · enterCompose · focusout 조합 초기화)이 없어요');
need(read('README.md').includes('2027년 최저시급(10,700원)') && read('README.md').includes('StudyMate-Widget-1.7.3-portable.exe')
  && read('README.md').includes('StudyMate-Setup-1.7.3.exe'),
  'README.md 에 2027년 최저시급(10,700원) 설명이나 v1.7.3 exe 이름이 없어요');

/* v1.4.10 — app.js 가 문법 오류 없이 읽히는지 (한 글자 실수로 앱 전체가 멈추지 않게) */
try { new Function(js); } catch (e) { errors.push('app/app.js 에 문법 오류가 있어요: ' + e.message); }

if (errors.length) {
  console.error('빌드 중단 — 내장 app/ 이 최신 버전이 아니에요:');
  errors.forEach((e) => console.error('  · ' + e));
  process.exit(1);
}
console.log(`OK — v${version} (6개 공부 모드·모드별 디자인·사진 두 장·내 글꼴·미니 탭 순공·과목/할 일/명언 366선) 화면이 exe 안에 그대로 들어갑니다.`);
