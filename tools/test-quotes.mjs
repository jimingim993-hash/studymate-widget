/* 공부 명언 366선 검수 — app/app.js 의 QUOTES 를 그대로 읽어 확인한다.
   A) 366개인지, 문장이 모두 다른지
   B) QUOTE_STEP 이 366과 서로소라 366일 동안 하루도 겹치지 않는지
   C) 심리·힐링·자기수용 문구가 섞이지 않았는지
   실행: node tools/test-quotes.mjs  */
import { readFileSync } from 'node:fs';

const SRC = new URL('../app/app.js', import.meta.url);
const src = readFileSync(SRC, 'utf8');
const start = src.indexOf('const QUOTES = [');
const end = src.indexOf('const QUOTE_STEP');
if (start < 0 || end < 0) {
  console.error('FAIL — app/app.js 에서 QUOTES/QUOTE_STEP 를 찾지 못했어요');
  process.exit(1);
}
const QUOTES = new Function(src.slice(start, end) + '\n; return QUOTES;')();
const STEP = Number((src.match(/const QUOTE_STEP\s*=\s*(\d+)/) || [])[1]);

const fails = [];
const check = (name, ok, detail = '') => {
  console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (detail ? '  ' + detail : ''));
  if (!ok) fails.push(name);
};

check('공부 명언 366개', QUOTES.length === 366, `${QUOTES.length}개`);
const texts = QUOTES.map((q) => String(q[0] || '').trim());
const authors = QUOTES.map((q) => String(q[1] || '').trim());
check('모든 문장이 서로 다름', new Set(texts).size === texts.length, `${new Set(texts).size}종`);
check('빈 문장·빈 출처 없음', texts.every((t) => t.length >= 6) && authors.every((a) => a.length >= 1));
check('QUOTE_STEP 366과 서로소', Number.isInteger(STEP) && gcd(STEP, QUOTES.length) === 1, `step ${STEP}`);

const BANNED = ['힐링', '위로', '자기수용', '자존감', '마음 챙김', '우울', '불안', '상처', '치유'];
const hits = [];
texts.forEach((t) => BANNED.forEach((w) => { if (t.includes(w)) hits.push(`${w}: ${t}`); }));
check('심리·힐링 문구 없음', hits.length === 0, hits.join(' / '));

/* 앱과 같은 방식: 날짜 키 → 경과일 × 스텝 → 인덱스 */
const idxOf = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  const days = Math.floor(Date.UTC(y, m - 1, d) / 86400000);
  return ((days * STEP) % QUOTES.length + QUOTES.length) % QUOTES.length;
};
const kstToday = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Seoul' });
const [ty, tm, td] = kstToday.split('-').map(Number);
let unique = true;
const seen = new Set();
for (let i = 0; i < 366; i++) {
  const dt = new Date(Date.UTC(ty, tm - 1, td + i));
  const key = dt.toISOString().slice(0, 10);
  const idx = idxOf(key);
  if (seen.has(idx)) unique = false;
  seen.add(idx);
}
check('오늘부터 366일 하루도 겹치지 않음', unique && seen.size === 366, `${seen.size}일`);

const ti = idxOf(kstToday);
console.log(`\n오늘(${kstToday})의 명언 [${ti}]: ${texts[ti]} — ${authors[ti]}`);
console.log('\n' + (fails.length ? 'SOME FAILED' : 'ALL PASS'));
process.exit(fails.length ? 1 : 0);

function gcd(a, b) {
  a = Math.abs(a); b = Math.abs(b);
  while (b) { const t = a % b; a = b; b = t; }
  return a;
}
