/* 빌드 전에 "exe 안에 들어갈 app/이 정말 최신(과목 탭·하위 할 일·학기·명언)인지" 확인한다.
   package.json 의 version 과 electron/main.js 의 APP_VERSION, app/index.html 의
   data-app-version 이 모두 같은지, 과목 칩·명언 요소가 있는지 검사하고
   다르면 빌드를 멈춘다. npm install 의 postinstall 로 자동 실행된다.
   실행: node tools/verify-embed.mjs  */
import { readFileSync } from 'node:fs';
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
need(/function setRunning\(on\)[\s\S]{0,900}?syncPush\(\{ force: true \}\)/.test(js),
  'setRunning 이 시작/정지 직후 바로 올리지 않아요 (다른 기기가 몇 초 안에 따라와야 해요)');
need(js.includes('remoteActiveSubject'), 'app/app.js 가 타이머를 따라갈 때 선택 과목도 맞추지 않아요');
need(js.includes('unionStates'), 'app/app.js 에 기기 간 합치기(unionStates)가 없어요');
need(/const CACHE = 'studymate-v9';/.test(sw), 'app/sw.js 캐시가 studymate-v9 이 아니에요');
need(read('app/manifest.webmanifest').includes('"standalone"'), 'manifest 의 display 가 standalone 이 아니에요');
need(/function syncCalendarDate\(\)\s*\{\s*const k = studyKey\(\);/.test(js),
  'syncCalendarDate 가 todayKey 기준이에요 (새벽에 달력이 하루 먼저 넘어가는 회귀)');
need(/function rollover\(\)[\s\S]{0,700}?selectedKey = key;/.test(js),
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
need((html.match(/<b data-close="1">/g) || []).length === 4,
  'app/index.html 의 4개 시트 제목(<b>)에 data-close="1" 이 붙지 않았어요');
need((html.match(/class="x" data-close="1"/g) || []).length === 4,
  'app/index.html 의 4개 시트에 닫기(✕) 버튼이 없어요');
need(/function sheetsOpen\(\)/.test(js) && js.includes("e.key === 'Escape'"),
  'app/app.js 에 Escape 로 시트 닫기가 없어요');
need(/closest\('\[data-close\]'\)/.test(js),
  'app/app.js 가 [data-close] 클릭을 위임으로 받지 않아요 (다시 그려진 요소도 닫혀야 해요)');

if (errors.length) {
  console.error('빌드 중단 — 내장 app/ 이 최신 버전이 아니에요:');
  errors.forEach((e) => console.error('  · ' + e));
  process.exit(1);
}
console.log(`OK — v${version} (과목 탭·하위 할 일·학기·공부 명언 366선·시트 뒤로가기) 화면이 exe 안에 그대로 들어갑니다.`);
