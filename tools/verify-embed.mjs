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
need(/function syncCalendarDate\(\) \{\n    const k = studyKey\(\);/.test(js),
  'syncCalendarDate 가 todayKey 기준이에요 (새벽에 달력이 하루 먼저 넘어가는 회귀)');
need(/function rollover\(\)[\s\S]{0,700}?selectedKey = key;/.test(js),
  'rollover 가 달력 선택 날짜를 새 공부일(studyKey)로 맞추지 않아요');
need(main.includes("'serviceworkers', 'cachestorage'"), 'electron/main.js 가 서비스 워커·캐시를 비우지 않아요');
need(main.includes('StudyMate-gen2'), 'electron/main.js 가 새 데이터 폴더를 쓰지 않아요');

if (errors.length) {
  console.error('빌드 중단 — 내장 app/ 이 최신 버전이 아니에요:');
  errors.forEach((e) => console.error('  · ' + e));
  process.exit(1);
}
console.log(`OK — v${version} (과목 탭·하위 할 일·학기·공부 명언 366선) 화면이 exe 안에 그대로 들어갑니다.`);
