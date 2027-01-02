/* 공부메이트 StudyMate — widget logic */
(() => {
  'use strict';

  /* ─────────────── 상수 · 기본값 ─────────────── */
  const APP_VERSION = '1.7.3';
  window.STUDYMATE_VERSION = APP_VERSION;
  /* 안드로이드 APK 앱 브릿지 (2026-12-26) — window.StudyMateAndroid 가 있는 APK 안에서만 true.
     일반 브라우저·PC(.exe)에는 이 객체가 없으므로 아래 안드로이드 훅은 하나도 동작하지 않는다. */
  const SM_ANDROID = (() => {
    try { return !!(window.StudyMateAndroid && window.StudyMateAndroid.isNative && window.StudyMateAndroid.isNative()); } catch (e) { return false; }
  })();

  /* 오류 제보용 — 화면에서 난 오류를 최근 20줄만 모아 둔다 (v1.4.3). 기기 밖으로는 제보할 때만 나간다. */
  const BUG_LOG_MAX = 20;
  const bugLogs = [];
  function pushBugLog(line) {
    const t = new Date();
    const hh = String(t.getHours()).padStart(2, '0') + ':' + String(t.getMinutes()).padStart(2, '0') + ':' + String(t.getSeconds()).padStart(2, '0');
    bugLogs.push(hh + ' ' + String(line || '').replace(/\s+/g, ' ').slice(0, 300));
    if (bugLogs.length > BUG_LOG_MAX) bugLogs.splice(0, bugLogs.length - BUG_LOG_MAX);
  }
  window.addEventListener('error', (e) => {
    const where = e && e.filename ? ` @${String(e.filename).split('/').pop()}:${e.lineno || 0}:${e.colno || 0}` : '';
    pushBugLog(`[error] ${(e && e.message) || 'unknown'}${where}`);
  });
  window.addEventListener('unhandledrejection', (e) => {
    const r = e && e.reason;
    pushBugLog(`[reject] ${(r && (r.stack || r.message)) || String(r)}`);
  });
  const WAGE_DEFAULT = 10700;       // 2027년 최저시급 (고용노동부 고시 제2026-60호 · 2027.1.1~12.31)
  const WAGE_OLD_DEFAULT = 10320;   // 2026년 최저시급 — v1.7.3에서 옛 기본값만 한 번 올린다
  const WAGE_REV = 2027;            // 시급 기본값 세대 표시 — 한 번 올린 뒤에는 직접 고른 10,320원도 유지
  const KEY = 'studymate.v1';
  const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
  const TERM_DEFAULT = '2026-2학기';
  const SUBJECT_SEED = ['청소년문제론', '평생교육방법론', '수어'];
  const SUBJECT_ALL = 'all';   // '전체/자유공부' — 과목을 고르지 않았을 때

  /* v1.5.1 — 모드 기본색은 맑은 파스텔 톤, 글자·강조는 진한 딥톤(가독성 유지) */
  const ACCENTS = {
    sage:     { name: '파스텔 세이지', main: '#A8D5B5', deep: '#4F7A62' },
    peach:    { name: '파스텔 피치',   main: '#F7C9B4', deep: '#A9634E' },
    lavender: { name: '파스텔 라벤더', main: '#C9BEE8', deep: '#5F4E94' },
    sky:      { name: '파스텔 베이비블루', main: '#A9CCE3', deep: '#42698A' },
    gold:     { name: '파스텔 버터',   main: '#F3DFA8', deep: '#7E6418' },
    teal:     { name: '파스텔 아쿠아', main: '#A8DDD6', deep: '#357E76' }
  };
  /* ── 직접 바꾸기 (v1.5.1) — 포인트·카드·배경·글자를 타일로 고른다 ── */
  const PALETTE_PARTS = [
    { id: 'point', name: '포인트' },
    { id: 'card', name: '카드' },
    { id: 'bg', name: '배경' },
    { id: 'text', name: '글자' }
  ];
  let palPart = 'point';
  function hslToHex(h, s, l) {
    h = ((h % 360) + 360) % 360;
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = l - c / 2;
    let r = 0, g = 0, b = 0;
    if (h < 60) { r = c; g = x; } else if (h < 120) { r = x; g = c; }
    else if (h < 180) { g = c; b = x; } else if (h < 240) { g = x; b = c; }
    else if (h < 300) { r = x; b = c; } else { r = c; b = x; }
    return rgbHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
  }
  /* 8열 × 7행 = 56칸 (v1.5.2 — 인스타 참고 이미지의 색 배열 그대로)
     좌→우: 버터노랑 · 살구주황 · 코랄레드 · 로즈핑크 · 라벤더 · 스카이블루 · 민트 · 세이지그린
     위 6행: 아주 연한 파스텔 → 파스텔 → 소프트 → 미디엄 → 딥톤 → 다크톤 (채도 높은 원색이 아니라 차분한 뮤트 톤)
     맨 아래 7행: 순백 → 밝은 회색 → 중간 회색 → 진한 회색 → 검정 */
  const PALETTE_TILES = [
    '#fff6d5', '#ffe8d6', '#fee1db', '#fde3ec', '#eee7f7', '#e2eefa', '#dff2ec', '#e8efdd',
    '#f9e7a7', '#fdd2b0', '#fac1b8', '#f7c4d3', '#d8cdef', '#c6dcf3', '#c0e6d7', '#d1e0c1',
    '#f2d77e', '#f4b98d', '#f2a595', '#eea6bc', '#c2b1e7', '#a8c9ea', '#9fd6c1', '#b9cea3',
    '#dab95a', '#d8956a', '#d48479', '#ce8398', '#9d8bc5', '#7fa6cd', '#74b69b', '#93ad7d',
    '#b5963d', '#ba7346', '#b66055', '#b05f76', '#7b68a6', '#5b85af', '#589079', '#72885f',
    '#8c7742', '#8c6046', '#8c5a50', '#8a5a68', '#6a5c85', '#546e88', '#4c6a5c', '#5f6b4f',
    '#ffffff', '#f1f1f1', '#dadada', '#bbbbbb', '#949494', '#666666', '#3a3a3a', '#1c1c1c'
  ];

  /* 테마 5종 (v1.5.2) — 카드의 3색 칩(배경·포인트·글자)과 같은 조합을 한 번에 적용한다 */
  const THEMES = [
    { id: 'mono',       name: '모노 블랙',     bg: '#F6F6F6', card: '#FFFFFF', point: '#9E9E9E', text: '#1C1C1C', chips: ['#FFFFFF', '#B9B9B9', '#1C1C1C'] },
    { id: 'sage',       name: '세이지',        bg: '#F5F2E6', card: '#FFFDF6', point: '#A9BF9A', text: '#3F5238', chips: ['#F3F0E4', '#B7C9A8', '#4A5F45'] },
    { id: 'terracotta', name: '테라코타',      bg: '#FAEDE3', card: '#FFF9F4', point: '#C4705A', text: '#5C3B2C', chips: ['#F7E7DC', '#C4705A', '#6B4634'] },
    { id: 'lavender',   name: '더스티 라벤더', bg: '#F2EEF8', card: '#FCFAFE', point: '#A99BC4', text: '#4A3F63', chips: ['#ECE7F5', '#A99BC4', '#584C74'] },
    { id: 'butter',     name: '버터 브라운',   bg: '#FBF5E3', card: '#FFFDF4', point: '#DCC08A', text: '#5A452C', chips: ['#FBF3D9', '#E4D3B0', '#6A5236'] }
  ];
  function themeById(id) { return THEMES.find(t => t.id === id) || null; }
  /* 지금 팔레트가 어느 테마와 같은지 (하나라도 직접 바꿨으면 없음) */
  function activeThemeId() {
    const p = paletteOf();
    if (!p.bg || !p.point || !p.text) return '';
    const hit = THEMES.find(t => {
      const want = themeValues(t);
      return ['bg', 'card', 'point', 'text'].every(k => String(p[k]).toLowerCase() === String(want[k]).toLowerCase());
    });
    return hit ? hit.id : '';
  }
  /* 테마 색을 지금 다크/라이트에 맞춰 — 다크에서도 같은 분위기가 읽히게 */
  function themeValues(t) {
    if (S.settings.theme !== 'dark') return { bg: t.bg, card: t.card, point: t.point, text: t.text };
    return {
      bg: mixHex(t.bg, '#121110', 0.88),
      card: mixHex(t.card, '#171512', 0.85),
      point: mixHex(t.point, '#FFFFFF', 0.18),
      text: mixHex(t.text, '#FFFFFF', 0.86)
    };
  }
  function applyThemePreset(id, opts) {
    const t = themeById(id);
    if (!t) return;
    const v = themeValues(t);
    S.settings.palette = { point: v.point.toLowerCase(), card: v.card.toLowerCase(), bg: v.bg.toLowerCase(), text: v.text.toLowerCase() };
    S.settings.accentPreset = false;
    S.settings.accentCustom = '';
    S.settings.themePreset = id;
    applyPalette();
    applyAccent();
    save(true);
    renderPalette();
    renderThemes();
    if (!opts || !opts.quiet) toast(`${t.name} 테마로 바꿨어요`);
  }
  function renderThemes() {
    const list = $('themeList');
    if (!list) return;
    const on = activeThemeId();
    list.innerHTML = THEMES.map(t =>
      `<button type="button" class="theme-card${t.id === on ? ' on' : ''}" data-theme-id="${t.id}"
        role="option" aria-selected="${t.id === on}" title="${escapeAttr(t.name)}">
        <span class="theme-chips">${t.chips.map(c => `<i style="background:${c}"></i>`).join('')}</span>
        <b>${escapeHTML(t.name)}</b></button>`).join('');
    const dark = $('decoDark');
    if (dark) dark.setAttribute('aria-checked', S.settings.theme === 'dark' ? 'true' : 'false');
  }
  function paletteOf() {
    if (!S.settings.palette || typeof S.settings.palette !== 'object') S.settings.palette = { point: '', card: '', bg: '', text: '' };
    const p = S.settings.palette;
    PALETTE_PARTS.forEach(x => { if (!HEX_RE.test(String(p[x.id] || ''))) p[x.id] = ''; });
    return p;
  }
  function applyPalette() {
    const root = document.documentElement.style;
    const p = paletteOf();
    const dark = S.settings.theme === 'dark';
    const fallbackBg = dark ? '#181613' : '#FFFCF7';
    const bg = p.bg || '';
    const card = p.card || '';
    const text = p.text || '';
    const set = (k, v) => { if (v) root.setProperty(k, v); else root.removeProperty(k); };
    set('--bg1', bg);
    set('--bg2', bg ? mixHex(bg, '#000000', 0.05) : '');
    set('--card', card);
    set('--card2', card ? mixHex(card, '#000000', dark ? 0.06 : 0.025) : '');
    set('--ink', text);
    const baseBg = bg || fallbackBg;
    /* 보조 글자(--ink2)·흐린 글자(--mute) — 테마 색을 골라도 읽히게 조금 더 진하게 (v1.5.2) */
    set('--ink2', text ? mixHex(text, baseBg, 0.28) : '');
    set('--mute', text ? mixHex(text, baseBg, 0.5) : '');
  }
  function renderPalette() {
    const parts = $('palParts');
    const grid = $('palGrid');
    if (!parts || !grid) return;
    const p = paletteOf();
    parts.innerHTML = PALETTE_PARTS.map(x => {
      const c = p[x.id];
      const dot = c || (x.id === 'point' ? accentColors().main
        : x.id === 'card' ? '#FFFFFF' : x.id === 'bg' ? (S.settings.theme === 'dark' ? '#181613' : '#FFFCF7')
        : (S.settings.theme === 'dark' ? '#F4ECE1' : '#342E28'));
      return `<button type="button" class="pal-part${x.id === palPart ? ' on' : ''}" data-pal-part="${x.id}" aria-pressed="${x.id === palPart}">
        <i style="background:${dot}"></i>${x.name}</button>`;
    }).join('');
    const cur = p[palPart] || '';
    grid.innerHTML = PALETTE_TILES.map((hex, i) =>
      `<button type="button" class="pal-tile${hex.toLowerCase() === cur.toLowerCase() ? ' on' : ''}" data-pal-color="${hex}"
        style="background:${hex}" title="${hex.toUpperCase()}" aria-label="${hex.toUpperCase()}"></button>`).join('');
  }
  function setPaletteColor(hex) {
    if (!HEX_RE.test(String(hex || ''))) return;
    const p = paletteOf();
    p[palPart] = String(hex).toLowerCase();
    if (palPart === 'point') S.settings.accentPreset = false;
    applyPalette();
    if (palPart === 'point') applyAccent();
    save(true);
    renderPalette();
    renderThemes();   // 테마와 달라졌으면 테마 카드 선택을 푼다 (v1.5.2)
    /* 글자를 배경과 거의 같은 색으로 고르면 안 보인다 — 한 번 알려 준다 */
    if (palPart === 'text') {
      const bg = p.bg || (S.settings.theme === 'dark' ? '#181613' : '#FFFCF7');
      const L1 = relLum(p.text), L2 = relLum(bg);
      const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
      if (ratio < 2.5) toast('글자색이 배경과 비슷해 잘 안 보여요 · 진한 색을 골라 주세요');
    }
  }
  function resetPalette() {
    S.settings.palette = { point: '', card: '', bg: '', text: '' };
    S.settings.accentCustom = '';
    S.settings.accentPreset = true;
    S.settings.themePreset = '';
    S.settings.accent = MODE_ACCENT[S.settings.mode] || 'sage';
    applyAccent();
    applyPalette();
    save(true);
    renderPalette();
    renderThemes();
    toast('모드 기본 색으로 돌아갔어요');
  }

  /* ── 내 색 고르기 (v1.5.1) — 직접 고른 한 색에서 진한 강조·연한 배경·글자색을 파생한다 ── */
  const HEX_RE = /^#[0-9a-f]{6}$/i;
  function hexRgb(h) {
    const s = String(h || '');
    if (!HEX_RE.test(s)) return null;
    return [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
  }
  function rgbHex(r, g, b) {
    const f = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
    return '#' + f(r) + f(g) + f(b);
  }
  function mixHex(a, b, t) {
    const A = hexRgb(a), B = hexRgb(b);
    if (!A || !B) return String(a || '');
    return rgbHex(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t);
  }
  function relLum(h) {
    const c = hexRgb(h);
    if (!c) return 0.5;
    const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  }
  function customAccent() {
    const p = (S.settings && S.settings.palette) || {};
    const ph = String(p.point || '');
    if (HEX_RE.test(ph)) return ph.toLowerCase();
    const h = String((S.settings && S.settings.accentCustom) || '');
    return HEX_RE.test(h) ? h.toLowerCase() : '';
  }
  /* 화면에 쓸 세 가지 색 — main(포인트) · deep(진한 글자·강조) · on(포인트 위 글자) */
  function accentColors() {
    const c = customAccent();
    const dark = S.settings.theme === 'dark';
    if (!c) {
      const a = ACCENTS[S.settings.accent] || ACCENTS.sage;
      const La = relLum(a.main);
      const onA = (1.05 / (La + 0.05)) >= ((La + 0.05) / (relLum('#2B2620') + 0.05)) ? '#FFFFFF' : '#2B2620';
      return { main: a.main, deep: dark ? a.main : a.deep, on: onA };
    }
    /* 다크에서는 밝게, 라이트에서는 어둡게 — 어떤 색을 골라도 배경 위에서 읽히게 */
    const deep = dark ? mixHex(c, '#FFFFFF', 0.5) : mixHex(c, '#2B2620', 0.46);
    /* 포인트 색 위에 올릴 글자는 흰색·어두운색 중 잘 보이는 쪽 (파스텔이면 어두운 글자) */
    const L = relLum(c);
    const cWhite = 1.05 / (L + 0.05);
    const cInk = (L + 0.05) / (relLum('#2B2620') + 0.05);
    return { main: c, deep, on: cWhite >= cInk ? '#FFFFFF' : '#2B2620' };
  }
  /* HEX ↔ HSV (컬러차트 조작용) */
  function hexToHsv(h) {
    const c = hexRgb(h) || [0, 0, 0];
    const r = c[0] / 255, g = c[1] / 255, b = c[2] / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    let hue = 0;
    if (d) {
      if (mx === r) hue = ((g - b) / d) % 6;
      else if (mx === g) hue = (b - r) / d + 2;
      else hue = (r - g) / d + 4;
      hue *= 60;
      if (hue < 0) hue += 360;
    }
    return { h: Math.round(hue), s: mx ? d / mx : 0, v: mx };
  }
  function hsvToHex(hue, s, v) {
    const c = v * s;
    const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
    const m = v - c;
    let r = 0, g = 0, b = 0;
    if (hue < 60) { r = c; g = x; }
    else if (hue < 120) { r = x; g = c; }
    else if (hue < 180) { g = c; b = x; }
    else if (hue < 240) { g = x; b = c; }
    else if (hue < 300) { r = x; b = c; }
    else { r = c; b = x; }
    return rgbHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
  }
  /* 배지 문구 — 'D-day'는 고정 글자가 아니라 설정의 D-day 날짜로 매일 계산한다 (v1.4.13)
     (예전 프리셋 '기말 D-8' 은 날짜가 지나도 그대로라 아래 '오늘 번 돈'의 D-day 와 어긋났다) */
  const BADGE_DDAY = '__dday__';
  const BADGE_PRESETS = ['오늘도 화이팅', BADGE_DDAY, '집중 모드', '한 걸음씩', '스스로에게 선물', '조용히 쌓이는 중'];
  /* '기말 D-8'·'자격증 D-12'·'시험 D-DAY' 처럼 날짜를 박아 둔 배지는 자동 D-day 로 바꾼다 */
  const FIXED_DDAY_RE = /(^|\s)D[-+]\d+$|D-DAY$/i;
  function badgeText() {
    const b = S.settings.badge || '오늘도 화이팅';
    /* v1.5.6 — 이 모드에 D-day 가 없으면 D-day 배지 대신 기본 문구 (다른 모드의 D-day 를 끌어오지 않는다) */
    if (b === BADGE_DDAY) return ddayText() || '오늘도 화이팅';
    return b;
  }
  function badgeLabel(b) {
    if (b !== BADGE_DDAY) return b;
    const t = ddayText();
    return t ? `📅 D-day 자동 (${t})` : '📅 D-day 자동';
  }

  /* ─────────────── 오늘의 공부 명언 ───────────────
     공부·집중·노력·실행·도전에 관한 명언 366개를 1년 366일 매일 다르게 보여 준다.
     날짜 키 → 경과일 × 스텝(366과 서로소) → 인덱스라서 366일 동안 하루도 겹치지 않는다.
     같은 날은 새로고침해도 그대로, 경계 시각(기본 오전 7시)이 지나 날짜 키가 바뀌면
     곧바로 다음 문구로 넘어간다. */
  const QUOTES = [
    ['집중은 재능이 아니라 훈련이다.', '칼 뉴포트, 『딥 워크』'],
    ['깊은 집중에는 혼자 있는 시간이 필요하다.', '칼 뉴포트'],
    ['한 시간의 깊은 집중은 여섯 시간의 산만함을 이긴다.', '공부 격언'],
    ['집중이 흐트러지면 다시 돌아오면 된다. 몇 번이든.', '공부 격언'],
    ['집중하는 시간에는 길이가 아니라 밀도가 있다.', '공부 격언'],
    ['핸드폰을 다른 방에 두고 앉은 10분이 진짜 공부다.', '공부 격언'],
    ['집중력은 하루에 몇 번이고 다시 데려올 수 있다.', '공부 격언'],
    ['책상 위를 비우면 머릿속도 비워진다.', '공부 격언'],
    ['20분 집중하고 5분 쉬는 리듬이 하루를 지킨다.', '공부 격언'],
    ['쉬는 시간을 정해 두면 공부가 더 길게 간다.', '공부 격언'],
    ['알림을 끄는 순간 공부의 절반이 시작된다.', '공부 격언'],
    ['딴짓을 줄이는 가장 빠른 방법은 할 일을 하나로 정하는 것이다.', '공부 격언'],
    ['한 번에 한 과목만 펼쳐 놓는다.', '공부 격언'],
    ['집중은 의지가 아니라 환경을 정리하는 일이다.', '공부 격언'],
    ['소리가 없는 방이 최고의 학원이다.', '공부 격언'],
    ['집중한 30분은 흐트러진 세 시간보다 앞선다.', '공부 격언'],
    ['눈이 아니라 손이 움직여야 공부가 된다.', '공부 격언'],
    ['읽는 동안에도 질문을 만들면 집중이 유지된다.', '공부 격언'],
    ['지금 하는 한 문제에만 이름을 붙여 준다.', '공부 격언'],
    ['집중이 끊긴 시간을 세지 말고 돌아온 횟수를 세라.', '공부 격언'],
    ['마음이 다른 곳에 있으면 책장만 넘어간다.', '공부 격언'],
    ['공부 시작 전 3분 정리가 두 시간을 바꾼다.', '공부 격언'],
    ['조용한 아침이 하루 집중의 기준을 만든다.', '공부 격언'],
    ['집중은 결심이 아니라 자리 습관에서 나온다.', '공부 격언'],
    ['한 과목을 끝까지 붙잡는 힘이 실력이다.', '공부 격언'],
    ['화면을 끄고 종이를 펼치면 생각이 깊어진다.', '공부 격언'],
    ['몰입은 시간이 아니라 시작에서 온다.', '공부 격언'],
    ['집중의 반대는 산만함이 아니라 포기다.', '공부 격언'],
    ['같은 자리에 다시 앉는 것이 집중 훈련이다.', '공부 격언'],
    ['집중해서 읽은 한 쪽이 흘겨본 열 쪽을 이긴다.', '공부 격언'],
    ['천 리 길도 한 걸음부터.', '한국 속담'],
    ['낙숫물이 댓돌을 뚫는다.', '한국 속담'],
    ['열 번 찍어 안 넘어가는 나무 없다.', '한국 속담'],
    ['공든 탑이 무너지랴.', '한국 속담'],
    ['티끌 모아 태산.', '한국 속담'],
    ['시작이 반이다.', '한국 속담'],
    ['우물을 파도 한 우물을 파라.', '한국 속담'],
    ['구슬이 서 말이라도 꿰어야 보배.', '한국 속담'],
    ['꾸준함은 재능을 이기는 유일한 기술이다.', '공부 격언'],
    ['성공은 매일 반복한 작은 노력의 합이다.', '로버트 콜리어'],
    ['천재는 1퍼센트의 영감과 99퍼센트의 노력이다.', '토머스 에디슨'],
    ['우리는 반복하는 행동이 우리 자신이다. 탁월함은 습관에서 나온다.', '윌 덜런트'],
    ['반복은 학습의 어머니다.', '라틴 격언'],
    ['연습은 완벽을 만들지 않는다. 완벽한 연습이 완벽을 만든다.', '빈스 롬바디'],
    ['하루 한 장이면 일 년에 365장이다.', '공부 격언'],
    ['매일 같은 시간에 앉는 습관이 실력을 만든다.', '공부 격언'],
    ['어제보다 한 문장 더 읽은 사람이 오늘의 나다.', '공부 격언'],
    ['오늘의 한 페이지가 내일의 실력이 된다.', '공부 격언'],
    ['아무것도 하지 않은 날보다 한 줄이라도 쓴 날이 남는다.', '공부 격언'],
    ['힘든 날에도 5분은 한다. 그 5분이 습관을 지킨다.', '공부 격언'],
    ['멈추지 않는 사람이 결국 도착한다.', '공부 격언'],
    ['오늘의 노력은 조용히 쌓이고 있다.', '공부 격언'],
    ['꾸준한 사람은 실력의 위치를 매일 조금씩 옮긴다.', '공부 격언'],
    ['재능은 시작을 빠르게 하지만 습관은 끝까지 간다.', '공부 격언'],
    ['작은 진도를 매일 기록하면 큰 진도가 된다.', '공부 격언'],
    ['쉬운 날에도 루틴을 지키면 어려운 날이 견딘다.', '공부 격언'],
    ['매일 조금씩은 어느 날 갑자기로 보인다.', '공부 격언'],
    ['습관은 오늘 한 번으로 만들어지고 내일 한 번으로 무너진다.', '공부 격언'],
    ['한 달을 버티면 방법이 보이고, 일 년을 버티면 실력이 보인다.', '공부 격언'],
    ['꾸준함은 지루함을 견디는 힘이다.', '공부 격언'],
    ['오늘 할 수 있는 일을 내일로 미루지 마라.', '벤저민 프랭클린'],
    ['계획은 시간을 벌고, 미루기는 시간을 빌린다.', '공부 격언'],
    ['마감은 가장 강력한 스승이다.', '공부 격언'],
    ['책상에 앉은 10분이 완벽한 계획보다 낫다.', '공부 격언'],
    ['완벽한 계획표보다 오늘 지킨 한 칸이 낫다.', '공부 격언'],
    ['해야 할 일을 작게 쪼개면 시작할 수 있다.', '공부 격언'],
    ['5분만 해 보자고 앉으면 한 시간이 간다.', '공부 격언'],
    ['지식은 쌓을수록 무거워지는 것이 아니라 가벼워진다.', '공부 격언'],
    ['미루는 걱정은 시작하면 줄어든다.', '공부 격언'],
    ['시작을 미루는 시간만큼 시험은 가까워진다.', '공부 격언'],
    ['아침 한 시간은 저녁 세 시간을 이긴다.', '공부 격언'],
    ['아침에 가장 어려운 과목을 둔다.', '공부 격언'],
    ['잠들기 전 10분 복습이 아침의 30분을 만든다.', '공부 격언'],
    ['배운 직후 10분 복습이 하루 뒤 한 시간을 아낀다.', '공부 격언'],
    ['시험 범위를 쪼개면 두려움이 줄고 진도가 는다.', '공부 격언'],
    ['오늘의 복습이 기말의 여유다.', '공부 격언'],
    ['오늘의 30분이 시험 전날의 세 시간을 산다.', '공부 격언'],
    ['계획 없는 공부는 책장만 넘긴다.', '공부 격언'],
    ['하루의 목표는 세 개를 넘기지 않는다.', '공부 격언'],
    ['끝낼 시간을 정하면 일이 빨라진다.', '공부 격언'],
    ['쉬는 시간도 계획에 넣어야 지켜진다.', '공부 격언'],
    ['마감을 스스로 앞당기면 여유가 생긴다.', '공부 격언'],
    ['오늘 몫을 끝내면 내일이 가벼워진다.', '공부 격언'],
    ['끝낸 오늘은 내일의 나에게 주는 선물이다.', '공부 격언'],
    ['한 번에 다 하지 않아도 된다. 오늘 몫만 하면 된다.', '공부 격언'],
    ['시간이 없다는 말은 우선순위가 없다는 말이다.', '공부 격언'],
    ['일주일을 계획하면 하루가 달라진다.', '공부 격언'],
    ['달력에 공부 시간을 적으면 시간이 더 생긴다.', '공부 격언'],
    ['시험 날짜에서 거꾸로 세어 오늘을 정한다.', '공부 격언'],
    ['남는 시간을 기다리지 말고 만든다.', '공부 격언'],
    ['30분을 비우면 30분이 생긴다.', '공부 격언'],
    ['책가방을 싸 두면 아침이 빨라진다.', '공부 격언'],
    ['오늘 배운 것을 오늘 한 번 써먹어 본다.', '공부 격언'],
    ['배운 것은 그날 안에 정리해야 내 것이 된다.', '공부 격언'],
    ['계획은 적을 때 절반이 이루어진다.', '공부 격언'],
    ['일은 끝낼 시간을 정할 때 가장 빨리 끝난다.', '공부 격언'],
    ['배우고 때때로 익히면 또한 기쁘지 않은가.', '공자, 『논어』'],
    ['아는 것을 안다 하고 모르는 것을 모른다 함이 앎이다.', '공자'],
    ['옛것을 익히고 새것을 알면 스승이 될 수 있다.', '공자'],
    ['배우기만 하고 생각하지 않으면 어둡고, 생각만 하고 배우지 않으면 위태롭다.', '공자, 『논어』'],
    ['아는 사람은 좋아하는 사람만 못하고, 좋아하는 사람은 즐기는 사람만 못하다.', '공자'],
    ['아는 것이 힘이다.', '프랜시스 베이컨'],
    ['읽기는 완전한 사람을 만든다.', '프랜시스 베이컨'],
    ['백지에 써 보면 아는 것과 모르는 것이 갈린다.', '공부 격언'],
    ['인출해 보는 것이 다시 읽는 것보다 오래 남는다.', '공부 격언'],
    ['간격을 두고 다시 보면 기억이 오래간다.', '공부 격언'],
    ['한 권의 책을 세 번 읽는 것이 세 권을 한 번 읽는 것보다 낫다.', '공부 격언'],
    ['오답 노트는 가장 정직한 선생님이다.', '공부 격언'],
    ['틀린 문제는 나를 가르쳐 주는 선생님이다.', '공부 격언'],
    ['기출은 시험의 언어를 가르쳐 준다.', '공부 격언'],
    ['답을 외우지 말고 이유를 외운다.', '공부 격언'],
    ['개념 하나를 확실히 하면 문제 열 개가 풀린다.', '공부 격언'],
    ['모르는 문제를 붙잡고 있는 시간이 실력이 된다.', '공부 격언'],
    ['모르는 것을 표시해 두면 복습이 짧아진다.', '공부 격언'],
    ['요약은 이해의 증거다.', '공부 격언'],
    ['설명할 수 없으면 아직 이해하지 못한 것이다.', '공부 격언'],
    ['오늘 배운 것을 누군가에게 설명해 보라. 그게 시험이다.', '공부 격언'],
    ['가르치면서 우리는 배운다.', '세네카'],
    ['질문이 있는 공부는 오래 남는다.', '공부 격언'],
    ['모르는 걸 아는 것이 공부의 시작이다.', '공부 격언'],
    ['이해하려고 애쓴 시간은 사라지지 않는다.', '공부 격언'],
    ['이해가 되는 순간이 공부의 가장 큰 보상이다.', '공부 격언'],
    ['기억은 이해의 그림자다.', '공부 격언'],
    ['가장 좋은 공부법은 어제보다 조금 더 이해하는 것이다.', '공부 격언'],
    ['공부의 속도는 이해의 속도에 맞춘다.', '공부 격언'],
    ['중요한 것은 얼마나 오래 앉았나가 아니라 무엇을 이해했나다.', '공부 격언'],
    ['배움에는 왕도가 없다. 다만 순서가 있을 뿐이다.', '공부 격언'],
    ['시험은 이해를 확인하는 점검표다.', '공부 격언'],
    ['시험 전날의 벼락치기는 시험 다음 날 잊힌다.', '공부 격언'],
    ['이해한 것은 잊혀도, 설명해 본 것은 남는다.', '공부 격언'],
    ['글을 쓰는 동안 생각이 정리된다.', '공부 격언'],
    ['필기는 기억의 두 번째 창고다.', '공부 격언'],
    ['노트 한 권이 강의 한 학기를 지킨다.', '공부 격언'],
    ['같은 시간을 공부해도 정리한 사람이 남긴다.', '공부 격언'],
    ['강의는 들을 때보다 다시 정리할 때 내 것이 된다.', '공부 격언'],
    ['책을 읽고 덮기 전에 세 줄로 요약한다.', '공부 격언'],
    ['목차를 먼저 읽으면 이해의 지도가 생긴다.', '공부 격언'],
    ['모르는 단어를 넘기지 않으면 독해가 빨라진다.', '공부 격언'],
    ['계산은 손으로, 개념은 말로 확인한다.', '공부 격언'],
    ['암기할 것은 소리 내어 읽으면 오래 남는다.', '공부 격언'],
    ['잠은 공부의 일부다. 잠을 줄이면 기억도 줄어든다.', '공부 격언'],
    ['좋은 책을 읽는 것은 지난 세기의 현명한 사람들과 대화하는 것이다.', '데카르트'],
    ['책 없는 방은 영혼 없는 몸과 같다.', '키케로'],
    ['배움에 늦은 때는 없다.', '한국 속담'],
    ['읽는 동안 생각이 자란다.', '공부 격언'],
    ['책 한 권은 한 사람의 평생을 빌려 읽는 일이다.', '공부 격언'],
    ['모르는 분야의 책 한 권이 세상을 한 겹 넓힌다.', '공부 격언'],
    ['호기심은 가장 오래 가는 공부 동력이다.', '공부 격언'],
    ['왜 그런지 묻는 습관이 이해를 만든다.', '공부 격언'],
    ['답보다 질문이 오래 남는다.', '공부 격언'],
    ['배움은 우연이 아니라 찾고 붙잡는 데서 온다.', '공부 격언'],
    ['모르는 것을 부끄러워하면 모른 채로 남는다.', '공부 격언'],
    ['물어보는 용기가 실력을 만든다.', '공부 격언'],
    ['선생님의 한마디가 열 시간을 아낀다.', '공부 격언'],
    ['배운 것을 나누면 두 배가 된다.', '공부 격언'],
    ['읽고, 쓰고, 말해 보는 세 번의 공부가 남는다.', '공부 격언'],
    ['같은 책을 다시 읽으면 다른 책이 된다.', '공부 격언'],
    ['어려운 책을 끝까지 읽는 경험이 실력을 키운다.', '공부 격언'],
    ['쉬운 책만 읽으면 쉬운 곳에 머문다.', '공부 격언'],
    ['책을 고르는 안목도 공부다.', '공부 격언'],
    ['도서관에 앉아 있는 시간은 혼자 있는 최고의 시간이다.', '공부 격언'],
    ['서점에서 서 있는 30분도 공부다.', '공부 격언'],
    ['배움은 학교를 졸업해도 끝나지 않는다.', '공부 격언'],
    ['모르는 것을 스스로 찾아 답하는 힘이 실력이다.', '공부 격언'],
    ['설명을 읽고 이해하는 것과 스스로 만들어 보는 것은 다르다.', '공부 격언'],
    ['스스로 만든 예시 하나가 정의 열 줄을 이긴다.', '공부 격언'],
    ['남의 요약보다 내 요약이 오래 남는다.', '공부 격언'],
    ['강의 필기를 다시 읽지 않으면 필기가 아깝다.', '공부 격언'],
    ['배움은 되돌아올 때마다 깊어진다.', '공부 격언'],
    ['궁금한 것을 그날 찾아보는 습관이 지식을 넓힌다.', '공부 격언'],
    ['세상 모든 일이 공부의 재료가 된다.', '공부 격언'],
    ['실패한 게 아니다. 되지 않는 방법을 발견했을 뿐이다.', '토머스 에디슨'],
    ['어려운 단원일수록 먼저 손을 댄다.', '공부 격언'],
    ['가장 어려운 것은 시작하는 일이다.', '공부 격언'],
    ['한 번에 한 걸음씩 오르면 산도 오른다.', '공부 격언'],
    ['조금 느려도 방향이 맞으면 도착한다.', '공부 격언'],
    ['끝까지 앉아 있는 사람이 결국 이긴다.', '공부 격언'],
    ['시험 날의 실력은 평소 책상에서 정해진다.', '공부 격언'],
    ['준비한 만큼만 긴장해도 된다.', '공부 격언'],
    ['긴장은 준비가 부족하다는 신호일 때가 많다.', '공부 격언'],
    ['모르는 문제는 넘기고 쉬운 문제부터 푼다.', '공부 격언'],
    ['한 문제에 매달리다 시험 전체를 잃지 마라.', '공부 격언'],
    ['답안지는 내가 아는 것을 보여 주는 자리다.', '공부 격언'],
    ['시험은 나를 평가하지 않는다. 이해를 확인할 뿐이다.', '공부 격언'],
    ['떨어진 시험도 다음 시험의 교재가 된다.', '공부 격언'],
    ['틀린 이유를 알면 다음엔 맞힌다.', '공부 격언'],
    ['오답을 정리하는 시간이 점수를 바꾼다.', '공부 격언'],
    ['완벽한 답보다 끝까지 쓴 답이 낫다.', '공부 격언'],
    ['잘 본 시험도 복기해야 실력이 된다.', '공부 격언'],
    ['목표를 높이면 공부의 밀도가 올라간다.', '공부 격언'],
    ['도전은 실력의 크기를 재는 자다.', '공부 격언'],
    ['지금의 벽이 다음의 문이다.', '공부 격언'],
    ['안 되는 문제를 붙잡는 시간이 등급을 바꾼다.', '공부 격언'],
    ['어제의 나보다 한 문제 더 푸는 것이 성장이다.', '공부 격언'],
    ['남과 비교하지 말고 지난달의 나와 비교한다.', '공부 격언'],
    ['성취는 하루아침이 아니라 하루하루다.', '공부 격언'],
    ['잘한 일을 기록해 두면 다음에 힘이 된다.', '공부 격언'],
    ['스스로에게 약속한 시간을 지키는 것이 자신감이다.', '공부 격언'],
    ['자격증은 공부한 시간의 영수증이다.', '공부 격언'],
    ['합격은 운이 아니라 반복의 결과다.', '공부 격언'],
    ['불합격은 끝이 아니라 다음 응시의 시작이다.', '공부 격언'],
    ['시험장에 들어가는 순간까지 공부는 계속된다.', '공부 격언'],
    ['마지막 한 시간을 아끼는 사람이 마지막 한 점을 얻는다.', '공부 격언'],
    ['끝났다고 방심하면 다시 시작해야 한다.', '공부 격언'],
    ['도전하지 않으면 실력은 제자리에 머문다.', '공부 격언'],
    ['어려운 시험을 고르면 어려운 만큼 남는다.', '공부 격언'],
    ['실력은 편한 문제가 아니라 불편한 문제에서 자란다.', '공부 격언'],
    ['모르는 것을 만났을 때의 태도가 실력을 결정한다.', '공부 격언'],
    ['포기하고 싶은 순간이 한 단계 오르는 순간이다.', '공부 격언'],
    ['한 번 더 버티면 다음 장이 열린다.', '공부 격언'],
    ['목표가 멀수록 오늘 걸음이 중요해진다.', '공부 격언'],
    ['큰 목표는 오늘의 작은 체크 하나로 가까워진다.', '공부 격언'],
    ['성공한 사람도 매일 같은 책상에 앉았다.', '공부 격언'],
    ['재능을 의심하는 시간에 한 문제를 더 푼다.', '공부 격언'],
    ['결과는 뒤따라오고 오늘은 앞으로 간다.', '공부 격언'],
    ['잘하고 싶다는 마음보다 오늘 한 줄 쓰는 손이 빠르다.', '공부 격언'],
    ['세 사람이 길을 가면 그중 반드시 내 스승이 있다.', '공자'],
    ['군자는 배움에 민첩하고 말에 신중하다.', '공자, 『논어』'],
    ['배우는 즐거움에 빠지면 늙는 줄도 모른다.', '공자, 『논어』'],
    ['한 걸음 한 걸음 쌓지 않으면 천 리에 이르지 못한다.', '순자, 『권학편』'],
    ['쌓지 않으면 높지 않고, 모으지 않으면 깊지 않다.', '순자, 『권학편』'],
    ['옥은 다듬지 않으면 그릇이 되지 않고, 사람은 배우지 않으면 될 수 없다.', '『예기』, 『학기』'],
    ['배운 뒤에야 부족함을 알고, 가르친 뒤에야 어려움을 안다.', '『예기』, 『학기』'],
    ['학문은 물러서면 곧 떨어진다.', '공부 격언'],
    ['배움은 물을 긷는 것과 같아 매일 길어야 마르지 않는다.', '동양 격언'],
    ['학문의 길은 멀고 뜻은 가까이에 있다.', '공부 격언'],
    ['작은 물줄기가 모여 강이 되고, 작은 배움이 모여 앎이 된다.', '공부 격언'],
    ['학문은 봄날 해가 떠오르듯 조금씩 따뜻해진다.', '공부 격언'],
    ['책 읽는 것은 밭 가는 것과 같아 게을리하면 거둘 것이 없다.', '공부 격언'],
    ['배움에는 끝이 없다.', '공부 격언'],
    ['배움은 스스로 묻고 스스로 답하는 데서 깊어진다.', '공부 격언'],
    ['마음을 비우고 배우면 많이 담긴다.', '공부 격언'],
    ['하루를 아끼는 사람이 일 년을 아낀다.', '공부 격언'],
    ['학문은 오래 두고 익혀야 맛이 난다.', '공부 격언'],
    ['어려운 책을 읽는 것은 어려운 길을 걷는 것과 같다.', '공부 격언'],
    ['책은 읽는 사람의 수만큼 다르게 읽힌다.', '공부 격언'],
    ['배움은 넓게 하고, 생각은 깊게 한다.', '공부 격언'],
    ['질문을 많이 하는 제자가 오래 남는다.', '공부 격언'],
    ['스승은 문 앞까지 데려다주고, 나머지는 내가 걷는다.', '공부 격언'],
    ['공부는 남에게 보이려는 것이 아니라 나를 세우는 일이다.', '공부 격언'],
    ['글을 읽지 않으면 눈이 어둡고, 글을 쓰지 않으면 손이 굳는다.', '공부 격언'],
    ['하루라도 책을 읽지 않으면 마음에 먼지가 앉는다.', '공부 격언'],
    ['반복해서 읽으면 처음에 안 보이던 것이 보인다.', '공부 격언'],
    ['옛사람의 지혜를 빌리면 내 시간이 절반으로 줄어든다.', '공부 격언'],
    ['학문은 밝음으로 나아가는 등불이다.', '공부 격언'],
    ['배움은 나를 낮추고 세상을 높인다.', '공부 격언'],
    ['천천히 익힌 것은 오래 남는다.', '공부 격언'],
    ['깊이 파고든 하나가 넓게 아는 열을 이긴다.', '공부 격언'],
    ['배움의 즐거움을 아는 사람은 시험도 즐긴다.', '공부 격언'],
    ['배운 것을 오래 지니려면 자주 꺼내 보아야 한다.', '공부 격언'],
    ['아는 것에 만족하면 더 배울 것이 보이지 않는다.', '공부 격언'],
    ['행운은 준비가 기회를 만날 때 온다.', '세네카'],
    ['서두르지 않되 멈추지도 마라.', '라틴 격언'],
    ['하루를 잃으면 하루만 잃는 것이 아니다.', '공부 격언'],
    ['시간은 남는 것이 아니라 만드는 것이다.', '공부 격언'],
    ['미루는 것은 시간을 빌리는 것이 아니라 빚지는 것이다.', '공부 격언'],
    ['지금이 아니면 언제 하겠는가.', '공부 격언'],
    ['오늘의 일을 오늘 하는 사람이 내일을 얻는다.', '공부 격언'],
    ['작은 일에 성실한 사람이 큰일을 맡는다.', '공부 격언'],
    ['성실은 재능을 이긴다.', '공부 격언'],
    ['노력은 배신하지 않는다.', '공부 격언'],
    ['노력한 만큼만 남는다.', '공부 격언'],
    ['배운 것은 내 것이고, 외운 것은 남의 것이 되기 쉽다.', '공부 격언'],
    ['아는 것과 설명하는 것은 다르다.', '공부 격언'],
    ['이해는 암기보다 늦게 오지만 더 오래 간다.', '공부 격언'],
    ['암기는 문을 여는 열쇠, 이해는 방에 머무는 힘이다.', '공부 격언'],
    ['생각은 쓰는 동안 깊어진다.', '공부 격언'],
    ['말로 설명해 보면 구멍이 보인다.', '공부 격언'],
    ['스스로 시험을 만들어 보면 시험이 보인다.', '공부 격언'],
    ['예상 문제를 만드는 사람이 시험을 이긴다.', '공부 격언'],
    ['시간을 재면 집중이 생긴다.', '공부 격언'],
    ['타이머는 가장 싼 학원이다.', '공부 격언'],
    ['계획표에 공부 시간을 먼저 채운다.', '공부 격언'],
    ['해야 할 일 목록에서 가장 어려운 것부터 지운다.', '공부 격언'],
    ['두 시간을 정하고 시작하면 한 시간이 줄어든다.', '공부 격언'],
    ['마감이 없으면 끝도 없다.', '공부 격언'],
    ['침대에서 하는 공부는 침대에서 끝난다.', '공부 격언'],
    ['책상은 공부하는 곳으로만 쓴다.', '공부 격언'],
    ['공부 자리를 바꾸면 집중이 새로 시작된다.', '공부 격언'],
    ['조명을 밝히면 졸음이 줄고 집중이 는다.', '공부 격언'],
    ['물을 마시고 일어나면 다시 집중할 수 있다.', '공부 격언'],
    ['30분마다 일어나면 두 시간을 더 버틴다.', '공부 격언'],
    ['잠이 부족하면 이해도 부족하다.', '공부 격언'],
    ['운동은 공부의 보충제다.', '공부 격언'],
    ['밥을 굶고 하는 공부는 오래가지 않는다.', '공부 격언'],
    ['몸이 지치면 머리도 지친다.', '공부 격언'],
    ['서 있는 채로 읽으면 졸음이 덜 온다.', '공부 격언'],
    ['같은 자세로 오래 앉으면 생각도 굳는다.', '공부 격언'],
    ['아침 햇빛을 10분 쬐면 하루가 또렷해진다.', '공부 격언'],
    ['휴대폰은 공부 책상에서 멀리 둔다.', '공부 격언'],
    ['알림을 모두 끄고 시작한다.', '공부 격언'],
    ['한 탭만 열어 두고 공부한다.', '공부 격언'],
    ['검색은 공부를 돕지만 넘치면 도망이 된다.', '공부 격언'],
    ['이해 안 되는 부분은 표시하고 넘어가 나중에 돌아온다.', '공부 격언'],
    ['모르는 것을 그냥 넘기면 시험에서 다시 만난다.', '공부 격언'],
    ['한 문제를 세 번 풀면 유형이 보인다.', '공부 격언'],
    ['다른 과목을 번갈아 공부하면 머리가 덜 굳는다.', '공부 격언'],
    ['쉬운 문제로 몸을 풀고 어려운 문제로 실력을 올린다.', '공부 격언'],
    ['시간을 재고 푼 문제는 시험에서 덜 틀린다.', '공부 격언'],
    ['시험처럼 풀어 본 사람이 시험에서 덜 긴장한다.', '공부 격언'],
    ['스스로 채점해 보면 내가 어디에 서 있는지 보인다.', '공부 격언'],
    ['설명할 수 있는 사람이 진짜 아는 사람이다.', '공부 격언'],
    ['가르쳐 보면 내가 모르는 것이 드러난다.', '공부 격언'],
    ['친구에게 설명한 내용은 시험에서 기억난다.', '공부 격언'],
    ['스터디는 혼자보다 오래 간다.', '공부 격언'],
    ['함께 공부하면 서로의 집중을 지킨다.', '공부 격언'],
    ['조용한 도서관의 옆자리가 나를 붙잡아 준다.', '공부 격언'],
    ['남의 진도를 보고 흔들리면 내 진도도 흔들린다.', '공부 격언'],
    ['내 속도를 지키는 것이 오래 가는 공부다.', '공부 격언'],
    ['비교는 동력이 될 수도 족쇄가 될 수도 있다.', '공부 격언'],
    ['잘하는 사람에게 방법을 묻는 것이 가장 빠른 길이다.', '공부 격언'],
    ['못하는 과목을 피하면 그 과목이 시험을 결정한다.', '공부 격언'],
    ['싫은 과목일수록 시간을 먼저 준다.', '공부 격언'],
    ['좋아하는 과목만 파면 시험에서 발목이 잡힌다.', '공부 격언'],
    ['균형은 모든 과목을 조금씩 매일 보는 데서 온다.', '공부 격언'],
    ['한 과목에 몰입하는 날도 필요하다.', '공부 격언'],
    ['공부의 리듬을 만들면 의지가 덜 필요하다.', '공부 격언'],
    ['의지가 약한 날은 환경이 대신해 준다.', '공부 격언'],
    ['오늘 하기 싫은 공부가 내일의 여유가 된다.', '공부 격언'],
    ['하기 싫은 마음을 인정하고 5분만 앉는다.', '공부 격언'],
    ['시작하면 하기 싫음은 줄어든다.', '공부 격언'],
    ['공부를 미루는 이유를 적어 보면 절반은 사라진다.', '공부 격언'],
    ['완벽하게 하려다 시작도 못하는 것이 가장 큰 손해다.', '공부 격언'],
    ['80퍼센트로 끝내고 다음으로 넘어간다.', '공부 격언'],
    ['초안은 지저분해도 된다. 고치는 것이 공부다.', '공부 격언'],
    ['잘못된 필기는 다시 쓰면 된다.', '공부 격언'],
    ['모르는 채로 넘어간 한 줄이 시험에서 발목을 잡는다.', '공부 격언'],
    ['끝까지 읽지 않고 요약부터 찾으면 이해가 얕아진다.', '공부 격언'],
    ['해설을 읽기 전에 먼저 내 답을 적는다.', '공부 격언'],
    ['답을 본 뒤에는 반드시 덮고 다시 푼다.', '공부 격언'],
    ['이해한 문제도 손으로 다시 풀어 본다.', '공부 격언'],
    ['눈으로 푼 문제는 손으로 풀 때 틀린다.', '공부 격언'],
    ['머리로만 이해한 것은 시험장에서 사라진다.', '공부 격언'],
    ['손이 기억한 것은 긴장해도 남는다.', '공부 격언'],
    ['시험은 아는 것을 꺼내는 연습이다.', '공부 격언'],
    ['꺼내는 연습을 많이 한 사람이 이긴다.', '공부 격언'],
    ['교육은 세상을 바꾸는 가장 강력한 무기다.', '넬슨 만델라'],
    ['배움은 나를 자유롭게 한다.', '공부 격언'],
    ['공부한 만큼은 아무도 가져가지 않는다.', '공부 격언'],
    ['공부는 앉는 순간 시작된다. 의욕은 그다음에 온다.', '공부 격언'],
    ['많이 알수록 모르는 것이 보인다.', '공부 격언'],
    ['겸손한 사람이 오래 배운다.', '공부 격언'],
    ['아는 것을 자랑하면 배움이 멈춘다.', '공부 격언'],
    ['모르는 사람의 질문이 가장 날카롭다.', '공부 격언'],
    ['배움은 나이를 먹어도 젊게 만든다.', '공부 격언'],
    ['공부는 혼자 하는 일이지만 혼자만의 일은 아니다.', '공부 격언'],
    ['내가 배운 것이 누군가를 돕는다.', '공부 격언'],
    ['배움을 나누면 내 것이 더 단단해진다.', '공부 격언'],
    ['오늘 배운 것으로 내일 누군가를 돕는다.', '공부 격언'],
    ['공부의 끝은 시험이 아니라 사람이다.', '공부 격언'],
    ['시험을 넘으면 더 넓은 세상이 기다린다.', '공부 격언'],
    ['지금의 공부가 미래의 선택지를 만든다.', '공부 격언'],
    ['선택지를 넓히는 공부가 가장 값진 공부다.', '공부 격언'],
    ['하고 싶은 일을 하려면 먼저 해야 할 일을 한다.', '공부 격언'],
    ['오늘의 참음이 내일의 자유가 된다.', '공부 격언'],
    ['즐길 수 있는 공부법을 찾으면 오래 간다.', '공부 격언'],
    ['재미를 붙이는 순간 공부는 습관이 된다.', '공부 격언'],
    ['작은 성취를 기록하면 다음 목표가 보인다.', '공부 격언'],
    ['잘한 날의 기분을 기억해 두면 다음 날이 빨라진다.', '공부 격언'],
    ['끝까지 해 본 경험이 자신감을 만든다.', '공부 격언'],
    ['해낸 일이 하나 늘면 두려움은 하나 줄어든다.', '공부 격언'],
    ['오늘의 공부는 내일의 나에게 보내는 편지다.', '공부 격언'],
    ['매일 조금씩, 그러나 멈추지 않는다.', '공부 격언'],
    ['오늘 앉은 그 자리에서 미래가 조금씩 기울어진다.', '공부 격언'],
    ['배움을 멈추지 않는 한 늦은 시작은 없다.', '공부 격언'],
    ['마지막까지 앉아 있는 사람이 마지막에 웃는다.', '공부 격언'],
  ];
  const QUOTE_STEP = 137; // QUOTES.length(366)와 서로소 → 366일 내내 하루도 겹치지 않는다

  /* ─────────────── 캐릭터 (v1.4.23 → v1.4.25 아홉) ───────────────
     지민 님이 고른 낙서 친구 아홉. svg 로 그리던 예전 친구들
     (허스키·토끼·고양이·병아리·곰)은 빼고, 흰 바탕을 지운 그림 한 장씩을
     기본 캐릭터로 둔다(v1.4.21 의 배경 지우기와 같은 방식으로 다듬은 PNG).
     v1.4.25 에서 주디(서류)·주디(노트북) 두 장을 더했다.
     저장된 설정에 옛 이름이 남아 있으면 merge() 가 멍뭉이로 바꾼다. */
  const CHARACTER_DEFAULT = 'doodleDog';
  const CHARACTERS = {
    doodleDog: {
      name: '멍뭉이',
      title: '노트북 앞 낙서 멍뭉이',
      img: 'assets/char-doodle-dog.png'
    },
    doodleMeerkat: {
      name: '미어캣',
      title: '헤드셋 낀 미어캣',
      img: 'assets/char-doodle-meerkat.png'
    },
    doodleHoodie: {
      name: '후드',
      title: '후드 뒤집어쓴 멍한 사람',
      img: 'assets/char-doodle-hoodie.png'
    },
    doodleStudent: {
      name: '학생',
      title: '턱 괴고 멍때리는 학생',
      img: 'assets/char-doodle-student.png'
    },
    doodleCat: {
      name: '고양이',
      title: '노트북 앞 통통 고양이',
      img: 'assets/char-doodle-cat.png'
    },
    doodleRabbit: {
      name: '토끼',
      title: '턱 괸 축 처진 귀 토끼',
      img: 'assets/char-doodle-rabbit.png'
    },
    doodleBear: {
      name: '곰돌이',
      title: '책상에 엎드려 조는 곰돌이',
      img: 'assets/char-doodle-bear.png'
    },
    judyPapers: {
      name: '주디(서류)',
      title: '서류 더미를 안고 있는 주디',
      img: 'assets/char-judy-papers.png'
    },
    judyLaptop: {
      name: '주디(노트북)',
      title: '노트북 앞에 앉은 주디',
      img: 'assets/char-judy-laptop.png'
    },
    /* v1.5.7 — 모드별로 그린 여섯 친구 + 공시생 시안 셋 */
    modeCollege: {
      name: '캠퍼스',
      title: '에코백 들고 노트북 켠 대학생',
      img: 'assets/char-mode-college.png'
    },
    modeHigh: {
      name: '교실',
      title: '교복 입고 문제집 든 고등학생',
      img: 'assets/char-mode-high.png'
    },
    modeJob: {
      name: '지원서',
      title: '서류 뭉치 안은 취준생',
      img: 'assets/char-mode-job.png'
    },
    modeWorker: {
      name: '사무실',
      title: '사원증 단 채 커피 든 직장인',
      img: 'assets/char-mode-worker.png'
    },
    gongsiFocus: {
      name: '열공',
      title: '열공 머리띠 쓰고 형광펜',
      img: 'assets/char-gongsi-focus.png'
    },
    /* v1.5.9 — 모드마다 두 명씩 더 그린 친구 */
    modeCollegeFill: {
      name: '필기',
      title: '강의실에서 노트 필기하는 대학생',
      img: 'assets/char-college-fill.png'
    },
    modeCollegeNight: {
      name: '밤샘',
      title: '후드 입고 밤샘 공부하는 대학생',
      img: 'assets/char-college-night.png'
    },
    modeHighSleep: {
      name: '야자',
      title: '야자 시간에 엎드려 잔 고등학생',
      img: 'assets/char-high-sleep.png'
    },
    modeHighPaper: {
      name: '시험지',
      title: '시험지 들고 삐친 고등학생',
      img: 'assets/char-high-paper.png'
    },
    modeJobInterview: {
      name: '면접',
      title: '면접 기다리는 지원자',
      img: 'assets/char-job-interview.png'
    },
    modeJobEssay: {
      name: '자소서',
      title: '자소서 쓰다 머리 싸매는 취준생',
      img: 'assets/char-job-essay.png'
    },
    modeExamStudy: {
      name: '스터디',
      title: '스터디카페에서 집중하는 공시생',
      img: 'assets/char-exam-study.png'
    },
    modeExamTicket: {
      name: '수험표',
      title: '수험표 들고 시험장 앞에 선 공시생',
      img: 'assets/char-exam-ticket.png'
    },
    modeWorkerMeeting: {
      name: '회의',
      title: '회의 중 꾸벅 조는 직장인',
      img: 'assets/char-worker-meeting.png'
    },
    modeWorkerCommute: {
      name: '퇴근',
      title: '밤에 커피 들고 퇴근하는 직장인',
      img: 'assets/char-worker-commute.png'
    }
  };

  function charMarkup(key) {
    /* 내가 올린 사진 (v1.4.20) — data URL 이 없거나 깨졌으면 기본 캐릭터로 */
    const okImg = (src) => /^data:image\/(png|jpeg|webp|gif);base64,/.test(src || '');
    /* 사진 두 장 (v1.5.0) — 두 장을 넣으면 번갈아 움직이는 애니메이션 */
    if (key === 'custom2') {
      const a = (S && S.settings && S.settings.customChar) || '';
      const b = (S && S.settings && S.settings.customChar2) || '';
      if (okImg(a) && okImg(b)) {
        return `<span class="char2"><img class="char-photo" src="${a}" alt="내 캐릭터 1" draggable="false"><img class="char-photo" src="${b}" alt="내 캐릭터 2" draggable="false"></span>`;
      }
      if (okImg(a)) return `<img class="char-photo" src="${a}" alt="내 캐릭터">`;
      key = CHARACTER_DEFAULT;
    }
    if (key === 'custom') {
      const src = (S && S.settings && S.settings.customChar) || '';
      if (okImg(src)) {
        return `<img class="char-photo" src="${src}" alt="내 캐릭터">`;
      }
      key = CHARACTER_DEFAULT;
    }
    const c = CHARACTERS[key] || CHARACTERS[CHARACTER_DEFAULT];
    if (c.img) return `<img class="char-art" src="${c.img}" alt="${c.name}" draggable="false">`;
    return `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">${c.svg}</svg>`;
  }

  /* 내 이미지 → 화면·저장에 맞게 줄이기 (v1.4.20)
     사진 원본을 그대로 넣으면 저장소·동기화가 무거워지므로 긴 변 256px 로 줄여
     WebP(브라우저가 못 만들면 PNG) data URL 로 만든다. */
  const CUSTOM_CHAR_MAX = 256;
  const CUSTOM_CHAR_MAX_CHARS = 700 * 1024;   // 저장·동기화에 싣는 최대 길이(base64 포함)
  function readImageFile(file) {
    return new Promise((resolve, reject) => {
      if (!file) return reject(new Error('사진을 고르지 않았어요'));
      if (!/^image\//.test(file.type || '')) return reject(new Error('사진 파일(PNG·JPG 등)만 올릴 수 있어요'));
      if (file.size > 20 * 1024 * 1024) return reject(new Error('20MB 보다 작은 사진을 골라 주세요'));
      let url = '';
      try { url = URL.createObjectURL(file); } catch (e) { return reject(new Error('사진을 열지 못했어요')); }
      const img = new Image();
      const done = (fn, arg) => { try { URL.revokeObjectURL(url); } catch (e) {} fn(arg); };
      img.onload = () => done(resolve, img);
      img.onerror = () => done(reject, new Error('사진을 열지 못했어요 — 다른 사진으로 해보세요'));
      img.src = url;
    });
  }
  /* ── 사진 배경 자동 지우기 (v1.4.21) ─────────────────────────────
     사진을 올리면 테두리에서 시작하는 flood-fill 로 '바깥 배경'만 투명하게 지운다.
     얼굴·옷·노트북 안쪽처럼 선으로 닫힌 흰색은 테두리와 이어지지 않아 그대로 남는다.
     이미 투명한 PNG 는 건드리지 않고, 잘라 낸 경계는 알파를 깎아
     어두운 배경에서도 흰 테두리(헤일로)가 남지 않게 한다. */
  const BG_UNIFORM_MIN = 0.5;    // 테두리의 이만큼이 한 색이면 '단색 배경 사진'으로 본다
  const BG_HARD = 44;            // 대표 배경색과 이 거리 안이면 배경
  const BG_CREEP = 13;           // 바로 옆 배경 픽셀과 이만큼 가까우면 이어서 지운다(그림자·그라데이션)
  const BG_SOFT = 96;            // 경계 안티에일리어싱을 깎는 범위
  const BG_MIN_CUT = 0.015;      // 이보다 적게 지워지면 손대지 않는다
  const BG_MAX_CUT = 0.965;      // 이보다 많이 지워지면 잘못 짚은 것 → 되돌린다
  const BG_SPECK = 0.03;         // 지운 자리의 3% 보다 작은 조각은 얼룩으로 보고 되돌린다
  const BG_KEEP_MIN = 0.5;       // 얼룩을 걷어낸 뒤 남는 비율이 이보다 적으면 잘못 짚은 것

  /* 테두리(네 면)를 훑어 (1) 이미 투명한 PNG 인지 (2) 배경색이 단색인지 본다 */
  function scanImageEdges(data, w, h) {
    const buckets = new Map();
    let n = 0, clear = 0, sr = 0, sg = 0, sb = 0;
    const add = (x, y) => {
      const i = (y * w + x) * 4;
      n++;
      if (data[i + 3] < 24) { clear++; return; }
      const r = data[i], g = data[i + 1], b = data[i + 2];
      sr += r; sg += g; sb += b;
      const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);   // 16단계로 묶어 최빈색 찾기
      const bk = buckets.get(key) || [0, 0, 0, 0];
      bk[0] += r; bk[1] += g; bk[2] += b; bk[3]++;
      buckets.set(key, bk);
    };
    for (let x = 0; x < w; x++) { add(x, 0); add(x, h - 1); }
    for (let y = 1; y < h - 1; y++) { add(0, y); add(w - 1, y); }
    let best = null;
    buckets.forEach(bk => { if (!best || bk[3] > best[3]) best = bk; });
    const opaque = Math.max(1, n - clear);
    return {
      clear: n ? clear / n : 0,
      uniform: best ? best[3] / opaque : 0,
      bg: best ? [best[0] / best[3], best[1] / best[3], best[2] / best[3]]
               : [sr / opaque, sg / opaque, sb / opaque]
    };
  }

  /* 테두리에서 이어진 배경만 지운다. 지운 비율이 쓸 만하지 않으면 아무것도 바꾸지 않는다 */
  function cutImageBackground(data, w, h, bg) {
    const N = w * h;
    const cut = new Uint8Array(N);
    const queue = new Int32Array(N);
    let head = 0, tail = 0;
    const distBg = (i) => {
      const dr = data[i] - bg[0], dg = data[i + 1] - bg[1], db = data[i + 2] - bg[2];
      return Math.sqrt(dr * dr + dg * dg + db * db);
    };
    const push = (p) => { if (!cut[p]) { cut[p] = 1; queue[tail++] = p; } };
    /* 시작점: 테두리 중 이미 투명하거나 배경색과 가까운 픽셀만 (캐릭터가 테두리에 닿아 있으면 건드리지 않는다) */
    const seed = (p) => {
      const i = p * 4;
      if (data[i + 3] < 24) push(p);
      else if (distBg(i) <= BG_HARD * 1.35) push(p);
    };
    for (let x = 0; x < w; x++) { seed(x); seed((h - 1) * w + x); }
    for (let y = 1; y < h - 1; y++) { seed(y * w); seed(y * w + w - 1); }
    while (head < tail) {
      const p = queue[head++];
      const x = p % w, y = (p - x) / w;
      const pi = p * 4;
      const pr = data[pi], pg = data[pi + 1], pb = data[pi + 2];
      const step = (q) => {
        if (cut[q]) return;
        const qi = q * 4;
        if (data[qi + 3] < 24) { push(q); return; }
        if (distBg(qi) <= BG_HARD) { push(q); return; }
        const dr = data[qi] - pr, dg = data[qi + 1] - pg, db = data[qi + 2] - pb;
        if (dr * dr + dg * dg + db * db <= BG_CREEP * BG_CREEP) push(q);   // 부드러운 그라데이션·그림자
      };
      if (x > 0) step(p - 1);
      if (x < w - 1) step(p + 1);
      if (y > 0) step(p - w);
      if (y < h - 1) step(p + w);
    }
    /* 얼룩덜룩한 배경은 배경색과 비슷한 점이 따로따로 지워져 사진이 구멍난다
       → 지운 자리의 3% 보다 작은 조각은 되돌리고, 남는 게 너무 적으면 아예 손대지 않는다 */
    const kept = dropCutSpecks(cut, w, h);
    if (!kept || kept < BG_KEEP_MIN) return { ratio: 0, cut: null };
    let erased = 0;
    for (let p = 0; p < N; p++) if (cut[p]) { data[p * 4 + 3] = 0; erased++; }
    const ratio = erased / N;
    if (ratio < BG_MIN_CUT || ratio > BG_MAX_CUT) return { ratio: 0, cut: null };
    return { ratio: ratio, cut: cut };
  }

  /* 지운 자리에서 작은 얼룩(점)을 걷어내고, 남은 비율을 돌려준다 */
  function dropCutSpecks(cut, w, h) {
    const N = w * h;
    const seen = new Uint8Array(N);
    const stack = new Int32Array(N);
    let total = 0;
    for (let p = 0; p < N; p++) if (cut[p]) total++;
    if (!total) return 0;
    const minSize = Math.max(24, Math.round(total * BG_SPECK));
    let kept = 0;
    for (let p = 0; p < N; p++) {
      if (!cut[p] || seen[p]) continue;
      let top = 0, size = 0;
      seen[p] = 1; stack[top++] = p;
      while (top) {
        const q = stack[--top];
        size++;
        const x = q % w, y = (q - x) / w;
        if (x > 0 && cut[q - 1] && !seen[q - 1]) { seen[q - 1] = 1; stack[top++] = q - 1; }
        if (x < w - 1 && cut[q + 1] && !seen[q + 1]) { seen[q + 1] = 1; stack[top++] = q + 1; }
        if (y > 0 && cut[q - w] && !seen[q - w]) { seen[q - w] = 1; stack[top++] = q - w; }
        if (y < h - 1 && cut[q + w] && !seen[q + w]) { seen[q + w] = 1; stack[top++] = q + w; }
      }
      if (size >= minSize) {
        kept += size;
      } else {
        for (let k = 0; k < top; k++) cut[stack[k]] = 0;   // 점은 되돌린다
      }
    }
    return kept / total;
  }

  /* 잘라 낸 경계 한 줄: 배경색과의 거리에 비례해 알파를 깎는다 (안티에일리어싱·헤일로 제거) */
  function softenCutEdges(data, w, h, cut, bg) {
    const N = w * h;
    const edge = new Uint8Array(N);
    for (let p = 0; p < N; p++) {
      if (cut[p]) continue;
      const x = p % w, y = (p - x) / w;
      if ((x > 0 && cut[p - 1]) || (x < w - 1 && cut[p + 1]) ||
          (y > 0 && cut[p - w]) || (y < h - 1 && cut[p + w])) edge[p] = 1;
    }
    for (let p = 0; p < N; p++) {
      if (!edge[p]) continue;
      const i = p * 4;
      const dr = data[i] - bg[0], dg = data[i + 1] - bg[1], db = data[i + 2] - bg[2];
      const d = Math.sqrt(dr * dr + dg * dg + db * db);
      data[i + 3] = Math.round(255 * Math.max(0, Math.min(1, (d - 8) / (BG_SOFT - 8))));
    }
  }

  /* 남은 알파의 외곽 상자 — 캐릭터가 위젯 안에서 작아 보이지 않게 여백을 잘라 낸다 */
  function alphaBounds(data, w, h) {
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (data[(y * w + x) * 4 + 3] < 16) continue;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
    if (x1 < x0 || y1 < y0) return null;
    return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  }

  function encodeCharCanvas(cv) {
    const tries = [0.86, 0.74, 0.62, 0.5];
    let out = '';
    for (const q of tries) {
      try { out = cv.toDataURL('image/webp', q); } catch (e) { out = ''; }
      if (!out || out.indexOf('data:image/webp') !== 0) break;   // WebP 못 만들면 PNG 로
      if (out.length <= CUSTOM_CHAR_MAX_CHARS) return out;
    }
    if (out && out.indexOf('data:image/webp') === 0) return out;
    try { out = cv.toDataURL('image/png'); } catch (e) { out = ''; }
    if (!out) throw new Error('사진을 저장할 모양으로 만들지 못했어요');
    if (out.length > CUSTOM_CHAR_MAX_CHARS * 1.6) throw new Error('사진이 너무 커요 — 더 작은 사진으로 해보세요');
    return out;
  }

  let lastCharScan = 'photo';   // 'cut' = 배경을 지움, 'sticker' = 원래 투명, 'photo' = 그대로

  function imageToCharDataURL(img) {
    const w = img.naturalWidth || img.width || CUSTOM_CHAR_MAX;
    const h = img.naturalHeight || img.height || CUSTOM_CHAR_MAX;
    lastCharScan = 'photo';

    /* 1) 사진 전체를 작업용 캔버스에 담는다 — 배경을 보고 나서 필요한 만큼만 오린다.
       흰 바탕은 깔지 않는다: 투명 PNG 의 알파가 날아가지 않아야 한다. (v1.4.21) */
    const k = Math.min(1, CUSTOM_CHAR_MAX / Math.max(1, Math.max(w, h)));
    const ww = Math.max(1, Math.round(w * k));
    const hh = Math.max(1, Math.round(h * k));
    const work = document.createElement('canvas');
    work.width = ww; work.height = hh;
    const wctx = work.getContext('2d');
    if (!wctx) throw new Error('사진을 줄이지 못했어요');
    wctx.imageSmoothingEnabled = true;
    wctx.imageSmoothingQuality = 'high';
    wctx.clearRect(0, 0, ww, hh);
    wctx.drawImage(img, 0, 0, ww, hh);

    /* 2) 테두리를 훑어 배경을 지운다 (투명 PNG 는 그대로 둔다) */
    let pixels = null;
    try {
      pixels = wctx.getImageData(0, 0, ww, hh);
      const scan = scanImageEdges(pixels.data, ww, hh);
      const alreadyClear = scan.clear > 0.25;
      if (alreadyClear) {
        lastCharScan = 'sticker';
      } else if (scan.uniform >= BG_UNIFORM_MIN) {
        const res = cutImageBackground(pixels.data, ww, hh, scan.bg);
        if (res.ratio) {
          softenCutEdges(pixels.data, ww, hh, res.cut, scan.bg);
          wctx.putImageData(pixels, 0, 0);
          lastCharScan = 'cut';
        }
      }
    } catch (e) { pixels = null; }   // 캔버스를 못 읽는 사진 → 원본 그대로 넣는다

    /* 3) 배경을 지웠거나 원래 투명한 그림이면, 남은 캐릭터만 정사각형에 꽉 차게 담는다 */
    if (pixels && lastCharScan !== 'photo') {
      const bb = alphaBounds(pixels.data, ww, hh) || { x: 0, y: 0, w: ww, h: hh };
      if (bb.w * bb.h > ww * hh * 0.002) {
        const side = CUSTOM_CHAR_MAX;
        const pad = Math.round(side * 0.02);
        const inner = side - pad * 2;
        const scale = Math.min(inner / bb.w, inner / bb.h);
        const dw = Math.max(1, Math.round(bb.w * scale));
        const dh = Math.max(1, Math.round(bb.h * scale));
        const cv = document.createElement('canvas');
        cv.width = side; cv.height = side;
        const ctx = cv.getContext('2d');
        if (!ctx) throw new Error('사진을 줄이지 못했어요');
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(work, bb.x, bb.y, bb.w, bb.h, Math.round((side - dw) / 2), Math.round((side - dh) / 2), dw, dh);
        return encodeCharCanvas(cv);
      }
    }

    /* 4) 배경을 못 지운 사진: 예전처럼 정사각형으로 잘라 담는다.
       캐릭터가 놓이는 자리(히어로·미니·미리보기)는 모두 정사각형이라
       사진도 정사각형이어야 찌그러지거나 얇은 띠처럼 보이지 않는다.
       세로 사진은 얼굴이 있는 위쪽(32%)을 기준으로 잘라 낸다. */
    const side0 = Math.min(w, h);
    const px = Math.max(24, Math.min(CUSTOM_CHAR_MAX, Math.round(side0)));
    const sx = Math.round((w - side0) / 2);
    const focal = h > w * 1.1 ? 0.32 : 0.5;
    const sy = Math.round(Math.min(Math.max(0, h * focal - side0 / 2), Math.max(0, h - side0)));
    const cv = document.createElement('canvas');
    cv.width = px; cv.height = px;
    const ctx = cv.getContext('2d');
    if (!ctx) throw new Error('사진을 줄이지 못했어요');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, sx, sy, side0, side0, 0, 0, px, px);
    return encodeCharCanvas(cv);
  }
  async function applyCustomCharFile(file) {
    let img;
    try { img = await readImageFile(file); }
    catch (e) { toast((e && e.message) || '사진을 열지 못했어요'); return false; }
    let data = '';
    try { data = imageToCharDataURL(img); }
    catch (e) { toast((e && e.message) || '사진을 줄이지 못했어요'); return false; }
    S.settings.customChar = data;
    S.settings.customCharAt = Date.now();   // 기기 간 합치기에서 '누가 나중에 올렸나' (v1.4.20)
    /* 두 번째 사진이 있으면 두 장 애니메이션 그대로, 없으면 한 장 */
    S.settings.character = S.settings.customChar2 ? 'custom2' : 'custom';
    save(true);
    refreshAll();
    renderDeco();
    toast(lastCharScan === 'cut'
      ? '사진에서 캐릭터만 남기고 배경을 지웠어요'
      : '내 사진을 캐릭터로 했어요');
    scheduleSyncPush();
    return true;
  }
  /* 두 번째 사진 (v1.5.0) — 두 장을 넣으면 번갈아 움직여요 */
  async function applyCustomChar2File(file) {
    if (!S.settings.customChar) { toast('먼저 첫 번째 사진을 올려 주세요'); return false; }
    let img;
    try { img = await readImageFile(file); }
    catch (e) { toast((e && e.message) || '사진을 열지 못했어요'); return false; }
    let data = '';
    try { data = imageToCharDataURL(img); }
    catch (e) { toast((e && e.message) || '사진을 줄이지 못했어요'); return false; }
    S.settings.customChar2 = data;
    S.settings.customChar2At = Date.now();
    S.settings.character = 'custom2';
    save(true);
    refreshAll();
    renderDeco();
    toast('두 번째 사진을 넣었어요 · 이제 번갈아 움직여요');
    scheduleSyncPush();
    return true;
  }
  function removeCustomChar() {
    if (!(S.settings.customChar || S.settings.customChar2 || S.settings.character === 'custom' || S.settings.character === 'custom2')) {
      toast('지울 내 이미지가 없어요'); return;
    }
    delete S.settings.customChar;
    delete S.settings.customChar2;
    S.settings.customCharAt = Date.now();   // 지운 시각 — 다른 기기의 사진이 되살아나지 않게
    S.settings.customChar2At = Date.now();
    if (S.settings.character === 'custom' || S.settings.character === 'custom2') S.settings.character = modeCharOf(S.settings.mode);
    save(true);
    refreshAll();
    renderDeco();
    toast('내 이미지를 지웠어요');
    scheduleSyncPush();
  }
  /* 두 번째 사진만 지우기 */
  function removeCustomChar2() {
    if (!S.settings.customChar2) { toast('지울 두 번째 사진이 없어요'); return; }
    delete S.settings.customChar2;
    S.settings.customChar2At = Date.now();
    if (S.settings.character === 'custom2') S.settings.character = S.settings.customChar ? 'custom' : modeCharOf(S.settings.mode);
    save(true);
    refreshAll();
    renderDeco();
    toast('두 번째 사진을 지웠어요');
    scheduleSyncPush();
  }

  /* ─────────────── 상태 ─────────────── */
  /* 한 학기(예: 2026-2학기) — 과목 목록과 공부 기록을 자기 안에 따로 담는다 */
  function makeTerm(name, subjectNames) {
    return {
      id: 't' + uid(),
      name: name,
      /* 과목마다 todos(그 과목에 속한 할 일)를 담는다 */
      subjects: (subjectNames || []).map(n => ({ id: uid(), name: n, created: Date.now(), todos: [] })),
      freeTodos: [],   // 자유공부(기본)의 할 일
      days: {},
      total: { seconds: 0, earned: 0 },
      activeSubject: SUBJECT_ALL,
      created: Date.now()
    };
  }

  const DEFAULT = () => {
    const seed = makeTerm(TERM_DEFAULT, SUBJECT_SEED);
    return {
      version: 2,
      updatedAt: Date.now(),   // 마지막으로 내용이 바뀐 시각 (기기 간 동기화 충돌 판단용)
      settings: {
        wage: WAGE_DEFAULT,
        wageRev: WAGE_REV,   // v1.7.3 — 2027년 최저시급 기본값 반영 세대
        goalHours: 0,   // 0 = 자유 스톳워치
        /* v1.5.6 — D-day 는 모드마다 따로 { college: { name, date }, ... } — 지금 모드에 없으면 안 보인다 */
        ddays: {},
        theme: 'light',
        character: CHARACTER_DEFAULT,
        customChar: '',   // 꾸미기에서 올린 내 사진 (data URL, v1.4.20)
        customCharAt: 0,  // 올리거나 지운 시각 — 기기 간 합치기 기준
        badge: '오늘도 화이팅',
        accent: 'sage',
        dayStart: 7,      // 하루 경계 시각 — 이 시각 전까지는 전날 '공부일'로 이어진다
        quotePick: null,  // { day: 'YYYY-MM-DD', n: 0 } — 그날만 적용되는 ↻ 선택
        /* v1.5.0 — 공부 모드 · 내 사진 두 장 */
        mode: 'general',
        modeChosen: false,
        customChar2: '',
        customChar2At: 0,
        accentPreset: true,  // 모드에 어울리는 기본 색을 쓴다 (직접 고르면 false)
        modeChars: {},       // 모드별로 직접 고른 캐릭터 { exam: 'gongsiFocus', ... } (v1.5.7)
        /* v1.6.0 — 타이머 종류 · 포모도로 시간 */
        timerType: 'stopwatch',   // 'stopwatch' | 'pomodoro'
        pomoFocusMin: 25,         // 집중 (1~180분)
        pomoBreakMin: 5,          // 휴식 (1~60분)
        pomoSound: true,          // 구간이 끝날 때 차임 소리
        pomoAuto: true,           // 다음 구간(휴식↔집중) 자동 시작
        accentCustom: '',    // 꾸미기에서 직접 고른 색 #rrggbb (v1.5.1)
        fontPreset: 'default', // 꾸미기 추천 글꼴 (v1.5.1)
        palette: { point: '', card: '', bg: '', text: '' },  // 직접 바꾸기 (v1.5.1)
        themePreset: ''      // 고른 테마 (v1.5.2 — 모노 블랙·세이지·테라코타·더스티 라벤더·버터 브라운)
      },
      modeData: (typeof defaultModeData === 'function' ? defaultModeData() : {}),
      terms: { [seed.id]: seed },
      activeTerm: seed.id,
      memos: [],
      todos: [],
      goals: [],
      timer: { running: false, lastAt: null, runningChangedAt: 0, ownerId: '' },
      /* v1.6.0 — 포모도로 진행 상태 (공부일이 바뀌면 세트 수를 0으로) */
      pomo: { day: '', phase: 'focus', left: 0, sets: 0, at: 0 },
      /* v1.6.2 — 알림 [{ id, time:'HH:MM', text, rep:'daily'|'once', on, done, created, updatedAt, lastFired }] · 지운 기록 alertsDel{ id: ms } */
      alerts: [],
      alertsDel: {},
      /* v1.7.0 — 내 방 꾸미기 · 저금통: 방 선택(roomByMode/customRoom) · 산 소품(purchased) · 배치(placed) */
      room: defaultRoom()
    };
  };

  let S = DEFAULT();
  let viewY, viewM, selectedKey;
  /* v1.6.4 — 캘린더 탭 보기: 'month' 월간 달력 | 'year' 연간 그래프 */
  let calView = 'month';
  let yearViewY = 0;        // 연간 보기에서 보고 있는 해 (0 이면 아직 안 열림)
  let yearSelMonth = 0;     // 연간 보기에서 고른 달 (1~12)
  let yearMetric = 'time';  // 연간 그래프 기준: 'time' 시간 | 'money' 금액
  let openSession = '';      // 지금 펼쳐 둔 공부기록(달력 아래 플래너) — 없으면 ''
  let currentStudyKey = null;
  let currentCalKey = null;      // 달력이 보여 주는 '공부일' (자정~경계 시각에는 전날)
  let currentTodayKey = null;    // 오늘 테두리용 실제 날짜
  let lastSavedAt = 0;
  let lastCalRender = 0;
  let activeTab = 'cal';
  let lastRenderSig = '';

  const $ = (id) => document.getElementById(id);
  const pad = (n) => String(n).padStart(2, '0');
  const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const todayKey = () => keyOf(new Date());
  const dayStartHour = () => {
    const h = Number(S.settings.dayStart);
    return Number.isFinite(h) ? Math.min(10, Math.max(0, h)) : 7;
  };
  /* 공부일: 아침 경계 시각 이전이면 전날 몫으로 이어진다 (기본 07:00) */
  function studyKey(at) {
    const d = at ? new Date(at) : new Date();
    if (d.getHours() < dayStartHour()) d.setDate(d.getDate() - 1);
    return keyOf(d);
  }
  /* 가장 최근의 공부일 경계 시각 */
  function lastBoundary(nowMs) {
    const d = new Date(nowMs);
    d.setHours(dayStartHour(), 0, 0, 0);
    if (d.getTime() > nowMs) d.setDate(d.getDate() - 1);
    return d.getTime();
  }
  function uid() { return Math.random().toString(36).slice(2, 9); }
  const won = (n) => '₩' + Math.round(n || 0).toLocaleString('ko-KR');
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  /* ── 학기 ── */
  function term() {
    S.terms = S.terms || {};
    let t = S.terms[S.activeTerm];
    if (!t) {
      const first = Object.keys(S.terms)[0];
      if (first) { S.activeTerm = first; t = S.terms[first]; }
      else {
        const seed = makeTerm(TERM_DEFAULT, SUBJECT_SEED);
        S.terms[seed.id] = seed;
        S.activeTerm = seed.id;
        t = seed;
      }
    }
    if (!Array.isArray(t.subjects)) t.subjects = [];
    t.subjects.forEach(s => { if (!Array.isArray(s.todos)) s.todos = []; });
    if (!Array.isArray(t.freeTodos)) t.freeTodos = [];
    if (!t.days || typeof t.days !== 'object') t.days = {};
    if (!t.total) t.total = { seconds: 0, earned: 0 };
    return t;
  }
  const termList = () => Object.keys(S.terms || {}).map(k => S.terms[k]);
  const subjects = () => term().subjects;
  const subjectById = (id) => subjects().find(s => s.id === id) || null;
  function activeSubjectId() {
    const id = term().activeSubject;
    return (id && id !== SUBJECT_ALL && subjectById(id)) ? id : SUBJECT_ALL;
  }
  /* 모든 학기를 합친 누적 */
  function grandTotal() {
    let seconds = 0, earned = 0;
    termList().forEach(t => {
      seconds += Number(t.total && t.total.seconds) || 0;
      earned += Number(t.total && t.total.earned) || 0;
    });
    return { seconds, earned };
  }
  /* 한 달(YYYY-MM)에 모은 금액·공부 시간 — 모든 학기의 그 달 공부 기록(t.days)을 합친다 (v1.6.3).
     월이 바뀌면 새 달은 0원부터 시작하고, 지난 달 기록은 t.days 에 그대로 남는다. */
  function monthTotal(ym) {
    let seconds = 0, earned = 0;
    const prefix = ym + '-';
    termList().forEach(t => {
      const days = (t && t.days) || {};
      Object.keys(days).forEach(k => {
        if (k.indexOf(prefix) !== 0) return;
        const d = days[k] || {};
        seconds += Number(d.seconds) || 0;
        earned += Number(d.earned) || 0;
      });
    });
    return { seconds, earned };
  }
  /* 그날의 과목별 기록 (지운 과목도 이름이 남도록 기록 시점 이름을 함께 저장) */
  function daySubjectRows(rec) {
    const map = (rec && rec.subjects) || {};
    const rows = Object.keys(map)
      .filter(id => map[id] && map[id].seconds >= 1)
      .map(id => ({ id, name: map[id].name || '과목', seconds: map[id].seconds, earned: map[id].earned || 0 }))
      .sort((a, b) => b.seconds - a.seconds);
    const used = rows.reduce((n, r) => n + r.seconds, 0);
    const free = Math.max(0, (rec ? rec.seconds : 0) - used);
    if (free >= 1) rows.push({ id: 'free', name: '자유공부', seconds: free, earned: 0 });
    return rows;
  }

  function dayOf(key) {
    const days = term().days;
    if (!days[key]) days[key] = { seconds: 0, earned: 0, memo: '', events: [], firstStart: '' };
    const d = days[key];
    d.events = d.events || [];
    d.memo = d.memo || '';
    return d;
  }
  const today = () => dayOf(studyKey());

  /* 과목·자유공부에 딸린 할 일 목록 정리 (예전 데이터에는 없으므로 빈 배열로 채운다) */
  /* v1.5.5 — 할 일 글자 수 제한을 사실상 풀었다(예전 60자). 동기화 데이터가 비정상적으로 커지지 않게 1000자만 남긴다 */
  const TODO_MAX = 1000;
  function normTodos(list) {
    if (!Array.isArray(list)) return [];
    return list.filter(x => x && typeof x.text === 'string' && x.text.trim()).map(x => ({
      id: (x.id && String(x.id)) || uid(),
      text: String(x.text).trim().slice(0, TODO_MAX),
      done: !!x.done,
      created: x.created || Date.now(),
      ...(typeof x.day === 'string' && x.day ? { day: x.day } : {})
    }));
  }

  /* 할 일은 '그 공부일' 몫이다 (v1.4.3) — 공부일(기본 오전 7시 경계)이 바뀌면 지난 할 일은 자동으로 비운다.
     예전 할 일에는 day 가 없으므로 만든 시각으로 공부일을 계산한다. 앱이 꺼져 있던 동안 날짜가 지나도,
     다른 기기 동기화로 어제 할 일이 다시 들어와도 여기서 걸러진다. */
  function todoDay(x) {
    return (x && typeof x.day === 'string' && x.day) ? x.day : studyKey(Number(x && x.created) || Date.now());
  }
  /* ── 그날 할 일 기록 (v1.4.22) ──
     과목·자유공부에 적은 할 일을 '적은 공부일'의 day.todoLog 에 모두 남긴다 (체크 여부 포함).
     카드의 할 일은 다음 날 아침 비워지지만, 기록은 날짜에 남아 플래너·주간/월간 리포트에 나온다.
     todoLog: [{ id, t: 할 일, s: 과목, done, at: 적은 ms, doneAt }] */
  function dayIn(t, key) {
    t.days = t.days || {};
    if (!t.days[key]) t.days[key] = { seconds: 0, earned: 0, memo: '', events: [], firstStart: '' };
    return t.days[key];
  }
  function logTodo(t, x, subjName) {
    if (!x || !x.text) return;
    const d = dayIn(t, todoDay(x));
    const list = Array.isArray(d.todoLog) ? d.todoLog : (d.todoLog = []);
    let e = list.find(y => y && y.id === x.id);
    if (!e) { e = { id: x.id }; list.push(e); }
    e.t = x.text;
    e.s = subjName;
    e.done = !!x.done;
    e.at = Number(x.created) || e.at || Date.now();
    e.doneAt = x.done ? (Number(x.doneAt) || e.doneAt || Date.now()) : 0;
  }
  function logAllTodos() {
    termList().forEach(t => {
      (t.subjects || []).forEach(sj => (sj.todos || []).forEach(x => logTodo(t, x, sj.name)));
      (t.freeTodos || []).forEach(x => logTodo(t, x, '자유공부'));
    });
  }
  function unlogTodo(id) {
    termList().forEach(t => Object.values(t.days || {}).forEach(d => {
      if (d && Array.isArray(d.todoLog)) d.todoLog = d.todoLog.filter(y => y && y.id !== id);
    }));
  }
  /* 두 기기의 기록 합치기 — 같은 할 일은 하나로, 어느 쪽에서든 끝냈으면 끝낸 것으로 */
  function mergeTodoLog(a, b) {
    const map = new Map();
    [].concat(Array.isArray(a) ? a : [], Array.isArray(b) ? b : []).forEach(x => {
      if (!x || !x.id) return;
      const e = map.get(x.id);
      if (!e) { map.set(x.id, Object.assign({}, x)); return; }
      if (x.done && !e.done) { e.done = true; e.doneAt = x.doneAt || e.doneAt; }
      if (!e.t && x.t) e.t = x.t;
    });
    return [...map.values()].sort((p, q) => (p.at || 0) - (q.at || 0));
  }

  function purgeOldTodos() {
    /* 비우기 전에 그날 기록부터 남긴다 — 그래서 지난 할 일도 플래너에는 그대로 */
    logAllTodos();
    const k = studyKey();
    let removed = 0;
    const keep = (list) => {
      if (!Array.isArray(list)) return [];
      const out = list.filter(x => x && todoDay(x) === k);
      removed += list.length - out.length;
      return out;
    };
    termList().forEach(t => {
      (t.subjects || []).forEach(s => { s.todos = keep(s.todos); });
      t.freeTodos = keep(t.freeTodos);
    });
    return removed;
  }

  function normTerm(src, fallbackName) {
    const t = {
      id: (src && typeof src.id === 'string' && src.id) ? src.id : 't' + uid(),
      name: (src && typeof src.name === 'string' && src.name.trim()) ? src.name.trim().slice(0, 24) : (fallbackName || TERM_DEFAULT),
      subjects: [],
      freeTodos: normTodos(src && src.freeTodos),
      days: (src && src.days && typeof src.days === 'object') ? src.days : {},
      total: { seconds: 0, earned: 0 },
      activeSubject: SUBJECT_ALL,
      created: (src && src.created) || Date.now(),
      renamedAt: Number(src && src.renamedAt) || 0,
      totalAt: Number(src && src.totalAt) || 0,
      deleted: normDeleted(src && src.deleted)
    };
    if (src && Array.isArray(src.subjects)) {
      t.subjects = src.subjects.filter(s => s && s.name).map(s => ({
        id: (s.id && String(s.id)) || uid(),
        name: String(s.name).slice(0, 24),
        created: s.created || Date.now(),
        renamedAt: Number(s.renamedAt) || 0,
        color: /^#[0-9a-f]{6}$/i.test(s.color || '') ? s.color : '',
        colorAt: Number(s.colorAt) || 0,
        todos: normTodos(s.todos)
      }));
      /* 지운 과목은 불러올 때도 뺀다 (v1.4.17) */
      t.subjects = t.subjects.filter(sj => !isDeletedSubject(t, sj));
    }
    if (src && src.total) {
      t.total = { seconds: Number(src.total.seconds) || 0, earned: Number(src.total.earned) || 0 };
    }
    if (src && src.activeSubject && (src.activeSubject === SUBJECT_ALL || t.subjects.some(s => s.id === src.activeSubject))) {
      t.activeSubject = src.activeSubject;
    }
    dropDeletedTodos(t);
    return t;
  }

  /* ── 알림 자료 정리 · 합치기 (v1.6.2) ────────────────────────
     알림 하나: { id, time:'HH:MM', text, rep:'daily'|'once', on, done, created, updatedAt, lastFired }
     · lastFired = 'YYYY-MM-DDTHH:MM' — 같은 분에 두 번 울리지 않게 기억한다.
       날짜가 바뀌면(다음 날 같은 시각) 매일 알림이 다시 울린다.
     · 지운 알림은 alertsDel{ id: 지운ms } 로 남겨 기기 간 동기화로 되살아나지 않게 한다. */
  function normAlert(x) {
    if (!x || typeof x !== 'object') return null;
    const id = x.id ? String(x.id).slice(0, 24) : '';
    const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(x.time || '')) ? String(x.time) : '';
    const text = String(x.text == null ? '' : x.text).trim().slice(0, 60);
    if (!id || !time || !text) return null;
    const created = Number(x.created) || 0;
    const updatedAt = Number(x.updatedAt) || created;
    return {
      id, time, text,
      rep: x.rep === 'once' ? 'once' : 'daily',
      on: x.on !== false,
      done: !!x.done,
      created: created || updatedAt,
      updatedAt,
      lastFired: typeof x.lastFired === 'string' ? x.lastFired.slice(0, 24) : ''
    };
  }
  function normAlerts(list) {
    if (!Array.isArray(list)) return [];
    const out = [];
    const seen = new Set();
    list.forEach(x => {
      const a = normAlert(x);
      if (!a || seen.has(a.id)) return;
      seen.add(a.id);
      out.push(a);
    });
    out.sort((p, q) => (p.time === q.time ? (p.created - q.created) : p.time.localeCompare(q.time)));
    return out.slice(-30);
  }
  function normAlertDel(d) {
    const out = {};
    if (d && typeof d === 'object') {
      Object.keys(d).forEach(k => {
        const t = Number(d[k]);
        if (t > 0) out[String(k).slice(0, 24)] = t;
      });
    }
    return out;
  }
  function mergeAlertDel(a, b) {
    const out = Object.assign({}, normAlertDel(a));
    const bb = normAlertDel(b);
    Object.keys(bb).forEach(k => { out[k] = Math.max(Number(out[k]) || 0, bb[k]); });
    const now = Date.now();
    Object.keys(out).forEach(k => { if (now - out[k] > 90 * 24 * 3600 * 1000) delete out[k]; });
    return out;
  }
  function mergeAlerts(baseAlerts, otherAlerts, baseDel, otherDel) {
    const del = mergeAlertDel(baseDel, otherDel);
    const map = new Map();
    [].concat(Array.isArray(baseAlerts) ? baseAlerts : [], Array.isArray(otherAlerts) ? otherAlerts : []).forEach(x => {
      const a = normAlert(x);
      if (!a) return;
      const cur = map.get(a.id);
      if (!cur) { map.set(a.id, a); return; }
      if (a.updatedAt > cur.updatedAt) { map.set(a.id, a); return; }
      if (a.updatedAt === cur.updatedAt) {
        if (a.lastFired > cur.lastFired) cur.lastFired = a.lastFired;
        if (a.on) cur.on = true;
        if (a.done) cur.done = true;
      }
    });
    const out = [];
    map.forEach(a => {
      const dAt = Number(del[a.id]) || 0;
      if (dAt && dAt >= a.updatedAt) return;
      out.push(a);
    });
    out.sort((p, q) => (p.time === q.time ? (p.created - q.created) : p.time.localeCompare(q.time)));
    return out.slice(-30);
  }

  function merge(raw) {
    const base = DEFAULT();
    if (!raw || typeof raw !== 'object') return base;
    base.updatedAt = (Number.isFinite(Number(raw.updatedAt)) && Number(raw.updatedAt) > 0)
      ? Number(raw.updatedAt) : 0;
    const rawSettings = raw.settings || {};
    base.settings = Object.assign(base.settings, rawSettings);
    /* v1.7.3 — 2027년 최저시급(10,700원) 반영. 시급을 직접 바꾸지 않아 옛 기본값(10,320원)이
       그대로 남은 저장(raw 에 wageRev 없음)만 한 번 10,700원으로 올린다. 그 밖의 사용자 지정
       시급과 과거 기록·저금통 금액은 건드리지 않는다. 원본에 wageRev 2027이 이미 있으면
       이후에 고른 10,320원도 그대로 둔다. (DEFAULT() 의 wageRev 를 보면 안 되고 raw 를 봐야 한다) */
    if (Number(rawSettings.wageRev) !== WAGE_REV) {
      if (Number(rawSettings.wage) === WAGE_OLD_DEFAULT) base.settings.wage = WAGE_DEFAULT;
      base.settings.wageRev = WAGE_REV;
    }
    /* 내가 올린 사진 (v1.4.20) — data URL 모양이 아니거나 너무 크면 버린다 */
    const okCharImg = (v) => typeof v === 'string' && /^data:image\/(png|jpeg|webp|gif);base64,/.test(v) && v.length <= CUSTOM_CHAR_MAX_CHARS * 1.6;
    if (!okCharImg(base.settings.customChar)) delete base.settings.customChar;
    if (!okCharImg(base.settings.customChar2)) delete base.settings.customChar2;
    base.settings.customChar2At = Number(base.settings.customChar2At) || 0;
    /* v1.5.0 — 모드 */
    if (!isKnownMode(base.settings.mode)) base.settings.mode = 'general';
    base.settings.ddays = normDdays(base.settings);
    delete base.settings.ddayName;
    delete base.settings.ddayDate;
    if (raw.settings && raw.settings.accentPreset === undefined) {
      const want = MODE_ACCENT[base.settings.mode] || 'sage';
      base.settings.accentPreset = !(raw.settings.accent && raw.settings.accent !== want);
    }
    base.settings.accentPreset = base.settings.accentPreset !== false;
    /* 직접 고른 포인트 색 (v1.5.1) — #rrggbb 모양만 살린다 */
    base.settings.accentCustom = HEX_RE.test(String(base.settings.accentCustom || ''))
      ? String(base.settings.accentCustom).toLowerCase() : '';
    if (base.settings.accentCustom) base.settings.accentPreset = false;
    /* 직접 바꾸기 팔레트 (v1.5.1) — #rrggbb 만 */
    if (!base.settings.palette || typeof base.settings.palette !== 'object') base.settings.palette = {};
    ['point', 'card', 'bg', 'text'].forEach(k => {
      const v = String(base.settings.palette[k] || '');
      base.settings.palette[k] = HEX_RE.test(v) ? v.toLowerCase() : '';
    });
    if (base.settings.palette.point) base.settings.accentPreset = false;
    /* 고른 테마 (v1.5.2) — 아는 테마만 살린다 */
    base.settings.themePreset = THEMES.some(t => t.id === base.settings.themePreset) ? base.settings.themePreset : '';
    /* 추천 글꼴 (v1.5.1) — 아는 이름만 */
    base.settings.fontPreset = FONT_PRESETS.some(p => p.id === base.settings.fontPreset)
      ? base.settings.fontPreset : 'default';
    base.settings.modeChosen = !!base.settings.modeChosen || base.settings.mode !== 'general';
    /* v1.6.0 — 타이머 종류 · 포모도로 시간 (없는 예전 저장은 기본값으로) */
    base.settings.timerType = base.settings.timerType === 'pomodoro' ? 'pomodoro' : 'stopwatch';
    base.settings.pomoFocusMin = clampPomoInt(base.settings.pomoFocusMin, POMO_FOCUS_MIN, POMO_FOCUS_MAX, POMO_DEFAULT_FOCUS);
    base.settings.pomoBreakMin = clampPomoInt(base.settings.pomoBreakMin, POMO_BREAK_MIN, POMO_BREAK_MAX, POMO_DEFAULT_BREAK);
    base.settings.pomoSound = base.settings.pomoSound !== false;
    base.settings.pomoAuto = base.settings.pomoAuto !== false;
    /* 모드별 캐릭터 (v1.5.7) — 아는 모드·아는 캐릭터만 남긴다 */
    if (!base.settings.modeChars || typeof base.settings.modeChars !== 'object') base.settings.modeChars = {};
    Object.keys(base.settings.modeChars).forEach(k => {
      if (!isKnownMode(k) || !CHARACTERS[base.settings.modeChars[k]]) delete base.settings.modeChars[k];
    });
    if (base.settings.character === 'custom' && !base.settings.customChar) base.settings.character = modeCharFallback(base.settings);
    if (base.settings.character === 'custom2' && !(base.settings.customChar && base.settings.customChar2)) {
      base.settings.character = base.settings.customChar ? 'custom' : modeCharFallback(base.settings);
    }
    if (base.settings.character !== 'custom' && base.settings.character !== 'custom2' && !CHARACTERS[base.settings.character]) {
      base.settings.character = modeCharFallback(base.settings);
    }
    /* 모드별 자료 (v1.5.0) — 예전 저장에는 없으므로 기본값으로 채운다 */
    base.modeData = normModeData(raw.modeData);
    /* 설정을 마지막으로 바꾼 시각 (v1.4.8) — 동기화 때 더 나중에 바꾼 기기의 설정을 쓴다 */
    base.settingsAt = Number(raw.settingsAt) || 0;
    /* v1.4.13 — 날짜를 박아 둔 배지('기말 D-8')는 자동 D-day 로 */
    if (typeof base.settings.badge === 'string' && FIXED_DDAY_RE.test(base.settings.badge.trim())) base.settings.badge = BADGE_DDAY;
    base.memos = Array.isArray(raw.memos) ? raw.memos : [];
    base.todos = Array.isArray(raw.todos) ? raw.todos : [];
    base.goals = Array.isArray(raw.goals) ? raw.goals : [];
    base.timer = Object.assign(base.timer, raw.timer || {});
    /* v1.6.0 — 포모도로 진행 상태 (모양이 이상하면 집중 구간 만점으로) */
    base.pomo = normPomo(raw.pomo);
    /* v1.6.2 — 알림 (없는 예전 저장은 빈 목록 · 지운 기록에 걸린 알림은 뺀다) */
    base.alertsDel = normAlertDel(raw.alertsDel);
    base.alerts = normAlerts(raw.alerts).filter(a => !(Number(base.alertsDel[a.id]) >= a.updatedAt));
    /* v1.7.0 — 내 방(방 선택·산 소품·배치). 구버전 저장에는 없으므로 기본값으로 채운다 */
    base.room = normRoom(raw.room);

    if (raw.terms && typeof raw.terms === 'object' && Object.keys(raw.terms).length) {
      base.terms = {};
      Object.keys(raw.terms).forEach(k => {
        const t = normTerm(raw.terms[k], k);
        base.terms[t.id] = t;
      });
      const pick = raw.activeTerm && base.terms[raw.activeTerm] ? raw.activeTerm
        : (termNameMatch(base, raw.activeTermName) || Object.keys(base.terms)[0]);
      base.activeTerm = pick;

      /* v1.2.0의 '할 일' 탭 목록은 사라졌으니, 남아 있던 할 일은
         지금 학기의 자유공부 할 일로 한 번만 옮겨 준다 (기록을 버리지 않도록). */
      const legacyTodos = base.todos.filter(x => x && typeof x.text === 'string' && x.text.trim());
      if (legacyTodos.length) {
        const target = base.terms[pick];
        if (target) {
          target.freeTodos = normTodos(legacyTodos.map(x => ({
            id: x.id, text: x.text, done: x.done, created: x.ts || x.created || Date.now()
          }))).concat(target.freeTodos);
        }
        base.todos = [];
      }
    } else {
      /* 예전(v1) 기록 — 기본 학기(2026-2학기)로 자연스럽게 이어받는다 */
      const seed = Object.values(base.terms)[0];
      seed.days = (raw.days && typeof raw.days === 'object') ? raw.days : {};
      seed.total = {
        seconds: Number((raw.total || {}).seconds) || 0,
        earned: Number((raw.total || {}).earned) || 0
      };
      base.activeTerm = seed.id;
      const legacyTodos = base.todos.filter(x => x && typeof x.text === 'string' && x.text.trim());
      if (legacyTodos.length) {
        seed.freeTodos = normTodos(legacyTodos.map(x => ({
          id: x.id, text: x.text, done: x.done, created: x.ts || x.created || Date.now()
        })));
        base.todos = [];
      }
    }
    return base;
  }
  function termNameMatch(base, name) {
    if (!name) return null;
    const hit = Object.values(base.terms).find(t => t.name === name);
    return hit ? hit.id : null;
  }

  /* ─────────────── 저장 ─────────────── */
  let lastContentSig = '';
  let settingsSig = null;      // 이 기기에서 설정을 바꿨는지 보려는 서명 (동기화로 받은 것은 제외)   // updatedAt 을 뻐 저장된 본문 서명 (실제 변경 여부 판단)

  /* updatedAt 만 뺀 상태 서명 — 타이머가 초를 쌓아도 이 값이 같으면 '바뀐 내용 없음' */
  function sigOf(state) {
    const keep = state.updatedAt;
    state.updatedAt = 0;
    let sig = '';
    try { sig = JSON.stringify(state); } catch (e) { sig = ''; }
    state.updatedAt = keep;
    return sig;
  }

  function save(force) {
    const now = Date.now();
    if (!force && now - lastSavedAt < 400) return;
    lastSavedAt = now;
    const ss = JSON.stringify(S.settings || {});
    if (settingsSig !== null && ss !== settingsSig) S.settingsAt = now;
    settingsSig = ss;
    const sig = sigOf(S);
    if (sig !== lastContentSig) {
      lastContentSig = sig;
      S.updatedAt = now;
      scheduleSyncPush();
    }
    const json = JSON.stringify(S);
    try { localStorage.setItem(KEY, json); } catch (e) {}
    if (window.studymate && window.studymate.save) {
      try { window.studymate.save(json); } catch (e) {}
    }
  }

  /* ─────────────── 테마 · 꾸미기 ─────────────── */
  function applyTheme() {
    const theme = S.settings.theme === 'dark' ? 'dark' : 'light';
    document.documentElement.dataset.theme = theme;
    /* 폰이 시스템 다크 모드여도 '내가 고른 테마' 색을 지킨다 (v1.4.2)
       — <meta name="color-scheme"> 를 지금 테마에 맞춰 바꾼다. 라이트는
       'only light'(강제 반전 금지), 다크는 'dark'. */
    const csMeta = document.getElementById('colorSchemeMeta') ||
      document.querySelector('meta[name="color-scheme"]');
    if (csMeta) csMeta.setAttribute('content', theme === 'dark' ? 'dark' : 'only light');
    /* 폰 주소창·상태바 색도 테마에 맞춘다 */
    const tcMeta = document.getElementById('themeColorMeta') ||
      document.querySelector('meta[name="theme-color"]');
    if (tcMeta) tcMeta.setAttribute('content', theme === 'dark' ? '#181613' : '#FBF6EE');
    if ($('themeBtn')) $('themeBtn').textContent = S.settings.theme === 'dark' ? '라이트' : '다크';
    if (typeof applyFontPreset === 'function') applyFontPreset();
    if (typeof applyPalette === 'function') applyPalette();
    const seg = $('themeSeg');
    if (seg) [...seg.children].forEach(b => b.classList.toggle('on', b.dataset.themeSet === S.settings.theme));
    const dsw = $('decoDark');
    if (dsw) dsw.setAttribute('aria-checked', theme === 'dark' ? 'true' : 'false');
    applyAccent();
  }

  function applyAccent() {
    const a = accentColors();
    const root = document.documentElement.style;
    root.setProperty('--accent', a.main);
    root.setProperty('--accent-deep', a.deep);
    root.setProperty('--accent-on', a.on);
    root.setProperty('--accent-soft', S.settings.theme === 'dark'
      ? `color-mix(in srgb, ${a.main} 22%, transparent)`
      : `color-mix(in srgb, ${a.main} 22%, #FFFFFF)`);
  }

  function applyCharacter() {
    const key = S.settings.character;
    $('walker').innerHTML = charMarkup(key);
    $('miniChar').innerHTML = charMarkup(key);
    if ($('decoPreview')) {
      $('decoPreview').innerHTML = `<div style="width:44px;height:44px">${charMarkup(key)}</div>
        <div class="pv"><b>${escapeHTML(badgeText())}</b>
        <span>시급 ${won(S.settings.wage)} · 하루 ${fmtHours(S.settings.goalHours)}</span></div>`;
      const sv = $('decoPreview').querySelector('svg, img.char-art, img.char-photo');
      if (sv) { sv.style.width = '44px'; sv.style.height = '44px'; }
    }
  }

  function renderDeco() {
    const list = $('charList');
    /* 올린 사진이 있으면 기본 캐릭터 옆에 한 칸 더 (v1.4.20)
       두 번째까지 올리면 두 칸이 되고, 둘을 함께 고르면 번갈아 움직인다 (v1.5.0) */
    const customOn = S.settings.character === 'custom' && !!S.settings.customChar;
    const custom2On = S.settings.character === 'custom2' && !!S.settings.customChar2;
    list.innerHTML = Object.keys(CHARACTERS).filter(k => charVisibleInMode(k, S.settings.mode)).map(k =>
      `<button data-char="${k}" class="${k === S.settings.character ? 'on' : ''}" title="${escapeAttr(CHARACTERS[k].title || CHARACTERS[k].name)}">
        ${charMarkup(k)}<span>${CHARACTERS[k].name}</span></button>`).join('')
      + (S.settings.customChar
        ? `<button data-char="custom" class="char-custom ${customOn ? 'on' : ''}" title="내 사진으로 공부하기">
            ${charMarkup('custom')}<span>내 사진</span>
            <i class="char-del" role="button" aria-label="내 사진 지우기" title="내 사진 지우기">×</i>
          </button>`
        : '')
      + (S.settings.customChar2 && S.settings.customChar
        ? `<button data-char="custom2" class="char-custom ${custom2On ? 'on' : ''}" title="내 사진 두 장을 번갈아 움직이기">
            ${charMarkup('custom2')}<span>사진 2장</span>
            <i class="char-del" data-char-del="2" role="button" aria-label="두 번째 사진 지우기" title="두 번째 사진 지우기">×</i>
          </button>`
        : '')
      + (S.settings.customChar && !S.settings.customChar2
        ? `<button type="button" class="char-add" data-char-upload2="1" title="두 번째 사진 올리기">
            <span class="char-add-plus">＋</span><span>두 번째 사진</span></button>`
        : '')
      + `<button type="button" class="char-add${S.settings.customChar ? ' wide' : ''}" data-char-upload="1" title="내 사진 올리기">
          <span class="char-add-plus">＋</span><span>내 이미지 올리기</span></button>`;
    const chips = $('badgeList');
    const all = [...new Set([...BADGE_PRESETS, S.settings.badge].filter(Boolean))];
    chips.innerHTML = all.map(b =>
      `<button data-badge="${escapeAttr(b)}" class="${b === S.settings.badge ? 'on' : ''}">${escapeHTML(badgeLabel(b))}</button>`).join('');
    if ($('charCustomHint')) {
      $('charCustomHint').textContent = S.settings.customChar
        ? (S.settings.customChar2
          ? '사진 두 장을 번갈아 움직여요 · 사진은 모든 모드에 함께 써요. 지우려면 사진 칸의 ×, 바꾸려면 [내 이미지 올리기]를 눌러요.'
          : '사진은 모든 모드에 함께 써요. 한 장 더 올리면 두 장이 번갈아 움직여요. 배경은 자동으로 지워 줘요.')
        : '모드마다 그 모드의 친구 두 명 중에서 고를 수 있어요 — 고른 친구는 그 모드만 바뀌고, 올린 사진은 모든 모드에 함께 써요. 사진은 배경을 자동으로 지워 캐릭터만 띄워 줘요 (최대 256×256).';
    }
    renderFontRow();
    renderFontPresets();
    $('badgeCustom').value = BADGE_PRESETS.includes(S.settings.badge) ? '' : S.settings.badge;
    if ($('badgeCustom')) $('badgeCustom').placeholder = '직접 쓰기 (날짜는 📅 D-day 자동을 골라 주세요)';
    /* v1.5.1 — 고정 프리셋 동그라미 대신 '직접 바꾸기' 타일 차트 (포인트·카드·배경·글자) */
    renderThemes();
    renderPalette();
    /* v1.7.0 — 꾸미기 시트에서도 내 방 배경을 바꿀 수 있다 */
    if ($('decoRoomList') && typeof ROOM_DEFS !== 'undefined') {
      const rid = currentRoomId();
      $('decoRoomList').innerHTML = ROOM_ORDER.map(k => {
        const d = ROOM_DEFS[k];
        return `<button type="button" class="rp-item${k === rid ? ' on' : ''}" data-deco-room="${k}" aria-pressed="${k === rid}" title="${escapeAttr(d.desc)}">
          <span class="rp-thumb"><img src="${d.img}" alt="" draggable="false"><i>${d.tag}</i></span>
          <span class="rp-name">${escapeHTML(d.name)}</span></button>`;
      }).join('');
      if ($('decoRoomHint')) {
        $('decoRoomHint').textContent = roomFollowMode()
          ? '모드마다 어울리는 손그림 방이 있어요 — 고르면 지금 모드의 내 방 배경이 바뀌어요.'
          : '지금은 [모드 따라 자동 전환]이 꺼져 있어 — 고른 방을 모든 모드에서 그대로 써요.';
      }
    }
    applyCharacter();
  }

  /* ─────────────── 렌더: 히어로 · 머니 ─────────────── */
  function fmtHours(h) {
    return Number.isInteger(h) ? `${h}시간` : `${Math.floor(h)}시간 ${Math.round((h % 1) * 60)}분`;
  }
  function fmtLeft(sec) {
    sec = Math.max(0, sec);
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
    if (h > 0) return m ? `${h}시간 ${m}분` : `${h}시간`;
    return `${m}분`;
  }

  function renderHero() {
    const d = today();
    const freeMode = !(S.settings.goalHours > 0);
    const goalSec = freeMode ? 3600 : S.settings.goalHours * 3600;

    let h, m, sec, pct, leftText, pctText, lapBadge = '';

    const pomo = pomoOn();
    const p = pomo ? pomoState() : null;

    if (pomo) {
      /* 포모도로 — 시계는 '지금 구간의 남은 시간', 트랙은 그 구간의 진행률 */
      const total = pomoPhaseSec(p.phase);
      const leftSec = Math.max(0, Math.ceil(p.left));
      const clk = pomoClockText(leftSec);
      h = Math.floor(leftSec / 3600);
      m = clk.min % 60;
      sec = clk.sec;
      pct = total > 0 ? clamp(((total - leftSec) / total) * 100, 0, 100) : 0;
      pctText = Math.round(pct) + '%';
      leftText = `오늘 ${fmtShort(d.seconds)}`;
      lapBadge = p.sets > 0 ? `🍅 ${p.sets}세트` : '';
    } else if (freeMode) {
      const total = d.seconds;
      h = Math.floor(total / 3600);
      m = Math.floor((total % 3600) / 60);
      sec = Math.floor(total % 60);
      const inLap = total % 3600;
      pct = ((inLap === 0 && total > 0) ? 100 : (inLap / 3600) * 100);
      const remain = 3600 - inLap;
      pctText = '1시간까지';
      leftText = fmtLeft(remain) + ' 남음';
      const laps = Math.floor(total / 3600);
      lapBadge = laps > 0 ? `🏅 ×${laps}` : '';
    } else {
      const left = Math.max(0, goalSec - d.seconds);
      h = Math.floor(left / 3600);
      m = Math.floor((left % 3600) / 60);
      sec = Math.floor(left % 60);
      pct = clamp((d.seconds / goalSec) * 100, 0, 100);
      pctText = Math.round(pct) + '%';
      leftText = left <= 0 ? '목표 달성' : fmtLeft(left) + ' 남음';
    }

    const selSubject = subjectById(activeSubjectId());
    $('subjNowName').textContent = selSubject ? selSubject.name : '자유공부';
    $('subjNow').classList.toggle('free', !selSubject);
    $('termName').textContent = term().name;
    /* 포모도로면 남은 시간(분:초) 시계, 스톱워치면 오늘 공부 시간 */
    if ($('clock')) $('clock').hidden = pomo;
    if ($('pclock')) {
      $('pclock').hidden = !pomo;
      if (pomo) {
        const clk = pomoClockText(Math.max(0, Math.ceil(p.left)));
        $('pclock').classList.toggle('rest', p.phase === 'break');
        $('pMin').textContent = clk.minText;
        $('pSec').textContent = clk.secText;
      }
    }
    if (!pomo) $('clock').innerHTML = `<b>${h}</b><i>시간</i><b>${pad(m)}</b><i>분</i><em>${pad(sec)}초</em>`;
    renderPomoControls();
    if ($('goalChip')) $('goalChip').textContent = badgeText();
    $('pctText').textContent = pctText;
    $('leftText').textContent = leftText;
    $('lapBadge').textContent = lapBadge;
    $('lapBadge').style.display = lapBadge ? '' : 'none';
    $('fill').style.width = clamp(pct, 0, 100) + '%';
    $('walker').style.left = (8 + clamp(pct, 0, 100) * 0.84) + '%';

    // 오늘 하루 타임라인
    const now = new Date();
    const mins = now.getHours() * 60 + now.getMinutes();
    $('nowText').textContent = `지금 ${pad(now.getHours())}:${pad(now.getMinutes())}`;
    $('dlDot').style.left = (mins / 1440) * 100 + '%';
    $('dlFill').style.width = (mins / 1440) * 100 + '%';
    $('firstStart').textContent = d.firstStart ? `시작 ${d.firstStart}` : '아직 시작 전';

    // 머니
    const earned = d.earned || 0;
    $('earned').innerHTML = `<span class="cur">₩</span>${Math.floor(earned).toLocaleString('ko-KR')}`;
    const earnedPct = freeMode
      ? clamp(((d.seconds % 3600) / 3600) * 100, 0, 100)
      : clamp((earned / (goalSec * S.settings.wage / 3600)) * 100, 0, 999);
    $('earnedPct').textContent = (freeMode && Math.floor(d.seconds / 3600) > 0 && d.seconds % 3600 === 0)
      ? '한 바퀴' : Math.round(earnedPct) + '%';
    const dd = ddayText();
    $('wageLine').textContent = `시급 ${won(S.settings.wage)}` +
      (dd ? ` · ${dd}` : (freeMode ? ' · 자유 공부' : ` · 하루 ${fmtHours(S.settings.goalHours)}`));
    /* v1.6.3 — 누적 금액은 이번 달(공부일 기준 YYYY-MM)만 · 월이 바뀌면 0원부터 */
    const ym = studyKey().slice(0, 7);
    $('totalLine').textContent = `${Number(ym.slice(5, 7))}월 누적 ${won(monthTotal(ym).earned)}`;
    /* v1.7.0 — 저금통 잔액·내 방 무대(공부 중 표시)도 함께 맞춘다 */
    updatePiggyUI();
    const g = S.goals[0];
    const gtEarned = grandTotal().earned;
    $('goalLine').textContent = g
      ? `${g.title}까지 ${Math.round(clamp((gtEarned / Math.max(1, g.amount)) * 100, 0, 100))}%`
      : (freeMode ? `1시간 채우면 ${won(S.settings.wage)}` : `하루 다 채우면 ${won(goalSec * S.settings.wage / 3600)}`);

    // 접힌 미니
    $('miniTime').textContent = pomo ? `${pomoClockText(p.left).minText}:${pomoClockText(p.left).secText}` : `${h}:${pad(m)}`;
    $('miniWon').textContent = won(earned);

    const running = S.timer.running;
    $('playBtn').classList.toggle('running', running);
    $('playIco').textContent = running ? '❚❚' : '▶';
    $('playLabel').textContent = running ? '일시정지' : '시작';
    $('walker').classList.toggle('walking', running);
    $('miniChar').classList.toggle('walking', running);
    $('mini').classList.toggle('running', running);

    const title = pomo
      ? `${p.phase === 'break' ? '☕ 휴식' : '🍅 집중'} ${pomoClockText(p.left).minText}:${pomoClockText(p.left).secText} · ${won(earned)} · 공부메이트`
      : (freeMode ? '공부 ' + h + ':' + pad(m) : pad(h) + ':' + pad(m) + ' 남음') + ` · ${won(earned)} · 공부메이트`;
    document.title = title;

    /* v1.6.2 — 접힌 칸의 한 줄 요약(타이머·오늘 번 돈·탭)을 최신 값으로 */
    updateHomeFolds({ pomo, p, freeMode, d, leftText, pctText, earned, running });

    renderQuote();
    renderSubjectTab();
    renderModeNow();
  }

  /* ─────────────── 과목 탭 · 과목별 할 일 · 학기 관리 ─────────────── */
  let scardSig = '';
  let composing = false;             // 한글 IME 조합 중인가
  const collapsedCards = new Set();   // 접어 둔 과목 카드 (이번 실행 동안만 기억)
  let colorPickSubject = null;        // 색 팔레트를 연 과목 id (v1.4.16)
  let editingSubject = null;          // 이름을 고치는 중인 과목 id (v1.4.3)
  let memoSaveTimer = 0;              // 한 줄 메모 마지막 글자 저장 (v1.4.5)

  /* 1시간 20분 / 45분 / 0분 */
  function fmtShort(sec) {
    const s = Math.max(0, sec || 0);
    const mins = Math.floor(s / 60);
    if (mins < 1) return s >= 1 ? '1분 미만' : '0분';
    const h = Math.floor(mins / 60), m = mins % 60;
    if (!h) return `${m}분`;
    return m ? `${h}시간 ${m}분` : `${h}시간`;
  }

  function subjectTodos(s) {
    if (!Array.isArray(s.todos)) s.todos = [];
    return s.todos;
  }
  function freeTodos() {
    const t = term();
    if (!Array.isArray(t.freeTodos)) t.freeTodos = [];
    return t.freeTodos;
  }
  /* 과목 id(또는 SUBJECT_ALL=자유공부)의 할 일 목록 */
  function todosOf(sid) {
    if (sid === SUBJECT_ALL) return freeTodos();
    const s = subjectById(sid);
    return s ? subjectTodos(s) : null;
  }

  /* 오늘 그 과목으로 공부한 시간 (자유공부는 과목 몫을 뺀 나머지) */
  function todaySubjectSeconds(sid) {
    const d = today();
    const map = d.subjects || {};
    if (sid === SUBJECT_ALL) {
      const used = Object.keys(map).reduce((n, k) => n + (((map[k] || {}).seconds) || 0), 0);
      return Math.max(0, (d.seconds || 0) - used);
    }
    return (map[sid] || {}).seconds || 0;
  }

  function todoRows(sid, todos, free) {
    if (!todos.length) {
      return `<li class="st-empty">${free ? '자유공부 할 일을 적어 보세요' : '이 과목의 할 일을 적어 보세요'}</li>`;
    }
    return todos.map(t => `
      <li class="st${t.done ? ' done' : ''}">
        <button class="box" data-toggle-stodo="${sid}|${t.id}" aria-label="할 일 체크">✓</button>
        <span class="txt">${escapeHTML(t.text)}</span>
        <button class="del" data-del-stodo="${sid}|${t.id}" title="할 일 삭제">×</button>
      </li>`).join('');
  }

  /* 과목 카드 하나 — 제목·오늘 시간·선택 토글·삭제·하위 할 일 체크리스트 */
  function subjectCard(sid, name, free) {
    const on = activeSubjectId() === sid;
    const todos = todosOf(sid) || [];
    const done = todos.filter(t => t.done).length;
    const pct = todos.length ? Math.round((done / todos.length) * 100) : 0;
    const closed = collapsedCards.has(sid);
    const editing = !free && editingSubject === sid;
    const head = editing
      ? `<form class="sc-rename" data-rename-subject="${sid}" autocomplete="off">
          <input type="text" maxlength="20" value="${escapeAttr(name)}" aria-label="과목 이름" spellcheck="false" autocomplete="off">
          <button type="submit" class="sc-rn-ok">저장</button>
          <button type="button" class="sc-rn-cancel" data-cancel-rename="1">취소</button>
        </form>`
      : `${free ? '' : `<button class="sc-color" data-color-subject="${sid}" style="background:${subjectColor(name)}" title="과목 색 바꾸기" aria-label="과목 색 바꾸기"></button>`}<div class="sc-title">
          <b>${escapeHTML(name)}</b>
          <span class="sc-time" data-time="${sid}">오늘 ${fmtShort(todaySubjectSeconds(sid))}</span>
        </div>
        <button class="sc-pick${on ? ' on' : ''}" data-pick-subject="${sid}" title="이 과목으로 공부 시간 재기">${on ? '선택중' : '이 과목으로 공부하기'}</button>
        ${free ? '' : `<button class="sc-edit" data-edit-subject="${sid}" title="과목 이름 바꾸기" aria-label="과목 이름 바꾸기">✎</button>`}
        ${free ? '' : `<button class="sc-del" data-del-subject="${sid}" title="과목 삭제">×</button>`}`;
    return `<li class="scard${on ? ' on' : ''}${free ? ' free' : ''}${closed ? ' closed' : ''}${editing ? ' editing' : ''}">
      <div class="sc-head">${head}</div>
      ${!free && colorPickSubject === sid ? `<div class="sc-palette" role="listbox" aria-label="과목 색">${SUBJ_PALETTE.map(c => `<button data-set-color="${sid}|${c}" style="background:${c}" class="${subjectColor(name).toLowerCase() === c.toLowerCase() ? 'on' : ''}" aria-label="${c}"></button>`).join('')}</div>` : ''}
      <div class="sc-meta">
        <span class="sc-count">${todos.length ? `할 일 ${done}/${todos.length}` : '할 일 0개'}</span>
        <div class="sc-bar"><i style="width:${pct}%"></i></div>
        <button class="sc-fold" data-fold="${sid}" aria-label="${closed ? '펼치기' : '접기'}">${closed ? '▸' : '▾'}</button>
      </div>
      <div class="sc-body">
        <ul class="stodos">${todoRows(sid, todos, free)}</ul>
        <form class="st-add" data-add-stodo="${sid}" autocomplete="off">
          <input type="text" autocomplete="off" spellcheck="false" placeholder="${free ? '자유공부 할 일 추가 (예: 기출 1회독)' : '할 일 추가 (예: 5장 요약 읽기)'}">
          <button type="submit" aria-label="할 일 추가">＋</button>
        </form>
      </div>
    </li>`;
  }

  function renderSubjectTab(force) {
    const list = $('scardList');
    if (!list) return;
    /* 날짜가 지난 할 일은 그리기 전에 비운다 (동기화로 되돌아온 어제 할 일 포함) */
    if (purgeOldTodos() > 0) { save(true); force = true; }
    const t = term();
    const sig = JSON.stringify([
      t.id,
      activeSubjectId(),
      t.subjects.map(s => [s.id, s.name, s.color || '', subjectTodos(s).map(x => [x.id, x.text, x.done])]),
      freeTodos().map(x => [x.id, x.text, x.done]),
      [...collapsedCards],
      editingSubject,
      colorPickSubject
    ]);
    if (!force && sig === scardSig) { paintSubjectTimes(); return; }
    /* 입력 중인 글을 날리지 않는다 — 타이머가 도는 동안 renderHero()가 1초에 몇 번씩
       renderSubjectTab()을 불러도, 과목 카드의 할 일 입력칸에 커서가 있거나 적어 둔
       글이 남아 있으면 카드 DOM을 갈아 끼우지 않고 시간 글자만 갱신한다.
       (1분마다 갱신된 때 입력 중이던 할 일이 사라지던 문제) */
    if (!force && subjectInputBusy(list)) { paintSubjectTimes(); return; }
    scardSig = sig;

    if ($('termName')) $('termName').textContent = t.name;
    $('subjSum').textContent = `과목 ${t.subjects.length}개 · 오늘 ${fmtShort(today().seconds || 0)}`;

    const cards = t.subjects.map(s => subjectCard(s.id, s.name, false)).join('');
    const empty = t.subjects.length ? '' : '<li class="sc-empty">아직 과목이 없어요 — 위에서 첫 과목을 추가해 보세요</li>';
    const draft = captureDrafts(list);
    list.innerHTML = cards + empty + subjectCard(SUBJECT_ALL, '자유공부 (기본)', true);
    paintSubjectTimes();
    applyDrafts(list, draft);
  }

  /* 과목 카드 안 입력칸이 사용 중인가 (커서가 있거나 적어 둔 글) */
  function subjectInputBusy(list) {
    if (!list) return false;
    const active = document.activeElement;
    if (active && active.tagName === 'INPUT' && list.contains(active)) return true;
    return [...list.querySelectorAll('input')].some(inp => inp.value.trim() !== '');
  }

  /* 다시 그리기 전에 적어 둔 글과 커서 위치를 챙긴다 (강제 갱신에도 글이 날아가지 않게) */
  function captureDrafts(list) {
    const out = { focus: null, values: {} };
    if (!list) return out;
    list.querySelectorAll('[data-add-stodo]').forEach(form => {
      const inp = form.querySelector('input');
      if (inp && inp.value.trim() !== '') out.values[form.dataset.addStodo] = inp.value;
    });
    const active = document.activeElement;
    if (active && active.tagName === 'INPUT' && list.contains(active)) {
      const form = active.closest('[data-add-stodo]');
      if (form) out.focus = { sid: form.dataset.addStodo, pos: active.selectionStart };
    }
    return out;
  }

  function applyDrafts(list, draft) {
    if (!list || !draft) return;
    Object.keys(draft.values).forEach(sid => {
      const inp = list.querySelector(`[data-add-stodo="${sid}"] input`);
      if (inp && !inp.value) inp.value = draft.values[sid];
    });
    if (draft.focus) {
      const inp = list.querySelector(`[data-add-stodo="${draft.focus.sid}"] input`);
      if (inp) {
        inp.focus({ preventScroll: true });
        const p = draft.focus.pos;
        if (typeof p === 'number') { try { inp.setSelectionRange(p, p); } catch (e) {} }
      }
    }
  }

  /* 타이머가 도는 동안 오늘 시간 글자만 바로 갱신 */
  function paintSubjectTimes() {
    const list = $('scardList');
    if (!list) return;
    list.querySelectorAll('[data-time]').forEach(node => {
      const txt = '오늘 ' + fmtShort(todaySubjectSeconds(node.dataset.time));
      if (node.textContent !== txt) node.textContent = txt;
    });
  }

  function addTodo(sid, text) {
    const v = String(text || '').trim().replace(/\s+/g, ' ').slice(0, TODO_MAX);
    if (!v) return false;
    const arr = todosOf(sid);
    if (!arr) return false;
    if (arr.some(t => !t.done && t.text === v)) { toast('이미 있는 할 일이에요'); return false; }
    arr.push({ id: uid(), text: v, done: false, created: Date.now(), day: studyKey() });
    logAllTodos();
    save(true);
    renderSubjectTab(true);
    toast('할 일을 추가했어요');
    return true;
  }

  function toggleTodo(sid, tid) {
    const arr = todosOf(sid);
    const t = arr && arr.find(x => x.id === tid);
    if (!t) return;
    t.done = !t.done;
    t.doneAt = t.done ? Date.now() : null;
    logAllTodos();
    save(true);
    renderSubjectTab(true);
    renderCalendar();
    if (t.done) toast('할 일 완료 ✓ · 플래너에도 체크했어요');
  }

  function deleteTodo(sid, tid) {
    const arr = todosOf(sid);
    if (!arr) return;
    const t = arr.find(x => x.id === tid);
    if (!t) return;
    const i = arr.indexOf(t);
    arr.splice(i, 1);
    unlogTodo(tid);
    /* 지웠다는 사실을 남겨, 다른 기기·클라우드의 같은 할 일이 동기화로 되살아나지 않게 (v1.4.27) */
    const tm = term();
    tm.deleted = normDeleted(tm.deleted);
    tm.deleted.todos[tid] = Date.now();
    save(true);
    renderCalendar();
    renderSubjectTab(true);
    pushSubjectsNow();
    toast('할 일을 지웠어요');
  }

  function renderTerm() {
    const t = term();
    $('termName').textContent = t.name;
    const anySec = Object.keys(t.days || {}).reduce((n, k) => n + ((t.days[k] && t.days[k].seconds) || 0), 0);
    const dayCount = Object.keys(t.days || {}).filter(k => ((t.days[k] && t.days[k].seconds) || 0) >= 60).length;

    $('termRename').value = t.name;
    $('termHint').textContent = `${t.name} · 과목 ${t.subjects.length}개 · 공부 ${fmtShort(anySec)} (${dayCount}일) · ${won(t.total.earned)}`;

    const list = termList().slice().sort((a, b) => (a.created || 0) - (b.created || 0));
    $('termList').innerHTML = list.map(x => {
      const xSec = Object.keys(x.days || {}).reduce((n, k) => n + ((x.days[k] && x.days[k].seconds) || 0), 0);
      const xDays = Object.keys(x.days || {}).filter(k => ((x.days[k] && x.days[k].seconds) || 0) >= 60).length;
      return `<li class="term-row${x.id === t.id ? ' on' : ''}">
        <button class="term-pick" data-pick-term="${x.id}">
          <b>${escapeHTML(x.name)}</b>
          <span>과목 ${x.subjects.length} · ${fmtShort(xSec)} · ${xDays}일</span>
        </button>
        ${list.length > 1 ? `<button class="term-del" data-del-term="${x.id}" title="학기 삭제">×</button>` : ''}
      </li>`;
    }).join('');

    const yEl = $('newTermYear');
    if (!yEl.value) yEl.value = String(new Date().getFullYear());
  }

  function selectSubject(id) {
    const t = term();
    if (id !== SUBJECT_ALL && !subjectById(id)) return;
    if (t.activeSubject === id) { renderSubjectTab(true); return; }
    t.activeSubject = id;
    save(true);
    renderHero();
    renderTerm();
    renderSubjectTab(true);
    const s = subjectById(id);
    const label = s ? s.name : '자유공부';
    toast(S.timer.running
      ? `${label}(으)로 바꿨어요 · 지금부터 여기에 쌓여요`
      : `${label} 선택`);
  }

  /* 과목 추가·이름·삭제·색을 바꾸면 바로 올린다 (v1.4.19) — 다른 기기에 몇 초 안에 */
  function pushSubjectsNow() {
    if (!syncOn()) return;
    clearTimeout(syncPushTimer); syncPushTimer = 0;
    syncPush({ force: true });
  }

  function addSubject(name) {
    const v = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 20);
    if (!v) return false;
    const t = term();
    if (t.subjects.some(s => s.name === v)) { toast('이미 있는 과목이에요'); return false; }
    const s = { id: uid(), name: v, created: Date.now(), todos: [] };
    /* 예전에 지운 이름으로 다시 만들면 그 이름의 '지운 기록'은 풀어 준다 */
    if (t.deleted && t.deleted.names) delete t.deleted.names[v];
    t.subjects.push(s);
    t.activeSubject = s.id;
    save(true);
    renderHero(); renderTerm(); renderSubjectTab(true);
    pushSubjectsNow();
    toast(`‘${v}’ 과목을 추가했어요 · 할 일도 적어 보세요`);
    return true;
  }

  /* 과목 이름 바꾸기 (v1.4.3) — id 는 그대로라 공부 시간·할 일·선택 상태가 모두 이어진다.
     날짜별 기록에 남겨 둔 과목 이름도 함께 바꿔 달력 내역이 새 이름으로 보이게 한다. */
  function startRenameSubject(id) {
    if (!subjectById(id)) return;
    editingSubject = id;
    collapsedCards.delete(id);
    renderSubjectTab(true);
    const input = document.querySelector(`[data-rename-subject="${id}"] input`);
    if (input) { input.focus({ preventScroll: true }); input.select(); }
  }
  function cancelRenameSubject() {
    if (!editingSubject) return;
    editingSubject = null;
    renderSubjectTab(true);
  }
  function renameSubject(id, name) {
    const s = subjectById(id);
    if (!s) { cancelRenameSubject(); return false; }
    const v = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 20);
    if (!v) { toast('과목 이름을 적어 주세요'); return false; }
    if (v === s.name) { cancelRenameSubject(); return true; }
    const t = term();
    if (t.subjects.some(x => x.id !== id && x.name === v)) { toast('이미 있는 과목 이름이에요'); return false; }
    const prev = s.name;
    s.name = v;
    s.renamedAt = Date.now();
    /* 예전 이름에 '지운 기록'을 남긴다 (v1.4.19) — 기본 과목처럼 기기마다 id 가 다른 같은 과목이
       다른 기기에서 예전 이름 그대로 남아 새 이름과 둘이 되는 것을 막는다 */
    t.deleted = normDeleted(t.deleted);
    t.deleted.names[prev] = s.renamedAt;
    delete t.deleted.names[v];
    Object.keys(t.days || {}).forEach(k => {
      const rec = ((t.days[k] || {}).subjects || {})[id];
      if (rec) rec.name = v;
    });
    editingSubject = null;
    save(true);
    renderHero(); renderTerm(); renderCalendar(); renderSubjectTab(true);
    pushSubjectsNow();
    toast(`‘${prev}’ → ‘${v}’ 로 바꿨어요`);
    return true;
  }

  /* ── 지운 과목 기억하기 (v1.4.17) ──
     예전엔 지워도 동기화가 다른 기기·클라우드의 같은 과목을 '새 과목'으로 보고 다시 넣어 되살아났다.
     t.deleted = { ids: { 과목id: 지운ms }, names: { 과목이름: 지운ms } } 를 남기고, 합칠 때 빼 준다.
     이름으로도 남기는 건 처음 깔 때 기본으로 생긴 과목(수어 등)이 기기마다 id 가 달라서다.
     지운 뒤에 같은 이름으로 새로 만들면(만든 시각이 더 나중) 그대로 살아 있다. */
  /* 지운 할 일도 기억한다 (v1.4.27) — t.deleted.todos = { 할일id: 지운ms }.
     예전엔 지워도 다른 기기·클라우드에 남은 같은 할 일이 동기화로 다시 들어와 되살아났다.
     할 일은 그날 몫이라 90일 지난 기록은 버린다. */
  const TODO_TOMB_MS = 90 * 24 * 3600 * 1000;
  /* 공부 기록도 기억한다 (v1.5.4) — t.deleted.recs = { 기록id: 지운ms }.
     지운 기록을 다른 기기·클라우드에서 되살리지 않게 하고, 기억은 400일만 둔다. */
  function normDeleted(d) {
    const out = { ids: {}, names: {}, todos: {}, recs: {} };
    if (d && typeof d === 'object') {
      Object.keys(d.ids || {}).forEach(k => { const v = Number(d.ids[k]); if (v > 0) out.ids[k] = v; });
      Object.keys(d.names || {}).forEach(k => { const v = Number(d.names[k]); if (v > 0) out.names[k] = v; });
      const old = Date.now() - TODO_TOMB_MS;
      Object.keys(d.todos || {}).forEach(k => { const v = Number(d.todos[k]); if (v > old) out.todos[k] = v; });
      const oldRec = Date.now() - SESSION_TOMB_MS;
      Object.keys(d.recs || {}).forEach(k => { const v = Number(d.recs[k]); if (v > oldRec) out.recs[k] = v; });
    }
    return out;
  }
  function mergeDeleted(a, b) {
    const out = normDeleted(a), o = normDeleted(b);
    Object.keys(o.ids).forEach(k => { out.ids[k] = Math.max(out.ids[k] || 0, o.ids[k]); });
    Object.keys(o.names).forEach(k => { out.names[k] = Math.max(out.names[k] || 0, o.names[k]); });
    Object.keys(o.todos).forEach(k => { out.todos[k] = Math.max(out.todos[k] || 0, o.todos[k]); });
    Object.keys(o.recs).forEach(k => { out.recs[k] = Math.max(out.recs[k] || 0, o.recs[k]); });
    return out;
  }
  /* 지운 공부 기록을 그날 구간에서 모두 뺀다 (고친 기록이 남아 있어도 한 번 더) */
  function dropDeletedRecs(t) {
    const gone = t && t.deleted && t.deleted.recs;
    if (!gone || !Object.keys(gone).length) return;
    Object.keys(t.days || {}).forEach(k => {
      const d = t.days[k];
      if (!d || !Array.isArray(d.sessions)) return;
      d.sessions = d.sessions.filter(x => !(x && gone[sessionIdOf(x)] && Number(gone[sessionIdOf(x)]) >= (Number(x.at) || 0)));
    });
  }
  /* 지운 할 일을 과목 카드·자유공부·그날 플래너 기록에서 모두 뺀다 */
  function dropDeletedTodos(t) {
    const gone = t && t.deleted && t.deleted.todos;
    if (!gone || !Object.keys(gone).length) return;
    const keep = (list) => Array.isArray(list) ? list.filter(x => !(x && gone[x.id])) : list;
    (t.subjects || []).forEach(s => { s.todos = keep(s.todos) || []; });
    t.freeTodos = keep(t.freeTodos) || [];
    Object.values(t.days || {}).forEach(d => { if (d && Array.isArray(d.todoLog)) d.todoLog = keep(d.todoLog); });
  }
  function isDeletedSubject(t, sj, sameIds) {
    const d = t && t.deleted;
    if (!d || !sj) return false;
    if (d.ids && d.ids[sj.id]) return true;
    if (sameIds && sameIds.has(sj.id)) return false;   // 상대에도 같은 과목(id)이 있으면 이름만 바뀐 것
    const ts = d.names && d.names[sj.name];
    return !!ts && (Number(sj.created) || 0) <= ts && (Number(sj.renamedAt) || 0) <= ts;
  }

  function deleteSubject(id) {
    const t = term();
    const s = subjectById(id);
    if (!s) return;
    const used = Object.keys(t.days || {}).reduce((n, k) => n + ((((t.days[k] || {}).subjects || {})[id] || {}).seconds || 0), 0);
    const todoCount = subjectTodos(s).length;
    const msg = `‘${s.name}’ 과목을 목록에서 지울까요?\n\n`
      + `이 과목으로 공부한 ${fmtShort(used)} 기록은 달력과 날짜별 내역에 그대로 남아요.`
      + (todoCount ? `\n이 과목의 할 일 ${todoCount}개는 함께 지워져요.` : '');
    if (!confirm(msg)) return;
    t.subjects = t.subjects.filter(x => x.id !== id);
    /* 지웠다는 사실을 남겨, 동기화가 다른 기기의 같은 과목을 다시 넣지 않게 */
    t.deleted = normDeleted(t.deleted);
    const now = Date.now();
    t.deleted.ids[id] = now;
    t.deleted.names[s.name] = now;
    if (t.activeSubject === id) t.activeSubject = SUBJECT_ALL;
    collapsedCards.delete(id);
    save(true);
    renderHero(); renderTerm(); renderCalendar(); renderSubjectTab(true);
    pushSubjectsNow();
    toast(`‘${s.name}’을(를) 지웠어요 · 공부 기록은 그대로예요`);
  }

  function switchTerm(id) {
    const t = S.terms[id];
    if (!t || id === S.activeTerm) return;
    if (S.timer.running) setRunning(false);
    S.activeTerm = id;
    scardSig = '';
    collapsedCards.clear();
    currentStudyKey = studyKey();
    save(true);
    renderHero(); renderTerm(); renderCalendar(); renderGoals();
    toast(`${t.name}로 전환 · 이 학기의 과목과 기록만 보여요`);
  }

  function addTerm(year, half) {
    const y = Math.round(Number(year));
    if (!Number.isFinite(y) || y < 2000 || y > 2100) { toast('연도를 2000~2100 사이로 적어주세요'); return; }
    const name = `${y}-${half}`;
    if (termList().some(t => t.name === name)) { toast('이미 있는 학기예요'); return; }
    const t = makeTerm(name, []);
    S.terms[t.id] = t;
    if (S.timer.running) setRunning(false);
    S.activeTerm = t.id;
    scardSig = '';
    collapsedCards.clear();
    currentStudyKey = studyKey();
    save(true);
    renderHero(); renderTerm(); renderCalendar();
    toast(`${name} 학기를 열었어요 · 과목을 추가해 보세요`);
  }

  function renameTerm(name) {
    const v = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 20);
    if (!v) { toast('학기 이름을 적어주세요'); return; }
    const t = term();
    if (v === t.name) { toast('지금과 같은 이름이에요'); return; }
    if (termList().some(x => x.id !== t.id && x.name === v)) { toast('같은 이름의 학기가 있어요'); return; }
    const prev = t.name;
    t.name = v;
    t.renamedAt = Date.now();
    save(true);
    renderHero(); renderTerm();
    toast(`${prev} → ${v} 로 바꿨어요`);
  }

  function deleteTerm(id) {
    const t = S.terms[id];
    if (!t || termList().length <= 1) return;
    const dayCount = Object.keys(t.days || {}).filter(k => ((t.days[k] && t.days[k].seconds) || 0) >= 1).length;
    const msg = `‘${t.name}’ 학기를 지울까요?\n\n이 학기의 과목 ${t.subjects.length}개와 공부 기록 ${dayCount}일(${fmtShort(t.total.seconds)})이 함께 사라지고, 되돌릴 수 없어요.`;
    if (!confirm(msg)) return;
    const gone = t.name;
    delete S.terms[id];
    if (S.activeTerm === id) S.activeTerm = Object.keys(S.terms)[0];
    scardSig = '';
    collapsedCards.clear();
    currentStudyKey = studyKey();
    save(true);
    renderHero(); renderTerm(); renderCalendar(); renderGoals();
    toast(`${gone} 학기를 지웠어요`);
  }

  /* ─────────────── 오늘의 공부 명언 ─────────────── */
  function quoteBaseIndex(key) {
    const p = key.split('-').map(Number);
    const days = Math.floor(Date.UTC(p[0], p[1] - 1, p[2]) / 86400000);
    return ((days * QUOTE_STEP) % QUOTES.length + QUOTES.length) % QUOTES.length;
  }

  function quoteIndex(key) {
    const pick = S.settings.quotePick;
    const extra = (pick && pick.day === key && Number.isFinite(pick.n)) ? pick.n : 0;
    return ((quoteBaseIndex(key) + extra) % QUOTES.length + QUOTES.length) % QUOTES.length;
  }

  /* 그날의 명언 { t: 문장, s: 출처 } — 플래너·리포트에도 함께 (v1.4.15) */
  function quoteOf(key) {
    const q = QUOTES[quoteIndex(key)] || ['', ''];
    return { t: q[0] || '', s: q[1] || '' };
  }
  function quoteHtml(key, cls) {
    const q = quoteOf(key);
    if (!q.t) return '';
    return `<p class="${cls || 'pl-quote'}">“${escapeHTML(q.t)}”${q.s ? ` <span>— ${escapeHTML(q.s)}</span>` : ''}</p>`;
  }

  /* 그날 할 일 (v1.4.22) — 적은 할 일 전부, 끝낸 것은 ✓ */
  function todoLogOf(key) {
    let list = [];
    termList().forEach(t => { const d = (t.days || {})[key]; if (d && Array.isArray(d.todoLog)) list = list.concat(d.todoLog); });
    return groupTodos(mergeTodoLog(list, []).filter(x => x && x.t)).reduce((a, g) => a.concat(g.items), []);
  }
  /* 과목별로 묶기 (v1.4.26) — 과목 목록 순서대로, 나중에 적은 할 일도 같은 과목 칸에 붙는다.
     과목 목록에 없는 이름(지운 과목 등)은 그 뒤, 자유공부는 맨 끝. 과목 안에서는 적은 순서. */
  function groupTodos(list) {
    const order = [];
    const t0 = term();
    [t0].concat(termList().filter(t => t !== t0)).forEach(t => (t && t.subjects || []).forEach(sj => { if (sj && sj.name && !order.includes(sj.name)) order.push(sj.name); }));
    const rank = (n) => n === '자유공부' ? 1e6 : (order.indexOf(n) >= 0 ? order.indexOf(n) : 1e5);
    const map = new Map();
    (list || []).forEach(x => { const k = x.s || '자유공부'; if (!map.has(k)) map.set(k, []); map.get(k).push(x); });
    return [...map.entries()]
      .map(([s, items]) => ({ s, items: items.slice().sort((p, q) => (p.at || 0) - (q.at || 0)) }))
      .sort((a, b) => (rank(a.s) - rank(b.s)) || ((a.items[0].at || 0) - (b.items[0].at || 0)));
  }
  function doneHtml(key, cls) {
    const list = todoLogOf(key);
    if (!list.length) return '';
    const n = list.filter(x => x.done).length;
    const groups = groupTodos(list);
    return `<div class="${cls || 'pl-done'}"><b>📝 할 일 ${list.length}개 · 끝낸 것 ${n}개</b>${groups.map(g => `<div class="pl-dg"><div class="pl-dg-h"><i style="background:${subjectColor(g.s)}"></i>${escapeHTML(g.s)}<em>${g.items.filter(x => x.done).length}/${g.items.length}</em></div><ul>${g.items.map(x => `<li class="${x.done ? 'on' : ''}"><span class="ck">${x.done ? '✓' : '○'}</span>${escapeHTML(x.t)}</li>`).join('')}</ul></div>`).join('')}</div>`;
  }

  let lastQuoteSig = '';

  function renderQuote(force) {
    const key = studyKey();
    const idx = quoteIndex(key);
    const q = QUOTES[idx];
    const sig = key + '|' + idx;
    if (!force && sig === lastQuoteSig) return;
    const dayChanged = !!lastQuoteSig && lastQuoteSig.split('|')[0] !== key;
    lastQuoteSig = sig;
    $('quoteText').textContent = q[0];
    $('quoteAuthor').textContent = q[1] ? `— ${q[1]}` : '';
    /* v1.6.2 — 명언 칸을 접었을 때 한 줄 요약 */
    if ($('quoteSum')) $('quoteSum').textContent = q[0];
    $('quoteSwitch').textContent = `매일 ${pad(dayStartHour())}:00 · 366일 순환`;
    if (force || dayChanged) {
      const card = $('quoteCard');
      card.classList.remove('swap');
      void card.offsetWidth; // 애니메이션 다시 재생
      card.classList.add('swap');
    }
  }

  /* ↻ — 그날 하루 안에서만 다른 명언 보기 */
  function nextQuote() {
    const key = studyKey();
    const prev = S.settings.quotePick;
    const n = (prev && prev.day === key ? (Number(prev.n) || 0) : 0) + 1;
    S.settings.quotePick = { day: key, n };
    save(true);
    renderQuote(true);
  }

  /* v1.5.6 — 모드별 D-day. 모드를 바꾸면 공부 기록만 이어지고 D-day 는 따라가지 않는다.
     예전 한 개짜리(ddayName·ddayDate)는 학교(대학생) 모드의 D-day 로 옮긴다. 새로 시작하면 D-day 는 비어 있다 */
  const DDAY_LEGACY_MODE = 'college';
  const DDAY_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  function normDdays(set) {
    const out = {};
    const src = set && set.ddays && typeof set.ddays === 'object' ? set.ddays : {};
    Object.keys(src).forEach(m => {
      const v = src[m];
      if (!isKnownMode(m) || !v || typeof v !== 'object') return;
      const date = DDAY_DATE_RE.test(String(v.date || '')) ? String(v.date) : '';
      const name = String(v.name || '').trim().slice(0, 12);
      if (date || name) out[m] = { name, date };
    });
    if (set && typeof set.ddayDate === 'string' && DDAY_DATE_RE.test(set.ddayDate) && !out[DDAY_LEGACY_MODE]) {
      out[DDAY_LEGACY_MODE] = { name: String(set.ddayName || '').trim().slice(0, 12), date: set.ddayDate };
    }
    return out;
  }
  function ddayOf(mode) {
    const d = (S.settings.ddays || {})[mode || S.settings.mode];
    return d && typeof d === 'object' ? d : { name: '', date: '' };
  }
  function setDday(field, value) {
    const m = S.settings.mode;
    const all = Object.assign({}, S.settings.ddays || {});
    const cur = Object.assign({ name: '', date: '' }, all[m] || {});
    cur[field] = value;
    if (cur.name || cur.date) all[m] = cur; else delete all[m];
    S.settings.ddays = all;
    S.settingsAt = Date.now();
  }
  function ddayText() {
    const { name: ddayName, date: ddayDate } = ddayOf();
    if (!ddayDate) return '';
    const t = new Date(ddayDate + 'T00:00:00');
    if (isNaN(t)) return '';
    const n = new Date(); n.setHours(0, 0, 0, 0);
    const diff = Math.round((t - n) / 86400000);
    if (diff === 0) return `${ddayName || 'D-데이'} D-DAY`;
    return `${ddayName || 'D-데이'} ${diff > 0 ? 'D-' + diff : 'D+' + -diff}`;
  }

  /* ─────────────── 타이머 ─────────────── */
  /* ── 공부 구간 기록 (v1.4.9) — '몇 시부터 몇 시까지'를 날짜별로 남긴다 ──
     d.sessions = [{ s: 시작ms, e: 끝ms, sec: 센 초, sid: 과목id, n: 과목이름, rid: 기록id, at: 고친ms }]
     - 시간이 쌓일 때마다 마지막 구간에 이어 붙이고(같은 과목·90초 안), 끊겼으면 새 구간
     - 두 기기가 같은 시간을 함께 세면 구간이 겹치므로, 합칠 때 겹치는 구간은 하나로 묶는다
     - v1.5.4 — 달력 아래 플래너에서 기록을 지우고·시간을 고치고·과목을 바꾼다.
       고친 기록은 rid(기록 id)와 at(고친 시각)을 달고 다니고, 지운 기록은
       t.deleted.recs 에 남겨 다른 기기·클라우드의 같은 기록이 되살아나지 않게 한다. */
  const SESSION_GAP_MS = 90 * 1000;
  const SESSION_TOMB_MS = 400 * 24 * 3600 * 1000;   // 지운 기록을 기억하는 기간 (400일)
  const SESSION_MAX = 200;
  const SESSION_MIN_EDIT = 60;                      // 고칠 수 있는 가장 짧은 기록 (1분)
  function newSessionId() { return 'r' + uid(); }
  /* 예전 기록(rid 없음)도 기기마다 같은 id 가 나오게 — 시작·끝·과목으로 만든다 */
  const legacySessionId = (s, e, sid) => `L${Number(s) || 0}-${Number(e) || 0}-${sid || SUBJECT_ALL}`;
  const sessionIdOf = (r) => (r && typeof r.rid === 'string' && r.rid) ? r.rid : legacySessionId(r && r.s, r && r.e, r && r.sid);
  /* 그 구간에 실제로 '센' 시간(초). v1.4.17 부터 구간마다 sec 를 함께 남긴다.
     예전 기록에는 sec 가 없으니 s~e 로 대신한다 */
  function creditedSec(r) {
    const v = Number(r && r.sec);
    if (v > 0) return v;
    return Math.max(0, Number(r && r.e) - Number(r && r.s)) / 1000;
  }
  function recordSession(d, dt, sid) {
    if (!(dt > 0)) return;
    const now = Date.now();
    const start = now - Math.round(dt * 1000);
    const list = Array.isArray(d.sessions) ? d.sessions : (d.sessions = []);
    const last = list[list.length - 1];
    const sidKey = sid || SUBJECT_ALL;
    if (last && last.sid === sidKey && start - last.e <= SESSION_GAP_MS && now >= last.e) {
      /* 이어지는 구간 — 센 시간(sec)만 남기고 시작을 그만큼 당긴다 (v1.4.17).
         일시정지·창이 잠깐 멈춘 시간은 구간 길이에서도 빠지므로 `13:04~13:08` 과 `4분` 이 맞는다 */
      const sec = creditedSec(last) + dt;
      last.sec = sec;
      last.e = now;
      last.s = Math.round(now - sec * 1000);
      return;
    }
    const subj = sidKey === SUBJECT_ALL ? null : subjectById(sidKey);
    list.push({ s: start, e: now, sec: dt, sid: sidKey, n: subj ? subj.name : '자유공부', rid: newSessionId(), at: 0 });
    if (list.length > SESSION_MAX) list.splice(0, list.length - SESSION_MAX);
  }
  function mergeSessions(a, b, tomb, opts) {
    const withRid = !!(opts && opts.rids);
    const norm = (list) => (Array.isArray(list) ? list : [])
      .filter(x => x && Number(x.s) > 0 && Number(x.e) >= Number(x.s))
      .map(x => {
        const sid = x.sid || SUBJECT_ALL;
        return {
          s: Number(x.s), e: Number(x.e), sec: creditedSec(x), sid, n: x.n || '',
          rid: sessionIdOf(x), at: Number(x.at) || 0
        };
      });
    let all = norm(a).concat(norm(b));
    /* 어느 기기에서든 지운 기록은 합친 결과에도 남기지 않는다 (v1.5.4)
       — 지운 뒤에 그 기록을 더 나중에 고쳤다면(at 이 더 큼) 살린다 */
    if (tomb && typeof tomb === 'object') {
      all = all.filter(x => !(tomb[x.rid] && Number(tomb[x.rid]) >= (x.at || 0)));
    }
    /* 같은 기록 id 는 더 나중에 고친 쪽 하나만 — 기기마다 따로 고쳐도 두 줄로 늘지 않게 */
    const byRid = new Map();
    all.forEach(x => {
      const prev = byRid.get(x.rid);
      if (!prev || x.at > prev.at) byRid.set(x.rid, x);
    });
    all = [...byRid.values()].sort((x, y) => x.s - y.s);
    const out = [];
    /* 지운 기록을 기억할 때 쓰라고, 한 줄로 묶인 원래 기록 id 도 함께 모아 둔다 (opts.rids) */
    const joinRid = (rec, from) => { if (withRid && from) rec.rids = (rec.rids || [rec.rid]).concat([from]); };
    for (const x of all) {
      const last = out[out.length - 1];
      if (last) {
        /* 같은 과목이 겹치거나(두 기기가 함께 셈) 90초 안에 이어지면 하나로
           — 겹친 부분은 한 번만(더 긴 쪽), 떨어져 이어지는 부분은 더한다 */
        if (x.sid === last.sid && x.s - last.e <= SESSION_GAP_MS) {
          const overlap = x.s < last.e;
          const sec = overlap ? Math.max(creditedSec(last), creditedSec(x)) : creditedSec(last) + creditedSec(x);
          if (x.e > last.e) last.e = x.e;
          last.sec = sec;
          last.s = Math.round(last.e - sec * 1000);
          joinRid(last, x.rid);
          continue;
        }
        /* 다른 과목이 겹치면 겹친 앞부분만 잘라 낸다 (바로 이어지는 다른 과목은 그대로 따로) */
        if (x.s < last.e) {
          joinRid(last, x.rid);
          if (x.e <= last.e) continue;
          x.s = last.e;
        }
      }
      if (withRid) x.rids = [x.rid];
      out.push(x);
    }
    return out.slice(-SESSION_MAX);
  }
  /* 지운 기록 기억 — 학기마다 남긴 것을 합친다 */
  function sessionTombstones() {
    const out = {};
    termList().forEach(t => {
      const r = t && t.deleted && t.deleted.recs;
      if (!r) return;
      Object.keys(r).forEach(k => { const v = Number(r[k]) || 0; if (v > (out[k] || 0)) out[k] = v; });
    });
    return out;
  }
  /* 어떤 공부일의 구간 (학기를 바꿔 가며 공부했어도 모두) */
  function sessionsOf(key, opts) {
    let list = [];
    termList().forEach(t => { const d = (t.days || {})[key]; if (d && Array.isArray(d.sessions)) list = list.concat(d.sessions); });
    return mergeSessions(list, [], sessionTombstones(), opts);
  }
  /* 그날 기록이 실제로 담긴 학기·날짜 (학기를 바꿔 가며 공부한 날도 있으므로) */
  function rawSessionEntries(key) {
    const out = [];
    termList().forEach(t => {
      const d = t && t.days && t.days[key];
      if (!d || !Array.isArray(d.sessions)) return;
      d.sessions.forEach(r => { if (r && Number(r.s) > 0) out.push({ t, d, r }); });
    });
    return out;
  }
  /* 그날 기록이 든 학기 — 초가 가장 많이 쌓인 학기 */
  function dayOwnerTerm(key) {
    let best = null, bestSec = -1;
    termList().forEach(t => {
      const d = t.days && t.days[key];
      if (d && Number(d.seconds) > bestSec) { best = t; bestSec = Number(d.seconds); }
    });
    return best || term();
  }
  const hm = (ms) => { const t = new Date(ms); return `${pad(t.getHours())}:${pad(t.getMinutes())}`; };
  /* 화면에 보여 줄 구간 (v1.4.17) — 끝 시각을 분 단위로 맞추고, 시작은 '실제로 센 시간'만큼 거슬러 올라간다.
     이러면 보이는 구간 길이(`13:04~13:08` = 4분)와 시간 표시(`4분`)가 서로 맞는다.
     예전에는 13:03:59~13:08:00(4분 1초) 기록이 `13:03~13:08` 로 보여 5분처럼 읽혔다 */
  function sessionSpan(r) {
    const sec = creditedSec(r);
    const s0 = Number(r && r.s) || 0, e0 = Number(r && r.e) || s0;
    if (sec < 60) return { start: s0, end: e0, mins: 0, sec };
    const end = Math.floor(e0 / 60000) * 60000;
    const mins = Math.max(1, Math.floor(sec / 60));
    return { start: end - mins * 60000, end, mins, sec };
  }
  const rangeLabel = (r) => { const p = sessionSpan(r); return `${hm(p.start)}~${hm(p.end)}`; };

  /* ───────────── 고친 기록 반영 (v1.5.4) ───────────── */
  /* 학기·날짜의 합계(초·번 돈·과목별 초·학기 누적)에서 delta 만큼 옮긴다.
     rate 는 그날의 돈/초 비율을 쓴다 — 시급을 나중에 바꿔도 그날 비율이 그대로 유지된다. */
  function shiftDayTotals(t, key, delta, stamp) {
    const d = dayIn(t, key);
    const dSec = Number(delta && delta.sec) || 0;
    const rate = (Number(d.seconds) > 0 && Number(d.earned) > 0) ? Number(d.earned) / Number(d.seconds) : S.settings.wage / 3600;
    if (dSec) {
      d.seconds = Math.max(0, (Number(d.seconds) || 0) + dSec);
      d.earned = Math.max(0, (Number(d.earned) || 0) + dSec * rate);
      t.total = t.total || { seconds: 0, earned: 0 };
      t.total.seconds = Math.max(0, (Number(t.total.seconds) || 0) + dSec);
      t.total.earned = Math.max(0, (Number(t.total.earned) || 0) + dSec * rate);
      t.totalAt = stamp;
    }
    const by = (delta && delta.bySid) || {};
    Object.keys(by).forEach(sid => {
      if (sid === SUBJECT_ALL) return;
      const x = by[sid];
      if (!x || !x.sec) return;
      d.subjects = d.subjects || {};
      const row = d.subjects[sid];
      if (!row) {
        if (x.sec <= 0) return;
        d.subjects[sid] = { name: x.name || '과목', seconds: x.sec, earned: x.sec * rate };
        return;
      }
      row.seconds = Math.max(0, (Number(row.seconds) || 0) + x.sec);
      row.earned = Math.max(0, (Number(row.earned) || 0) + x.sec * rate);
      if (!row.name && x.name) row.name = x.name;
      if (row.seconds < 1) delete d.subjects[sid];
    });
    d.aggAt = stamp;
    return d;
  }
  /* 기록 한 줄(플래너에 보이는 구간)을 지우거나 고친다.
     patch = { kind: 'delete' } 또는 { kind: 'edit', s, e, sid, n }
     - 원래 기록이 있던 학기·날짜에서 초를 빼고, 고쳤으면 그 자리에 새 구간 하나를 놓는다
     - 지운 기록 id 는 학기의 deleted.recs 에 남겨 동기화로 되살아나지 않게 한다 */
  function editSession(key, rid, patch) {
    const block = sessionsOf(key, { rids: true }).find(b => b.rid === rid);
    if (!block) return { ok: false, why: 'gone' };
    const want = new Set((block.rids || []).concat([block.rid]));
    const hits = rawSessionEntries(key).filter(e => want.has(sessionIdOf(e.r)));
    if (!hits.length) return { ok: false, why: 'gone' };
    const del = !!patch && patch.kind === 'delete';
    let s = 0, e = 0, sec = 0, sid = SUBJECT_ALL, n = '자유공부';
    if (!del) {
      s = Math.round(Number(patch && patch.s) || 0);
      e = Math.round(Number(patch && patch.e) || 0);
      sec = Math.round((e - s) / 1000);
      if (!(s > 0) || !(e > s) || sec < SESSION_MIN_EDIT) return { ok: false, why: 'time' };
      if (sec > 24 * 3600) return { ok: false, why: 'long' };
      sid = (patch && patch.sid) || SUBJECT_ALL;
      const sj = sid === SUBJECT_ALL ? null : subjectById(sid);
      n = sj ? sj.name : ((patch && patch.n) || '자유공부');
    }
    const stamp = Date.now();
    /* 1) 지금 한 줄로 보이는 원본 기록을 모두 지운다 (고칠 때는 하나로 다시 놓는다) */
    hits.forEach(({ t, d, r }) => {
      const rs = creditedSec(r), rsid = r.sid || SUBJECT_ALL;
      shiftDayTotals(t, key, { sec: -rs, bySid: { [rsid]: { sec: -rs, name: r.n } } }, stamp);
      d.sessions = d.sessions.filter(x => x !== r);
      t.deleted = normDeleted(t.deleted);
      const id = sessionIdOf(r);
      /* 고쳐서 다시 놓을 기록은 지운 것으로 남기지 않는다 */
      if (id === block.rid && !del) return;
      t.deleted.recs[id] = Math.max(Number(t.deleted.recs[id]) || 0, stamp);
    });
    if (del) return { ok: true, sec: hits.reduce((m, h) => m + creditedSec(h.r), 0) };
    /* 이 기록 id 에 붙어 있던 지움 표시를 모두 지운다 (학기가 달라도) */
    termList().forEach(t => {
      if (t && t.deleted && t.deleted.recs && t.deleted.recs[block.rid]) delete t.deleted.recs[block.rid];
    });
    /* 2) 새 구간을 원래 초가 가장 많던 학기에 놓는다 */
    const owner = (hits.slice().sort((a, b) => creditedSec(b.r) - creditedSec(a.r))[0] || {}).t || dayOwnerTerm(key);
    const od = dayIn(owner, key);
    od.sessions = Array.isArray(od.sessions) ? od.sessions : (od.sessions = []);
    od.sessions.push({ s, e, sec, sid, n, rid: block.rid, at: stamp });
    od.sessions.sort((x, y) => (Number(x.s) || 0) - (Number(y.s) || 0));
    if (od.sessions.length > SESSION_MAX) od.sessions.splice(0, od.sessions.length - SESSION_MAX);
    shiftDayTotals(owner, key, { sec, bySid: { [sid]: { sec, name: n } } }, stamp);
    return { ok: true, sec };
  }
  /* 그 공부일 안의 시각 입력('10:30')을 ms 로 — 새벽(경계 시각 이전)은 다음 날 새벽으로 본다 */
  function parseDayTime(key, str) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(str == null ? '' : str).trim());
    if (!m) return 0;
    const h = Number(m[1]), mi = Number(m[2]);
    if (!(h >= 0 && h < 24) || !(mi >= 0 && mi < 60)) return 0;
    const base = new Date(key + 'T00:00:00').getTime();
    let ms = base + (h * 60 + mi) * 60000;
    if (h < dayStartHour()) ms += 86400000;
    return ms;
  }
  /* ── 기록 고치기 화면 동작 (v1.5.4) — 달력 아래 플래너 ── */
  function sessionByRid(key, rid) { return sessionsOf(key, { rids: true }).find(b => b.rid === rid) || null; }
  function sessionEditBox(rid) {
    return [...document.querySelectorAll('[data-ses-edit]')].find(x => x.dataset.sesEdit === rid) || null;
  }
  /* 고친 뒤 — 화면(오늘 시간·번 돈·달력·플래너)을 바로 맞추고 다른 기기로 올린다 */
  function afterSessionChange(msg) {
    openSession = '';
    save(true);
    renderHero();
    renderCalendar();
    if (syncOn()) { clearTimeout(syncPushTimer); syncPushTimer = 0; syncPush({ force: true }); }
    if (msg) toast(msg);
  }
  /* 고치기 상자의 시간을 치는 동안 미리 보여 주는 시간·번 돈 */
  function updateSessionDur(el) {
    const box = el && el.closest ? el.closest('[data-ses-edit]') : null;
    const out = box && box.querySelector('[data-se-dur]');
    if (!out) return;
    const sEl = box.querySelector('[data-se="s"]'), eEl = box.querySelector('[data-se="e"]');
    const s = parseDayTime(selectedKey, sEl && sEl.value);
    const e = parseDayTime(selectedKey, eEl && eEl.value);
    const sec = Math.round((e - s) / 1000);
    const good = sec >= SESSION_MIN_EDIT && sec <= 24 * 3600;
    out.textContent = good ? `${fmtDur(sec)} · ${won(sec * S.settings.wage / 3600)}` : '끝 시각이 시작보다 늦어야 해요';
    out.classList.toggle('warn', !good);
  }
  function applySessionForm(rid) {
    const box = sessionEditBox(rid);
    if (!box) return;
    const key = selectedKey;
    const sEl = box.querySelector('[data-se="s"]'), eEl = box.querySelector('[data-se="e"]'), sidEl = box.querySelector('[data-se="sid"]');
    const b = sessionByRid(key, rid);
    if (!b) { toast('이미 바뀐 기록이에요'); renderDayDetail(); return; }
    const r = editSession(key, rid, {
      kind: 'edit',
      s: parseDayTime(key, sEl && sEl.value),
      e: parseDayTime(key, eEl && eEl.value),
      sid: (sidEl && sidEl.value) || SUBJECT_ALL,
      n: b.n
    });
    if (!r.ok) {
      if (r.why === 'time') toast('끝 시각이 시작보다 늦어야 해요 · 1분부터 저장할 수 있어요');
      else if (r.why === 'long') toast('한 기록은 24시간 안에서만 고칠 수 있어요');
      else { toast('기록을 찾지 못했어요'); renderDayDetail(); }
      return;
    }
    afterSessionChange(`기록을 고쳤어요 · ${fmtDur(r.sec)}`);
  }
  function askDeleteSession(rid) {
    const key = selectedKey;
    const b = sessionByRid(key, rid);
    if (!b) { toast('이미 바뀐 기록이에요'); renderDayDetail(); return; }
    const sec = creditedSec(b);
    const msg = `이 공부기록을 지울까요?\n\n${rangeLabel(b)} · ${b.n || '자유공부'} · ${fmtDur(sec)}\n`
      + '지우면 이 날 공부시간·번 돈·과목별 합계에서도 빠져요.';
    if (!confirm(msg)) return;
    const r = editSession(key, rid, { kind: 'delete' });
    if (!r.ok) { toast('기록을 찾지 못했어요'); renderDayDetail(); return; }
    afterSessionChange(`기록을 지웠어요 · ${fmtDur(sec)} 빠짐`);
  }

  function accrue(dt, key, subjId) {
    const t = term();
    const d = dayOf(key || todayKey());
    if (!d.firstStart) {
      const n = new Date();
      d.firstStart = `${pad(n.getHours())}:${pad(n.getMinutes())}`;
    }
    const rate = S.settings.wage / 3600;
    d.seconds += dt;
    d.earned = (d.earned || 0) + dt * rate;
    t.total.seconds += dt;
    t.total.earned = (t.total.earned || 0) + dt * rate;

    // 지금 고른 과목에도 함께 쌓는다 (과목을 안 골랐으면 하루 합계에만)
    const sid = subjId || activeSubjectId();
    recordSession(d, dt, sid);
    if (sid !== SUBJECT_ALL) {
      const s = subjectById(sid);
      if (s) {
        d.subjects = d.subjects || {};
        const r = d.subjects[sid] || (d.subjects[sid] = { name: s.name, seconds: 0, earned: 0 });
        r.name = s.name;
        r.seconds += dt;
        r.earned = (r.earned || 0) + dt * rate;
      }
    }
  }

  /* ─────────────── 포모도로 (v1.6.0) ───────────────
     집중·휴식을 번갈아 돌리는 타이머. 집중 구간에만 accrue() 로 공부 시간·시급이 쌓이고,
     휴식 구간은 카운트다운만 된다. 스톱워치↔포모도로를 바꿔도 쌓인 기록·할 일은 그대로다. */
  const POMO_FOCUS_MIN = 1;
  const POMO_FOCUS_MAX = 180;
  const POMO_BREAK_MIN = 1;
  const POMO_BREAK_MAX = 60;
  const POMO_DEFAULT_FOCUS = 25, POMO_DEFAULT_BREAK = 5;
  function clampPomoInt(v, lo, hi, dflt) {
    const n = Math.round(Number(v));
    if (!Number.isFinite(n)) return dflt;
    return Math.min(hi, Math.max(lo, n));
  }
  /* 저장·동기화에서 읽은 포모도로 상태를 안전한 모양으로 */
  function normPomo(src) {
    const p = (src && typeof src === 'object') ? src : {};
    const left = Number(p.left);
    return {
      day: /^\d{4}-\d{2}-\d{2}$/.test(String(p.day || '')) ? String(p.day) : '',
      phase: p.phase === 'break' ? 'break' : 'focus',
      /* left 는 소수점까지 그대로 둔다 — 0.25초씩 줄어드는데 반올림하면 남은 시간이 멈춘다 */
      left: Number.isFinite(left) ? Math.max(0, Math.min(POMO_FOCUS_MAX * 60, left)) : 0,
      sets: Math.max(0, Math.min(999, Math.round(Number(p.sets) || 0))),
      at: Number(p.at) || 0
    };
  }
  const pomoOn = () => S.settings.timerType === 'pomodoro';
  const pomoFocusMin = () => clampPomoInt(S.settings.pomoFocusMin, POMO_FOCUS_MIN, POMO_FOCUS_MAX, POMO_DEFAULT_FOCUS);
  const pomoBreakMin = () => clampPomoInt(S.settings.pomoBreakMin, POMO_BREAK_MIN, POMO_BREAK_MAX, POMO_DEFAULT_BREAK);
  const pomoPhaseSec = (phase) => (phase === 'break' ? pomoBreakMin() : pomoFocusMin()) * 60;
  /* 지금 돌고 있는 포모도로 상태 — 공부일이 바뀌었으면 세트 수 0 · 집중 구간부터 */
  function pomoState() {
    S.pomo = normPomo(S.pomo);
    const p = S.pomo;
    const key = studyKey();
    if (p.day !== key) {
      p.day = key;
      p.sets = 0;
      p.phase = 'focus';
      p.left = pomoPhaseSec('focus');
      p.at = Date.now();
    }
    if (!(p.left > 0)) p.left = pomoPhaseSec(p.phase);
    return p;
  }
  /* 남은 시간을 '분:초' 로 — 60분을 넘으면 분을 그대로 (예: 90:00) */
  function pomoClockText(sec) {
    const s = Math.max(0, Math.ceil(Number(sec) || 0));
    return { min: Math.floor(s / 60), sec: s % 60, minText: String(Math.floor(s / 60)), secText: pad(s % 60) };
  }
  /* 구간 끝 → 다음 구간으로 넘기고 소리·토스트·알림으로 알린다
     skip(직접 '다음 단계')이면 세트 수를 올리지 않고 조용히 넘긴다 */
  function pomoFinishPhase(opts) {
    const skip = !!(opts && opts.skip);
    const p = pomoState();
    const wasFocus = p.phase === 'focus';
    if (wasFocus) {
      if (!skip) p.sets = Math.min(999, (p.sets || 0) + 1);
      p.phase = 'break';
    } else {
      p.phase = 'focus';
    }
    p.left = pomoPhaseSec(p.phase);
    p.at = Date.now();
    const mm = p.phase === 'break' ? pomoBreakMin() : pomoFocusMin();
    if (skip) {
      toast(`다음 단계 · ${p.phase === 'break' ? '☕ ' : '🍅 '}${mm}분 ${p.phase === 'break' ? '휴식' : '집중'}`);
    } else if (wasFocus) {
      chime('break');
      toast(`🍅 ${p.sets}세트 완료 · ${mm}분 휴식`);
      pomoNotify(`🍅 집중 끝 · ${p.sets}세트`, `${mm}분 쉬어요 · 오늘 ${fmtShort(today().seconds)}`);
    } else {
      chime('focus');
      toast(`휴식 끝 · ${mm}분 집중 시작`);
      pomoNotify('휴식 끝 · 다시 집중', `${mm}분 집중할 시간이에요`);
    }
    /* 자동 시작을 꺼 두었으면 다음 구간에서 멈춰 기다린다 */
    if (!skip && S.settings.pomoAuto === false) setRunning(false, { quiet: true });
    save(true);
  }
  /* 다음 단계로 건너뛰기 */
  function pomoSkipPhase() {
    if (!pomoOn()) return;
    pomoFinishPhase({ skip: true });
    renderHero();
  }
  /* 지금 구간을 처음부터 다시 (세트 수·오늘 기록은 그대로) */
  function pomoResetPhase() {
    if (!pomoOn()) return;
    const p = pomoState();
    p.left = pomoPhaseSec(p.phase);
    p.at = Date.now();
    save(true);
    renderHero();
    toast(`이 구간을 처음부터 · ${p.phase === 'break' ? '휴식' : '집중'} ${Math.floor(p.left / 60)}분`);
  }
  /* loop() 가 부르는 카운트다운 — 집중·휴식 모두 흐르고, 0 이 되면 다음 구간으로 */
  function pomoAdvance(dt) {
    if (!pomoOn() || !(dt > 0)) return;
    const p = pomoState();
    p.left = Math.max(0, (Number(p.left) || 0) - dt);
    if (p.left > 0) return;
    pomoFinishPhase();
  }
  /* 집중·휴식 분 바꾸기 — 멈춰 있으면 지금 남은 시간에 바로 반영한다 */
  function pomoSetTimes(focus, brk, opts) {
    const f = clampPomoInt(focus, POMO_FOCUS_MIN, POMO_FOCUS_MAX, pomoFocusMin());
    const b = clampPomoInt(brk, POMO_BREAK_MIN, POMO_BREAK_MAX, pomoBreakMin());
    const changed = f !== pomoFocusMin() || b !== pomoBreakMin();
    S.settings.pomoFocusMin = f;
    S.settings.pomoBreakMin = b;
    const p = pomoState();
    const full = pomoPhaseSec(p.phase);
    if (!S.timer.running) p.left = full;          // 멈춰 있으면 새 시간으로 바로
    else if (p.left > full) p.left = full;        // 도는 중에도 새 시간보다 길 수는 없다
    p.at = Date.now();
    S.settingsAt = Date.now();
    save(true);
    renderHero();
    renderSettings();
    if (changed && !(opts && opts.quiet)) {
      toast(pomoOn() ? `집중 ${f}분 · 휴식 ${b}분으로 바꿨어요` : `포모도로 ${f}/${b}분으로 저장했어요`);
    }
  }
  /* 스톱워치 ↔ 포모도로 — 오늘 쌓은 시간·시급·할 일은 건드리지 않는다 */
  function setTimerType(t) {
    const want = t === 'pomodoro' ? 'pomodoro' : 'stopwatch';
    if (S.settings.timerType === want) { closePomoPanel(); return; }
    S.settings.timerType = want;
    S.settingsAt = Date.now();
    if (want === 'pomodoro') {
      const p = pomoState();
      if (!S.timer.running) p.left = pomoPhaseSec(p.phase);
      p.at = Date.now();
      toast(`🍅 포모도로 · 집중 ${pomoFocusMin()}분 / 휴식 ${pomoBreakMin()}분`);
    } else {
      toast('스톱워치로 바꿨어요 · 쌓인 시간은 그대로예요');
    }
    closePomoPanel();
    save(true);
    renderHero();
    renderSettings();
    if (syncOn()) { clearTimeout(syncPushTimer); syncPushTimer = 0; syncPush({ force: true }); }
  }

  /* 구간 종료 차임 — Web Audio 로 만든 부드러운 세 음 (설정에서 끌 수 있다) */
  let audioCtx = null;
  function primeAudio() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      audioCtx = audioCtx || new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume();
    } catch (e) {}
  }
  function chime(kind) {
    if (S.settings.pomoSound === false) return;
    try {
      primeAudio();
      if (!audioCtx) return;
      const now = audioCtx.currentTime + 0.02;
      /* 집중 끝 → 올라가는 소리, 휴식 끝 → 내려오는 소리 */
      const notes = kind === 'break' ? [659.25, 783.99, 987.77] : [783.99, 659.25, 523.25];
      notes.forEach((f, i) => {
        const o = audioCtx.createOscillator(), g = audioCtx.createGain();
        o.type = 'sine';
        o.frequency.value = f;
        const t0 = now + i * 0.16;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.16, t0 + 0.05);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.3);
        o.connect(g); g.connect(audioCtx.destination);
        o.start(t0); o.stop(t0 + 1.4);
      });
    } catch (e) { pushBugLog('[chime] ' + ((e && e.message) || e)); }
  }
  /* OS·브라우저 알림 (권한이 있을 때만) — 없으면 위 토스트가 알려 준다 */
  function pomoNotify(title, body) {
    try {
      if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return false;
      const n = new Notification(title, { body, tag: 'studymate-pomo', icon: 'icons/icon-192.png', silent: false });
      setTimeout(() => { try { n.close(); } catch (e) {} }, 9000);
      return true;
    } catch (e) { return false; }
  }
  /* 홈 포모도로 조작부(배지·⚙·시간 패널)의 화면 상태 */
  let pomoPanelOpen = false;
  function renderPomoControls() {
    const on = pomoOn();
    const p = on ? pomoState() : null;
    const badge = $('pomoBadge');
    if (badge) {
      badge.hidden = !on;
      if (on) {
        badge.textContent = p.phase === 'break' ? '☕ 휴식' : '🍅 집중';
        badge.classList.toggle('break', p.phase === 'break');
      }
    }
    const chip = $('pomoChip');
    if (chip) {
      chip.hidden = !on;
      chip.classList.toggle('on', pomoPanelOpen);
      chip.setAttribute('aria-expanded', pomoPanelOpen ? 'true' : 'false');
      if ($('pomoChipTxt')) $('pomoChipTxt').textContent = `${pomoFocusMin()}/${pomoBreakMin()}`;
    }
    if ($('pomoPanel')) $('pomoPanel').hidden = !(on && pomoPanelOpen);
    if ($('pomoActs')) $('pomoActs').hidden = !on;
    if ($('ppFocus') && document.activeElement !== $('ppFocus')) $('ppFocus').value = pomoFocusMin();
    if ($('ppBreak') && document.activeElement !== $('ppBreak')) $('ppBreak').value = pomoBreakMin();
    document.querySelectorAll('[data-timer-type]').forEach(b => b.classList.toggle('on', b.dataset.timerType === S.settings.timerType));
    const cur = `${pomoFocusMin()}|${pomoBreakMin()}`;
    document.querySelectorAll('[data-pomo-preset]').forEach(b => b.classList.toggle('on', b.dataset.pomoPreset === cur));
  }
  function togglePomoPanel(force) {
    pomoPanelOpen = force === undefined ? !pomoPanelOpen : !!force;
    renderPomoControls();
  }
  function closePomoPanel() {
    if (!pomoPanelOpen) return;
    pomoPanelOpen = false;
    renderPomoControls();
  }

  /* 시작·멈춤 알림 문구 — 포모도로면 지금 구간과 남은 시간까지 */
  function pomoRunToast(on) {
    const p = pomoState();
    const left = Math.max(1, Math.ceil(p.left / 60));
    const name = p.phase === 'break' ? '☕ 휴식' : '🍅 집중';
    if (on) toast(`${name} 시작 · ${left}분`);
    else toast(`잠깐 멈춤 · ${name} ${left}분 남음 · ${won(today().earned)}`);
  }

  function setRunning(on, opts) {
    const quiet = !!(opts && opts.quiet);
    const now = Date.now();
    let changed = false;
    if (on && !S.timer.running) {
      S.timer.running = true;
      S.timer.lastAt = now;
      changed = true;
      primeAudio();   // 차임은 사용자가 시작을 누른 뒤에 울릴 수 있다
      if (!quiet) {
        if (pomoOn()) pomoRunToast(true);
        else toast('공부 시작 · 1분에 ' + won(S.settings.wage / 60) + '씩 쌓여요');
      }
    } else if (!on && S.timer.running) {
      S.timer.running = false;
      S.timer.lastAt = null;
      changed = true;
      if (!quiet) {
        if (pomoOn()) pomoRunToast(false);
        else toast('잠깐 쉬는 중 · 여기까지 ' + won(today().earned));
      }
    }
    if (changed) {
      /* 이 기기가 마지막으로 시작/정지를 눌렀다 — 다른 기기는 이 시각을 보고 따라온다 (v1.4.1) */
      S.timer.runningChangedAt = now;
      S.timer.ownerId = MY_DEVICE;
    }
    save(true); renderHero();
    if (changed) { if (S.timer.running) { showLiveNoti(true); maybeAskNoti(); tlOnStart(); } else { closeLiveNoti(); tlOnStop(); } }
    /* 2초 디바운스를 기다리지 않고 바로 올린다 — 패드에서 누른 시작이 노트북에 몇 초 안에 닿게 */
    if (changed && syncOn()) {
      clearTimeout(syncPushTimer); syncPushTimer = 0;
      syncPush({ force: true });
    }
  }

  function loop() {
    const nowMs = Date.now();
    const boundary = lastBoundary(nowMs);

    if (S.timer.running) {
      let from = S.timer.lastAt || nowMs;
      let span = (nowMs - from) / 1000;
      if (span > 30) { span = 1; from = nowMs - 1000; } // 창이 잠들었다 깼을 때 과적립 방지

      /* 휴식 구간은 카운트다운만 하고 공부 시간·시급을 쌓지 않는다 (v1.6.0) */
      const resting = pomoOn() && pomoState().phase === 'break';

      // 공부일 경계를 걸친 구간: 직전 공부일에 먼저 정산하고 새 공부일로 넘어간다
      if (from < boundary && nowMs >= boundary) {
        if (!resting) {
          const before = Math.max(0, (boundary - from) / 1000);
          accrue(before, studyKey(from));
        }
        S.timer.lastAt = boundary;
        from = boundary;
        rollover();
      }
      const dt = Math.max(0, (nowMs - from) / 1000);
      if (dt > 0 && !resting) accrue(dt, studyKey());
      /* 포모도로는 집중·휴식 모두 남은 시간이 줄어들고, 0 이 되면 다음 구간으로 */
      if (dt > 0 && pomoOn()) pomoAdvance(dt);
      if (S.timer.running) S.timer.lastAt = nowMs;
      renderHero();
      if (activeTab === 'cal' && nowMs - lastCalRender > 5000) {
        lastCalRender = nowMs;
        renderCalendar();
      }
      if (nowMs - lastSavedAt > 5000) save(true);
      if (Math.random() < 0.06) spawnCoin();
    } else {
      if (studyKey() !== currentStudyKey) rollover();
      else syncCalendarDate();
    }
    if (studyKey() !== currentCalKey || todayKey() !== currentTodayKey) syncCalendarDate();
    notiTick(nowMs);
    modeTick(nowMs);
    alertTick(nowMs);   // v1.6.2 — 정한 시각이 되면 말풍선 알림
  }

  /* 달력이 따라가는 날짜는 '공부일'(studyKey)이다 — 자정이 지나도 경계 시각(기본 오전 7시) 전에는
     월·선택 날짜가 전날 그대로 남는다. 실제 날짜(todayKey)는 '오늘' 테두리에만 쓴다. */
  function syncCalendarDate() {
    const k = studyKey();
    const tk = todayKey();
    const studyChanged = k !== currentCalKey;
    const todayChanged = tk !== currentTodayKey;
    if (!studyChanged && !todayChanged) return false;
    currentCalKey = k;
    currentTodayKey = tk;
    if (studyChanged) {
      const [y, m] = k.split('-').map(Number);
      viewY = y;
      viewM = m - 1;
      selectedKey = k;
    }
    renderHero();
    renderCalendar();
    return studyChanged;
  }

  /* 공부일이 바뀌었을 때(기본 아침 7시): 어제 몫은 그 날짜 칸에 이미 누적돼 있으므로
     확정 표시만 하고, 오늘 화면은 0부터 다시 시작한다. 타이머는 멈추지 않는다. */
  function rollover() {
    const prev = currentStudyKey;
    const key = studyKey();
    if (prev === key) return false;

    /* 어제의 한 줄 메모를 확정 저장하고 칸을 비운다 (v1.4.5) — 쓰던 중이어도 그 글은 어제 몫 */
    const memoEl = $('ddMemo');
    let memoSaved = false;
    if (memoEl && prev && memoEl.dataset.key === prev) {
      const text = memoEl.value;
      if (text.trim()) { dayOf(prev).memo = text; memoSaved = true; }
      if (document.activeElement === memoEl) memoEl.blur();
    }

    const prevDay = prev ? term().days[prev] : null;
    if (prevDay && (prevDay.seconds > 0 || prevDay.earned > 0 || (prevDay.memo || '').trim())) {
      prevDay.closedAt = Date.now();
      prevDay.closed = true;
    }

    currentStudyKey = key;
    if (S.timer.running) S.timer.lastAt = Date.now();
    /* 새 공부일 — 포모도로 세트 수 0, 집중 구간부터 (v1.6.0) */
    if (S.pomo) { S.pomo = normPomo(S.pomo); S.pomo.day = ''; pomoState(); }

    /* 새 공부일이 곧 달력의 기준 날짜 */
    const [ry, rm] = key.split('-').map(Number);
    viewY = ry;
    viewM = rm - 1;
    selectedKey = key;
    currentCalKey = key;
    currentTodayKey = todayKey();

    const clearedTodos = purgeOldTodos();
    renderHero();
    renderCalendar();
    renderSubjectTab(true);
    save(true);

    if (prev) {
      const hh = pad(dayStartHour());
      toast(`공부일이 바뀌었어요 · 어제 기록 정산 완료${memoSaved ? ' · 어제 한 줄 저장' : ''}${clearedTodos ? ' · 할 일 초기화' : ''} (${hh}:00부터 새로 시작)`);
    }
    return true;
  }

  function spawnCoin() {
    const free = !(S.settings.goalHours > 0);
    const base = free ? 3600 : S.settings.goalHours * 3600;
    const pct = clamp(((today().seconds % base) / base) * 100, 4, 96);
    const el = document.createElement('span');
    el.className = 'coin';
    el.style.left = pct + '%';
    el.textContent = '+' + won(S.settings.wage / 3600 * 6);
    $('track').appendChild(el);
    setTimeout(() => el.remove(), 1600);
  }

  /* ─────────────── 탭 ─────────────── */
  function switchTab(tab) {
    /* 모드마다 보이는 탭이 다르다 (v1.5.0) — 숨은 탭으로는 넘어가지 않는다 */
    const tabs = modeTabs();
    const name = tabs.includes(tab) ? tab : tabs[0];
    const all = ['cal', 'memo', 'subject', 'goal', 'school', 'job', 'exam', 'work', 'room'];
    activeTab = name;
    lastCalRender = Date.now();
    [...$('tabs').querySelectorAll('button')].forEach(b => b.classList.toggle('on', b.dataset.tab === name));
    all.forEach(t => { const p = $('panel-' + t); if (p) p.classList.toggle('on', t === name); });
    /* v1.6.2 — 맨 끝의 접기 버튼(.tab-fold)은 탭 개수에서 뺀다 */
    const vis = [...$('tabs').querySelectorAll('button')].filter(b => b.dataset.tab && !b.hidden);
    const n = Math.max(1, vis.length);
    const idx = Math.max(0, vis.findIndex(b => b.dataset.tab === name));
    $('tabInk').style.width = (100 / n) + '%';
    $('tabInk').style.left = (idx * (100 / n)) + '%';
    if (name === 'cal') renderCalendar();
    if (name === 'memo') renderMemos();
    if (name === 'subject') renderSubjectTab(true);
    if (name === 'goal') renderGoals();
    if (name === 'school') renderSchoolPanel();
    if (name === 'job') renderJobPanel();
    if (name === 'exam') renderExamPanel();
    if (name === 'work') renderWorkPanel();
    if (name === 'room') { if (typeof renderRoom === 'function') renderRoom(true); }
    if (typeof updatePanelSum === 'function') updatePanelSum();
  }

  /* ─────────────── 캘린더 ─────────────── */
  function renderCalendar() {
    /* v1.6.4 — 연간 보기 중에는 연간 그래프를 다시 그린다 (월간 달력은 숨겨 둔 채 그대로) */
    if (calView === 'year') { renderYearView(); return; }
    const y = viewY, m = viewM;
    $('calTitle').textContent = `${y}. ${pad(m + 1)}`;
    let sum = 0;
    const days = term().days;
    Object.keys(days).forEach(k => {
      const [yy, mm] = k.split('-').map(Number);
      if (yy === y && mm === m + 1) sum += days[k].earned || 0;
    });
    $('calSum').textContent = `이번 달 ${won(sum)}`;

    const first = new Date(y, m, 1);
    const startOffset = first.getDay();
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const prevDays = new Date(y, m, 0).getDate();
    const cells = [];
    const tk = todayKey();

    for (let i = 0; i < startOffset; i++) {
      const day = prevDays - startOffset + 1 + i;
      const d = new Date(y, m - 1, day);
      cells.push({ day, dim: true, key: keyOf(d) });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(y, m, day);
      cells.push({ day, dim: false, key: keyOf(d) });
    }
    while (cells.length % 7 !== 0 || cells.length < 35) cells.push({ day: cells.length, dim: true, blank: true });
    const shown = cells.slice(0, 42);

    $('calGrid').innerHTML = shown.map(c => {
      if (c.blank) return '<span class="cell dim"></span>';
      const rec = term().days[c.key];
      const mins = rec ? Math.floor(rec.seconds / 60) : 0;
      const label = studyLabel(mins);
      const lv = mins >= 240 ? 4 : mins >= 150 ? 3 : mins >= 60 ? 2 : mins >= 1 ? 1 : 0;
      const live = c.key === currentStudyKey && S.timer.running;
      return `<button class="cell ${c.dim ? 'dim' : ''} ${c.key === tk ? 'today' : ''} ${c.key === selectedKey ? 'sel' : ''} ${lv ? 'has lv' + lv : ''}" data-date="${c.key}">
        <span class="num">${c.day}</span>
        <span class="time">${label || (live ? '공부중' : '')}</span>
      </button>`;
    }).join('');

    renderDayDetail();
    const g = S.settings.goalHours;
    if (g > 0) {
      $('calNote').textContent = `하루 ${fmtHours(g)}을 채우면 ${won(g * S.settings.wage)} — 조금만 더!`;
    } else {
      const tk2 = term().days[studyKey()];
      const laps = tk2 ? Math.floor(tk2.seconds / 3600) : 0;
      $('calNote').textContent = laps > 0
        ? `1시간 채우면 ${won(S.settings.wage)} — 오늘 ${laps}바퀴째 공부 중!`
        : `1시간 채우면 ${won(S.settings.wage)} — 첫 바퀴를 채워봐요!`;
    }
  }

  /* 달력 칸에 들어갈 공부 시간 (1시간20분 / 45분) */
  function studyLabel(mins) {
    if (!mins || mins < 1) return '';
    const h = Math.floor(mins / 60), m = mins % 60;
    if (h === 0) return `${m}분`;
    return m ? `${h}시간${m}분` : `${h}시간`;
  }

  /* ─────────────── 연간 보기 (v1.6.4) ───────────────
     캘린더 탭의 `년` 보기 — 1~12월 세로 막대그래프(시간/금액)와 고른 달의 날짜별 내역.
     집계는 v1.6.3 buildYearlyReportBody() 와 같은 기준: 모든 학기의 t.days 를 날짜별로 합치고(초·금액),
     1분 이상 공부한 날만 '공부한 날'과 날짜별 내역에 넣는다. */
  function yearOverview(year) {
    const months = [];
    for (let m = 1; m <= 12; m++) months.push({ m, ym: `${year}-${pad(m)}`, seconds: 0, earned: 0, dayCount: 0, days: [] });
    const byKey = {};
    const ys = String(year);
    termList().forEach(t => {
      const days = (t && t.days) || {};
      Object.keys(days).forEach(k => {
        if (k.slice(0, 4) !== ys) return;
        const mm = Number(k.slice(5, 7));
        if (!(mm >= 1 && mm <= 12)) return;
        const d = days[k] || {};
        const o = byKey[k] || (byKey[k] = { key: k, seconds: 0, earned: 0 });
        o.seconds += Number(d.seconds) || 0;
        o.earned += Number(d.earned) || 0;
      });
    });
    Object.keys(byKey).sort().forEach(k => {
      const d = byKey[k];
      const mo = months[Number(k.slice(5, 7)) - 1];
      mo.seconds += d.seconds;
      mo.earned += d.earned;
      if (d.seconds >= 60) { mo.dayCount++; mo.days.push(d); }
    });
    return {
      year, months,
      totalSeconds: months.reduce((n, mo) => n + mo.seconds, 0),
      totalEarned: months.reduce((n, mo) => n + mo.earned, 0),
      totalDays: months.reduce((n, mo) => n + mo.dayCount, 0)
    };
  }
  const curStudyYM = () => {
    const k = studyKey();
    return { y: Number(k.slice(0, 4)), m: Number(k.slice(5, 7)) };
  };
  /* 다른 해로 넘어가면 기록이 있는 가장 최근 달, 없으면 1월 (올해는 지금 공부월) */
  function yearDefaultMonth(year) {
    const c = curStudyYM();
    if (year === c.y) return c.m;
    const ov = yearOverview(year);
    for (let m = 12; m >= 1; m--) if (ov.months[m - 1].seconds > 0 || ov.months[m - 1].dayCount > 0) return m;
    return 1;
  }
  /* 연간용 시간 표기 — 1분 미만은 '1분 미만', 0 은 '0분' (연간 리포트와 같은 기준) */
  function fmtYearDur(sec) {
    const s = Math.max(0, Number(sec) || 0);
    if (s < 1) return '0분';
    if (s < 60) return '1분 미만';
    return fmtDur(s);
  }
  const YR_TIME_STEPS = [5, 10, 30, 60, 120, 240, 360, 480, 720, 960, 1440, 1920, 2880, 4320, 5760, 7200, 8640, 11520, 14400, 17280, 21600, 28800];
  const YR_MONEY_STEPS = [1000, 2000, 10000, 20000, 50000, 100000, 200000, 500000, 1000000, 2000000, 5000000, 10000000, 20000000, 50000000, 100000000];
  function yrTickLabel(metric, v, top) {
    if (metric === 'money') {
      const w = Math.round(v);
      if (w <= 0) return '₩0';
      if (w >= 10000) {
        const man = w / 10000;
        return '₩' + (Math.abs(man - Math.round(man)) < 0.05 ? String(Math.round(man)) : man.toFixed(1).replace(/\.0$/, '')) + '만';
      }
      return '₩' + w.toLocaleString('ko-KR');
    }
    const mins = Math.round(v);
    if (mins <= 0) return '0분';
    /* 2시간 이하 눈금은 분 단위(0분·30분·60분·120분)로 짧게, 그 위는 시간 단위로 */
    if ((Number(top) || 0) <= 120) return `${mins}분`;
    const h = Math.floor(mins / 60), m = mins % 60;
    if (!h) return `${mins}분`;
    return m ? `${h}시간 ${m}분` : `${h}시간`;
  }
  /* 세로축 눈금 — 0 부터 최댓값을 덮는 '보기 좋은' 간격 (간격 × 2~4칸) */
  function yearAxis(metric, maxSeconds, maxEarned) {
    let step, n;
    if (metric === 'money') {
      if (!(maxEarned > 0)) { step = 10000; n = 3; }           // ₩0 · ₩1만 · ₩2만 · ₩3만
      else {
        step = YR_MONEY_STEPS[YR_MONEY_STEPS.length - 1];
        for (const s of YR_MONEY_STEPS) { if (Math.ceil(maxEarned / s) <= 4) { step = s; break; } }
        n = Math.max(2, Math.ceil(maxEarned / step));
      }
    } else {
      const maxMin = Math.max(0, Number(maxSeconds) || 0) / 60;
      if (!(maxMin > 0)) { step = 60; n = 2; }                 // 0분 · 1시간 · 2시간
      else {
        step = YR_TIME_STEPS[YR_TIME_STEPS.length - 1];
        for (const s of YR_TIME_STEPS) { if (Math.ceil(maxMin / s) <= 4) { step = s; break; } }
        n = Math.max(2, Math.ceil(maxMin / step));
      }
    }
    const top = step * n;
    const ticks = [];
    for (let i = 0; i <= n; i++) ticks.push(i * step);
    return { top, ticks };
  }
  function renderYearView() {
    if (!$('calYearView')) return;
    const cur = curStudyYM();
    if (!yearViewY) { yearViewY = cur.y; yearSelMonth = cur.m; }
    if (!(yearSelMonth >= 1 && yearSelMonth <= 12)) yearSelMonth = cur.m;
    const ov = yearOverview(yearViewY);

    $('yrTitle').textContent = `${yearViewY}년`;
    $('yrSub').textContent = yearViewY === cur.y ? '올해 1~12월' : (ov.totalSeconds > 0 ? '1~12월 기록' : '기록 없음');
    $('yrSumTime').textContent = fmtYearDur(ov.totalSeconds);
    $('yrSumMoney').textContent = won(ov.totalEarned);
    $('yrSumDays').textContent = `${ov.totalDays}일`;

    [...$('yrMetricSeg').querySelectorAll('[data-yr-metric]')].forEach(b => {
      const on = b.dataset.yrMetric === yearMetric;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });

    const maxSec = Math.max(0, ...ov.months.map(mo => mo.seconds));
    const maxEarn = Math.max(0, ...ov.months.map(mo => mo.earned));
    const axis = yearAxis(yearMetric, maxSec, maxEarn);
    const money = yearMetric === 'money';

    let ticks = '', lines = '';
    axis.ticks.forEach(v => {
      const pct = axis.top > 0 ? (v / axis.top) * 100 : 0;
      ticks += `<span style="bottom:${pct.toFixed(2)}%">${escapeHTML(yrTickLabel(yearMetric, v, axis.top))}</span>`;
      lines += `<i class="yr-gline${v === 0 ? ' base' : ''}" style="bottom:${pct.toFixed(2)}%"></i>`;
    });
    const cols = ov.months.map(mo => {
      const val = money ? mo.earned : mo.seconds;
      const zero = !(val > 0);
      /* 축(top·눈금)은 금액=원, 시간=분 단위 — 막대 값도 같은 단위로 맞춘다 */
      const v = money ? val : (val / 60);
      const pct = (zero || !(axis.top > 0)) ? 0 : Math.min(100, (v / axis.top) * 100);
      const sel = mo.m === yearSelMonth;
      const lbl = `${mo.m}월: ${fmtYearDur(mo.seconds)} · ${won(mo.earned)}`;
      return `<button type="button" class="yr-col${sel ? ' yr-on' : ''}${zero ? ' zero' : ''}" data-yr-month="${mo.m}"` +
        ` aria-label="${escapeAttr(lbl)}" aria-pressed="${sel ? 'true' : 'false'}" title="${escapeAttr(lbl)}">` +
        `<span class="yr-track"><i class="yr-fill" style="height:${zero ? 0 : Math.max(2, pct).toFixed(1)}%"></i></span>` +
        `<span class="yr-mnum">${mo.m}</span></button>`;
    }).join('');

    const chart = $('yrChart');
    chart.setAttribute('aria-label', `${yearViewY}년 1~12월 월별 ${money ? '모인 금액' : '공부 시간'} 막대그래프`);
    chart.innerHTML = `<div class="yr-plot">` +
      `<div class="yr-yaxis" aria-hidden="true">${ticks}</div>` +
      `<div class="yr-grid" aria-hidden="true">${lines}</div>` +
      `<div class="yr-bars" role="group" aria-label="${yearViewY}년 1~12월">${cols}</div>` +
      `</div>`;

    const mo = ov.months[yearSelMonth - 1];
    $('yrMonthHead').textContent = `${mo.m}월 · ${fmtYearDur(mo.seconds)} · ${won(mo.earned)} · ${mo.dayCount}일`;
    const list = $('yrDayList');
    if (mo.days.length) {
      list.hidden = false;
      $('yrEmpty').hidden = true;
      list.innerHTML = mo.days.map(d => {
        const wd = WEEKDAYS[new Date(d.key + 'T12:00:00').getDay()];
        return `<li><button type="button" class="yr-day" data-yr-day="${d.key}" title="달력에서 이 날 보기">` +
          `<b>${d.key.slice(5)} <i>(${wd})</i></b><span>${fmtYearDur(d.seconds)}</span><em>${won(d.earned)}</em></button></li>`;
      }).join('');
    } else {
      list.hidden = true;
      list.innerHTML = '';
      $('yrEmpty').hidden = false;
    }
    if (typeof updatePanelSum === 'function') updatePanelSum();
  }
  /* 월 | 년 보기 전환 */
  function setCalView(v) {
    const next = v === 'year' ? 'year' : 'month';
    calView = next;
    const seg = $('calViewSeg');
    if (seg) [...seg.querySelectorAll('[data-cal-view]')].forEach(b => {
      const on = b.dataset.calView === next;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    const mv = $('calMonthView'), yv = $('calYearView');
    if (mv) mv.hidden = next !== 'month';
    if (yv) yv.hidden = next !== 'year';
    const hint = $('calViewHint');
    if (hint) hint.textContent = next === 'year' ? '연간 그래프 · 날짜별 내역' : '월간 달력 · 플래너';
    if (next === 'year') {
      if (!yearViewY) { const c = curStudyYM(); yearViewY = c.y; yearSelMonth = c.m; }
      renderYearView();
    } else {
      renderCalendar();
    }
    if (typeof updatePanelSum === 'function') updatePanelSum();
  }
  /* 연간 보기에서 날짜를 누르면 월간 달력으로 넘어가 그 날을 고른다 */
  function openDayFromYear(key) {
    const [y, m] = key.split('-').map(Number);
    if (!(y > 0) || !(m >= 1 && m <= 12)) return;
    viewY = y; viewM = m - 1; selectedKey = key;
    setCalView('month');
    const dd = document.querySelector('#panel-cal .day-detail');
    if (dd && dd.scrollIntoView) { try { dd.scrollIntoView({ block: 'nearest' }); } catch (e) {} }
  }

  /* ── 기록 한 줄 · 고치기 상자 (v1.5.4)
     달력 아래 플래너 바로 밑에 그날 기록을 한 줄씩 두고, 누르면 시간·과목을 고치거나 지운다.
     여기서 고친 값은 그날 합계·오늘 번 돈·과목별 통계·플래너·주간/월간 PDF 에 그대로 쓰인다. ── */
  function sessionSubjectOptions(b) {
    const out = [];
    (term().subjects || []).forEach(s => out.push({ id: s.id, name: s.name }));
    if (b.sid && b.sid !== SUBJECT_ALL && !out.some(o => o.id === b.sid)) {
      out.push({ id: b.sid, name: `${b.n || '지난 과목'} (지난 과목)` });
    }
    out.push({ id: SUBJECT_ALL, name: '자유공부' });
    return out;
  }
  function sessionRowHtml(b) {
    const open = openSession === b.rid;
    return `<div class="ses-item${open ? ' open' : ''}">
      <button type="button" class="ses-row" data-ses-open="${escapeAttr(b.rid)}" aria-expanded="${open ? 'true' : 'false'}" title="눌러서 시간·과목 고치기">
        <b>${rangeLabel(b)}</b>
        <span class="ses-name"><i style="background:${subjectColor(b.n || '자유공부')}"></i>${escapeHTML(b.n || '자유공부')}</span>
        <em>${fmtDur(creditedSec(b))}</em>
        <span class="ses-pen" aria-hidden="true">✎</span>
      </button>
      ${open ? sessionEditorHtml(b) : ''}
    </div>`;
  }
  function sessionEditorHtml(b) {
    const p = sessionSpan(b);
    const sec = creditedSec(b);
    /* 1분이 안 되는 짧은 기록도 고칠 수 있게 — 시작·끝을 분 단위로 벌려 둔다 */
    let sMs = p.start, eMs = p.end;
    if (!(eMs - sMs >= 60000)) {
      sMs = Math.floor(Number(b.s) / 60000) * 60000;
      eMs = Math.max(sMs + 60000, Math.ceil(Number(b.e) / 60000) * 60000);
    }
    const opts = sessionSubjectOptions(b).map(o =>
      `<option value="${escapeAttr(o.id)}"${o.id === b.sid ? ' selected' : ''}>${escapeHTML(o.name)}</option>`).join('');
    return `<div class="ses-edit" data-ses-edit="${escapeAttr(b.rid)}">
      <div class="se-times">
        <label class="se-l">시작<input type="time" data-se="s" value="${hm(sMs)}" step="60"></label>
        <span class="se-tilde">~</span>
        <label class="se-l">끝<input type="time" data-se="e" value="${hm(eMs)}" step="60"></label>
      </div>
      <label class="se-l se-subj">과목<select data-se="sid">${opts}</select></label>
      <p class="se-dur" data-se-dur>${fmtDur(sec)} · ${won(sec * S.settings.wage / 3600)}</p>
      <div class="se-acts">
        <button type="button" class="ask-yes" data-ses-save="${escapeAttr(b.rid)}">저장</button>
        <button type="button" class="btn-ghost sm" data-ses-close="1">취소</button>
        <button type="button" class="ses-del" data-ses-del="${escapeAttr(b.rid)}">삭제</button>
      </div>
    </div>`;
  }

  function renderDayDetail() {
    const key = selectedKey;
    const d = new Date(key + 'T00:00:00');
    $('ddTitle').textContent = `${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEKDAYS[d.getDay()]})`;
    const rec = term().days[key] || { seconds: 0, earned: 0, memo: '', events: [] };
    const h = Math.floor(rec.seconds / 3600), mi = Math.floor((rec.seconds % 3600) / 60);
    $('ddStat').textContent = `${h > 0 ? h + '시간 ' : ''}${mi}분 · ${won(rec.earned)}`;

    // 그날의 과목별 공부 시간
    const rows = daySubjectRows(rec);
    const ddSubj = $('ddSubj');
    if (ddSubj) {
      ddSubj.innerHTML = rows.map(r =>
        `<span class="ds${r.id === 'free' ? ' free' : ''}"><b>${escapeHTML(r.name)}</b>${fmtShort(r.seconds)}</span>`).join('');
      ddSubj.style.display = rows.length ? '' : 'none';
    }
    /* 그날 공부한 시간대 (v1.4.9) — 09:10~10:40 수어 · 한 줄을 눌러 고치거나 지운다 (v1.5.4) */
    const ddSes = $('ddSessions');
    if (ddSes) {
      const list = sessionsOf(key, { rids: true });
      if (openSession && !list.some(b => b.rid === openSession)) openSession = '';
      const doneBox = doneHtml(key);
      ddSes.innerHTML = (list.length
        ? `<div class="dd-plan">${plannerHtml(key, { compact: true, list })}</div><div class="pl-legend">${plannerLegend(list)}</div>`
          + `<div class="dd-ses">${list.map(b => sessionRowHtml(b)).join('')}</div>`
          + '<p class="dd-ses-hint">기록을 누르면 시간·과목을 고치거나 지울 수 있어요</p>'
        : '') + doneBox + (list.length || doneBox ? quoteHtml(key) : '');
      ddSes.hidden = !list.length && !doneBox;
    }
    $('ddEvents').innerHTML = (rec.events || []).map(e =>
      `<span class="ev">${escapeHTML(e.text)}<button data-del-ev="${e.id}">×</button></span>`).join('') ||
      '<span class="ev" style="opacity:.55;border-style:dashed">일정 없음</span>';
    /* 한 줄 메모는 '보여 주는 날짜'(data-key)에 묶는다 (v1.4.5).
       날짜가 바뀌면 커서가 있어도 그 날짜의 메모로 갈아 끼운다 — 예전엔 입력 중이면 그대로 두어
       어제 글이 새 날짜에 복사됐다. 같은 날짜면 입력 중인 글을 건드리지 않는다. */
    const memo = $('ddMemo');
    if (memo.dataset.key !== key) {
      memo.dataset.key = key;
      memo.value = rec.memo || '';
    } else if (document.activeElement !== memo) {
      memo.value = rec.memo || '';
    }
  }

  /* ─────────────── 메모 ─────────────── */
  function renderMemos() {
    if (!S.memos.length) {
      $('memoList').innerHTML = '<li class="empty">첫 메모를 남겨보세요 🌱</li>';
      return;
    }
    $('memoList').innerHTML = S.memos.map(m => `
      <li data-memo="${m.id}">
        <span class="txt" contenteditable="true" spellcheck="false">${escapeHTML(m.text)}</span>
        <span class="time">${stamp(m.ts)}</span>
        <button class="del" data-del-memo="${m.id}">×</button>
      </li>`).join('');
  }

  function stamp(ts) {
    const d = new Date(ts);
    return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }


  /* ─────────────── 목표 ─────────────── */
  function renderGoals() {
    const gtEarned = grandTotal().earned;
    $('goalTotal').textContent = won(gtEarned);
    if (!S.goals.length) {
      $('goalList').innerHTML = '<li class="goal" style="text-align:center;color:var(--mute);font-size:9.5px">사고 싶은 것과 목표 금액을 적으면<br>공부한 만큼 채워져요</li>';
      return;
    }
    $('goalList').innerHTML = S.goals.map(g => {
      const pct = clamp((gtEarned / Math.max(1, g.amount)) * 100, 0, 100);
      const rest = Math.max(0, g.amount - gtEarned);
      const hoursToGo = rest / S.settings.wage;
      return `<li class="goal">
        <div class="g-top"><span class="g-title">${escapeHTML(g.title)}</span><span class="g-pct">${Math.floor(pct)}%</span></div>
        <div class="g-bar"><i style="width:${pct}%"></i></div>
        <div class="g-foot"><span>${won(Math.min(gtEarned, g.amount))} / ${won(g.amount)}</span>
        <span>${rest > 0 ? '약 ' + Math.ceil(hoursToGo) + '시간 남음' : '달성 🎉'}</span></div>
        <button class="g-del" data-del-goal="${g.id}">×</button>
      </li>`;
    }).join('');
  }

  /* ─────────────── 설정 ─────────────── */
  /* 설정 접기 상자 (v1.4.10) — '기록 · 부가 기능' / '동기화 · 백업' 묶음.
     처음 열면 접힌 채로 두어 기본 설정만 보이게 하고, 열어 둔 상태는
     이 화면을 쓰는 동안만 기억한다(앱을 다시 켜면 다시 접힘). */
  const setFoldOpen = { time: false, record: false, sync: false, pomo: false };

  function applyFoldState() {
    document.querySelectorAll('#sheet-settings .set-fold').forEach((sec) => {
      const open = !!setFoldOpen[sec.dataset.foldSec];
      sec.classList.toggle('open', open);
      const btn = sec.querySelector('.set-fold-head');
      if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      const body = sec.querySelector('.set-fold-body');
      if (body) body.hidden = !open;
    });
  }

  /* 접힌 상자 한 줄 요약 — 지금 고른 값이 살짝 보이게 */
  function renderFoldSums() {
    const rec = $('foldRecordSum');
    if (rec) {
      const m = tlMode();
      const tl = m === 'camera' ? '플래너+카메라' : m === 'timeline' ? '플래너 켬' : '플래너 끔';
      const text = tl + ' · 주간/월간/연간 플래너 PDF';
      if (rec.textContent !== text) rec.textContent = text;
    }
    const tm = $('foldTimeSum');
    if (tm) {
      const hs = Number(S.settings.dayStart);
      const hh = Number.isFinite(hs) && hs >= 0 && hs <= 12 ? hs : 7;
      const name = ddayOf().date ? (String(ddayOf().name || 'D-day').trim() || 'D-day') : 'D-day 없음';
      const text = `${hh === 0 ? '자정' : (hh < 12 ? '오전 ' + hh + '시' : (hh === 12 ? '낮 12시' : '오후 ' + (hh - 12) + '시'))} 초기화 · ${won(S.settings.wage)} · ${name}`;
      if (tm.textContent !== text) tm.textContent = text;
    }
    const pm = $('foldPomoSum');
    if (pm) {
      const text = `${pomoOn() ? '포모도로' : '스톱워치'} · 집중 ${pomoFocusMin()}분 · 휴식 ${pomoBreakMin()}분`;
      if (pm.textContent !== text) pm.textContent = text;
    }
    const sy = $('foldSyncSum');
    if (sy) {
      const st = !syncOn() ? '미연결'
        : syncState === 'error' ? '연결 안 됨'
        : syncState === 'syncing' ? '동기화 중…'
        : '연결됨';
      const text = st + ' · JSON 백업 · v' + APP_VERSION;
      if (sy.textContent !== text) sy.textContent = text;
    }
  }

  function renderSettings() {
    refreshMiniTopSeg();
    refreshAutoStartSeg();
    renderNotiSeg();
    renderTlSeg();
    /* v1.6.0 — 포모도로 (타이머 선택 · 집중/휴식 분 · 소리 · 자동 시작) */
    renderPomoControls();
    if ($('setPomoFocus') && document.activeElement !== $('setPomoFocus')) $('setPomoFocus').value = pomoFocusMin();
    if ($('setPomoBreak') && document.activeElement !== $('setPomoBreak')) $('setPomoBreak').value = pomoBreakMin();
    if ($('pomoSoundSeg')) [...$('pomoSoundSeg').children].forEach(b => b.classList.toggle('on', (b.dataset.pomoSound === 'on') === (S.settings.pomoSound !== false)));
    if ($('pomoAutoSeg')) [...$('pomoAutoSeg').children].forEach(b => b.classList.toggle('on', (b.dataset.pomoAuto === 'on') === (S.settings.pomoAuto !== false)));
    const free = !(S.settings.goalHours > 0);
    $('setGoal').value = free ? 3 : S.settings.goalHours;
    $('goalRow').style.display = free ? 'none' : 'flex';
    $('goalModeHint').textContent = free
      ? '목표 없이 자유롭게 — 1시간마다 트랙 한 바퀴를 채워요.'
      : `하루 ${fmtHours(S.settings.goalHours)}이 목표예요. 다 채우면 ${won(S.settings.goalHours * S.settings.wage)}.`;
    [...$('goalSeg').children].forEach(b => b.classList.toggle('on', b.dataset.goalMode === (free ? 'free' : 'goal')));

    const sel = $('setDayStart');
    if (!sel.options.length) {
      for (let hr = 0; hr <= 10; hr++) {
        const o = document.createElement('option');
        o.value = String(hr);
        o.textContent = hr === 0 ? '자정 (00:00)' : `오전 ${hr}시 (${pad(hr)}:00)`;
        sel.appendChild(o);
      }
    }
    sel.value = String(dayStartHour());
    $('setWage').value = S.settings.wage;
    $('setDdayName').value = ddayOf().name || '';
    $('setDdayDate').value = ddayOf().date || '';
    if ($('setDdayModeNote')) {
      const mm = MODES[S.settings.mode] || MODES.general;
      $('setDdayModeNote').textContent = `${mm.icon} ${mm.name} 모드의 D-day예요 · 모드마다 따로 저장되고, 비우면 안 보여요`;
    }
    $('wageHint').textContent = (S.settings.wage === WAGE_DEFAULT ? '2027년 최저시급은 10,700원이에요. ' : '')
      + `1시간 공부하면 ${won(S.settings.wage)}이 쌓여요.`;
    $('savePath').textContent = window.studymate
      ? `PC 앱 저장소(userData)에 자동 저장돼요 · v${APP_VERSION}`
      : `이 브라우저에 자동 저장돼요 · v${APP_VERSION}`;
    renderSync();
    applyFoldState();
    renderFoldSums();
  }

  /* ─────────────── 시트 ─────────────── */
  /* v1.5.2 — 시트는 상단 메뉴 높이만큼 내려서 연다. '홈' 버튼이 항상 위에 남는다. */
  function syncSheetTop() {
    const bar = document.querySelector('.topbar');
    const h = bar ? Math.round(bar.getBoundingClientRect().height) : 0;
    document.documentElement.style.setProperty('--sheet-top', (h > 0 ? h : 36) + 'px');
  }
  window.addEventListener('resize', syncSheetTop);
  window.addEventListener('orientationchange', () => setTimeout(syncSheetTop, 120));
  function openSheet(name) {
    syncSheetTop();
    ['deco', 'settings', 'guide', 'term', 'bug', 'mode', 'room'].forEach(n => $('sheet-' + n).classList.toggle('open', n === name));
    [...$('menu').querySelectorAll('[data-nav]')].forEach(b => b.classList.toggle('on', b.dataset.nav === name));
    /* v1.4.28 — 시트가 열려 있는 동안 홈 상단 바·히어로의 창 이동 영역을 끈다 (styles.css html.sheet-open) */
    document.documentElement.classList.add('sheet-open');
    kickRegions();
    if (name === 'deco') renderDeco();
    if (name === 'mode') renderModeList();
    if (name === 'settings') renderSettings();
    if (name === 'term') renderTerm();
    if (name === 'bug') renderBugInfo();
    if (name === 'room' && typeof renderRoomSetup === 'function') renderRoomSetup();
  }
  /* v1.5.3 — 시트가 열리고 닫힐 때 창 이동 영역을 바로 + 애니메이션 뒤에 한 번 더 새로 받는다
     (transitionend 를 못 받는 경우에도 ‹ 가 '창 끌기'로 먹히지 않게) */
  function kickRegions() {
    if (!window.studymate) return;
    [0, 350, 700].forEach(ms => setTimeout(() => {
      const d = document.createElement('div');
      d.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none;-webkit-app-region:drag';
      document.body.appendChild(d);
      setTimeout(() => d.remove(), 60);
    }, ms));
  }
  function closeSheets() {
    ['deco', 'settings', 'guide', 'term', 'bug', 'mode', 'room'].forEach(n => $('sheet-' + n).classList.remove('open'));
    [...$('menu').querySelectorAll('[data-nav]')].forEach(b => b.classList.toggle('on', b.dataset.nav === 'home'));
    document.documentElement.classList.remove('sheet-open');
    kickRegions();
  }
  /* 지금 열려 있는 시트가 있는가 (Escape·머리줄 클릭 처리에 쓴다) */
  function sheetsOpen() {
    return ['deco', 'settings', 'guide', 'term', 'bug', 'mode', 'room'].some(n => {
      const el = $('sheet-' + n);
      return !!(el && el.classList.contains('open'));
    });
  }

  /* ─────────────── 유틸 ─────────────── */
  function escapeHTML(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  const escapeAttr = escapeHTML;

  let toastTimer;
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 1900);
  }

  function download(name, text) {
    const blob = new Blob([text], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  /* ─────────────── 이벤트 ─────────────── */
  function bind() {
    $('playBtn').addEventListener('click', () => setRunning(!S.timer.running));
    $('quoteNext').addEventListener('click', nextQuote);

    /* v1.6.2 — 홈 칸 접기/펼치기 (제목 줄·화살표 누르기) · 알림 칸 */
    if ($('homeView')) $('homeView').addEventListener('click', (e) => {
      const b = e.target.closest('[data-fold-sec]');
      if (!b) return;
      e.preventDefault();
      const key = b.dataset.foldSec;
      setFold(key);
      /* 탭 칸을 다시 펼치면 지금 탭 내용을 바로 그린다 */
      if (key === 'panel' && !foldState.panel) {
        setTimeout(() => { try { switchTab(activeTab); } catch (err) {} }, 0);
      }
    });
    bindAlerts();
    $('saveBtn').addEventListener('click', () => {
      setRunning(false);
      save(true);
      /* '오늘 저장'은 2초 디바운스를 기다리지 않고 바로 클라우드로 올린다 (v1.4.2)
         — 예전엔 저장을 누르고 바로 앱을 닫으면 폰 기록이 안 올라갔다.
         방금 setRunning 이 이미 올리는 중이면(syncBusy) 그 push 에 맡긴다 — 두 번 올리지 않음. */
      if (syncOn() && !syncBusy) {
        clearTimeout(syncPushTimer); syncPushTimer = 0;
        syncPush({ force: true });
      }
      toast('오늘 기록을 저장했어요 · ' + won(today().earned));
    });

    // 과목 · 학기
    $('termBtn').addEventListener('click', () => openSheet('term'));
    $('subjNow').addEventListener('click', () => switchTab('subject'));
    $('termToSubjects').addEventListener('click', () => { closeSheets(); switchTab('subject'); });
    $('subjForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const input = $('subjInput');
      /* 한글 IME 조합 중 엔터(조합 확정)로 폼이 제출되면 글자 일부만 담긴다 — 건너뛴다 */
      if (input.dataset.ime === '1' || composing) { input.focus(); return; }
      if (addSubject(input.value)) input.value = '';
      input.focus({ preventScroll: true });
    });
    /* 클릭·키보드로 들어올 때 커서를 확실히 잡아 준다 (drag 영역에 먹혀 포커스가 안 잡히는 경우 대비) */
    const holdFocus = (el) => {
      if (!el) return;
      ['mouseup', 'click', 'focusin'].forEach(ev => el.addEventListener(ev, () => {
        if (document.activeElement !== el) el.focus({ preventScroll: true });
      }));
    };
    holdFocus($('subjInput'));
    $('subjInput').addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      if (e.isComposing || e.keyCode === 229 || composing) return;  // 조합 중: 확정만
      e.preventDefault();
      const input = $('subjInput');
      if (addSubject(input.value)) input.value = '';
      input.focus({ preventScroll: true });
    });

    /* 과목 카드: 과목 선택 · 삭제 · 접기 · 하위 할 일 체크·삭제·추가 */
    const cardList = $('scardList');
    cardList.addEventListener('click', (e) => {
      const fold = e.target.closest('[data-fold]');
      if (fold) {
        const sid = fold.dataset.fold;
        if (collapsedCards.has(sid)) collapsedCards.delete(sid); else collapsedCards.add(sid);
        renderSubjectTab(true);
        return;
      }
      const colorBtn = e.target.closest('[data-color-subject]');
      if (colorBtn) {
        const id = colorBtn.dataset.colorSubject;
        colorPickSubject = colorPickSubject === id ? null : id;
        renderSubjectTab(true);
        return;
      }
      const setColor = e.target.closest('[data-set-color]');
      if (setColor) {
        const [id, c] = setColor.dataset.setColor.split('|');
        const sj = subjectById(id);
        if (sj && /^#[0-9a-f]{6}$/i.test(c)) {
          sj.color = c; sj.colorAt = Date.now();
          colorPickSubject = null;
          save(true);
          renderSubjectTab(true); renderCalendar();
          pushSubjectsNow();
          toast(`'${sj.name}' 색을 바꿨어요 · 플래너·리포트에도 이 색으로`);
        }
        return;
      }
      const editSubj = e.target.closest('[data-edit-subject]');
      if (editSubj) { startRenameSubject(editSubj.dataset.editSubject); return; }
      if (e.target.closest('[data-cancel-rename]')) { cancelRenameSubject(); return; }
      const delSubj = e.target.closest('[data-del-subject]');
      if (delSubj) { deleteSubject(delSubj.dataset.delSubject); return; }
      const pick = e.target.closest('[data-pick-subject]');
      if (pick) { selectSubject(pick.dataset.pickSubject); return; }
      const tog = e.target.closest('[data-toggle-stodo]');
      if (tog) {
        const [sid, tid] = tog.dataset.toggleStodo.split('|');
        toggleTodo(sid, tid);
        return;
      }
      const del = e.target.closest('[data-del-stodo]');
      if (del) {
        const [sid, tid] = del.dataset.delStodo.split('|');
        deleteTodo(sid, tid);
      }
    });
    /* 할 일 추가 폼은 카드마다 새로 그려지므로 목록에 위임해서 받는다 */
    /* 과목 이름 바꾸기 — 저장(엔터)·취소(Esc) */
    cardList.addEventListener('submit', (e) => {
      const form = e.target.closest('[data-rename-subject]');
      if (!form) return;
      e.preventDefault();
      const input = form.querySelector('input');
      if (composing || (input && input.dataset.ime === '1')) { if (input) input.focus(); return; }
      if (!renameSubject(form.dataset.renameSubject, input ? input.value : '') && input) input.focus({ preventScroll: true });
    });
    cardList.addEventListener('keydown', (e) => {
      const input = e.target.closest && e.target.closest('[data-rename-subject] input');
      if (!input || e.key !== 'Escape' || e.isComposing) return;
      e.preventDefault();
      e.stopPropagation();
      cancelRenameSubject();
    });
    /* 할 일 등록 — ＋ 버튼(터치·클릭)과 Enter 가 같은 길을 쓴다 (v1.7.3)
       갤탭·안드로이드 한글 IME 는 조합 중 Enter 를 keydown(229) → compositionend → keyup 순으로 보내고,
       가끔 compositionend 없이 입력칸을 벗어나 composing 이 켜진 채 남는다. 버튼을 직접 누른 것은
       조합 상태와 상관없이 지금 입력값 그대로 등록하고, 터치 기기의 Enter 는 조합이 끝난 keyup 에서 등록한다. */
    function submitTodoForm(form) {
      if (!form) return false;
      const sid = form.dataset.addStodo;
      const input = form.querySelector('input');
      const typed = input ? input.value : '';
      if (!String(typed || '').trim()) { if (input) input.focus({ preventScroll: true }); return false; }
      /* 추가된 글자가 다시 그린 입력칸에 남아 있지 않도록 먼저 비운다 (안 들어가면 되돌림) */
      if (input) input.value = '';
      composing = false;
      if (input && input.dataset) input.dataset.ime = '0';
      if (!addTodo(sid, typed) && input) input.value = typed;
      const again = cardList.querySelector(`[data-add-stodo="${sid}"] input`);
      if (again) again.focus({ preventScroll: true });
      else if (input) input.focus({ preventScroll: true });
      return true;
    }
    cardList.addEventListener('submit', (e) => {
      const form = e.target.closest('[data-add-stodo]');
      if (!form) return;
      e.preventDefault();
      const input = form.querySelector('input');
      /* 한글 조합 중 엔터로 일부 글자만 담기는 것 방지 — 조합이 끝난 뒤 다시 누르면 등록된다 */
      if (composing || (input && input.dataset.ime === '1')) { if (input) input.focus(); return; }
      submitTodoForm(form);
    });
    /* ＋ 버튼은 터치·클릭으로 직접 누르면 조합 중이어도 바로 등록 (form submit 중복 방지) */
    cardList.addEventListener('click', (e) => {
      const btn = e.target.closest && e.target.closest('[data-add-stodo] button');
      if (btn) {
        e.preventDefault();
        submitTodoForm(btn.closest('[data-add-stodo]'));
        return;
      }
      const input = e.target.closest && e.target.closest('[data-add-stodo] input');
      if (input && document.activeElement !== input) input.focus({ preventScroll: true });
    });
    /* 터치 기기(갤탭·폰)에서만 — 안드로이드 IME 의 조합 중 Enter(keydown 229) 뒤 keyup 에서 한 번 등록 */
    const touchIme = (() => {
      try { return !!(window.matchMedia && matchMedia('(pointer: coarse)').matches) || (navigator.maxTouchPoints || 0) > 0; }
      catch (e) { return false; }
    })();
    cardList.addEventListener('keydown', (e) => {
      const input = e.target.closest && e.target.closest('[data-add-stodo] input');
      if (!input || e.key !== 'Enter') return;
      if (e.isComposing || e.keyCode === 229 || composing) { if (input.dataset) input.dataset.enterCompose = '1'; return; }  // 조합 중에는 확정만
      if (input.dataset && input.dataset.enterCompose) delete input.dataset.enterCompose;
      e.preventDefault();
      submitTodoForm(input.closest('[data-add-stodo]'));
    });
    cardList.addEventListener('keyup', (e) => {
      const input = e.target.closest && e.target.closest('[data-add-stodo] input');
      if (!input || e.key !== 'Enter' || !touchIme || !input.dataset || input.dataset.enterCompose !== '1') return;
      const form = input.closest('[data-add-stodo]');
      if (!form) return;
      const sid = form.dataset.addStodo;
      /* compositionend 가 keyup 직후에 오는 키보드도 있어 한 박자 뒤에 확인한다 */
      setTimeout(() => {
        const f2 = cardList.querySelector(`[data-add-stodo="${sid}"]`);
        const i2 = f2 && f2.querySelector('input');
        if (!f2 || !i2) return;
        if (i2.dataset) delete i2.dataset.enterCompose;
        if (composing || (i2.dataset && i2.dataset.ime === '1') || !i2.value.trim()) return;
        submitTodoForm(f2);
      }, 0);
    });
    /* 한글 IME 조합 여부를 기억해 두고, 조합 중 엔터를 무시한다.
       입력칸을 벗어나면 조합은 끝난 것 — compositionend 가 오지 않는 갤탭·삼성 키보드에서도
       조합 상태가 남아 등록이 계속 막히지 않게 한다 (v1.7.3). */
    document.addEventListener('compositionstart', (e) => {
      composing = true;
      if (e.target && e.target.dataset) e.target.dataset.ime = '1';
    }, true);
    document.addEventListener('compositionend', (e) => {
      composing = false;
      if (e.target && e.target.dataset) e.target.dataset.ime = '0';
    }, true);
    document.addEventListener('focusout', (e) => {
      const t = e.target;
      if (!t || !t.dataset) return;
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') {
        composing = false;
        t.dataset.ime = '0';
      }
    }, true);
    /* 입력칸에서 커서가 빠지면, 미뤄 둔 카드 갱신을 한 번 적용한다 */
    const refreshSubjectsIfIdle = () => { if (!subjectInputBusy($('scardList'))) renderSubjectTab(); };
    $('subjInput').addEventListener('blur', () => setTimeout(refreshSubjectsIfIdle, 0));
    cardList.addEventListener('focusout', () => setTimeout(refreshSubjectsIfIdle, 0));
    $('termList').addEventListener('click', (e) => {
      const del = e.target.closest('[data-del-term]');
      if (del) { deleteTerm(del.dataset.delTerm); return; }
      const pick = e.target.closest('[data-pick-term]');
      if (pick) switchTerm(pick.dataset.pickTerm);
    });
    $('termRenameBtn').addEventListener('click', () => renameTerm($('termRename').value));
    $('termRename').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); renameTerm(e.target.value); }
    });
    $('termAddBtn').addEventListener('click', () => addTerm($('newTermYear').value, $('newTermHalf').value));

    // 테마 (v1.5.1 — 위쪽 '다크' 버튼은 없어지고 설정·단축키 D 로 바꾼다)
    function toggleTheme() {
      const tid = activeThemeId();
      S.settings.theme = S.settings.theme === 'dark' ? 'light' : 'dark';
      applyTheme();
      if (tid) applyThemePreset(tid, { quiet: true });   // 고른 테마는 다크/라이트에 맞춰 다시 (v1.5.2)
      save(true); renderDeco();
    }
    if ($('themeBtn')) $('themeBtn').addEventListener('click', toggleTheme);
    $('themeSeg').addEventListener('click', (e) => {
      const b = e.target.closest('[data-theme-set]');
      if (!b) return;
      const tid = activeThemeId();
      S.settings.theme = b.dataset.themeSet;
      applyTheme();
      if (tid) applyThemePreset(tid, { quiet: true });   // 고른 테마는 다크/라이트에 맞춰 다시 (v1.5.2)
      save(true); renderDeco();
    });

    // 공부 모드 (v1.5.0)
    const openMode = (e) => { if (e) e.preventDefault(); openModeSheet(); };
    if ($('modeBtn')) $('modeBtn').addEventListener('click', openMode);
    if ($('modeChip')) $('modeChip').addEventListener('click', openMode);
    if ($('modeOpenBtn')) $('modeOpenBtn').addEventListener('click', openMode);
    if ($('modeLater')) $('modeLater').addEventListener('click', () => {
      S.settings.modeChosen = true; save(true); closeSheets();
      toast('모드는 위쪽 [모드]나 설정에서 언제든 바꿀 수 있어요');
    });
    if ($('modeList')) $('modeList').addEventListener('click', (e) => {
      const b = e.target.closest('[data-mode]');
      if (b) setMode(b.dataset.mode);
    });
    bindModePanels();
    if (typeof bindRoom === 'function') bindRoom();

    // 내 글꼴 (v1.5.0)
    if ($('fontPresetSelect')) $('fontPresetSelect').addEventListener('change', (e) => {
      const id = fontPreset(e.target.value).id;
      if (fontPreset(S.settings.fontPreset).id === id) return;
      S.settings.fontPreset = id;
      applyFontPreset();
      save(true);
      renderDeco();
      toast(id === 'default' ? '기본 글꼴로 돌아갔어요'
        : (document.documentElement.classList.contains('has-custom-font')
          ? `${fontPreset(id).name}로 바꿨어요 · 올린 내 파일 글꼴이 우선이에요`
          : `${fontPreset(id).name}로 바꿨어요`));
    });
    if ($('fontPick')) $('fontPick').addEventListener('click', () => { const f = $('fontFile'); if (f) f.click(); });
    if ($('fontFile')) $('fontFile').addEventListener('change', async (e) => {
      const f = e.target.files && e.target.files[0];
      e.target.value = '';
      if (f) await applyFontFile(f);
    });
    if ($('fontClear')) $('fontClear').addEventListener('click', removeFont);

    // 접기
    $('foldBtn').addEventListener('click', toggleCollapse);
    $('miniOpen').addEventListener('click', toggleCollapse);

    // 고정
    const pin = async () => {
      if (window.studymate && window.studymate.togglePin) {
        const v = await window.studymate.togglePin();
        S.settings.pin = !!v;
        $('pinBtn').classList.toggle('pinned', !!v);
        $('pinBtn').textContent = v ? '고정됨' : '고정';
        $('pinBtnHome').classList.toggle('on', !!v);
        save(true);
        toast(v ? '항상 위에 고정했어요' : '고정을 풀었어요');
      } else {
        toast('PC 앱에서 ‘항상 위’를 쓸 수 있어요');
      }
    };
    $('pinBtn').addEventListener('click', pin);
    $('pinBtnHome').addEventListener('click', pin);

    // 닫기 — ×는 트레이로 숨기지 않고 앱을 완전히 끈다 (v1.4.2)
    $('closeBtn').addEventListener('click', () => {
      save(true);
      const api = window.studymate || {};
      if (api.quit) api.quit();
      else if (api.hideToTray) api.hideToTray();   // v1.4.1 exe 화면일 때
      else toast('PC 앱에서는 ×로 앱을 끝낼 수 있어요');
    });

    // 상단 메뉴
    $('menu').addEventListener('click', (e) => {
      const b = e.target.closest('[data-nav]');
      if (!b) return;
      if (b.dataset.nav === 'home') closeSheets();
      else openSheet(b.dataset.nav);
    });
    // 시트 닫기 — ‹·제목·✕ 어디를 눌러도 닫힌다.
    //   (예전에는 ‹ 만 12×22px 이고 나머지 머리줄이 드래그 영역이라,
    //    Electron 창에서 조금만 벗어나 누르면 창만 끌려서 시트가 안 닫혔다 — v1.4.1)
    document.addEventListener('click', (e) => {
      const c = e.target.closest('[data-close]');
      if (!c) return;
      e.preventDefault();
      closeSheets();
    });
    // 오류 제보 (v1.4.3) — 설정·사용법 맨 아래 버튼
    document.addEventListener('click', (e) => {
      if (e.target.closest('[data-open-bug]')) { e.preventDefault(); openSheet('bug'); }
    });
    bindBugSheet();
    bindMiniTop();
    bindAutoStart();
    bindNoti();
    bindAndroid();
    bindTimelapse();
    bindPomo();
    // 머리줄의 빈 곳(왼쪽 여백·제목 옆)을 눌러도 닫힌다 — 창 이동용 .spacer 만 그대로 둔다
    ['deco', 'settings', 'guide', 'term', 'bug', 'mode', 'room'].forEach(n => {
      const head = document.querySelector('#sheet-' + n + ' .sheet-head');
      if (!head) return;
      head.addEventListener('click', (e) => {
        if (e.target.closest('.spacer') || e.target.closest('[data-close]')) return;
        closeSheets();
      });
    });

    // 탭
    $('tabs').addEventListener('click', (e) => {
      const b = e.target.closest('[data-tab]');
      if (!b) return;
      /* v1.6.2 — 탭 칸이 접혀 있으면 탭을 누를 때 펼친다 */
      if (foldState.panel) setFold('panel', false);
      switchTab(b.dataset.tab);
    });

    // 캘린더
    $('calPrev').addEventListener('click', () => {
      viewM--; if (viewM < 0) { viewM = 11; viewY--; }
      renderCalendar();
    });
    $('calNext').addEventListener('click', () => {
      viewM++; if (viewM > 11) { viewM = 0; viewY++; }
      renderCalendar();
    });
    $('calGrid').addEventListener('click', (e) => {
      const c = e.target.closest('[data-date]');
      if (!c) return;
      selectedKey = c.dataset.date;
      const [y, m] = selectedKey.split('-').map(Number);
      viewY = y; viewM = m - 1;
      renderCalendar();
    });
    /* v1.6.4 — 캘린더 월 | 년 보기 전환 · 연간 그래프 */
    if ($('calViewSeg')) $('calViewSeg').addEventListener('click', (e) => {
      const b = e.target.closest('[data-cal-view]');
      if (!b) return;
      setCalView(b.dataset.calView);
    });
    if ($('yrPrev')) $('yrPrev').addEventListener('click', () => {
      yearViewY -= 1;
      yearSelMonth = yearDefaultMonth(yearViewY);
      renderYearView();
    });
    if ($('yrNext')) $('yrNext').addEventListener('click', () => {
      yearViewY += 1;
      yearSelMonth = yearDefaultMonth(yearViewY);
      renderYearView();
    });
    if ($('yrChart')) $('yrChart').addEventListener('click', (e) => {
      const col = e.target.closest('[data-yr-month]');
      if (!col) return;
      yearSelMonth = Number(col.dataset.yrMonth) || yearSelMonth;
      renderYearView();
    });
    if ($('yrMetricSeg')) $('yrMetricSeg').addEventListener('click', (e) => {
      const b = e.target.closest('[data-yr-metric]');
      if (!b) return;
      const next = b.dataset.yrMetric === 'money' ? 'money' : 'time';
      if (yearMetric === next) return;
      yearMetric = next;
      renderYearView();
    });
    if ($('yrDayList')) $('yrDayList').addEventListener('click', (e) => {
      const b = e.target.closest('[data-yr-day]');
      if (!b) return;
      openDayFromYear(b.dataset.yrDay);
    });
    if ($('yrPdfBtn')) $('yrPdfBtn').addEventListener('click', () => {
      if (!yearViewY) { const c = curStudyYM(); yearViewY = c.y; }
      exportReport('year', yearViewY);
    });
    $('ddAddForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const v = $('ddEventInput').value.trim();
      if (!v) return;
      dayOf(selectedKey).events.push({ id: uid(), text: v });
      $('ddEventInput').value = '';
      save(true); renderCalendar();
    });
    $('ddEvents').addEventListener('click', (e) => {
      const b = e.target.closest('[data-del-ev]');
      if (!b) return;
      const d = dayOf(selectedKey);
      d.events = d.events.filter(x => x.id !== b.dataset.delEv);
      save(true); renderCalendar();
    });
    /* 달력 아래 플래너의 기록 — 누르면 시간·과목 고치기, 삭제 (v1.5.4) */
    const ddSesBox = $('ddSessions');
    if (ddSesBox) {
      ddSesBox.addEventListener('click', (e) => {
        const open = e.target.closest('[data-ses-open]');
        if (open) {
          const rid = open.dataset.sesOpen;
          openSession = openSession === rid ? '' : rid;
          renderDayDetail();
          return;
        }
        if (e.target.closest('[data-ses-close]')) { openSession = ''; renderDayDetail(); return; }
        const del = e.target.closest('[data-ses-del]');
        if (del) { askDeleteSession(del.dataset.sesDel); return; }
        const saveBtn = e.target.closest('[data-ses-save]');
        if (saveBtn) { applySessionForm(saveBtn.dataset.sesSave); return; }
      });
      const dur = (e) => { if (e.target.closest('[data-ses-edit]')) updateSessionDur(e.target); };
      ddSesBox.addEventListener('input', dur);
      ddSesBox.addEventListener('change', dur);
      /* 고치기 상자에서 Enter 를 누르면 바로 저장 */
      ddSesBox.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        const box = e.target.closest('[data-ses-edit]');
        if (!box) return;
        e.preventDefault();
        applySessionForm(box.dataset.sesEdit);
      });
    }
    $('ddMemo').addEventListener('input', (e) => {
      /* 지금 칸이 보여 주는 날짜에 저장한다 (그 사이 공부일이 바뀌어도 어제 글이 오늘로 새지 않게) */
      dayOf(e.target.dataset.key || selectedKey).memo = e.target.value;
      save();
      /* save() 는 0.4초에 한 번만 저장하므로, 손을 멈추면 마지막 글자까지 한 번 더 확실히 저장 */
      clearTimeout(memoSaveTimer);
      memoSaveTimer = setTimeout(() => save(true), 600);
    });

    // 메모
    $('memoForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const v = $('memoInput').value.trim();
      if (!v) return;
      S.memos.unshift({ id: uid(), text: v, ts: Date.now() });
      $('memoInput').value = '';
      save(true); renderMemos();
    });
    $('memoList').addEventListener('click', (e) => {
      const b = e.target.closest('[data-del-memo]');
      if (!b) return;
      S.memos = S.memos.filter(m => m.id !== b.dataset.delMemo);
      save(true); renderMemos();
    });
    $('memoList').addEventListener('blur', (e) => {
      const li = e.target.closest('[data-memo]');
      if (!li || !e.target.classList.contains('txt')) return;
      const m = S.memos.find(x => x.id === li.dataset.memo);
      if (!m) return;
      const v = e.target.textContent.trim();
      if (!v) { S.memos = S.memos.filter(x => x.id !== m.id); renderMemos(); }
      else m.text = v;
      save(true);
    }, true);

    // 목표
    $('goalForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const title = $('goalTitle').value.trim();
      const amount = Number($('goalAmount').value);
      if (!title || !amount || amount < 100) { toast('이름과 목표 금액을 적어주세요'); return; }
      S.goals.push({ id: uid(), title, amount, created: Date.now() });
      $('goalTitle').value = ''; $('goalAmount').value = '';
      save(true); renderGoals(); renderHero();
    });
    $('goalList').addEventListener('click', (e) => {
      const b = e.target.closest('[data-del-goal]');
      if (!b) return;
      S.goals = S.goals.filter(g => g.id !== b.dataset.delGoal);
      save(true); renderGoals(); renderHero();
    });

    // 꾸미기
    $('charList').addEventListener('click', (e) => {
      const del = e.target.closest('[data-char-del]');
      if (del) {
        e.preventDefault(); e.stopPropagation();
        if (del.dataset.charDel === '2') removeCustomChar2(); else removeCustomChar();
        return;
      }
      const up2 = e.target.closest('[data-char-upload2]');
      if (up2) { e.preventDefault(); const f = $('charFile2'); if (f) f.click(); return; }
      const up = e.target.closest('[data-char-upload]');
      if (up) { e.preventDefault(); const f = $('charFile'); if (f) f.click(); return; }
      const b = e.target.closest('[data-char]');
      if (!b) return;
      if (b.dataset.char === 'custom' && !S.settings.customChar) { const f = $('charFile'); if (f) f.click(); return; }
      S.settings.character = b.dataset.char;
      /* 낙서 친구를 고르면 '이 모드'의 캐릭터로 저장한다 — 모드마다 따로 (v1.5.7).
         내가 올린 사진(custom)은 모드와 상관없이 모든 모드에 공통으로 쓴다. */
      if (S.settings.character !== 'custom' && S.settings.character !== 'custom2') {
        if (!S.settings.modeChars) S.settings.modeChars = {};
        S.settings.modeChars[S.settings.mode] = S.settings.character;
      }
      applyCharacter(); save(true); renderDeco();
      if (typeof renderRoom === 'function') renderRoom(true);
    });
    if ($('charFile')) $('charFile').addEventListener('change', async (e) => {
      const f = e.target.files && e.target.files[0];
      e.target.value = '';          // 같은 사진을 다시 골라도 동작하게
      if (f) await applyCustomCharFile(f);
    });
    if ($('charFile2')) $('charFile2').addEventListener('change', async (e) => {
      const f = e.target.files && e.target.files[0];
      e.target.value = '';
      if (f) await applyCustomChar2File(f);
    });
    $('badgeList').addEventListener('click', (e) => {
      const b = e.target.closest('[data-badge]');
      if (!b) return;
      S.settings.badge = b.dataset.badge;
      save(true); renderDeco(); renderHero();
    });
    $('badgeCustom').addEventListener('input', (e) => {
      const v = e.target.value.trim();
      /* 'D-8' 같은 날짜를 직접 쓰면 매일 바뀌는 자동 D-day 로 */
      S.settings.badge = v ? (FIXED_DDAY_RE.test(v) ? BADGE_DDAY : v) : '오늘도 화이팅';
      save(); applyCharacter(); renderHero();
      [...$('badgeList').children].forEach(c => c.classList.toggle('on', c.dataset.badge === S.settings.badge));
    });
    /* 색 — 부위 고르기 · 타일 누르기 · 모드 기본 색 (v1.5.1) */
    if ($('palParts')) $('palParts').addEventListener('click', (e) => {
      const b = e.target.closest('[data-pal-part]');
      if (!b) return;
      palPart = b.dataset.palPart;
      renderPalette();
    });
    if ($('palGrid')) $('palGrid').addEventListener('click', (e) => {
      const t2 = e.target.closest('[data-pal-color]');
      if (!t2) return;
      setPaletteColor(t2.dataset.palColor);
    });
    if ($('palReset')) $('palReset').addEventListener('click', resetPalette);
    /* 테마 5종 · 다크 모드 스위치 (v1.5.2) — 설정의 라이트/다크와 같은 값 */
    if ($('themeList')) $('themeList').addEventListener('click', (e) => {
      const c = e.target.closest('[data-theme-id]');
      if (c) applyThemePreset(c.dataset.themeId);
    });
    if ($('decoDark')) $('decoDark').addEventListener('click', () => {
      /* 테마를 골라 둔 상태면 다크/라이트에 맞는 같은 테마 색으로 다시 칠한다
         (테마 id 는 지금 팔레트를 보므로 테마를 바꾸기 전에 읽는다) */
      const tid = activeThemeId();
      S.settings.theme = S.settings.theme === 'dark' ? 'light' : 'dark';
      applyTheme();
      if (tid) applyThemePreset(tid, { quiet: true });
      save(true);
      renderDeco();
    });

    // 설정 접기 상자 (v1.4.10) — 제목 줄을 누르면 펼치고 접는다
    const settingsSheet = $('sheet-settings');
    if (settingsSheet) settingsSheet.addEventListener('click', (e) => {
      const head = e.target.closest('.set-fold-head');
      if (!head) return;
      const name = head.dataset.fold;
      if (!(name in setFoldOpen)) return;
      setFoldOpen[name] = !setFoldOpen[name];
      applyFoldState();
      renderFoldSums();
    });

    // 설정 값
    const bindNum = (id, fn) => $(id).addEventListener('change', (e) => {
      fn(Number(e.target.value)); save(true); renderHero(); renderSettings(); renderCalendar();
    });
    bindNum('setGoal', v => { S.settings.goalHours = clamp(v || 3, 0.5, 16); });
    $('goalSeg').addEventListener('click', (e) => {
      const b = e.target.closest('[data-goal-mode]');
      if (!b) return;
      if (b.dataset.goalMode === 'free') S.settings.goalHours = 0;
      else S.settings.goalHours = clamp(Number($('setGoal').value) || 3, 0.5, 16);
      save(true); renderHero(); renderSettings(); renderCalendar();
      toast(S.settings.goalHours > 0 ? '목표 시간을 켰어요' : '자유 스톱워치로 바꿨어요');
    });
    bindNum('setWage', v => { S.settings.wage = clamp(Math.round(v || WAGE_DEFAULT), 1000, 1000000); S.settings.wageRev = WAGE_REV; });
    $('setDayStart').addEventListener('change', (e) => {
      S.settings.dayStart = Number(e.target.value);
      currentStudyKey = studyKey();
      currentCalKey = null;   // 바뀐 경계 기준으로 달력·선택 날짜를 다시 맞춘다
      syncCalendarDate();
      save(true);
      renderHero(); renderCalendar(); renderSettings();
      toast(`하루 초기화 시각을 ${pad(S.settings.dayStart)}:00로 바꿨어요`);
    });
    $('setDdayName').addEventListener('input', (e) => {
      setDday('name', e.target.value.trim()); save(); renderHero();
    });
    $('setDdayDate').addEventListener('change', (e) => {
      setDday('date', e.target.value); save(true); renderHero(); renderSettings();
    });

    // 백업 · 복원
    $('backupBtn').addEventListener('click', () => {
      const d = new Date();
      download(`studymate-${keyOf(d)}.json`, JSON.stringify(S, null, 2));
      toast('백업 파일을 저장했어요');
    });
    $('restoreBtn').addEventListener('click', () => $('restoreFile').click());
    $('restoreFile').addEventListener('change', async (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      try {
        const text = await f.text();
        const incoming = JSON.parse(text);
        if (!incoming.settings || (!incoming.terms && !incoming.days)) throw new Error('bad');
        if (!confirm('백업 파일로 지금 기록을 덮어쓸까요?')) return;
        S = merge(incoming);
        scardSig = '';
        collapsedCards.clear();
        applyTheme(); applyCharacter(); save(true);
        renderHero(); renderCalendar(); renderMemos(); renderSubjectTab(true); renderGoals();
        toast('기록을 복원했어요');
      } catch (err) {
        toast('복원할 수 없는 파일이에요');
      }
      e.target.value = '';
    });
    $('clearTodayBtn').addEventListener('click', () => {
      if (!confirm('오늘 공부 기록을 지울까요? (되돌릴 수 없어요)')) return;
      const d = today();
      const t = term();
      t.total.seconds = Math.max(0, t.total.seconds - d.seconds);
      t.total.earned = Math.max(0, t.total.earned - (d.earned || 0));
      d.seconds = 0; d.earned = 0; d.firstStart = ''; d.subjects = {};
      setRunning(false); save(true); renderHero(); renderCalendar();
      toast('오늘 기록을 비웠어요');
    });
    $('resetAllBtn').addEventListener('click', () => {
      if (!confirm('모든 기록과 설정을 처음 상태로 되돌릴까요? (되돌릴 수 없어요)')) return;
      const theme = S.settings.theme;
      S = DEFAULT();
      S.settings.theme = theme;
      scardSig = '';
      collapsedCards.clear();
      applyTheme(); applyCharacter(); save(true);
      renderHero(); renderCalendar(); renderMemos(); renderSubjectTab(true); renderGoals(); renderSettings();
      toast('처음 상태로 돌아갔어요');
    });

    // 단축키
    document.addEventListener('keydown', (e) => {
      /* Escape — 열린 시트(학기·꾸미기·설정·사용법)를 닫는다. 입력칸에 커서가 있어도 닫힌다 */
      if (e.key === 'Escape' && !e.isComposing) {
        if ($('askTop') && !$('askTop').hidden) { e.preventDefault(); closeAskTop(); return; }
        if ($('askNoti') && !$('askNoti').hidden) { e.preventDefault(); $('askNoti').hidden = true; return; }
        if ($('alertBubble') && !$('alertBubble').hidden) { e.preventDefault(); closeAlertBubble(); return; }
        if (sheetsOpen()) { e.preventDefault(); closeSheets(); return; }
        if (pomoPanelOpen) { e.preventDefault(); closePomoPanel(); return; }
        return;
      }
      const tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || e.target.isContentEditable) return;
      if (e.code === 'Space') { e.preventDefault(); setRunning(!S.timer.running); }
      else if (e.key === 'd' || e.key === 'D') { toggleTheme(); }
      else if (e.key === 'f' || e.key === 'F') { toggleCollapse(); }
    });

    // 기기 간 동기화 · 앱 설치
    $('syncConnect').addEventListener('click', connectSync);
    $('syncCode').addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing || composing) return;
      e.preventDefault();
      connectSync();
    });
    $('syncNow').addEventListener('click', async () => {
      if (!syncOn()) { toast('먼저 동기화 코드를 정해 [연결]을 눌러 주세요'); return; }
      toast('지금 맞춰 보는 중…');
      const r = await syncPull({ force: true });
      if (r === 'none') {
        await syncPush({ force: true });
        toast('맞췄어요 · 여기가 가장 최신이에요');
      }
      renderSync();
    });
    $('syncRandom').addEventListener('click', randomSyncCode);
    if ($('syncRekey')) $('syncRekey').addEventListener('click', rekeySync);
    setSyncPlaceholder();
    $('syncOff').addEventListener('click', disconnectSync);
    $('installBtn2').addEventListener('click', doInstall);
    $('installGo').addEventListener('click', doInstall);
    $('installHide').addEventListener('click', () => {
      hideInstall();
      try { localStorage.setItem(INSTALL_HIDE_KEY, '1'); } catch (e) {}
    });

    // 저장 시점
    window.addEventListener('beforeunload', () => { save(true); syncPush({ force: true, keepalive: true }); });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        save(true);
        syncPush({ force: true, keepalive: true });
      } else {
        /* 다른 기기에서 바뀐 것이 있으면 떠 있는 동안 바로 맞춘다 */
        if (syncOn()) syncPull({ force: true });
        renderSync();
      }
    });
    window.addEventListener('online', () => {
      if (!syncOn()) return;
      toast('다시 연결됐어요 · 동기화하는 중');
      syncPull({ force: true }).then(r => { if (r === 'none') syncPush({ force: true }); });
    });
  }

  /* ─────────────── 포모도로 조작 (v1.6.0) ───────────────
     홈(시계 위)과 설정의 토글·시간을 한 곳에서 받는다 — 버튼이 다시 그려져도 위임이라 살아 있다. */
  function bindPomo() {
    document.addEventListener('click', (e) => {
      const tBtn = e.target.closest('[data-timer-type]');
      if (tBtn) { setTimerType(tBtn.dataset.timerType); return; }
      if (e.target.closest('#pomoChip')) { togglePomoPanel(); return; }
      if (e.target.closest('#pomoReset')) { pomoResetPhase(); return; }
      if (e.target.closest('#pomoSkip')) { pomoSkipPhase(); return; }
      const step = e.target.closest('[data-pomo-step]');
      if (step) {
        const [which, d] = String(step.dataset.pomoStep || '').split('|');
        const delta = Number(d) || 0;
        if (which === 'break') pomoSetTimes(pomoFocusMin(), pomoBreakMin() + delta);
        else pomoSetTimes(pomoFocusMin() + delta, pomoBreakMin());
        return;
      }
      const pre = e.target.closest('[data-pomo-preset]');
      if (pre) {
        const [f, b] = String(pre.dataset.pomoPreset || '').split('|').map(Number);
        pomoSetTimes(f, b);
        return;
      }
      const snd = e.target.closest('[data-pomo-sound]');
      if (snd) {
        S.settings.pomoSound = snd.dataset.pomoSound === 'on';
        S.settingsAt = Date.now();
        save(true); renderSettings();
        toast(S.settings.pomoSound ? '구간이 끝나면 소리로 알려 드릴게요' : '구간 종료 소리를 꿨어요');
        return;
      }
      const auto = e.target.closest('[data-pomo-auto]');
      if (auto) {
        S.settings.pomoAuto = auto.dataset.pomoAuto === 'on';
        S.settingsAt = Date.now();
        save(true); renderSettings();
        toast(S.settings.pomoAuto ? '다음 구간이 저절로 시작돼요' : '구간이 끝나면 멈춰서 기다려요');
        return;
      }
      /* 패널 밖을 눌러도 접힌다 (⚙·패널 안 클릭은 그대로) */
      if (pomoPanelOpen && !e.target.closest('#pomoPanel') && !e.target.closest('#pomoChip') && !e.target.closest('#pomoActs')) closePomoPanel();
    });
    /* 분 칸 — 직접 입력한 값을 엔터·포커스 이동 때 반영 */
    const commit = (id, isBreak) => {
      const el = $(id);
      if (!el) return;
      const go = () => {
        const v = el.value;
        if (isBreak) pomoSetTimes(pomoFocusMin(), v);
        else pomoSetTimes(v, pomoBreakMin());
      };
      el.addEventListener('change', go);
      el.addEventListener('keydown', (ev) => {
        if (ev.key !== 'Enter') return;
        ev.preventDefault();
        go();
        el.blur();
      });
    };
    commit('ppFocus', false);
    commit('ppBreak', true);
    commit('setPomoFocus', false);
    commit('setPomoBreak', true);
  }

  async function toggleCollapse() {
    if (window.studymate && window.studymate.setCollapsed) {
      const next = !document.body.classList.contains('collapsed');
      /* 처음 접을 때 '계속 띄울지' 한 번 묻는다 (v1.4.6) — 고른 뒤에 접는다 */
      if (next && window.studymate.getMiniOnTop) {
        let v = null;
        try { v = await window.studymate.getMiniOnTop(); } catch (e) { v = false; }
        if (v === null || v === undefined) { askMiniOnTop(() => window.studymate.setCollapsed(true)); return; }
      }
      window.studymate.setCollapsed(next);
    } else {
      document.body.classList.toggle('collapsed');
      toast(document.body.classList.contains('collapsed') ? '접었어요 · 다시 누르면 펼쳐져요' : '펼쳤어요');
    }
  }

  /* ═══════════ 공부 타임랩스 · 공부 끝 요약 · PDF 리포트 (v1.4.9) ═══════════
     설정 → '공부 타임랩스': 끔 / 타임라인 / 타임라인+카메라 (기기마다 따로 저장)
       · 타임라인: 공부한 시간대를 플래너(홈 달력 아래)에 칠한다 — 일시정지 때 요약 창은 띄우지 않는다 (v1.4.27)
       · +카메라: 공부하는 동안 5초마다 한 장씩 찍어 빨리 감기 영상으로 만들고, 요약 카드에서 저장
         (사진·영상은 이 기기에만 있고 어디로도 보내지 않는다. 카드를 닫으면 메모리에서 지운다)
     설정 → '공부 리포트(PDF)': 이번 주·지난 주·이번 달·지난 달 */
  const TL_KEY = 'studymate.timelapse.v1';
  const TL_SHOT_MS = 5000;          // 5초마다 한 장
  const TL_MAX_FRAMES = 2160;       // 3시간 분량 — 넘으면 한 장 건너 하나씩 지우고 간격을 두 배로
  const TL_FPS = 24;
  const TL_W = 480, TL_H = 270;
  let tlStream = null, tlVideo = null, tlTimer = 0, tlShotMs = TL_SHOT_MS;
  let tlFrames = [];                // { t: ms, img: Blob }
  let tlVideoBlob = null, tlVideoUrl = '';

  function tlMode() {
    try { const v = localStorage.getItem(TL_KEY); return v === 'timeline' || v === 'camera' ? v : 'off'; } catch (e) { return 'off'; }
  }
  function setTlMode(v) {
    try { localStorage.setItem(TL_KEY, v); } catch (e) {}
    renderTlSeg();
  }
  const camSupported = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) && typeof MediaRecorder !== 'undefined';

  function renderTlSeg() {
    const seg = $('tlSeg');
    if (!seg) return;
    const m = tlMode();
    seg.querySelectorAll('[data-tl]').forEach(b => {
      b.classList.toggle('on', b.dataset.tl === m);
      if (b.dataset.tl === 'camera') b.hidden = !camSupported();
    });
    const hint = $('tlHint');
    if (hint) hint.textContent = m === 'off'
      ? '끔 — 공부한 시간대는 그대로 기록돼 달력 아래 플래너와 PDF 리포트에 나와요.'
      : m === 'timeline'
        ? '플래너 — 오늘 공부한 10분 칸을 과목 색으로 칠한 플래너가 홈 달력 아래에 나와요.'
        : '플래너+카메라 — 플래너와 함께, 공부하는 동안 5초마다 한 장씩 찍어 빨리 감기 영상도 만들어요. 사진·영상은 이 기기에만 있어요.';
    renderFoldSums();
  }

  /* ── 카메라 ── */
  async function tlStartCamera() {
    if (tlStream || !camSupported()) return;
    try {
      tlStream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 360 }, facingMode: 'user' }, audio: false });
    } catch (e) {
      tlStream = null;
      toast('카메라를 쓸 수 없어요 · 타임라인만 기록할게요');
      pushBugLog('[timelapse] camera ' + ((e && e.name) || e));
      return;
    }
    tlVideo = document.createElement('video');
    tlVideo.muted = true; tlVideo.playsInline = true; tlVideo.srcObject = tlStream;
    try { await tlVideo.play(); } catch (e) {}
    tlFrames = []; tlShotMs = TL_SHOT_MS;
    tlDropVideo();
    tlSnap();
    tlTimer = setInterval(tlSnap, tlShotMs);
    if ($('tlRec')) $('tlRec').hidden = false;
  }
  function tlSnap() {
    if (!tlVideo || tlVideo.readyState < 2) return;
    const c = document.createElement('canvas');
    c.width = TL_W; c.height = TL_H;
    const g = c.getContext('2d');
    /* 가운데를 16:9 로 잘라 담는다 */
    const vw = tlVideo.videoWidth || TL_W, vh = tlVideo.videoHeight || TL_H;
    const r = Math.max(TL_W / vw, TL_H / vh);
    const dw = vw * r, dh = vh * r;
    g.drawImage(tlVideo, (TL_W - dw) / 2, (TL_H - dh) / 2, dw, dh);
    c.toBlob(b => { if (b) tlFrames.push({ t: Date.now(), img: b }); tlThin(); }, 'image/jpeg', 0.72);
  }
  /* 너무 길어지면 한 장 건너 하나씩 남기고, 앞으로는 두 배 간격으로 찍는다 */
  function tlThin() {
    if (tlFrames.length <= TL_MAX_FRAMES) return;
    tlFrames = tlFrames.filter((_, i) => i % 2 === 0);
    tlShotMs *= 2;
    clearInterval(tlTimer);
    tlTimer = setInterval(tlSnap, tlShotMs);
  }
  function tlStopCamera() {
    clearInterval(tlTimer); tlTimer = 0;
    if (tlStream) { try { tlStream.getTracks().forEach(t => t.stop()); } catch (e) {} }
    tlStream = null;
    if (tlVideo) { try { tlVideo.srcObject = null; } catch (e) {} }
    tlVideo = null;
    if ($('tlRec')) $('tlRec').hidden = true;
  }
  function tlDropVideo() {
    if (tlVideoUrl) { try { URL.revokeObjectURL(tlVideoUrl); } catch (e) {} }
    tlVideoUrl = ''; tlVideoBlob = null;
  }

  /* 찍은 사진들로 빨리 감기 영상 만들기 — 아래에 '14:05~16:20 · 2시간 15분 · ₩23,220'을 얹는다 */
  async function tlBuildVideo(frames, caption, onProgress) {
    if (!frames || frames.length < 2) return null;
    const types = ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];
    const type = types.find(t => { try { return MediaRecorder.isTypeSupported(t); } catch (e) { return false; } }) || '';
    const c = document.createElement('canvas');
    c.width = TL_W; c.height = TL_H;
    const g = c.getContext('2d');
    const stream = c.captureStream(TL_FPS);
    const rec = new MediaRecorder(stream, type ? { mimeType: type, videoBitsPerSecond: 1500000 } : undefined);
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    const done = new Promise(r => { rec.onstop = r; });
    rec.start(500);
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#8fb39b';
    for (let i = 0; i < frames.length; i++) {
      let img;
      try { img = await createImageBitmap(frames[i].img); } catch (e) { continue; }
      g.drawImage(img, 0, 0, TL_W, TL_H);
      if (img.close) img.close();
      /* 아래 띠: 이번 공부 요약 · 오른쪽 위: 찍은 시각 */
      g.fillStyle = 'rgba(20,16,12,.55)';
      g.fillRect(0, TL_H - 34, TL_W, 34);
      g.fillStyle = '#fff';
      g.font = '600 15px system-ui, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
      g.textBaseline = 'middle';
      g.fillText(caption, 12, TL_H - 17);
      g.fillStyle = 'rgba(20,16,12,.5)';
      g.fillRect(TL_W - 64, 8, 56, 22);
      g.fillStyle = '#fff';
      g.font = '600 13px system-ui, sans-serif';
      g.fillText(hm(frames[i].t), TL_W - 58, 19);
      /* 진행 막대 */
      g.fillStyle = accent;
      g.fillRect(0, TL_H - 3, TL_W * (i + 1) / frames.length, 3);
      if (onProgress) onProgress((i + 1) / frames.length);
      await new Promise(r => setTimeout(r, 1000 / TL_FPS));
    }
    await new Promise(r => setTimeout(r, 300));
    rec.stop();
    await done;
    stream.getTracks().forEach(t => t.stop());
    return new Blob(chunks, { type: (type || 'video/webm').split(';')[0] });
  }

  /* ── 시작 / 일시정지에 맞춰 (이 기기에서 누른 것만) ── */
  function tlOnStart() {
    if (tlMode() === 'camera') tlStartCamera();
  }
  /* v1.4.27 — 일시정지할 때 '수고했어요' 요약 창을 더는 자동으로 띄우지 않는다
     (사용자 요청: 닫기가 잘 안 눌려 방해됨). 오늘 플래너는 홈 달력 아래에 그대로 보인다.
     카메라 타임랩스를 찍은 경우에만, 영상을 저장할 수 있게 창을 띄운다. */
  function tlOnStop() {
    const hadCam = !!tlStream || tlFrames.length > 0;
    tlStopCamera();
    if (!hadCam) return;
    showSessionCard(true);
  }

  /* 이번 공부(방금 끝난 구간)와 오늘 전체 */
  function lastSessionInfo() {
    const key = studyKey();
    const list = sessionsOf(key);
    const last = list[list.length - 1] || null;
    return { key, list, last, totalSec: Math.floor(today().seconds || 0), earned: today().earned || 0 };
  }
  function fmtDur(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    return h ? `${h}시간 ${m}분` : (m ? `${m}분` : `${s}초`);
  }
  /* 하루 타임라인 막대 (공부한 구간만 색칠) — 요약 카드·리포트에서 함께 쓴다 */
  function timelineSvg(list, opts) {
    const o = Object.assign({ w: 300, h: 22, color: 'var(--accent)', bg: 'var(--line)', labels: true }, opts || {});
    const day0 = list.length ? new Date(list[0].s) : new Date();
    day0.setHours(0, 0, 0, 0);
    const hourOf = (ms) => (ms - day0.getTime()) / 3600000;
    let from = 6, to = 24;
    if (list.length) {
      from = Math.min(from, Math.floor(hourOf(list[0].s)));
      to = Math.max(from + 6, Math.ceil(hourOf(list[list.length - 1].e)));
      to = Math.min(Math.max(to, 12), 31);
    }
    const x = (ms) => Math.max(0, Math.min(o.w, (hourOf(ms) - from) / (to - from) * o.w));
    const bars = list.map(r => `<rect x="${x(r.s).toFixed(1)}" y="3" width="${Math.max(1.5, x(r.e) - x(r.s)).toFixed(1)}" height="${o.h - 6}" rx="2" fill="${o.color}"><title>${rangeLabel(r)} ${fmtDur(creditedSec(r))} ${escapeHTML(r.n || '')}</title></rect>`).join('');
    let ticks = '';
    if (o.labels) {
      const step = (to - from) > 12 ? 3 : 2;
      for (let hh = Math.ceil(from / step) * step; hh <= to; hh += step) {
        const px = Math.min(o.w - 6, Math.max(6, ((hh - from) / (to - from)) * o.w));
        ticks += `<text x="${px.toFixed(1)}" y="${o.h + 10}" font-size="8" text-anchor="middle" fill="currentColor" opacity=".55">${hh % 24}시</text>`;
      }
    }
    return `<svg viewBox="0 0 ${o.w} ${o.h + (o.labels ? 13 : 0)}" width="100%" role="img" aria-label="공부한 시간대"><rect x="0" y="3" width="${o.w}" height="${o.h - 6}" rx="3" fill="${o.bg}"/>${bars}${ticks}</svg>`;
  }

  function showSessionCard(withVideo) {
    const box = $('tlCard');
    if (!box) return;
    const info = lastSessionInfo();
    const last = info.last;
    const sesSec = last ? Math.round(creditedSec(last)) : 0;
    const sesWon = sesSec * S.settings.wage / 3600;
    const range = last ? rangeLabel(last).replace('~', ' ~ ') : '';
    const rows = info.list.slice(-6).map(r =>
      `<li><b>${rangeLabel(r)}</b><span>${escapeHTML(r.n || '자유공부')}</span><em>${fmtDur(creditedSec(r))}</em></li>`).join('');
    box.querySelector('.tl-body').innerHTML = `
      <p class="tl-kicker">이번 공부</p>
      <p class="tl-range">${range || '방금 공부'}</p>
      <p class="tl-sum"><b>${fmtDur(sesSec)}</b> · ${won(sesWon)}</p>
      <div class="tl-plan">${plannerHtml(info.key, { compact: true, list: info.list })}</div>
      <div class="pl-legend">${plannerLegend(info.list)}</div>
      ${doneHtml(info.key)}
      ${quoteHtml(info.key)}
      <p class="tl-today">오늘 합계 <b>${fmtDur(info.totalSec)}</b> · ${won(info.earned)} · 공부 구간 ${info.list.length}개</p>
      ${rows ? `<ul class="tl-list">${rows}</ul>` : ''}
      <div class="tl-video" id="tlVideoBox" ${withVideo ? '' : 'hidden'}>
        <p class="tl-prog" id="tlProg">타임랩스 영상 만드는 중 0%</p>
        <video id="tlVideoEl" playsinline controls muted hidden></video>
        <button class="ask-yes" id="tlSave" hidden>🎞️ 타임랩스 영상 저장</button>
      </div>`;
    box.hidden = false;
    const frames = tlFrames.slice();
    tlFrames = [];
    if (withVideo && frames.length >= 2) {
      const caption = `${range} · ${fmtDur(sesSec)} · ${won(sesWon)}`;
      tlBuildVideo(frames, caption, (p) => { const el = $('tlProg'); if (el) el.textContent = `타임랩스 영상 만드는 중 ${Math.round(p * 100)}%`; })
        .then(blob => {
          if (!blob || box.hidden) return;
          tlDropVideo();
          tlVideoBlob = blob; tlVideoUrl = URL.createObjectURL(blob);
          const v = $('tlVideoEl'); if (v) { v.src = tlVideoUrl; v.hidden = false; }
          const p = $('tlProg'); if (p) p.textContent = `${Math.max(1, Math.round(blob.size / 1024))}KB · 이 기기에만 있어요`;
          const sv = $('tlSave'); if (sv) sv.hidden = false;
        })
        .catch(e => { const p = $('tlProg'); if (p) p.textContent = '영상을 만들지 못했어요'; pushBugLog('[timelapse] build ' + ((e && e.message) || e)); });
    } else if (withVideo) {
      const p = $('tlProg'); if (p) p.textContent = '찍힌 사진이 적어 영상을 만들지 않았어요 (10초 이상 공부하면 만들어져요)';
    }
  }
  function closeSessionCard() {
    const box = $('tlCard');
    if (box) box.hidden = true;
    const v = $('tlVideoEl'); if (v) { try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e) {} }
    tlDropVideo();
  }
  async function saveTlVideo() {
    if (!tlVideoBlob) return;
    const ext = /mp4/.test(tlVideoBlob.type) ? 'mp4' : 'webm';
    const n = new Date();
    const name = `공부타임랩스-${keyOf(n)}-${pad(n.getHours())}${pad(n.getMinutes())}.${ext}`;
    /* 폰: 공유 시트(갤러리 저장·카톡 등) → 안 되면 내려받기 */
    try {
      const file = new File([tlVideoBlob], name, { type: tlVideoBlob.type });
      if (!window.studymate && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: '공부 타임랩스' });
        return;
      }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    const a = document.createElement('a');
    a.href = tlVideoUrl; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    toast('타임랩스 영상을 저장했어요');
  }

  /* ── 10분 플래너 (v1.4.10) — 한 줄에 1시간, 10분 칸 6개를 과목 색으로 칠한다 ──
     칸 안에서 실제로 공부한 분만큼만(1분 단위) 과목 색으로 칠한다 */
  /* 과목 색 고르기 팔레트 (v1.4.16) — 앞 10개는 기본 순서 색 */
  const SUBJ_PALETTE = ['#7FAF8F', '#E3A27A', '#8EA7D9', '#D98FA8', '#C9B25C', '#9C8AD0', '#6FB7B7', '#D97F6F', '#A3B86C', '#E0A3C9', '#5E8B7E', '#C97B4A', '#5B7DB8', '#B8607A', '#7D6B5D', '#9AA3AB'];
  const PL_COLORS = ['#7FAF8F', '#E3A27A', '#8EA7D9', '#D98FA8', '#C9B25C', '#9C8AD0', '#6FB7B7', '#D97F6F', '#A3B86C', '#E0A3C9'];
  function subjectColor(name) {
    const n = String(name || '자유공부');
    if (n === '자유공부') return '#B9AE9F';
    const t = term();
    const idx = (t.subjects || []).findIndex(s => s.name === n);
    if (idx >= 0 && /^#[0-9a-f]{6}$/i.test(t.subjects[idx].color || '')) return t.subjects[idx].color;
    if (idx >= 0) return PL_COLORS[idx % PL_COLORS.length];
    let h = 0;
    for (let i = 0; i < n.length; i++) h = (h * 31 + n.charCodeAt(i)) >>> 0;
    return PL_COLORS[h % PL_COLORS.length];
  }
  function dayStartMs(key) { return new Date(key + 'T00:00:00').getTime(); }
  /* 그 공부일의 칸 색: { 'h:c': {color, name} } · h 는 그날 0시 기준 시(24 이상이면 다음날 새벽) */
  /* 칸마다 '몇 분부터 몇 분까지' 칠할지 (1분 단위, v1.4.16) — 예전엔 10분 칸을 통째로 칠해
     9:00~9:45 공부가 칸 5개(50분)로 보였다. 이제 9:40~9:45 칸은 왼쪽 절반만 칠한다.
     cells['h:c'] = { segs: [{ a: 시작%, b: 끝%, color, name }], by: { 과목: ms }, name: 가장 오래, color } */
  function plannerCells(key, list) {
    const base = dayStartMs(key);
    const cells = {};
    list.forEach(r => {
      const name = r.n || '자유공부';
      const color = subjectColor(name);
      /* 아래 목록(rangeLabel)과 똑같은 분 단위 구간으로 칠한다 (v1.5.1)
         — 예전엔 원시 r.s·r.e 를 반올림해 `17:00~17:20` 기록이 칸에서 17:01~17:21 로 밀렸다 */
      const sp = sessionSpan(r);
      const rs = sp.start, re = sp.end;
      if (!(re > rs)) return;
      let t = Math.floor((rs - base) / 600000) * 600000 + base;
      for (; t < re; t += 600000) {
        const s0 = Math.max(rs, t), e0 = Math.min(re, t + 600000);
        const ov = e0 - s0;
        if (ov < 30000) continue;                 // 30초 미만 조각은 칠하지 않는다
        const slot = Math.round((t - base) / 600000);
        const k = Math.floor(slot / 6) + ':' + (slot % 6);
        const c = cells[k] || (cells[k] = { segs: [], by: {} });
        /* 1분 단위로 맞춘 칸 안 위치(%) */
        const a = Math.round((s0 - t) / 60000) * 10, b = Math.round((e0 - t) / 60000) * 10;
        if (b > a) c.segs.push({ a, b, color, name });
        c.by[name] = (c.by[name] || 0) + ov;
      }
    });
    Object.keys(cells).forEach(k => {
      const c = cells[k];
      if (!c.segs.length) { delete cells[k]; return; }
      c.segs.sort((x, y) => x.a - y.a);
      c.name = Object.keys(c.by).sort((x, y) => c.by[y] - c.by[x])[0];
      c.color = subjectColor(c.name);
    });
    return cells;
  }
  /* 칸 배경 — 공부한 분만큼만 과목 색, 나머지는 비워 둔다 */
  function cellBg(cell) {
    if (!cell || !cell.segs.length) return '';
    const stops = [];
    let at = 0;
    cell.segs.forEach(g => {
      const a = Math.max(g.a, at), b = Math.max(g.b, a);
      if (a > at) stops.push(`transparent ${at}%`, `transparent ${a}%`);
      stops.push(`${g.color} ${a}%`, `${g.color} ${b}%`);
      at = b;
    });
    if (at < 100) stops.push(`transparent ${at}%`, 'transparent 100%');
    /* background-image 로만 칠한다 — `background:` 약식은 background-clip 까지 되돌려
       칸 오른쪽 격자선 위를 덮어 버린다 (v1.4.17) */
    return `background-image:linear-gradient(to right,${stops.join(',')})`;
  }
  const cellMin = (cell) => cell ? Math.round(Object.values(cell.by).reduce((n, v) => n + v, 0) / 60000) : 0;
  /* 보여 줄 시간 범위 — 공부한 시간을 다 담고, 기본은 6시~24시 (compact 는 공부한 시간대만) */
  function plannerRange(key, list, compact) {
    const base = dayStartMs(key);
    if (!list.length) return compact ? null : { from: 6, to: 24 };
    const first = Math.floor((list[0].s - base) / 3600000);
    const last = Math.ceil((list[list.length - 1].e - base) / 3600000);
    if (compact) return { from: Math.max(0, first), to: Math.max(first + 2, Math.min(last, first + 30)) };
    return { from: Math.max(0, Math.min(6, first)), to: Math.min(31, Math.max(24, last)) };
  }
  /* 플래너 표 (앱·PDF 공용 마크업) */
  function plannerHtml(key, opts) {
    const o = Object.assign({ compact: false, range: null, list: null }, opts || {});
    const list = o.list || sessionsOf(key);
    const rg = o.range || plannerRange(key, list, o.compact);
    if (!rg) return '';
    const cells = plannerCells(key, list);
    let rows = '';
    for (let h = rg.from; h < rg.to; h++) {
      let cs = '';
      for (let c = 0; c < 6; c++) {
        const cell = cells[h + ':' + c];
        cs += cell ? `<i class="pl-c on" style="${cellBg(cell)}" title="${pad(h % 24)}:${c}0 ${escapeHTML(cell.name)} ${cellMin(cell)}분"></i>` : '<i class="pl-c"></i>';
      }
      rows += `<div class="pl-row"><b class="pl-h">${pad(h % 24)}</b>${cs}</div>`;
    }
    return `<div class="pl">${rows}</div>`;
  }
  function plannerLegend(list) {
    const by = {};
    list.forEach(r => { const n = r.n || '자유공부'; by[n] = (by[n] || 0) + creditedSec(r); });
    return Object.keys(by).sort((a, b) => by[b] - by[a]).map(n =>
      `<span class="pl-lg"><i style="background:${subjectColor(n)}"></i>${escapeHTML(n)} ${fmtDur(by[n])}</span>`).join('');
  }

  /* ── PDF 리포트 ── */
  function reportRange(kind, yearOpt) {
    const base = new Date(studyKey() + 'T12:00:00');
    let from, to, title;
    let yearly = false, year = 0;
    if (kind === 'week' || kind === 'lastweek') {
      const dow = (base.getDay() + 6) % 7;            // 월요일 시작
      from = new Date(base); from.setDate(base.getDate() - dow - (kind === 'lastweek' ? 7 : 0));
      to = new Date(from); to.setDate(from.getDate() + 6);
      title = kind === 'week' ? '이번 주 공부 리포트' : '지난 주 공부 리포트';
    } else if (kind === 'year' || kind === 'lastyear') {
      /* v1.6.3 — 1년치: 1월 1일 ~ 12월 31일 (공부일 기준 해)
         v1.6.4 — 연간 보기에서 보고 있는 해(yearOpt)를 넘기면 그 해로 */
      const want = Number(yearOpt);
      year = (kind === 'year' && yearOpt != null && Number.isFinite(want) && want >= 1900 && want <= 9999)
        ? Math.round(want)
        : base.getFullYear() - (kind === 'lastyear' ? 1 : 0);
      from = new Date(year, 0, 1, 12);
      to = new Date(year, 11, 31, 12);
      title = `${year}년 연간 공부 리포트`;
      yearly = true;
    } else {
      const m = base.getMonth() - (kind === 'lastmonth' ? 1 : 0);
      from = new Date(base.getFullYear(), m, 1, 12);
      to = new Date(base.getFullYear(), m + 1, 0, 12);
      title = `${from.getFullYear()}년 ${from.getMonth() + 1}월 공부 리포트`;
    }
    const keys = [];
    for (const d = new Date(from); d <= to; d.setDate(d.getDate() + 1)) keys.push(keyOf(d));
    return { kind, keys, title, from: keys[0], to: keys[keys.length - 1], monthly: kind === 'month' || kind === 'lastmonth', yearly, year };
  }
  /* 여러 학기에 흩어진 그날 기록을 하나로 */
  function dayAll(key) {
    const out = { seconds: 0, earned: 0, memo: '', subjects: {}, sessions: [], done: todoLogOf(key) };
    termList().forEach(t => {
      const d = (t.days || {})[key];
      if (!d) return;
      out.seconds += Number(d.seconds) || 0;
      out.earned += Number(d.earned) || 0;
      if (d.memo && !out.memo) out.memo = d.memo;
      Object.keys(d.subjects || {}).forEach(id => {
        const r = d.subjects[id] || {};
        const nm = r.name || '과목';
        const o = out.subjects[nm] || (out.subjects[nm] = { seconds: 0, earned: 0 });
        o.seconds += Number(r.seconds) || 0; o.earned += Number(r.earned) || 0;
      });
    });
    out.sessions = sessionsOf(key);
    const used = Object.values(out.subjects).reduce((n, r) => n + r.seconds, 0);
    if (out.seconds - used >= 60) out.subjects['자유공부'] = { seconds: out.seconds - used, earned: 0 };
    return out;
  }
  /* ── PDF 리포트 ── (v1.4.29: A4 한 장에 무조건 맞추기 + 인쇄 영역 색 고정) */
  /* A4 가로 한 장의 인쇄 영역(297×210mm 에서 여백 10mm씩)을 CSS px 로 (1인치 = 96px) — 1046.9 × 718.1
     1~2px 는 여유로 깎아 둔다(프린터·미리보기의 반올림). */
  const REPORT_PAGE = { w: 1046, h: 717 };
  const REPORT_FIT_SAFE = 8;      // PC(맑은 고딕)와 다른 PC 폰트의 줄 높이 차이를 먹는 여유

  /* 지면 높이를 실제로 재어 A4 한 장에 맞는 배율(k)을 구한다.
     폭을 PAGE_W/k 로 넓힌 뒤 k 만큼 줄이면 폭은 지면을 꽉 채우고 높이는 h(k)*k 가 된다 → k 를 이분 탐색.
     PDF 창은 javascript:false 로 열기 때문에(전자 앱), 배율은 여기서 미리 재어 HTML 에 박아 넣는다. */
  function measureReportFit(probeHtml) {
    const fallback = { k: 1, sw: REPORT_PAGE.w, fw: REPORT_PAGE.w, fh: REPORT_PAGE.h };
    return new Promise((resolve) => {
      let frame = null, settled = false, retried = false, timer = 0;
      const done = (fit) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try { if (frame && frame.parentNode) frame.parentNode.removeChild(frame); } catch (e) {}
        resolve(fit || fallback);
      };
      try {
        frame = document.createElement('iframe');
        frame.setAttribute('aria-hidden', 'true');
        frame.setAttribute('tabindex', '-1');
        frame.style.cssText = 'position:fixed;left:-12000px;top:0;border:0;opacity:0;pointer-events:none;width:' +
          REPORT_PAGE.w + 'px;height:' + (REPORT_PAGE.h * 2) + 'px';
        frame.srcdoc = probeHtml;
        /* 창이 가려져 있으면 requestAnimationFrame 이 늦게 오므로, load 직후 바로 재고
           한 번 더(레이아웃이 늦게 잡히는 경우) 시도한다 (v1.4.30) */
        const measure = () => {
            try {
              const doc = frame.contentDocument;
              const sheet = doc && doc.getElementById('sheet');
              if (!sheet) return done(fallback);
              const limit = REPORT_PAGE.h - REPORT_FIT_SAFE;
              const heightAt = (k) => { sheet.style.width = (REPORT_PAGE.w / k).toFixed(2) + 'px'; return sheet.scrollHeight * k; };
              let fit;
              if (heightAt(1) <= limit) {
                fit = { k: 1, sw: REPORT_PAGE.w, fw: REPORT_PAGE.w, fh: Math.ceil(sheet.scrollHeight) };
              } else {
                let lo = 0.4, hi = 1;
                for (let i = 0; i < 7; i++) {
                  const mid = (lo + hi) / 2;
                  if (heightAt(mid) <= limit) lo = mid; else hi = mid;
                }
                const k = Math.max(0.4, Math.floor(lo * 1000) / 1000);
                const sw = Math.ceil(REPORT_PAGE.w / k);
                sheet.style.width = sw + 'px';
                fit = { k, sw, fw: REPORT_PAGE.w, fh: Math.min(REPORT_PAGE.h, Math.ceil(sheet.scrollHeight * k)) };
              }
              done(fit);
            } catch (e) {
              if (!retried) { retried = true; setTimeout(measure, 120); } else done(fallback);
            }
        };
        frame.addEventListener('load', () => { measure(); setTimeout(() => { if (!settled) measure(); }, 200); });
        document.body.appendChild(frame);
        timer = setTimeout(() => done(fallback), 2000);
      } catch (e) { done(fallback); }
    });
  }

  /* ── 연간 리포트 (v1.6.3) — 1페이지: 연간 합계 + 1~12월 월별 요약 / 다음 장: 월별 → 날짜별 내역 ── */
  function buildYearlyReportBody(R, days) {
    const esc = escapeHTML;
    const months = [];
    for (let m = 1; m <= 12; m++) months.push({ m, ym: `${R.year}-${pad(m)}`, seconds: 0, earned: 0, dayCount: 0, days: [] });
    days.forEach(d => {
      const mo = months[Number(d.key.slice(5, 7)) - 1];
      if (!mo) return;
      mo.seconds += d.seconds || 0;
      mo.earned += d.earned || 0;
      /* 공부 일수·날짜별 내역은 1분 이상 공부한 날만 */
      if ((d.seconds || 0) >= 60) { mo.dayCount++; mo.days.push(d); }
    });
    const totSec = months.reduce((n, mo) => n + mo.seconds, 0);
    const totEarn = months.reduce((n, mo) => n + mo.earned, 0);
    const totDays = months.reduce((n, mo) => n + mo.dayCount, 0);
    const best = months.reduce((b, mo) => (!b || mo.seconds > b.seconds ? mo : b), null);
    const maxSec = Math.max(1, ...months.map(mo => mo.seconds));

    /* 1페이지 — 월별 요약 표 */
    let rows = '<div class="yr-row yr-head"><span>월</span><span>공부 시간</span><span>모인 금액</span><span>공부 일수</span><span>흐름</span></div>';
    months.forEach(mo => {
      const isBest = best && mo.seconds >= 60 && mo === best;
      const w = mo.seconds >= 60 ? Math.max(3, Math.round(mo.seconds / maxSec * 100)) : 0;
      rows += `<div class="yr-row${isBest ? ' best' : ''}${mo.seconds >= 60 ? '' : ' zero'}">` +
        `<span class="ym">${mo.m}월${isBest ? ' <i>★</i>' : ''}</span>` +
        `<span>${mo.seconds >= 60 ? fmtDur(mo.seconds) : (mo.seconds > 0 ? '1분 미만' : '0분')}</span>` +
        `<span>${won(mo.earned)}</span>` +
        `<span>${mo.dayCount}일</span>` +
        `<span class="yr-bar"><i style="width:${w}%"></i></span></div>`;
    });
    rows += `<div class="yr-row yr-tot"><span>연간 합계</span><span>${totSec >= 60 ? fmtDur(totSec) : (totSec > 0 ? '1분 미만' : '0분')}</span><span>${won(totEarn)}</span><span>${totDays}일</span><span></span></div>`;

    /* 날짜별 내역 — 기록이 있는 달만 묶어서 */
    const wd = (k) => WEEKDAYS[new Date(k + 'T12:00:00').getDay()];
    let detail = '';
    if (!totDays) {
      detail = '<div class="yr-detail"><h2>📅 날짜별 공부 내역</h2><p class="yr-empty">아직 공부 기록이 없어요.</p></div>';
    } else {
      detail = '<div class="yr-detail"><h2>📅 날짜별 공부 내역</h2>' +
        '<p class="yr-dh">1분 이상 공부한 날만 · 월별 합계는 위 표와 같아요</p>';
      months.forEach(mo => {
        if (!mo.days.length) return;
        detail += `<div class="yr-m"><div class="yr-mh"><b>${mo.m}월</b><span>${fmtDur(mo.seconds)} · ${won(mo.earned)} · ${mo.dayCount}일</span></div><div class="yr-days">`;
        mo.days.forEach(d => {
          detail += `<div class="yr-d"><b>${d.key.slice(5)} <i>(${wd(d.key)})</i></b><span>${fmtDur(d.seconds)}</span><em>${won(d.earned)}</em></div>`;
        });
        detail += '</div></div>';
      });
      detail += '</div>';
    }
    /* 날짜가 많으면 표까지 1페이지로 묶고 내역은 다음 장부터. 적으면(≤6일) 한 장에 이어서 */
    const brk = totDays > 6;
    const html = `<div class="yr-cover${brk ? ' brk' : ''}"><div class="yr">${rows}</div></div>${detail}`;
    return { html, best, brk };
  }

  function buildReportHtml(kind, fit, yearOpt) {
    const R = reportRange(kind, yearOpt);
    const days = R.keys.map(k => Object.assign({ key: k }, dayAll(k)));
    const total = days.reduce((n, d) => n + d.seconds, 0);
    const earned = days.reduce((n, d) => n + d.earned, 0);
    const studied = days.filter(d => d.seconds >= 60);
    const best = days.reduce((b, d) => (d.seconds > (b ? b.seconds : 0) ? d : b), null);
    const subj = {};
    days.forEach(d => Object.keys(d.subjects).forEach(n => {
      const o = subj[n] || (subj[n] = { seconds: 0 });
      o.seconds += d.subjects[n].seconds;
    }));
    const subjRows = Object.keys(subj).map(n => ({ n, seconds: subj[n].seconds })).filter(r => r.seconds >= 60).sort((a, b) => b.seconds - a.seconds);
    const esc = escapeHTML;
    const dlabel = (k) => { const d = new Date(k + 'T12:00:00'); return `${d.getMonth() + 1}/${d.getDate()}`; };
    const wlabel = (k) => WEEKDAYS[new Date(k + 'T12:00:00').getDay()];
    const legend = subjRows.length
      ? subjRows.map(r => `<span class="lg"><i style="background:${subjectColor(r.n)}"></i>${esc(r.n)} <b>${fmtDur(r.seconds)}</b> <em>${total ? Math.round(r.seconds / total * 100) : 0}%</em></span>`).join('')
      : '<span class="lg">과목별 기록이 없어요</span>';

    let body = '';
    let bestMonth = null, yrBrk = false;
    if (R.yearly) {
      const Y = buildYearlyReportBody(R, days);
      body = Y.html; bestMonth = Y.best; yrBrk = Y.brk;
    } else if (!R.monthly) {
      /* ── 주간 플래너: 월~일 7칸, 한 줄에 1시간 · 10분 칸 6개 ── */
      let from = 6, to = 24;
      days.forEach(d => { const rg = plannerRange(d.key, d.sessions, false); if (rg) { from = Math.min(from, rg.from); to = Math.max(to, rg.to); } });
      const cellsByDay = days.map(d => plannerCells(d.key, d.sessions));
      /* 공부가 없는 위·아래 시간대는 접는다 — 24줄을 넘기면 지면이 밀리므로(v1.4.29) */
      const hourUsed = (h) => cellsByDay.some(c => Object.keys(c).some(k => Number(k.split(':')[0]) === h));
      while (to - from > 24 && from < 12 && !hourUsed(from)) from++;
      while (to - from > 24 && to > 18 && !hourUsed(to - 1)) to--;
      let grid = '<div class="wk"><div class="wk-hcol"><div class="wk-head"></div>';
      for (let h = from; h < to; h++) grid += `<div class="wk-h">${pad(h % 24)}</div>`;
      grid += '<div class="wk-foot">합계</div><div class="wk-memo-h">한 줄 메모</div><div class="wk-done-h">할 일</div></div>';
      days.forEach((d, i) => {
        const today0 = d.key === studyKey();
        grid += `<div class="wk-col${today0 ? ' today' : ''}"><div class="wk-head"><b>${wlabel(d.key)}</b> ${dlabel(d.key)}</div>`;
        for (let h = from; h < to; h++) {
          let cs = '';
          for (let c = 0; c < 6; c++) {
            const cell = cellsByDay[i][h + ':' + c];
            cs += cell ? `<i style="${cellBg(cell)}"></i>` : '<i></i>';
          }
          grid += `<div class="wk-r">${cs}</div>`;
        }
        grid += `<div class="wk-foot">${d.seconds >= 60 ? fmtDur(d.seconds) : '—'}</div>`;
        const wq = quoteOf(d.key);
        const wd = d.done || [];
        grid += `<div class="wk-memo">${d.memo ? esc(d.memo) : ''}</div><div class="wk-done">${groupTodos(wd).map(g => `<div class="wk-dg"><b><i style="background:${subjectColor(g.s)}"></i>${esc(g.s)}</b>${g.items.map(x => `<span class="${x.done ? 'on' : ''}">${esc(x.t)}</span>`).join('')}</div>`).join('')}</div>${wq.t ? `<div class="wk-quote">“${esc(wq.t)}”</div>` : ''}</div>`;
      });
      grid += '</div>';
      body = grid;
    } else {
      /* ── 월간 플래너: 달력 칸마다 공부 시간 · 24시간 막대(과목 색) · 한 줄 메모 ── */
      const first = new Date(R.from + 'T12:00:00');
      const lead = (first.getDay() + 6) % 7;     // 월요일 시작
      const maxSec = Math.max(1, ...days.map(d => d.seconds));
      let cal = '<div class="mo"><div class="mo-w">월</div><div class="mo-w">화</div><div class="mo-w">수</div><div class="mo-w">목</div><div class="mo-w">금</div><div class="mo-w sat">토</div><div class="mo-w sun">일</div>';
      for (let i = 0; i < lead; i++) cal += '<div class="mo-d blank"></div>';
      days.forEach(d => {
        const dd = new Date(d.key + 'T12:00:00');
        const cells = plannerCells(d.key, d.sessions);
        let strip = '';
        for (let h = 6; h < 30; h++) {
          let best2 = null, cnt = {};
          let ms = 0;
          for (let c = 0; c < 6; c++) { const x = cells[h + ':' + c]; if (x) Object.keys(x.by).forEach(n => { cnt[n] = (cnt[n] || 0) + x.by[n]; ms += x.by[n]; }); }
          const top = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0];
          if (top) best2 = subjectColor(top);
          const fill = top ? Math.min(1, ms / 3600000) : 0;   // 그 시간에 공부한 분 / 60분
          strip += best2 ? `<i style="background:${best2};opacity:${(0.35 + fill * 0.65).toFixed(2)}"></i>` : '<i></i>';
        }
        const lv = d.seconds >= 60 ? Math.ceil(d.seconds / maxSec * 4) : 0;
        cal += `<div class="mo-d lv${lv}${d.key === studyKey() ? ' today' : ''}">
          <div class="mo-top"><b class="${dd.getDay() === 0 ? 'sun' : dd.getDay() === 6 ? 'sat' : ''}">${dd.getDate()}</b><span>${d.seconds >= 60 ? fmtDur(d.seconds) : ''}</span></div>
          <div class="mo-strip">${strip}</div>
          ${d.memo ? `<div class="mo-memo">${esc(d.memo)}</div>` : ''}
          ${(d.done || []).length ? `<div class="mo-done">✓ ${(d.done || []).filter(x => x.done).length}/${(d.done || []).length} · ${(d.done || []).slice(0, 2).map(x => esc(x.t)).join(', ')}${(d.done || []).length > 2 ? ' …' : ''}</div>` : ''}
          ${quoteOf(d.key).t ? `<div class="mo-quote">“${esc(quoteOf(d.key).t)}”</div>` : ''}
        </div>`;
      });
      cal += '</div><p class="hint">막대 = 그날 6시~다음날 6시, 한 칸 1시간 · 진할수록 그 시간에 오래 공부했어요</p>';
      body = cal;
    }

    const n = new Date();
    /* 배율은 app.js 에서 미리 재어(fit) 박아 둔다 — PDF 창은 javascript:false 라 스스로 못 줄인다 */
    const F = fit && fit.k < 1 ? fit : null;
    const fitStyle = fit ? `width:${fit.fw}px;height:${fit.fh || REPORT_PAGE.h}px;overflow:hidden` : `width:${REPORT_PAGE.w}px`;
    const sheetStyle = F ? `width:${F.sw}px;transform:scale(${F.k});transform-origin:top left` : '';
    /* 연간은 날짜별 내역이 길어지므로 페이지 넘김으로 이어 간다(축소하지 않음) */
    const subExtra = R.yearly
      ? (bestMonth && bestMonth.seconds >= 60 ? ` · 가장 많이 공부한 달 ${Number(bestMonth.ym.slice(5, 7))}월 (${fmtDur(bestMonth.seconds)} · ${won(bestMonth.earned)})` : '')
      : (best && best.seconds >= 60 ? ` · 가장 많이 한 날 ${dlabel(best.key)}(${wlabel(best.key)}) ${fmtDur(best.seconds)}` : '');
    const yrCss = R.yearly ? `
  .yr-cover.brk{break-after:page;page-break-after:always}
  .yr{display:flex;flex-direction:column;border:1px solid #e7ded0;border-radius:10px;overflow:hidden;background:#ffffff!important}
  .yr-row{display:grid;grid-template-columns:64px 1.05fr 1.05fr 72px 1.5fr;align-items:center;gap:0 10px;padding:5px 12px;border-top:1px solid #f1ebe2;font-size:10.5px;font-variant-numeric:tabular-nums;color:#2f2a25!important}
  .yr-row>span:nth-child(2),.yr-row>span:nth-child(3),.yr-row>span:nth-child(4){text-align:right}
  .yr-row .ym{font-weight:700;color:#211d19!important}
  .yr-row .ym i{font-style:normal;color:#c9972e!important;font-size:9px}
  .yr-row.zero span{color:#a3988a!important}
  .yr-head{border-top:0;background:#faf5ec!important;font-size:9px;color:#7d746a!important;padding:5px 12px}
  .yr-head span{text-align:left!important}
  .yr-head span:nth-child(2),.yr-head span:nth-child(3),.yr-head span:nth-child(4){text-align:right!important}
  .yr-row.best{background:#f4f9f2!important}
  .yr-row.best .ym{color:#3f6b4c!important}
  .yr-row.yr-tot{border-top:2px solid #d9cdb8;background:#fdfaf5!important;font-weight:700;font-size:11.5px}
  .yr-row.yr-tot span{text-align:right}
  .yr-row.yr-tot span:first-child{text-align:left}
  .yr-bar{display:block;height:8px;border-radius:4px;background:#f1ebe2!important;overflow:hidden}
  .yr-bar i{display:block;height:100%;border-radius:4px;background:linear-gradient(90deg,#a9cbb1,#7fae8d)}
  .yr-detail{margin-top:12px}
  .yr-detail h2{font-size:13px;margin:0 0 2px;color:#211d19!important}
  .yr-dh{font-size:9px;color:#8a8178!important;margin:0 0 8px}
  .yr-empty{font-size:11px;color:#6e665d!important;margin:8px 0 0}
  .yr-m{break-inside:avoid;page-break-inside:avoid;margin:0 0 9px;border:1px solid #e7ded0;border-radius:10px;padding:6px 9px 7px;background:#ffffff!important}
  .yr-mh{display:flex;align-items:baseline;gap:8px;margin-bottom:4px}
  .yr-mh b{font-size:12px;color:#211d19!important}
  .yr-mh span{font-size:9.5px;color:#6e665d!important;font-weight:600;font-variant-numeric:tabular-nums}
  .yr-days{display:grid;grid-template-columns:repeat(3,1fr);gap:3px 6px}
  .yr-d{display:flex;align-items:baseline;gap:6px;border:1px solid #efe7da;border-radius:6px;padding:3px 6px;font-size:9.5px;background:#fffdf9!important;color:#2f2a25!important;font-variant-numeric:tabular-nums}
  .yr-d b{font-weight:700;min-width:70px;color:#211d19!important}
  .yr-d b i{font-style:normal;font-weight:400;color:#8a8178!important}
  .yr-d span{flex:1;text-align:right;color:#4a423a!important}
  .yr-d em{font-style:normal;font-weight:700;color:#3f6b4c!important;min-width:54px;text-align:right}
  @media print{.yr-m,.yr-d{break-inside:avoid;page-break-inside:avoid}}
` : '';
    return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="only light"><meta name="darkreader-lock">
<title>${esc(R.title)} ${R.from}~${R.to}</title>
<style>
  @page{size:A4 landscape;margin:10mm}
  :root{color-scheme:only light}
  *{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  html{background:#ffffff!important;color-scheme:only light}
  body{margin:0;background:#ffffff!important;color:#2f2a25!important;font-family:system-ui,-apple-system,"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif;font-size:10px;line-height:1.35;-webkit-text-size-adjust:100%}
  #sheet,#sheet *{forced-color-adjust:none}
  .fit{width:${REPORT_PAGE.w}px;margin:0 auto;background:#ffffff!important}
  #sheet{color:#2f2a25!important}
  .top{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;margin-bottom:7px}
  h1{font-size:17px;margin:0;letter-spacing:-.02em;color:#211d19!important}
  .sub{color:#6e665d!important;font-size:10px;margin:2px 0 0}
  .kpis{display:flex;gap:5px}
  .kpi{border:1px solid #e7ded0;border-radius:8px;padding:4px 8px;background:#fdfaf5!important;color:#2f2a25!important;min-width:86px}
  .kpi span{display:block;font-size:8.5px;color:#7d746a!important}
  .kpi b{font-size:12.5px;color:#211d19!important;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
  .legend{display:flex;flex-wrap:wrap;gap:2px 10px;margin:0 0 7px;font-size:9.5px;color:#3f3934!important}
  .lg{display:inline-flex;align-items:center;gap:3px}
  .lg i{width:8px;height:8px;border-radius:2px;display:inline-block}
  .lg b{color:#2f2a25!important;font-weight:700}
  .lg em{font-style:normal;color:#8a8178!important}
  /* 주간 플래너 */
  .wk{display:grid;grid-template-columns:24px repeat(7,1fr);gap:0 6px;font-variant-numeric:tabular-nums;color:#2f2a25!important}
  .wk-hcol,.wk-col{display:flex;flex-direction:column;min-width:0}
  .wk-hcol>*,.wk-col>*{flex:0 0 auto}   /* 칸 안 요소가 줄어들어 카드 밖으로 글씨가 새지 않게 (v1.4.29) */
  .wk-head{height:16px;font-size:9.5px;text-align:center;color:#5d554c!important;white-space:nowrap}
  .wk-col.today .wk-head{color:#211d19!important;font-weight:700}
  .wk-h{height:12px;font-size:7.5px;color:#8a8178!important;text-align:right;padding-right:3px;line-height:12px}
  .wk-r{height:12px;display:grid;grid-template-columns:repeat(6,1fr);border-top:1px solid #E0D2BC;border-left:1px solid #E0D2BC}
  .wk-r i{border-right:1px solid #EFE6D8;display:block;background-clip:padding-box}
  .wk-col .wk-r:last-of-type{border-bottom:1px solid #E0D2BC}
  .wk-foot{height:15px;line-height:15px;font-size:9px;text-align:center;font-weight:700;color:#4a423a!important}
  .wk-hcol .wk-foot{font-weight:400;color:#8a8178!important;font-size:7.5px;text-align:right;padding-right:3px}
  .wk-memo-h{font-size:7.5px;color:#8a8178!important;text-align:right;padding-right:3px;line-height:13px}
  .wk-done-h{font-size:7.5px;color:#8a8178!important;text-align:right;padding-right:3px;margin-top:4px;line-height:13px}
  .wk-memo{min-height:28px;font-size:8.5px;line-height:1.35;color:#4a423a!important;border:1px dashed #e2d8c8;border-radius:5px;padding:3px 4px;background:#fffdf9!important;word-break:keep-all;overflow-wrap:anywhere}
  .wk-done{margin-top:3px;border:1px solid #e7ded0;border-radius:6px;padding:3px 4px;display:flex;flex-direction:column;gap:1px;background:#faf5ec!important;color:#3a332c!important}
  .wk-done span{font-size:8px;line-height:1.3;color:#443c34!important;display:flex;gap:3px;align-items:baseline;word-break:keep-all;overflow-wrap:anywhere}
  .wk-done i{flex:0 0 auto;width:5px;height:5px;border-radius:2px;display:inline-block;margin-right:2px;transform:translateY(-1px)}
  .wk-dg{display:flex;flex-direction:column;gap:1px}
  .wk-dg + .wk-dg{margin-top:2px;padding-top:2px;border-top:1px dashed #e6ddce}
  .wk-dg b{font-size:7.5px;color:#6a6157!important;font-weight:700;word-break:keep-all;line-height:1.3}
  .wk-dg span{padding-left:1px}
  .wk-done span::before{content:'○';color:#a89d8f!important;font-weight:700}
  .wk-done span.on::before{content:'✓';color:#5d8f6e!important}
  .wk-done span.on{color:#3a332c!important}
  .wk-done span:not(.on){color:#6e665d!important}
  .wk-quote{margin-top:3px;font-size:8px;line-height:1.3;color:#6f665d!important;font-style:italic;word-break:keep-all;overflow-wrap:anywhere}
  /* 월간 플래너 */
  .mo{display:grid;grid-template-columns:repeat(7,1fr);gap:3px}
  .mo-w{font-size:9.5px;text-align:center;color:#8a8178!important;padding:1px 0}
  .mo-w.sat,.mo-top .sat{color:#5b78b4!important}.mo-w.sun,.mo-top .sun{color:#b4594a!important}
  .mo-d{border:1px solid #e7ded0;border-radius:6px;padding:3px 4px;min-height:66px;display:flex;flex-direction:column;gap:2px;background:#ffffff!important;color:#2f2a25!important}
  .mo-d.blank{border:0;background:none!important}
  .mo-d.lv1{background:#fbf8f2!important}.mo-d.lv2{background:#f6f1e7!important}.mo-d.lv3{background:#f0e9db!important}.mo-d.lv4{background:#eae1cf!important}
  .mo-d.today{outline:2px solid #2f2a25}
  .mo-top{display:flex;justify-content:space-between;align-items:baseline;font-size:9.5px}
  .mo-top b{font-size:10.5px}
  .mo-top span{font-weight:700;color:#5d554c!important;font-variant-numeric:tabular-nums}
  .mo-strip{display:grid;grid-template-columns:repeat(24,1fr);height:6px;border-radius:2px;overflow:hidden;background:#f1ebe2!important}
  .mo-strip i{display:block}
  .mo-done{font-size:8px;line-height:1.3;color:#3f6b4c!important;font-weight:600;word-break:keep-all;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
  .mo-quote{margin-top:auto;font-size:7px;line-height:1.25;color:#8a8178!important;font-style:italic;word-break:keep-all;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
  .mo-memo{font-size:8.5px;line-height:1.3;color:#4a423a!important;word-break:keep-all;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
  .hint{font-size:8.5px;color:#8a8178!important;margin:5px 0 0}
  .foot{margin-top:7px;font-size:8.5px;color:#8a8178!important;text-align:right}
  .print{position:fixed;right:14px;bottom:14px;border:0;border-radius:12px;padding:12px 16px;font-size:14px;font-weight:700;background:#2f2a25;color:#fff;box-shadow:0 6px 16px rgba(0,0,0,.18)}
  @media screen{body{background:#efebe3!important;padding:12px 0}.fit{box-shadow:0 4px 18px rgba(0,0,0,.12);background:#fff!important}}
  @media print{.print{display:none}body{padding:0!important}}
${yrCss}
</style></head><body>
<div class="fit" style="${fitStyle}"><div class="wrap" id="sheet" style="${sheetStyle}">
  <div class="top">
    <div><h1>📚 ${esc(R.title)}</h1>
      <p class="sub">${R.from.replace(/-/g, '.')} ~ ${R.to.replace(/-/g, '.')} · 시급 ${won(S.settings.wage)}${subExtra}</p></div>
    <div class="kpis">
      <div class="kpi"><span>총 공부 시간</span><b>${R.yearly && total < 60 ? (total > 0 ? '1분 미만' : '0분') : fmtDur(total)}</b></div>
      <div class="kpi"><span>${R.yearly ? '모인 금액' : '번 돈'}</span><b>${won(earned)}</b></div>
      <div class="kpi"><span>공부한 날</span><b>${studied.length}/${days.length}일</b></div>
      <div class="kpi"><span>하루 평균</span><b>${studied.length ? fmtDur(total / studied.length) : '0분'}</b></div>
    </div>
  </div>
  ${R.yearly ? '' : '<div class="legend">' + legend + '</div>'}
  ${body}
  <p class="foot">${keyOf(n)} ${hm(n.getTime())} · 공부메이트 StudyMate v${APP_VERSION}</p>
</div></div>
<button class="print" onclick="window.print()">PDF로 저장</button>
</body></html>`;
  }
  async function exportReport(kind, yearOpt) {
    const R = reportRange(kind, yearOpt);
    /* 먼저 지면 배율을 재고(숨은 창에서 A4 한 장에 맞게), 그 배율을 넣은 HTML 을 만든다.
       연간 리포트는 여러 장으로 이어지므로 축소하지 않는다 (v1.6.3) */
    let fit = null;
    if (!R.yearly) {
      try { fit = await measureReportFit(buildReportHtml(kind, null, yearOpt)); } catch (e) { fit = null; }
    }
    const html = buildReportHtml(kind, fit, yearOpt);
    const name = `공부메이트-${R.yearly ? '연간' : (R.monthly ? '월간' : '주간')}리포트-${R.from}~${R.to}.pdf`;
    /* PC 앱: 바로 PDF 파일로 저장 */
    if (window.studymate && window.studymate.exportPdf) {
      try {
        const r = await window.studymate.exportPdf(html, name);
        if (r && r.saved) toast('PDF를 저장했어요');
        else if (r && r.error) toast('PDF를 만들지 못했어요');
      } catch (e) { toast('PDF를 만들지 못했어요'); }
      return;
    }
    /* 웹·폰: 리포트 화면을 새 창으로 열고 인쇄 → 'PDF로 저장' */
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
    const w = window.open(url, '_blank');
    if (!w) {
      const a = document.createElement('a');
      a.href = url; a.download = name.replace(/\.pdf$/, '.html');
      document.body.appendChild(a); a.click(); a.remove();
      toast('리포트를 내려받았어요 · 열어서 [PDF로 저장]을 눌러 주세요');
    } else {
      toast('리포트를 열었어요 · [PDF로 저장]을 누르면 돼요');
    }
    setTimeout(() => URL.revokeObjectURL(url), 120000);
  }

  function bindTimelapse() {
    const seg = $('tlSeg');
    if (seg) seg.addEventListener('click', (e) => {
      const b = e.target.closest('[data-tl]');
      if (!b) return;
      setTlMode(b.dataset.tl);
      toast(b.dataset.tl === 'off' ? '공부 플래너 카드를 껐어요' : b.dataset.tl === 'timeline' ? '공부를 멈추면 오늘 공부 플래너가 떠요' : '다음에 시작하면 플래너와 함께 카메라 타임랩스도 찍어요');
      if (b.dataset.tl !== 'camera' && tlStream) tlStopCamera();
      if (b.dataset.tl === 'camera' && S.timer.running) tlStartCamera();
    });
    document.addEventListener('click', (e) => {
      const r = e.target.closest('[data-report]');
      if (r) { e.preventDefault(); exportReport(r.dataset.report); }
    });
    const card = $('tlCard');
    if (card) card.addEventListener('click', (e) => {
      if (e.target.closest('#tlSave')) { saveTlVideo(); return; }
      if (e.target.closest('[data-tl-close]') || e.target === card) closeSessionCard();
    });
    /* Esc 로도 닫힌다 */
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && card && !card.hidden) closeSessionCard();
    });
    renderTlSeg();
  }

  /* ── 알림에 공부 시간 띄우기 (v1.4.7) — 웹·폰 전용, 이 기기 설정(동기화 안 함) ──
     폰에서 다른 앱을 써도 알림창에 '오늘 0시간 45분 · ₩7,891 · 14:05부터'가 떠 있다.
     웹 앱은 백그라운드에서 곧 멈추므로 숫자는 마지막 갱신값에 머물 수 있어 '시작 시각'을 함께 보여 준다.
     하나의 tag 로 조용히(silent) 덮어쓰고, 일시정지하면 닫는다. */
  const NOTI_KEY = 'studymate.noti.v1';
  const NOTI_TAG = 'studymate-live';
  const NOTI_EVERY = 15000;
  let notiShownAt = 0, notiShowing = false, notiSig = '';
  const notiSupported = () => SM_ANDROID || (!window.studymate && typeof Notification !== 'undefined' && 'serviceWorker' in navigator);
  function notiPref() { try { return localStorage.getItem(NOTI_KEY); } catch (e) { return null; } }
  function setNotiPref(v) { try { localStorage.setItem(NOTI_KEY, v); } catch (e) {} }
  /* 권한 상태 — 안드로이드 앱은 브라우저 대신 네이티브 알림 권한(POST_NOTIFICATIONS)을 본다 */
  const notiPerm = () => SM_ANDROID ? (androidHasNoti() ? 'granted' : 'default')
    : (typeof Notification !== 'undefined' ? Notification.permission : 'denied');
  const notiOn = () => notiSupported() && notiPref() === 'on' && notiPerm() === 'granted';

  async function notiReg() {
    try { return await navigator.serviceWorker.ready; } catch (e) { return null; }
  }
  function notiText() {
    const d = today();
    const sec = Math.floor(d.seconds || 0);
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
    const sid = activeSubjectId();
    const subj = sid === SUBJECT_ALL ? '자유공부' : ((subjectById(sid) || {}).name || '공부');
    const startAt = Number(S.timer.runningChangedAt) || 0;
    const since = startAt ? (() => { const t = new Date(startAt); return ` · ${pad(t.getHours())}:${pad(t.getMinutes())}부터`; })() : '';
    /* 포모도로 휴식 중에는 '공부 중' 대신 쉬는 중으로 (v1.6.0) */
    const p = pomoOn() ? pomoState() : null;
    if (p && p.phase === 'break') {
      const c = pomoClockText(p.left);
      return { title: '☕ 휴식 중', body: `${c.minText}:${c.secText} 남음 · 오늘 ${h}시간 ${pad(m)}분 · ${won(d.earned)}` };
    }
    return { title: `📚 공부 중 · ${subj}`, body: `오늘 ${h}시간 ${pad(m)}분 · ${won(d.earned)}${since}` };
  }
  let notiBusy = false;
  async function showLiveNoti(force) {
    if (SM_ANDROID) return;   /* 안드로이드 앱은 네이티브 서비스(StudyService)가 알림창을 맡는다 */
    if (!notiOn() || notiBusy) return;
    const t = notiText();
    const sig = t.title + '|' + t.body;
    if (!force && sig === notiSig && notiShowing) return;
    /* 한 번에 하나만 — 응답이 늦는 기기에서 매 틱 요청이 쌓이지 않게 */
    notiBusy = true;
    notiShownAt = Date.now();
    try {
      const reg = await notiReg();
      if (!reg || !reg.showNotification) return;
      await reg.showNotification(t.title, {
        body: t.body, tag: NOTI_TAG, renotify: false, silent: true, requireInteraction: true,
        icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', data: { url: location.href }
      });
      /* 그 사이 일시정지했으면 바로 닫는다 */
      if (!S.timer.running) { closeLiveNoti(); return; }
      notiShowing = true; notiSig = sig; notiShownAt = Date.now();
    } catch (e) { pushBugLog('[noti] ' + ((e && e.message) || e)); }
    finally { notiBusy = false; }
  }
  async function closeLiveNoti() {
    if (SM_ANDROID || !notiSupported()) return;
    notiShowing = false; notiSig = '';
    const reg = await notiReg();
    if (!reg || !reg.getNotifications) return;
    try { (await reg.getNotifications({ tag: NOTI_TAG })).forEach(n => n.close()); } catch (e) {}
  }
  /* loop() 에서 매 틱 부른다 — 15초마다만 실제로 갱신 */
  function notiTick(nowMs) {
    if (SM_ANDROID) { androidPushState(nowMs, false); return; }
    if (!notiOn()) { if (notiShowing) closeLiveNoti(); return; }
    if (S.timer.running) {
      if (nowMs - notiShownAt >= NOTI_EVERY || (!notiShowing && nowMs - notiShownAt >= 3000)) showLiveNoti();
    } else if (notiShowing) {
      closeLiveNoti();
    }
  }
  /* 알림 켜기 — 권한 요청은 반드시 버튼 클릭 안에서 */
  /* 권한 요청 — 예전 브라우저(콜백 방식)도 받는다 */
  /* 5초 안에 답이 없으면 'timeout' — 삼성 인터넷으로 설치한 앱은 허용 창을 띄우지 않고 멈춘다 (v1.4.12) */
  function askNotiPermission() {
    return new Promise((resolve) => {
      let done = false;
      const fin = (r) => { if (!done) { done = true; resolve(r); } };
      setTimeout(() => fin(Notification.permission === 'default' ? 'timeout' : Notification.permission), 5000);
      try {
        const p = Notification.requestPermission((r) => fin(r));
        if (p && typeof p.then === 'function') p.then(fin, () => fin(Notification.permission));
      } catch (e) { fin(Notification.permission); }
    });
  }
  const inStandaloneApp = () => { try { return window.matchMedia('(display-mode: standalone)').matches || !!navigator.standalone; } catch (e) { return false; } };
  /* 설치한 앱에서 허용 창이 안 뜰 때 — 같은 주소를 브라우저 탭으로 열어 거기서 허용 (권한은 주소마다라 앱에도 적용) */
  function openAllowInBrowser() {
    const url = location.origin + location.pathname + '?allowNoti=1';
    let w = null;
    try { w = window.open(url, '_blank'); } catch (e) { w = null; }
    if (!w) { try { location.href = url; } catch (e) {} }
  }
  function showAllowHelp(show) {
    const box = $('notiAllowHelp');
    if (box) box.hidden = !show;
  }
  async function enableNoti() {
    if (SM_ANDROID) return enableAndroidNoti();
    if (!notiSupported()) { toast('이 브라우저는 알림을 지원하지 않아요'); return false; }
    let perm = Notification.permission;
    if (perm === 'default') perm = await askNotiPermission();
    pushBugLog('[noti] permission ' + perm);
    if (perm !== 'granted') {
      setNotiPref('off');
      renderNotiSeg();
      if (perm === 'timeout') {
        showAllowHelp(true);
        toast(inStandaloneApp() ? '이 앱에서는 허용 창이 안 떠요 · [브라우저에서 허용하기]를 눌러 주세요' : '허용 창이 뜨지 않았어요 · 아래 안내를 봐 주세요');
        return false;
      }
      toast(perm === 'denied'
        ? '알림이 꺼져 있어요 · 아래 안내대로 폰 설정에서 알림을 허용해 주세요'
        : '알림 허용 창이 닫혔어요 · [켬]을 다시 누르고 [허용]을 골라 주세요');
      return false;
    }
    setNotiPref('on');
    showAllowHelp(false);
    renderNotiSeg();
    /* 켜진 걸 바로 확인할 수 있게 시험 알림 한 번 (공부 중이면 바로 공부 알림) */
    if (S.timer.running) showLiveNoti(true);
    else {
      try {
        const reg = await notiReg();
        if (reg && reg.showNotification) {
          await reg.showNotification('🔔 알림이 켜졌어요', { body: '공부를 시작하면 여기에 오늘 공부 시간이 떠요', tag: 'studymate-test', silent: true, icon: 'icons/icon-192.png' });
          setTimeout(async () => { try { (await reg.getNotifications({ tag: 'studymate-test' })).forEach(n => n.close()); } catch (e) {} }, 6000);
        }
      } catch (e) { pushBugLog('[noti] test ' + ((e && e.message) || e)); toast('알림을 띄우지 못했어요 · 앱을 다시 열어 주세요'); return false; }
    }
    toast('알림을 켰어요 · 공부하는 동안 알림창에 시간이 떠요');
    return true;
  }
  /* 폰 종류별로 알림 켜는 곳 */
  function notiHelpText() {
    if (SM_ANDROID) return '알림이 꺼져 있어요 — 폰 설정 → 애플리케이션 → 공부메이트 → 알림을 허용해 주세요. (설정의 [켬]을 누르면 권한 창이 바로 떠요)';
    const ua = navigator.userAgent || '';
    if (/iPhone|iPad|iPod/.test(ua)) return '알림이 꺼져 있어요 — 아이폰 설정 → 알림 → 공부메이트 → 알림 허용을 켜 주세요. (홈 화면에 추가한 앱에서만 알림이 돼요)';
    if (/SamsungBrowser/.test(ua)) return '알림이 꺼져 있어요 — 폰 설정 → 애플리케이션 → 삼성 인터넷(또는 공부메이트) → 알림 허용, 그리고 삼성 인터넷 → 설정 → 사이트 및 다운로드 → 알림에서 이 사이트를 허용해 주세요.';
    if (/Android/.test(ua)) return '알림이 꺼져 있어요 — 앱 아이콘을 길게 눌러 앱 정보 → 알림 허용을 켜거나, 크롬 주소창 왼쪽 아이콘 → 권한 → 알림 → 허용으로 바꿔 주세요.';
    return '알림이 꺼져 있어요 — 주소창 왼쪽 자물쇠(사이트 정보) → 알림 → 허용으로 바꿔 주세요.';
  }
  function disableNoti() {
    setNotiPref('off');
    closeLiveNoti();
    renderNotiSeg();
    if (SM_ANDROID) androidPushState(0, true);
    toast('알림을 껐어요');
  }
  function renderNotiSeg() {
    const row = $('notiRow');
    const hint = $('notiHint');
    if (!row) return;
    const sup = notiSupported();
    row.hidden = !sup; if (hint) hint.hidden = !sup;
    if ($('notiDiagRow')) $('notiDiagRow').hidden = !sup;
    if (!sup) return;
    const pref = notiPref();
    const perm = notiPerm();
    const on = pref === 'on' && perm === 'granted';
    row.querySelectorAll('[data-noti]').forEach(b => b.classList.toggle('on', pref !== null && (b.dataset.noti === 'on') === on));
    if (hint) hint.textContent = perm === 'denied'
      ? notiHelpText()
      : on ? '켬 — 공부하는 동안 알림창에 오늘 시간·번 돈이 떠요. 일시정지하면 사라져요.'
           : '끔 — 켜면 다른 앱을 써도 알림창에서 공부 시간을 볼 수 있어요.';
  }
  /* 🔍 알림 점검 (v1.4.10) — 폰에서 어디서 막히는지 한눈에 보이게, 시험 알림까지 띄워 본다 */
  async function runNotiDiag() {
    const out = $('notiDiag');
    if (!out) return;
    const ua = navigator.userAgent || '';
    const lines = [];
    const add = (k, v) => { lines.push(`${k}: ${v}`); out.textContent = lines.join('\n'); };
    out.hidden = false;
    if (SM_ANDROID) {
      let av = '';
      try { av = window.StudyMateAndroid.getAppVersion(); } catch (e) {}
      add('앱 버전', 'v' + APP_VERSION + ' · Android 앱 ' + av);
      add('실행', '안드로이드 앱 (네이티브 알림·플로팅)');
      add('알림 권한', androidHasNoti() ? '허용됨' : '아직 허용 안 됨 — [켬]을 누르면 권한 창이 떠요');
      add('다른 앱 위에 표시', androidHasOverlay() ? '허용됨' : '아직 허용 안 됨 — 설정 → 다른 앱 위에 띄우기 → [권한 열기]');
      add('미니 타이머 설정', androidFloatPref() === 'on' ? '켬' : androidFloatPref() === 'off' ? '끔' : '아직 안 고름');
      add('지금 상태', S.timer.running ? '공부 중 — 알림·플로팅은 앱이 직접 띄워요' : '쉬는 중');
      add('결론', '브라우저 알림 동의 창은 뜨지 않아요 — 위 권한만 허용되면 돼요');
      return;
    }
    add('앱 버전', 'v' + APP_VERSION);
    let standalone = false;
    try { standalone = window.matchMedia('(display-mode: standalone)').matches || !!navigator.standalone; } catch (e) {}
    add('실행', standalone ? '홈 화면에 설치한 앱' : '브라우저 탭');
    const sb = /SamsungBrowser\/([\d.]+)/.exec(ua), ch = /Chrome\/(\d+)/.exec(ua), an = /Android ([\d.]+)/.exec(ua);
    const br = sb ? '삼성 인터넷 ' + sb[1]
      : ch ? '크롬 ' + ch[1]
      : /Safari/.test(ua) ? '사파리' : '기타';
    add('브라우저', br + (an ? ' · 안드로이드 ' + an[1] : ''));
    add('알림 지원', typeof Notification !== 'undefined' ? '예' : '아니요');
    if (typeof Notification === 'undefined') return;
    const permKo = { granted: '허용됨', denied: '거부됨(폰·브라우저 설정에서 막힘)', default: '아직 안 물음' };
    add('알림 권한', permKo[Notification.permission] || Notification.permission);
    add('이 기기 설정', notiPref() === 'on' ? '켬' : notiPref() === 'off' ? '끔' : '아직 안 고름');
    let reg = null;
    try {
      reg = await Promise.race([navigator.serviceWorker.ready, new Promise((_, rj) => setTimeout(() => rj(new Error('5초 안에 준비 안 됨')), 5000))]);
      add('서비스워커', reg && reg.active ? '준비됨' : '없음');
    } catch (e) { add('서비스워커', '문제 — ' + ((e && e.message) || e)); }
    if (Notification.permission === 'default') {
      add('권한 요청', '요청하는 중…');
      const r = await askNotiPermission();
      lines.pop(); add('권한 요청 결과', r === 'timeout' ? '허용 창이 뜨지 않음 (5초 무응답)' : (permKo[r] || r));
      if (r === 'timeout') { showAllowHelp(true); add('결론', '이 앱에서는 허용 창이 안 떠요 — 아래 [브라우저에서 허용하기]를 눌러 브라우저에서 한 번 허용해 주세요'); return; }
    }
    if (Notification.permission !== 'granted') { add('결론', '알림 권한이 허용되지 않았어요 — 위 안내대로 폰 설정에서 허용해 주세요'); return; }
    if (!reg || !reg.showNotification) { add('결론', '서비스워커가 없어 알림을 띄울 수 없어요 — 앱을 완전히 닫았다 다시 열어 주세요'); return; }
    try {
      await reg.showNotification('🔍 공부메이트 알림 점검', { body: '이 알림이 보이면 정상이에요', tag: 'studymate-test', silent: false, icon: 'icons/icon-192.png' });
      const shown = await reg.getNotifications({ tag: 'studymate-test' });
      add('시험 알림', shown.length ? '띄움 ✓ (알림창을 확인해 보세요)' : '띄웠지만 목록에 없음 — 폰의 앱 알림 채널이 꺼져 있을 수 있어요');
      add('결론', shown.length ? '알림이 동작해요 — [켬]을 눌러 두면 공부할 때 시간이 떠요' : '폰 설정 → 앱 → 공부메이트(또는 크롬) → 알림의 세부 항목도 모두 켜 주세요');
    } catch (e) {
      add('시험 알림', '실패 — ' + ((e && (e.name + ': ' + e.message)) || e));
      add('결론', '알림을 띄우지 못했어요 — 이 화면을 캡처해 알려 주세요');
    }
  }

  /* 처음 시작을 누를 때 한 번 묻는다 */
  function maybeAskNoti() {
    if (!notiSupported() || notiPref() !== null || notiPerm() === 'denied') return;
    const box = $('askNoti');
    if (box) box.hidden = false;
  }
  /* ─────────────── 안드로이드 앱(APK) 브릿지 (2026-12-26) ───────────────
     window.StudyMateAndroid 가 있는 APK 안에서만 돈다 — 일반 웹·PC 앱에서는 아무 것도 하지 않는다.
     - 상단 알림창: 네이티브 서비스가 맡는다 (브라우저 알림 동의 창 없음)
     - 다른 앱 위 미니 타이머: 설정의 [다른 앱 위에 띄우기] 토글 + 알림창 버튼
     - 1초마다 상태(JSON)를 네이티브에 넘겨 알림·플로팅 숫자를 실제 타이머와 맞춘다 */
  const ANDROID_FLOAT_KEY = 'studymate.android.float.v1';
  let smLastSig = '', smLastPush = 0, smLastTheme = '';
  function androidFloatPref() { try { return localStorage.getItem(ANDROID_FLOAT_KEY); } catch (e) { return null; } }
  function setAndroidFloatPref(v) { try { localStorage.setItem(ANDROID_FLOAT_KEY, v); } catch (e) {} }
  const androidFloating = () => SM_ANDROID && androidFloatPref() === 'on';
  function androidHasOverlay() { try { return !!window.StudyMateAndroid.hasOverlayPermission(); } catch (e) { return false; } }
  function androidHasNoti() { try { return !!window.StudyMateAndroid.hasNotificationPermission(); } catch (e) { return false; } }
  function androidStateObj() {
    const d = today();
    const sid = activeSubjectId();
    const subj = sid === SUBJECT_ALL ? '자유공부' : ((subjectById(sid) || {}).name || '공부');
    const p = pomoOn() ? pomoState() : null;
    const running = !!S.timer.running;
    return {
      running: running,
      pomo: !!p,
      phase: p ? p.phase : '',
      subject: subj,
      todaySeconds: Math.floor(Number(d.seconds) || 0),
      earned: Math.floor(Number(d.earned) || 0),
      startAt: Number(S.timer.runningChangedAt) || 0,
      stateAt: Date.now(),
      notiOn: !!(notiPref() === 'on' && androidHasNoti()),
      floating: androidFloating(),
      theme: S.settings.theme === 'dark' ? 'dark' : 'light',
      pomoLeft: p ? Math.max(0, Math.round(Number(p.left) || 0)) : 0,
      pomoTotal: p ? Math.round(pomoPhaseSec(p.phase)) : 0
    };
  }
  /* 타이머 상태를 네이티브로 넘긴다 — 바뀐 게 없고 쉬는 중이면 건너뛴다 */
  function androidPushState(nowMs, force) {
    if (!SM_ANDROID) return;
    try {
      const s = androidStateObj();
      const sig = [s.running, s.phase, s.subject, s.todaySeconds, s.earned, s.startAt, s.notiOn, s.floating, s.theme, s.pomoLeft].join('|');
      const now = Number(nowMs) || Date.now();
      if (!force && sig === smLastSig && (!s.running || now - smLastPush < 5000)) return;
      smLastSig = sig; smLastPush = now;
      if (s.theme !== smLastTheme) { smLastTheme = s.theme; try { window.StudyMateAndroid.setTheme(s.theme); } catch (e) {} }
      window.StudyMateAndroid.updateStudyState(JSON.stringify(s));
    } catch (e) {}
  }
  /* 앱의 '켬' → 안드로이드 알림 권한 창을 띄우고, [허용]을 고르면 켜진다 (브라우저 동의 창 없음) */
  async function enableAndroidNoti() {
    if (!androidHasNoti()) {
      try { window.StudyMateAndroid.requestNotificationPermission(); } catch (e) {}
      const ok = await new Promise((resolve) => {
        let n = 0;
        const t = setInterval(() => {
          n += 1;
          if (androidHasNoti()) { clearInterval(t); resolve(true); }
          else if (n >= 60) { clearInterval(t); resolve(false); }
        }, 250);
      });
      if (!ok) {
        setNotiPref('off');
        renderNotiSeg();
        toast('알림 권한이 허용되지 않았어요 · 폰 설정 → 애플리케이션 → 공부메이트 → 알림을 켜 주세요');
        return false;
      }
    }
    setNotiPref('on');
    showAllowHelp(false);
    renderNotiSeg();
    androidPushState(0, true);
    toast(S.timer.running ? '알림을 켰어요 · 공부하는 동안 알림창에 오늘 시간이 떠요' : '알림을 켰어요 · 공부를 시작하면 알림창에 오늘 시간이 떠요');
    return true;
  }
  function renderFloatSeg() {
    if (!SM_ANDROID) return;
    const row = $('floatRow');
    if (!row) return;
    const pref = androidFloatPref();
    row.querySelectorAll('[data-float]').forEach(b => b.classList.toggle('on', pref !== null && (b.dataset.float === 'on') === (pref === 'on')));
    const hint = $('floatHint');
    const perm = androidHasOverlay();
    const on = pref === 'on';
    if (hint) {
      hint.hidden = false;
      hint.textContent = !on
        ? '켜면 공부하는 동안 다른 앱 위에 작은 미니 타이머가 떠 있어요.'
        : perm
          ? '켬 — 공부를 시작하면 다른 앱 위에 미니 타이머가 떠요. 알림창의 [미니 타이머 끄기]로도 끌 수 있어요.'
          : '아직 「다른 앱 위에 표시」 권한이 없어요. 아래 버튼으로 권한을 허용하고 돌아오면 바로 떠요.';
    }
    const btn = $('floatPermBtn');
    if (btn) btn.hidden = perm;
  }
  function bindAndroid() {
    if (!SM_ANDROID) return;
    document.documentElement.classList.add('is-android');
    /* 네이티브에 남아 있는 설정과 맞춘다 (알림창 버튼·미니 타이머 ×로 껐을 때) */
    try {
      const np = window.StudyMateAndroid.getFloatingPref();
      if ((np === 'on' || np === 'off') && androidFloatPref() !== np) setAndroidFloatPref(np);
    } catch (e) {}
    const row = $('floatRow');
    if (row) row.addEventListener('click', (e) => {
      const b = e.target.closest('[data-float]');
      if (!b) return;
      if (b.dataset.float === 'on') {
        setAndroidFloatPref('on');
        if (!androidHasOverlay()) {
          try { window.StudyMateAndroid.requestOverlayPermission(); } catch (err) {}
          toast('「다른 앱 위에 표시」를 허용하고 돌아와 주세요');
        } else {
          toast(S.timer.running ? '다른 앱 위에 띄우기를 켰어요' : '다른 앱 위에 띄우기를 켰어요 · 공부를 시작하면 떠요');
        }
      } else {
        setAndroidFloatPref('off');
        toast('다른 앱 위에 띄우기를 껐어요');
      }
      renderFloatSeg();
      androidPushState(0, true);
    });
    if ($('floatPermBtn')) $('floatPermBtn').addEventListener('click', () => {
      try { window.StudyMateAndroid.requestOverlayPermission(); } catch (e) {}
    });
    /* 네이티브 → 웹: 알림창 버튼·미니 타이머 ×·길게 누르기로 켜고 끌 때 */
    window.__smAndroidFloating = function (on) {
      setAndroidFloatPref(on ? 'on' : 'off');
      renderFloatSeg();
      androidPushState(0, true);
    };
    /* 앱으로 돌아올 때마다(권한 허용 뒤 포함) 권한·설정을 다시 읽는다 */
    window.__smAndroidRefresh = function () {
      renderFloatSeg();
      renderNotiSeg();
      androidPushState(0, true);
    };
    /* 뒤로가기: 열린 시트가 있으면 닫는다 (없으면 앱을 뒤로 보낸다) */
    window.__smHandleBack = function () {
      try { if (sheetsOpen()) { closeSheets(); return true; } } catch (e) {}
      return false;
    };
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') androidPushState(0, true);
      else { renderFloatSeg(); renderNotiSeg(); androidPushState(0, true); }
    });
    renderFloatSeg();
  }

  function bindNoti() {
    if ($('notiAllowBtn')) $('notiAllowBtn').addEventListener('click', (e) => { e.preventDefault(); openAllowInBrowser(); });
    /* 브라우저 탭에서 ?allowNoti=1 로 열렸으면: 허용 안내 창을 바로 띄운다 (버튼을 눌러야 허용 창이 뜬다) */
    try {
      if (!SM_ANDROID && new URLSearchParams(location.search).get('allowNoti') === '1' && notiSupported() && Notification.permission !== 'granted') {
        const box = $('askNoti');
        if (box) {
          const t = box.querySelector('#askNotiTitle'); if (t) t.textContent = '여기서 알림을 허용해 주세요';
          box.hidden = false;
        }
      }
      if (!SM_ANDROID && new URLSearchParams(location.search).get('allowNoti') === '1' && notiSupported() && Notification.permission === 'granted') {
        setNotiPref('on');
        setTimeout(() => toast('알림이 허용돼 있어요 · 홈 화면의 공부메이트 앱으로 돌아가면 돼요'), 600);
      }
    } catch (e) {}
    const row = $('notiRow');
    if (row) row.addEventListener('click', (e) => {
      const b = e.target.closest('[data-noti]');
      if (!b) return;
      if (b.dataset.noti === 'on') enableNoti(); else disableNoti();
    });
    const box = $('askNoti');
    if (box) box.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-ask-noti]');
      if (!b) { if (e.target === box) box.hidden = true; return; }
      box.hidden = true;
      if (b.dataset.askNoti === 'on') await enableNoti();
      else { setNotiPref('off'); renderNotiSeg(); toast('설정에서 언제든 켤 수 있어요'); }
    });
    if ($('notiDiagBtn')) $('notiDiagBtn').addEventListener('click', (e) => { e.preventDefault(); runNotiDiag(); });
    if ($('notiDiagCopy')) $('notiDiagCopy').addEventListener('click', async (e) => {
      e.preventDefault();
      const t = ($('notiDiag') || {}).textContent || '';
      toast(t && await copyText(t) ? '점검 결과를 복사했어요' : '먼저 [알림 점검]을 눌러 주세요');
    });
    /* 다른 앱으로 넘어가는 순간 최신 숫자로 한 번 더 */
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && S.timer.running) showLiveNoti(true);
    });
    renderNotiSeg();
  }

  /* ── 접었을 때 항상 위에 (v1.4.6) — PC 앱 전용, 이 기기 설정(동기화 안 함) ── */
  let askTopDone = null;
  function askMiniOnTop(after) {
    const box = $('askTop');
    if (!box) { if (after) after(); return; }
    askTopDone = after || null;
    box.hidden = false;
    const yes = box.querySelector('[data-ask-top="on"]');
    if (yes) yes.focus({ preventScroll: true });
  }
  function closeAskTop() {
    const box = $('askTop');
    if (box) box.hidden = true;
    askTopDone = null;
  }
  async function setMiniOnTop(on, quiet) {
    if (!(window.studymate && window.studymate.setMiniOnTop)) return;
    try { await window.studymate.setMiniOnTop(!!on); } catch (e) {}
    renderMiniTopSeg(!!on);
    if (!quiet) toast(on ? '접으면 다른 창 위에도 계속 떠요' : '접은 위젯이 다른 창에 가려질 수 있어요');
  }
  function renderMiniTopSeg(v) {
    const seg = $('miniTopSeg');
    if (!seg) return;
    seg.querySelectorAll('[data-mini-top]').forEach(b => b.classList.toggle('on', v !== null && (b.dataset.miniTop === 'on') === v));
    const hint = $('miniTopHint');
    if (hint) hint.textContent = v === null
      ? '아직 고르지 않았어요 — 처음 접을 때 물어볼게요. (그 전까지는 켬)'
      : (v ? '켬 — 접은 위젯이 다른 창·전체 화면 위에도 계속 보여요.'
           : '끔 — 접은 위젯이 다른 창에 가려질 수 있어요. (고정을 켜면 고정대로)');
  }
  async function refreshMiniTopSeg() {
    if (!(window.studymate && window.studymate.getMiniOnTop)) return;
    let v = null;
    try { v = await window.studymate.getMiniOnTop(); } catch (e) {}
    renderMiniTopSeg(typeof v === 'boolean' ? v : null);
  }
  /* ── 컴퓨터 켜면 자동 실행 (v1.4.20) — PC 앱 전용, 트레이 메뉴와 같은 값을 본다 ── */
  let autoStartRendering = false;
  async function refreshAutoStartSeg() {
    if (!(window.studymate && window.studymate.getAutoStart)) { renderAutoStartSeg(null); return; }
    let st = null;
    try { st = await window.studymate.getAutoStart(); } catch (e) { st = null; }
    renderAutoStartSeg(st && st.supported === false ? null : (st ? !!st.openAtLogin : null));
  }
  function renderAutoStartSeg(v) {
    const seg = $('autoStartSeg');
    const row = $('autoStartRow');
    const hint = $('autoStartHint');
    /* 웹·모바일에는 .desk-only 로 이미 숨어 있고, 지원하지 않는 환경에서는 한 번 더 숨긴다 */
    if (row) row.hidden = v === null;
    if (hint) hint.hidden = v === null;
    if (seg) seg.querySelectorAll('[data-auto-start]').forEach(b =>
      b.classList.toggle('on', v !== null && (b.dataset.autoStart === 'on') === v));
    if (hint && v !== null) hint.textContent = v
      ? '켬 — 컴퓨터를 켜면 공부메이트가 저절로 떠요.'
      : '끔 — 필요할 때 직접 켜요.';
  }
  async function setAutoStart(on) {
    if (!(window.studymate && window.studymate.setAutoStart)) return;
    if (autoStartRendering) return;
    autoStartRendering = true;
    let st = null;
    try { st = await window.studymate.setAutoStart(!!on); } catch (e) { st = null; }
    autoStartRendering = false;
    const v = st && typeof st.openAtLogin === 'boolean' ? st.openAtLogin : null;
    renderAutoStartSeg(v);
    toast(v ? '컴퓨터를 켜면 공부메이트가 저절로 떠요' : '자동 실행을 껐어요');
  }
  function bindAutoStart() {
    const seg = $('autoStartSeg');
    if (seg) seg.addEventListener('click', (e) => {
      const b = e.target.closest('[data-auto-start]');
      if (b) setAutoStart(b.dataset.autoStart === 'on');
    });
    /* 트레이 메뉴에서 바꿔도 설정 화면의 켬·끔이 따라온다 */
    if (window.studymate && window.studymate.onAutoStartChanged) {
      try { window.studymate.onAutoStartChanged((v) => renderAutoStartSeg(!!v)); } catch (e) {}
    }
  }

  function bindMiniTop() {
    const seg = $('miniTopSeg');
    if (seg) seg.addEventListener('click', (e) => {
      const b = e.target.closest('[data-mini-top]');
      if (b) setMiniOnTop(b.dataset.miniTop === 'on');
    });
    const box = $('askTop');
    if (box) {
      box.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-ask-top]');
        if (!b) {
          /* 카드 밖(어두운 곳)을 누르면 고르지 않고 닫는다 — 접지도 않는다 */
          if (e.target === box) closeAskTop();
          return;
        }
        const after = askTopDone;
        await setMiniOnTop(b.dataset.askTop === 'on', true);
        closeAskTop();
        toast('설정에서 언제든 바꿀 수 있어요');
        if (after) after();
      });
      box.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeAskTop(); }
      });
    }
  }

  /* ─────────────── 기기 간 자동 동기화 (v1.4.0) ───────────────
     노트북(.exe)·폰·패드가 같은 '동기화 코드'로 Supabase 파일 한 줄을 함께 쓴다.
       · 저장할 때마다 2초 더바운스로 올리고(타이머 중에는 15초에 한 번),
       · 앱 시작·탭 복귀·18초마다 내려와 더 새로운 쪽을 반영한다.
       · 이 기기에서 타이머가 도는 중이면 내려온 자료가 '오늘 시간'을 줄이지 못한다.
     동기화 코드는 기기마다 다를 수 있으므로 이 기기(localStorage)에만 둔다. */
  const SYNC_URL = 'https://vvepmaiqhahiwyqlefow.supabase.co';
  const SYNC_KEY = 'sb_publishable_4R8yyKDUkFrqwtbTilHNCw_kc80HI4y';
  const SYNC_CFG_KEY = 'studymate.sync.v1';
  const SYNC_PUSH_DELAY = 2000;      // 손이 멈춘 뒤 2초
  const SYNC_PUSH_RUNNING = 5000;    // 타이머가 도는 동안에는 5초에 한 번 — 폰에서 잰 시간이 PC에 몇 초 안에 보이게 (v1.4.7, 예전 15초)
  const SYNC_PULL_MS = 5000;         // 5초마다 내려받기 — 시작/일시정지를 누르면 다른 기기도 몇 초 안에 따른다
  const SYNC_PULL_EVERY = SYNC_PULL_MS;   // (예전 이름 · 호환용)
  const SYNC_MIN_CODE = 4;

  /* 이 기기 고유 ID — 타이머를 마지막으로 시작/정지한 기기(ownerId)를 구분하는 데 쓴다.
     동기화 코드와 마찬가지로 이 기기의 localStorage 에만 두고 서버에는 상태와 함께 실린다. */
  const DEVICE_KEY = 'studymate.device.v1';
  const MY_DEVICE = (() => {
    try {
      let id = localStorage.getItem(DEVICE_KEY);
      if (!id || id.length < 6) {
        id = 'dev-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
        localStorage.setItem(DEVICE_KEY, id);
      }
      return id;
    } catch (e) { return 'dev-unknown'; }
  })();

  let syncCfg = { code: '', lastOkAt: 0 };
  let syncPushTimer = 0, syncPulling = false, syncBusy = false, syncState = 'off';
  let syncPullTimer = 0;   // 5초 내려받기 타이머 (코드를 '연결'한 순간부터 돈다)
  let lastCloudAt = 0;   // 마지막으로 받아 본 클라우드 버전 시각

  const syncOn = () => !!(syncCfg.code && syncCfg.code.length >= SYNC_MIN_CODE);

  /* 5초마다 내려받기 — 앱을 켠 뒤에 처음 코드를 '연결'한 기기도 바로 돌기 시작해야 한다.
     (예전에는 앱을 켤 때 이미 코드가 있던 기기에만 타이머가 붙었다 — v1.4.1 수정) */
  function startSyncPullLoop() {
    if (syncPullTimer || !syncOn()) return;
    syncPullTimer = setInterval(() => { syncPull(); }, SYNC_PULL_MS);
  }

  function loadSyncCfg() {
    try {
      const raw = localStorage.getItem(SYNC_CFG_KEY);
      if (!raw) return;
      const o = JSON.parse(raw) || {};
      if (typeof o.code === 'string') syncCfg.code = o.code.slice(0, 64);
      if (Number.isFinite(Number(o.lastOkAt))) syncCfg.lastOkAt = Number(o.lastOkAt);
    } catch (e) {}
    syncState = syncOn() ? 'idle' : 'off';
  }
  function saveSyncCfg() {
    try {
      localStorage.setItem(SYNC_CFG_KEY, JSON.stringify({ code: syncCfg.code, lastOkAt: syncCfg.lastOkAt }));
    } catch (e) {}
    /* PC 앱: 내장 화면·웹 화면이 같은 코드를 보도록 앱 데이터 폴더에도 적는다 (v1.4.4) */
    try {
      if (window.studymate && window.studymate.saveSync) {
        window.studymate.saveSync({ code: syncCfg.code, lastOkAt: syncCfg.lastOkAt });
      }
    } catch (e) {}
  }
  /* PC 앱의 공용 동기화 코드 파일을 읽어 이 화면에 맞춘다 (v1.4.4)
     - 파일에 코드가 있으면 그쪽이 기준(다른 출처 화면에서 연결·해제한 것도 따른다)
     - 파일이 비어 있고 이 화면에만 코드가 있으면 파일로 올려 둔다 */
  async function loadDesktopSyncCfg() {
    if (!(window.studymate && window.studymate.loadSync)) return;
    let f = null;
    try { f = await window.studymate.loadSync(); } catch (e) { f = null; }
    if (f && typeof f.code === 'string') {
      const code = normSyncCode(f.code);
      if (code !== syncCfg.code) {
        syncCfg.code = code;
        syncCfg.lastOkAt = Math.max(Number(f.lastOkAt) || 0, code ? syncCfg.lastOkAt : 0);
        try { localStorage.setItem(SYNC_CFG_KEY, JSON.stringify({ code: syncCfg.code, lastOkAt: syncCfg.lastOkAt })); } catch (e) {}
      }
    } else if (syncCfg.code) {
      saveSyncCfg();
    }
    syncState = syncOn() ? 'idle' : 'off';
  }
  function normSyncCode(v) {
    return String(v == null ? '' : v).trim().toLowerCase().replace(/\s+/g, '-').slice(0, 64);
  }

  /* Supabase RPC — apikey(공개 키) + 코드. 코드를 아는 기기만 자기 줄을 읽고 쓴다. */
  async function rpc(fn, body, opts) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    try {
      const res = await fetch(SYNC_URL + '/rest/v1/rpc/' + fn, {
        method: 'POST',
        headers: {
          'apikey': SYNC_KEY,
          'Authorization': 'Bearer ' + SYNC_KEY,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(body),
        signal: ctrl.signal,
        keepalive: !!(opts && opts.keepalive)
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const text = await res.text();
      return text ? JSON.parse(text) : null;
    } finally {
      clearTimeout(timer);
    }
  }

  /* ─────────────── 오류 제보 (v1.4.3 · v1.6.1 중계 교체) ───────────────
     v1.6.1부터는 Supabase RPC 대신 Google Apps Script 웹 앱(중계)으로 POST 한다 —
     중계가 Neon DB(public.studymate_bug_reports)에 한 줄 넣는다. 담기는 것은 버전·실행 환경·화면 크기·
     최근 오류 20줄(2KB)·동기화 코드 앞뒤 2글자뿐 — 전체 코드·과목 이름·할 일·공부 기록은 절대 싣지 않는다.
     보내기 실패(오프라인·서버 오류)면 내용을 클립보드에 복사하고 메일로 보내 달라고 안내한다. */
  const BUG_RELAY_URL = 'https://script.google.com/macros/s/AKfycbxz9CT7Ap23DyfA6wUVD3lAFVL8q4a8aH8P0q5ypVOaOo-ZwTUn6LzqsQUWRLSd5H1z/exec';  // 오류 제보 중계 (Google Apps Script 웹 앱 /exec)
  const BUG_FORM_URL = '';   // 예비 제보 폼 주소가 생기면 여기에 (없으면 열지 않는다)
  const BUG_MAIL_TO = '';    // 제보 받을 메일 주소 (비워 두면 받는 사람 없이 메일 앱만 연다)
  const BUG_DUP_MS = 30000;
  const BUG_LOG_BYTES = 2048;
  let bugLast = { sig: '', at: 0 };
  let bugSending = false;

  function bugRuntime() {
    if (window.studymate) return 'electron-win';
    if (SM_ANDROID) return 'android';
    try { if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) return 'pwa'; } catch (e) {}
    return 'web';
  }
  function bugScreen() {
    const s = window.screen || {};
    const dpr = Math.round((window.devicePixelRatio || 1) * 100) / 100;
    return `${s.width || 0}x${s.height || 0} dpr${dpr} win${window.innerWidth || 0}x${window.innerHeight || 0}`;
  }
  function bugCodeMasked() {
    const c = (syncCfg && syncCfg.code) || '';
    if (c.length < SYNC_MIN_CODE) return '';
    return c.slice(0, 2) + '…' + c.slice(-2);
  }
  /* 최근 오류 줄 — 혹시 동기화 코드가 섞여 있으면 가리고, 뒤에서부터 2KB 까지만 */
  function bugLogText() {
    const code = (syncCfg && syncCfg.code) || '';
    let lines = bugLogs.slice(-BUG_LOG_MAX).map(l => (code.length >= SYNC_MIN_CODE ? l.split(code).join(bugCodeMasked()) : l));
    const enc = (s) => new Blob([s]).size;
    while (lines.length && enc(lines.join('\n')) > BUG_LOG_BYTES) lines.shift();
    return lines.join('\n');
  }
  function bugPayload() {
    return {
      p_version: (typeof APP_VERSION === 'string' && APP_VERSION) || window.STUDYMATE_VERSION || '',
      p_runtime: bugRuntime(),
      p_screen: bugScreen(),
      p_summary: String($('bugSummary').value || '').trim().slice(0, 100),
      p_steps: String($('bugSteps').value || '').trim().slice(0, 2000),
      p_logs: bugLogText(),
      p_contact: String($('bugContact').value || '').trim().slice(0, 80),
      p_code_masked: bugCodeMasked()
    };
  }
  function bugText(p) {
    return [
      `[공부메이트 오류 제보]`,
      `증상: ${p.p_summary}`,
      p.p_steps ? `재현 방법:\n${p.p_steps}` : '',
      p.p_contact ? `연락처: ${p.p_contact}` : '',
      `---`,
      `버전: v${p.p_version} · 환경: ${p.p_runtime}`,
      `화면: ${p.p_screen}`,
      p.p_code_masked ? `동기화 코드: ${p.p_code_masked}` : '',
      p.p_logs ? `최근 오류:\n${p.p_logs}` : '최근 오류: 없음'
    ].filter(Boolean).join('\n');
  }

  function renderBugInfo() {
    if (!$('bugVer')) return;
    $('bugVer').textContent = 'v' + APP_VERSION;
    $('bugRuntime').textContent = ({ 'electron-win': 'PC 앱 (Windows)', pwa: '설치한 앱 (PWA)', web: '웹 브라우저' })[bugRuntime()] || bugRuntime();
    $('bugScreen').textContent = bugScreen();
    $('bugLogCount').textContent = bugLogs.length ? `${bugLogs.length}줄` : '없음';
    updateBugCount();
  }
  function updateBugCount() {
    const n = String(($('bugSummary') || {}).value || '').length;
    if ($('bugSummaryCount')) $('bugSummaryCount').textContent = `${n}/100`;
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(text); return true; }
    } catch (e) {}
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) { return false; }
  }
  /* PC 앱에서는 window.open → main 이 기본 앱으로 넘긴다. 브라우저에서는 mailto 를 그 자리에서 연다. */
  function openOutside(url) {
    if (!url) return;
    if (window.studymate || /^https?:/.test(url)) { try { window.open(url, '_blank', 'noopener'); } catch (e) {} return; }
    try { window.location.href = url; } catch (e) {}
  }
  function bugMailURL(p) {
    const subject = `[공부메이트 v${p.p_version}] ${p.p_summary || '오류 제보'}`;
    const body = bugText(p).slice(0, 1800);
    return `mailto:${encodeURIComponent(BUG_MAIL_TO)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  }
  function bugNeedSummary() {
    if (String($('bugSummary').value || '').trim()) return false;
    toast('증상 요약을 한 줄 적어 주세요');
    $('bugSummary').focus();
    return true;
  }
  function clearBugForm() {
    ['bugSummary', 'bugSteps', 'bugContact'].forEach(id => { if ($(id)) $(id).value = ''; });
    updateBugCount();
  }

  /* 중계(Apps Script 웹 앱)로 제보 한 건을 보낸다.
     Content-Type 을 text/plain 으로 두면 브라우저가 OPTIONS 프리플라이트 없이 바로 POST 하고,
     중계는 본문 JSON 을 그대로 읽는다. Apps Script 는 응답을 302 로 넘기므로 redirect: 'follow'.
     20초 안에 답이 없으면 멈추고 클립보드·메일 안내로 넘어간다. */
  async function sendBugToRelay(p) {
    if (!BUG_RELAY_URL) throw new Error('relay_not_configured');
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 20000);
    try {
      const res = await fetch(BUG_RELAY_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          version: p.p_version,
          runtime: p.p_runtime,
          screen: p.p_screen,
          summary: p.p_summary,
          steps: p.p_steps,
          logs: p.p_logs,
          contact: p.p_contact,
          code_masked: p.p_code_masked
        }),
        redirect: 'follow',
        signal: ctrl.signal
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const text = await res.text();
      let out = null;
      try { out = text ? JSON.parse(text) : null; } catch (e) {}
      if (out && out.ok === false) throw new Error(out.error || 'relay_error');
      return out;
    } finally {
      clearTimeout(timer);
    }
  }

  async function sendBug() {
    if (bugSending || bugNeedSummary()) return;
    const p = bugPayload();
    const sig = JSON.stringify([p.p_summary, p.p_steps, p.p_contact]);
    if (sig === bugLast.sig && Date.now() - bugLast.at < BUG_DUP_MS) {
      toast('방금 같은 내용을 보냈어요 · 잠시 뒤에 다시 보내 주세요');
      return;
    }
    bugSending = true;
    const btn = $('bugSend');
    if (btn) { btn.disabled = true; btn.textContent = '보내는 중…'; }
    try {
      if (navigator.onLine === false) throw new Error('offline');
      await sendBugToRelay(p);
      bugLast = { sig, at: Date.now() };
      toast('제보 고마워요! 순서대로 확인할게요');
      clearBugForm();
      closeSheets();
    } catch (err) {
      pushBugLog(`[bug_relay] ${(err && err.message) || err}`);
      const copied = await copyText(bugText(p));
      toast(copied ? '복사했어요. 메일로 보내 주세요' : '보내지 못했어요 · 복사해서 메일로 보내기를 눌러 주세요');
      if (BUG_FORM_URL) openOutside(BUG_FORM_URL);
    } finally {
      bugSending = false;
      if (btn) { btn.disabled = false; btn.textContent = '제보 보내기'; }
    }
  }
  async function mailBug() {
    if (bugNeedSummary()) return;
    const p = bugPayload();
    const copied = await copyText(bugText(p));
    toast(copied ? '복사했어요 · 메일 앱에 붙여 넣어 보내 주세요' : '메일 앱을 열게요');
    openOutside(bugMailURL(p));
  }
  function bindBugSheet() {
    const form = $('bugForm');
    if (!form) return;
    form.addEventListener('submit', (e) => { e.preventDefault(); sendBug(); });
    $('bugMail').addEventListener('click', (e) => { e.preventDefault(); mailBug(); });
    $('bugSummary').addEventListener('input', updateBugCount);
  }

  /* 공부 기록·과목·메모가 하나라도 들어 있는가 (반짝 빈 자료와 구분) */
  function hasStudyData(st) {
    if (!st || typeof st !== 'object') return false;
    const terms = st.terms || {};
    const inTerms = Object.keys(terms).some(id => {
      const t = terms[id] || {};
      if (Array.isArray(t.subjects) && t.subjects.length) return true;
      if (Array.isArray(t.freeTodos) && t.freeTodos.length) return true;
      const d = t.days || {};
      return Object.keys(d).some(k => (Number((d[k] || {}).seconds) || 0) > 0);
    });
    if (inTerms) return true;
    return (Array.isArray(st.memos) && st.memos.length > 0) || (Array.isArray(st.goals) && st.goals.length > 0);
  }

  /* 내려온 자료를 반영하되, 이 기기에서 돌고 있는 타이머의 오늘 시간은 줄이지 않는다 */
  function absorbRemote(remote) {
    const mine = S;
    const next = merge(unionStates(remote, mine));   // 상대(새 것) 기준 + 이 기기 것 합치기
    next.timer = pickTimer(mine, remote);            // 시작/정지는 '더 최근에 누른 기기'를 따른다
    if (next.timer.runningChangedAt > (Number(mine.timer.runningChangedAt) || 0)) {
      const subj = remoteActiveSubject(remote);
      if (subj) next.activeTerm && next.terms[next.activeTerm] && (next.terms[next.activeTerm].activeSubject = subj);
    }
    next.updatedAt = Math.max(Number(remote && remote.updatedAt) || 0, Number(mine.updatedAt) || 0);
    lastCloudAt = Math.max(lastCloudAt, Number(remote && remote.updatedAt) || 0);
    S = next;
    lastContentSig = sigOf(S);   // 받은 것을 그대로 되올리지 않는다 (기기끼리 핑퐁 방지)
    settingsSig = JSON.stringify(S.settings || {});
    save(true);                  // 받은 자료를 이 기기에 바로 남긴다 (앱을 꺼도 유지)
    refreshAll();
    /* 이 기기가 더 많은 시간을 갖고 있으면(상대는 아직 안 올렸다) 짧게 올려서
       상대 화면도 같은 숫자가 되게 한다 — 예: 한쪽에서 일시정지한 직후 */
    if (syncOn() && todaySecondsOf(S) > todaySecondsOf(remote) + 1) scheduleSyncPush();
  }

  /* 타이머 상태 선택 — 리모트가 이 기기보다 '나중에' 시작/정지를 눌렀으면 그쪽을 따른다.
  /* 타이머 상태 선택 — 리모트가 이 기기보다 '나중에' 시작/정지를 눌렀으면 그쪽을 따른다.
     공부 시간(초)은 unionStates 가 날짜·과목마다 Math.max 로 합치므로, 두 기기가
     같은 시작을 기준으로 조금씩 다르게 센 초가 더해져 2배가 되는 일은 없다. */
  function pickTimer(mine, remote) {
    const m = (mine && mine.timer) || {};
    const r = (remote && remote.timer) || {};
    const mAt = Number(m.runningChangedAt) || 0;
    const rAt = Number(r.runningChangedAt) || 0;
    if (rAt > mAt) {
      const running = !!r.running;
      return { running, lastAt: running ? Date.now() : null, runningChangedAt: rAt, ownerId: r.ownerId || '' };
    }
    const running = !!m.running;
    return { running, lastAt: running ? Date.now() : null, runningChangedAt: mAt, ownerId: m.ownerId || MY_DEVICE };
  }

  /* 리모트 상태의 '지금 고른 과목' — 타이머를 따라갈 때 함께 맞춘다 */
  function remoteActiveSubject(remote) {
    try {
      const terms = (remote && remote.terms) || {};
      const t = terms[remote.activeTerm];
      return (t && t.activeSubject) || '';
    } catch (e) { return ''; }
  }

  /* 어떤 상태의 오늘(공부일) 초 — 상대와 내 것이 얼마나 다른지 볼 때 */
  function todaySecondsOf(st) {
    try {
      const t = (st.terms || {})[st.activeTerm] || {};
      const d = (t.days || {})[studyKey()] || {};
      return Number(d.seconds) || 0;
    } catch (e) { return 0; }
  }

  /* 두 상태를 합친다 — 기준(base)에 다른 쪽의 과목·할 일·일정·메모를 더하고,
     공부 시간은 큰 쪽을 남긴다. 올리기 직전에도 써서 다른 기기가 방금 올린 것을 덮어쓰지 않는다. */
  function unionList(mine, theirs, sortFn) {
    const out = (mine || []).filter(Boolean).map(x => Object.assign({}, x));
    const ids = new Set(out.map(x => x.id).filter(Boolean));
    (theirs || []).forEach(x => {
      if (!x || !x.id || ids.has(x.id)) return;
      out.push(Object.assign({}, x));
      ids.add(x.id);
    });
    if (sortFn) out.sort(sortFn);
    return out;
  }
  function unionTodos(mine, theirs) {
    const out = (mine || []).filter(Boolean).map(t => Object.assign({}, t));
    const byId = new Map(out.map(t => [t.id, t]));
    (theirs || []).forEach(t => {
      if (!t || !t.id) return;
      const hit = byId.get(t.id);
      if (!hit) { out.push(Object.assign({}, t)); byId.set(t.id, t); return; }
      if (t.done) hit.done = true;   // 한쪽에서 체크했으면 체크된 것으로
    });
    return out;
  }
  /* 기기끼리 항목 id 가 다를 수 있다(학기·과목은 기기마다 따로 만들어짐) →
     id 가 다르면 같은 이름을 같은 항목으로 본다. 그래야 같은 과목이 두 줄로 늘어나지 않는다. */
  function unionStates(base, other) {
    let out;
    try { out = JSON.parse(JSON.stringify(base || {})); } catch (e) { out = {}; }
    if (!other || typeof other !== 'object') return out;
    /* v1.6.0 — 포모도로 진행 상태: 그날 세트 수는 큰 쪽, 구간은 마지막으로 움직인(at) 쪽 */
    const bp = normPomo(out.pomo), op = normPomo(other.pomo);
    if (bp.day && bp.day === op.day) {
      bp.sets = Math.max(bp.sets, op.sets);
      if (op.at > bp.at) { bp.phase = op.phase; bp.left = op.left; bp.at = op.at; }
    } else if (op.at > bp.at || (op.day && !bp.day)) {
      bp.day = op.day || bp.day; bp.phase = op.phase; bp.left = op.left; bp.sets = op.sets; bp.at = op.at;
    }
    out.pomo = bp;
    out.terms = out.terms || {};
    const oterms = other.terms || {};
    const termByName = new Map();
    Object.keys(out.terms).forEach(id => {
      const n = (out.terms[id] || {}).name;
      if (n) termByName.set(n, id);
    });
    Object.keys(oterms).forEach(id => {
      const ot = oterms[id] || {};
      let tid = out.terms[id] ? id : (ot.name && termByName.get(ot.name)) || '';
      if (!tid) {
        out.terms[id] = JSON.parse(JSON.stringify(ot));
        if (ot.name) termByName.set(ot.name, id);
        return;
      }
      const lt = out.terms[tid];
      /* 학기 이름도 더 나중에 바꾼 쪽 (v1.4.8) */
      if ((Number(ot.renamedAt) || 0) > (Number(lt.renamedAt) || 0) && ot.name) {
        lt.name = ot.name; lt.renamedAt = Number(ot.renamedAt) || 0;
      }
      lt.subjects = lt.subjects || [];
      /* 지운 과목 기록을 합치고, 어느 쪽에서든 지운 과목은 넣지도 남기지도 않는다 (v1.4.17) */
      lt.deleted = mergeDeleted(lt.deleted, ot.deleted);
      const otherIds = new Set((ot.subjects || []).map(x => x && x.id).filter(Boolean));
      lt.subjects = lt.subjects.filter(sj => !isDeletedSubject(lt, sj, otherIds));
      if (lt.activeSubject && lt.activeSubject !== SUBJECT_ALL && !lt.subjects.some(sj => sj.id === lt.activeSubject)) lt.activeSubject = SUBJECT_ALL;
      const byId = new Map(lt.subjects.map(s => [s.id, s]));
      const byName = new Map(lt.subjects.filter(s => s.name).map(s => [s.name, s]));
      (ot.subjects || []).forEach(os => {
        const myIds = new Set(lt.subjects.map(x => x.id));
        if (isDeletedSubject(lt, os, myIds)) return;
        const ls = byId.get(os.id) || byName.get(os.name);
        if (!ls) {
          const copy = JSON.parse(JSON.stringify(os));
          lt.subjects.push(copy);
          byId.set(copy.id, copy);
          if (copy.name) byName.set(copy.name, copy);
          return;
        }
        ls.todos = unionTodos(ls.todos, os.todos);
        /* 과목 이름은 더 나중에 바꾼 쪽 (v1.4.8) */
        if ((Number(os.renamedAt) || 0) > (Number(ls.renamedAt) || 0) && os.name) {
          ls.name = os.name; ls.renamedAt = Number(os.renamedAt) || 0;
        }
        /* 과목 색도 더 나중에 바꾼 쪽 (v1.4.16) */
        if ((Number(os.colorAt) || 0) > (Number(ls.colorAt) || 0)) {
          ls.color = os.color || ''; ls.colorAt = Number(os.colorAt) || 0;
        }
      });
      lt.freeTodos = unionTodos(lt.freeTodos, ot.freeTodos);
      lt.days = lt.days || {};
      Object.keys(ot.days || {}).forEach(k => {
        const od = ot.days[k] || {};
        const ld = lt.days[k];
        if (!ld) { lt.days[k] = JSON.parse(JSON.stringify(od)); return; }
        /* 그날 기록을 손으로 고친 쪽(aggAt 이 더 나중)의 합계를 그대로 쓴다 (v1.5.4)
           — 지운·줄인 기록이 다른 기기의 예전 숫자로 되살아나지 않게. 안 고쳤으면 지금처럼 큰 쪽. */
        const lAgg = Number(ld.aggAt) || 0, oAgg = Number(od.aggAt) || 0;
        if (oAgg > lAgg) {
          ld.seconds = Number(od.seconds) || 0;
          ld.earned = Number(od.earned) || 0;
          ld.subjects = JSON.parse(JSON.stringify(od.subjects || {}));
          ld.aggAt = oAgg;
        } else if (!(lAgg > oAgg)) {
          ld.seconds = Math.max(Number(ld.seconds) || 0, Number(od.seconds) || 0);
          ld.earned = Math.max(Number(ld.earned) || 0, Number(od.earned) || 0);
        }
        if (!ld.firstStart) ld.firstStart = od.firstStart || '';
        if (!ld.memo) ld.memo = od.memo || '';
        if (od.closed) ld.closed = true;
        if (od.closedAt && !ld.closedAt) ld.closedAt = od.closedAt;
        ld.events = unionList(ld.events, od.events);
        ld.sessions = mergeSessions(ld.sessions, od.sessions, lt.deleted.recs);
        ld.todoLog = mergeTodoLog(ld.todoLog, od.todoLog);
        if (!(lAgg > oAgg)) {
        const os2 = od.subjects || {};
        const ls2 = ld.subjects || (ld.subjects = {});
        const subKeyByName = {};
        Object.keys(ls2).forEach(kk => { const r = ls2[kk]; if (r && r.name) subKeyByName[r.name] = kk; });
        Object.keys(os2).forEach(sid => {
          const b = os2[sid] || {};
          const key = ls2[sid] ? sid : (b.name && subKeyByName[b.name]) || '';
          if (!key) { ls2[sid] = JSON.parse(JSON.stringify(b)); return; }
          const a = ls2[key];
          a.seconds = Math.max(Number(a.seconds) || 0, Number(b.seconds) || 0);
          a.earned = Math.max(Number(a.earned) || 0, Number(b.earned) || 0);
          if (!a.name) a.name = b.name;
        });
        }
      });
      const ltot = lt.total || (lt.total = { seconds: 0, earned: 0 });
      const otot = ot.total || {};
      /* 학기 누적도 기록을 고친 쪽(totalAt 이 더 나중)을 따른다 (v1.5.4) */
      const lTotAt = Number(lt.totalAt) || 0, oTotAt = Number(ot.totalAt) || 0;
      if (oTotAt > lTotAt) {
        ltot.seconds = Number(otot.seconds) || 0;
        ltot.earned = Number(otot.earned) || 0;
        lt.totalAt = oTotAt;
      } else if (!(lTotAt > oTotAt)) {
        ltot.seconds = Math.max(Number(ltot.seconds) || 0, Number(otot.seconds) || 0);
        ltot.earned = Math.max(Number(ltot.earned) || 0, Number(otot.earned) || 0);
      }
      /* 어느 쪽에서든 지운 할 일·공부 기록은 합친 결과에 남기지 않는다 (v1.4.27 · v1.5.4) */
      dropDeletedTodos(lt);
      dropDeletedRecs(lt);
    });
    /* 설정(D-day·시급·목표·테마…)은 통째로 '더 나중에 바꾼 기기' 것을 쓴다 (v1.4.8)
       — 예전엔 올리는 쪽 설정이 늘 이겨서, 폰에서 바꾼 D-day 가 PC 의 5초 올리기에 덮였다 */
    if ((Number(other.settingsAt) || 0) > (Number(out.settingsAt) || 0) && other.settings) {
      out.settings = JSON.parse(JSON.stringify(other.settings));
      out.settingsAt = Number(other.settingsAt) || 0;
    }
    /* 내가 올린 사진(v1.4.20)은 설정을 통째로 바꿔도 따라간다
       — 다른 기기에서 테마만 바꿨다고 사진이 사라지면 안 되고,
         사진을 지운 쪽이 더 나중이면 다른 기기의 사진이 되살아나도 안 된다. */
    const bSet = (base && base.settings) || {};
    const oSet = other.settings || {};
    const bAt = Number(bSet.customCharAt) || 0;
    const oAt = Number(oSet.customCharAt) || 0;
    const bChar = typeof bSet.customChar === 'string' ? bSet.customChar : '';
    const oChar = typeof oSet.customChar === 'string' ? oSet.customChar : '';
    const pickChar = oAt > bAt ? oChar : (bAt > oAt ? bChar : (bChar || oChar));
    const pickAt = Math.max(bAt, oAt);
    out.settings = out.settings || {};
    if (pickChar) out.settings.customChar = pickChar; else delete out.settings.customChar;
    if (pickAt) out.settings.customCharAt = pickAt;
    /* 두 번째 사진도 같은 규칙 (v1.5.0) */
    const b2At = Number(bSet.customChar2At) || 0;
    const o2At = Number(oSet.customChar2At) || 0;
    const b2Char = typeof bSet.customChar2 === 'string' ? bSet.customChar2 : '';
    const o2Char = typeof oSet.customChar2 === 'string' ? oSet.customChar2 : '';
    const pick2 = o2At > b2At ? o2Char : (b2At > o2At ? b2Char : (b2Char || o2Char));
    if (pick2) out.settings.customChar2 = pick2; else delete out.settings.customChar2;
    if (Math.max(b2At, o2At)) out.settings.customChar2At = Math.max(b2At, o2At);
    if (out.settings.character === 'custom2' && !(out.settings.customChar && out.settings.customChar2)) {
      out.settings.character = out.settings.customChar ? 'custom' : CHARACTER_DEFAULT;
    }
    if (!(typeof MODES !== 'undefined' && MODES[out.settings.mode])) {
      out.settings.mode = (typeof MODES !== 'undefined' && MODES[bSet.mode]) ? bSet.mode : 'general';
    }
    out.settings.modeChosen = !!(out.settings.modeChosen || bSet.modeChosen || oSet.modeChosen);
    if (out.settings.character === 'custom' && !out.settings.customChar) out.settings.character = CHARACTER_DEFAULT;
    /* 모드별 자료 — 각 모드의 at(마지막 수정)이 더 나중인 쪽을 통째로 (v1.5.0).
       기기마다 다른 모드를 고쳐도 서로의 자료가 사라지지 않는다. */
    if (typeof normModeData === 'function' && typeof defaultModeData === 'function') {
      const bM = normModeData(base && base.modeData);
      const oM = normModeData(other.modeData);
      const mergedM = defaultModeData();
      Object.keys(mergedM).forEach(k => {
        const ba = Number(bM[k] && bM[k].at) || 0;
        const oa = Number(oM[k] && oM[k].at) || 0;
        const pick = oa > ba ? oM[k] : bM[k];
        mergedM[k] = pick ? JSON.parse(JSON.stringify(pick)) : defaultModeData()[k];
      });
      out.modeData = mergedM;
    }
    out.memos = unionList(out.memos, other.memos, (a, b) => (b.ts || 0) - (a.ts || 0));
    out.goals = unionList(out.goals, other.goals);
    /* v1.6.2 — 알림: 더 나중에 고친 쪽(updatedAt), 지운 것은 기록(alertsDel)으로 막는다.
       구버전 앱은 알림을 모른 채 자기 자료를 올리지만, 여기서 이 기기의 알림을 다시 더해 살린다. */
    out.alerts = mergeAlerts(out.alerts, other.alerts, out.alertsDel, other.alertsDel);
    out.alertsDel = mergeAlertDel(out.alertsDel, other.alertsDel);
    /* v1.7.0 — 내 방(저금통 소품·배치·방 선택) 합치기: 산 소품은 합집합,
       방 선택·배치는 더 나중에 바꾼 쪽(at)을 따른다. 구버전 저장에는 room 이 없다. */
    const normR = (v) => {
      const o = (v && typeof v === 'object') ? v : {};
      const okRoom = (id) => typeof id === 'string' && /^(general|college|high|job|exam|worker)$/.test(id);
      const pur = (o.purchased && typeof o.purchased === 'object' && !Array.isArray(o.purchased)) ? o.purchased : {};
      const plc = (o.placed && typeof o.placed === 'object' && !Array.isArray(o.placed)) ? o.placed : {};
      const p = {};
      Object.keys(pur).forEach(k => { if (/^[a-z0-9]{1,20}$/.test(k)) p[k] = Number(pur[k]) || 1; });
      const q = {};
      Object.keys(p).forEach(k => { q[k] = plc[k] !== false; });
      const rbm = {};
      if (o.roomByMode && typeof o.roomByMode === 'object') {
        Object.keys(o.roomByMode).forEach(k => { if (/^(general|college|high|job|exam|worker)$/.test(k) && okRoom(o.roomByMode[k])) rbm[k] = o.roomByMode[k]; });
      }
      /* v1.7.1 — 소품 자유 배치 맵(방별 · 소품별)도 같이 넘긴다 */
      const lay = {};
      if (o.layout && typeof o.layout === 'object' && !Array.isArray(o.layout)) {
        Object.keys(o.layout).forEach(rid => {
          if (!okRoom(rid)) return;
          const m0 = o.layout[rid];
          if (!m0 || typeof m0 !== 'object' || Array.isArray(m0)) return;
          const m1 = {};
          Object.keys(m0).forEach(iid => {
            if (!/^[a-z0-9]{1,20}$/.test(iid)) return;
            const e2 = m0[iid];
            if (!e2 || typeof e2 !== 'object' || Array.isArray(e2)) return;
            const x = Number(e2.x), y = Number(e2.y), s = Number(e2.s), z = Number(e2.z);
            if (!Number.isFinite(x) || !Number.isFinite(y)) return;
            m1[iid] = {
              x: Math.max(0, Math.min(100, Math.round(x * 10) / 10)),
              y: Math.max(0, Math.min(100, Math.round(y * 10) / 10)),
              s: Number.isFinite(s) ? Math.max(0.5, Math.min(2.2, Math.round(s * 100) / 100)) : 1,
              f: !!e2.f,
              z: Number.isFinite(z) ? Math.max(0, Math.min(40, Math.round(z))) : 1
            };
          });
          if (Object.keys(m1).length) lay[rid] = m1;
        });
      }
      return {
        setupDone: !!o.setupDone, followMode: o.followMode !== false, roomByMode: rbm,
        customRoom: okRoom(o.customRoom) ? o.customRoom : '', purchased: p, placed: q, layout: lay, at: Number(o.at) || 0
      };
    };
    const bR = normR(base && base.room), oR = normR(other.room);
    const newR = oR.at > bR.at ? oR : bR, oldR = oR.at > bR.at ? bR : oR;
    const rPurchased = Object.assign({}, bR.purchased, oR.purchased);
    const rPlaced = {};
    Object.keys(rPurchased).forEach(k => {
      const v = (newR.placed[k] !== undefined) ? newR.placed[k] : oldR.placed[k];
      rPlaced[k] = v !== false;
    });
    /* 자유 배치는 방별·소품별로 합친다 — 더 나중에 바꾼 기기(newR)가 소품마다 이긴다 */
    const rLayout = {};
    [oldR.layout, newR.layout].forEach(L => Object.keys(L || {}).forEach(rid => {
      rLayout[rid] = Object.assign({}, rLayout[rid], L[rid]);
    }));
    out.room = {
      setupDone: bR.setupDone || oR.setupDone,
      followMode: newR.followMode,
      roomByMode: Object.assign({}, oldR.roomByMode, newR.roomByMode),
      customRoom: newR.customRoom,
      purchased: rPurchased, placed: rPlaced, layout: rLayout,
      at: Math.max(bR.at, oR.at)
    };
    out.updatedAt = Math.max(Number(out.updatedAt) || 0, Number(other.updatedAt) || 0);
    return out;
  }

  function refreshAll() {
    applyTheme();
    applyCharacter();
    scardSig = '';
    renderHero();
    syncCalendarDate();
    renderCalendar();
    renderMemos();
    renderSubjectTab(true);
    renderGoals();
    renderAlerts();
    renderSettings();
    if ($('roomStage') && typeof renderRoom === 'function') renderRoom(true);
  }

  async function syncPush(opts) {
    if (!syncOn() || (typeof navigator !== 'undefined' && navigator.onLine === false)) return false;
    if (syncBusy && !(opts && opts.force)) return false;
    syncBusy = true;
    setSyncState('syncing');
    try {
      /* 올리기 전에 클라우드를 한 번 읽어 다른 기기 것이 있으면 합친다 —
         타이머가 돌며 15초마다 올리는 사이에 폰에서 더한 과목이 지워지지 않게. */
      if (!(opts && opts.noMerge)) {
        try {
          const remote = await rpc('studymate_pull', { p_code: syncCfg.code });
          if (remote) {
            const rAt = Number(remote.updatedAt) || 0;
            const merged = merge(unionStates(S, remote));
            merged.timer = pickTimer(S, remote);
            if (merged.timer.runningChangedAt > (Number(S.timer.runningChangedAt) || 0)) {
              const subj = remoteActiveSubject(remote);
              if (subj && merged.terms[merged.activeTerm]) merged.terms[merged.activeTerm].activeSubject = subj;
            }
            merged.updatedAt = Math.max(Number(S.updatedAt) || 0, rAt);
            if (sigOf(merged) !== sigOf(S)) {
              S = merged;
              lastContentSig = sigOf(S);
              settingsSig = JSON.stringify(S.settings || {});
              save(true);
              refreshAll();
            } else {
              S.updatedAt = Math.max(Number(S.updatedAt) || 0, rAt);
            }
            lastCloudAt = Math.max(lastCloudAt, rAt);
          }
        } catch (e) { /* 합치기 확인만 실패 — 올리기는 그대로 진행 */ }
      }
      /* 올리는 자료에도 시각이 박혀 있어야 다른 기기가 '누가 새것인지' 판단할 수 있다 */
      if (!Number(S.updatedAt)) {
        S.updatedAt = Date.now();
        lastContentSig = sigOf(S);
        save(true);
      }
      const at = Number(S.updatedAt);
      await rpc('studymate_push', { p_code: syncCfg.code, p_data: S, p_updated_at: at }, opts);
      lastCloudAt = Math.max(lastCloudAt, at);
      syncCfg.lastOkAt = Date.now();
      saveSyncCfg();
      setSyncState('ok');
      return true;
    } catch (e) {
      setSyncState('error');
      return false;
    } finally {
      syncBusy = false;
    }
  }

  /* 내려받기 → 더 새롭거나 이 기기가 빽 비었으면 반영, 클라우드가 빈 채면 이 기기 것을 올린다 */
  async function syncPull(opts) {
    if (!syncOn() || (typeof navigator !== 'undefined' && navigator.onLine === false)) return 'none';
    if (syncPulling) return 'none';
    if (syncBusy && !(opts && opts.force)) return 'none';
    syncPulling = true;
    let out = 'none';
    try {
      setSyncState('syncing');
      const remote = await rpc('studymate_pull', { p_code: syncCfg.code });
      syncCfg.lastOkAt = Date.now();
      saveSyncCfg();
      const rAt = Number(remote && remote.updatedAt) || 0;
      const lAt = Number(S.updatedAt) || 0;
      if (remote && !hasStudyData(remote) && hasStudyData(S)) {
        await syncPush({ force: true });
        out = 'pushed';
      } else if (remote && rAt > lAt + 200) {
        absorbRemote(remote);
        out = 'adopted';
        toast('다른 기기의 공부 기록을 받았어요');
      } else if (!remote && hasStudyData(S)) {
        lastCloudAt = 0;
        await syncPush({ force: true, noMerge: true });
        out = 'pushed';
      } else if (remote) {
        lastCloudAt = Math.max(lastCloudAt, rAt);
      }
      setSyncState('ok');
    } catch (e) {
      setSyncState('error');
    } finally {
      syncPulling = false;
    }
    return out;
  }

  function scheduleSyncPush() {
    if (!syncOn() || syncPushTimer) return;
    const delay = (S.timer && S.timer.running) ? SYNC_PUSH_RUNNING : SYNC_PUSH_DELAY;
    syncPushTimer = setTimeout(() => {
      syncPushTimer = 0;
      syncPush();
    }, delay);
  }

  function setSyncState(st) {
    syncState = st;
    renderSync();
  }

  function agoText(ms) {
    if (!ms) return '';
    const d = Math.max(0, Date.now() - Number(ms));
    if (d < 20000) return '방금 동기화됨';
    if (d < 60000) return Math.round(d / 1000) + '초 전 동기화';
    if (d < 3600000) return Math.round(d / 60000) + '분 전 동기화';
    if (d < 86400000) return Math.round(d / 3600000) + '시간 전 동기화';
    return Math.round(d / 86400000) + '일 전 동기화';
  }

  function renderSync() {
    const badge = $('syncBadge');
    if (!badge) return;
    const on = syncOn();
    let text = '미연결', cls = '';
    if (on) {
      if (syncState === 'syncing') { text = '동기화 중…'; cls = 'busy'; }
      else if (syncState === 'error') { text = '연결 안 됨'; cls = 'warn'; }
      else { text = '연결됨'; cls = 'on'; }
    }
    badge.textContent = text;
    badge.className = 'badge' + (cls ? ' ' + cls : '');
    const when = $('syncWhen');
    if (when) {
      if (!on) when.textContent = '';
      else if (syncState === 'syncing') when.textContent = '· 잠시만요';
      else if (syncState === 'error') when.textContent = '· 네트워크를 확인해 주세요';
      else when.textContent = syncCfg.lastOkAt ? '· ' + agoText(syncCfg.lastOkAt) : '· 기다리는 중';
    }
    const nowBtn = $('syncNow');
    if (nowBtn) { nowBtn.disabled = !on; nowBtn.classList.toggle('off', !on); }
    const offBtn = $('syncOff');
    if (offBtn) offBtn.disabled = !on;
    const input = $('syncCode');
    if (input && document.activeElement !== input) input.value = syncCfg.code;
    /* 예시·짧은 코드로 이미 연결돼 있으면 경고 + 새 코드로 바꾸기 (v1.4.6) */
    const warn = $('syncWarn');
    if (warn) warn.hidden = !(on && isWeakSyncCode(syncCfg.code));
    const hint = $('syncHint');
    if (hint) {
      hint.textContent = on
        ? '코드는 이 기기에만 저장돼요. 시작·일시정지도 함께 맞춰져요 — 어느 기기에서 눌러도 몇 초 안에 따라와요.'
        : '코드는 이 기기에만 저장돼요. 폰·패드·노트북에 같은 코드를 넣으면 5초 안에 맞춰지고, 시작·일시정지도 함께 움직여요.';
    }
    renderFoldSums();
  }

  async function connectSync() {
    const code = normSyncCode($('syncCode') ? $('syncCode').value : '');
    if (code.length < SYNC_MIN_CODE) {
      toast('동기화 코드를 ' + SYNC_NEW_MIN + '글자 이상으로 정해 주세요');
      if ($('syncCode')) $('syncCode').focus();
      return;
    }
    const changed = code !== syncCfg.code;
    /* 남과 겹치기 쉬운 코드(예시·짧은 코드)는 한 번 확인하고 연결한다 (v1.4.8)
       — 1.4.6 에선 아예 막아서, 이미 그 코드를 쓰던 사람이 폰을 연결하지 못했다.
       연결 뒤에는 설정에 경고와 '나만의 새 코드로 바꾸기'가 뜬다. */
    if (changed && isWeakSyncCode(code)) {
      const why = PUBLIC_EXAMPLE_CODES.includes(code) ? '예전에 화면에 예시로 나왔던 코드라' : '짧거나 단순한 코드라';
      if (!confirm(`이 코드는 ${why} 다른 사람과 겹칠 수 있어요.\n같은 코드를 넣은 사람은 내 기록을 보고 고칠 수 있어요.\n\n`
        + '그래도 이 코드로 연결할까요?\n(이미 이 코드를 쓰고 있었다면 [확인] → 연결한 뒤 설정의 \'🔒 나만의 새 코드로 바꾸기\'를 눌러 주세요)')) {
        if ($('syncCode')) $('syncCode').focus();
        return;
      }
    }
    syncCfg.code = code;
    if (changed) syncCfg.lastOkAt = 0;
    saveSyncCfg();
    startSyncPullLoop();   // 이 기기도 5초마다 따라오기 시작한다
    if ($('syncCode')) $('syncCode').value = code;
    syncState = 'syncing';
    renderSync();
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      toast('오프라인이에요 · 연결되면 자동으로 맞춰져요');
      setSyncState('error');
      return;
    }
    const r = await syncPull({ force: true });
    if (r === 'none') {
      const ok = await syncPush({ force: true });
      toast(ok ? '이 기기 기록을 올렸어요 · 다른 기기에 같은 코드를 넣어 보세요' : '연결하지 못했어요 · 잠시 뒤 다시 해 주세요');
    } else if (r === 'pushed') {
      toast('이 기기 기록을 올렸어요 · 다른 기기에 같은 코드를 넣어 보세요');
    } else if (r === 'adopted') {
      toast('연결됐어요 · 다른 기기의 기록을 받았어요');
    } else {
      toast('연결됐어요 · 이제 자동으로 맞춰져요');
    }
    renderSync();
  }

  function disconnectSync() {
    if (!syncOn()) { toast('아직 연결된 동기화가 없어요'); return; }
    if (!confirm('기기 간 동기화를 끊을까요?\n(이 기기의 기록은 그대로 남고, 클라우드 저장본은 지우지 않아요)')) return;
    syncCfg.code = '';
    syncCfg.lastOkAt = 0;
    saveSyncCfg();
    clearTimeout(syncPushTimer); syncPushTimer = 0;
    if ($('syncCode')) $('syncCode').value = '';
    setSyncState('off');
    toast('기기 간 동기화를 끊었어요 · 기록은 이 기기에 그대로 있어요');
  }

  /* 사람마다 다른 코드 (v1.4.6) — 헷갈리는 글자(0·o·1·l·i)를 뺀 31자에서 12자 ≈ 59비트.
     예: sm-k7q2-m9xd-p4tw. 암호용 난수를 쓴다(없으면 Math.random). */
  function makeSyncCode() {
    const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
    const n = 12;
    let idx = [];
    try {
      const buf = new Uint32Array(n);
      crypto.getRandomValues(buf);
      idx = [...buf].map(v => v % alphabet.length);
    } catch (e) {
      for (let i = 0; i < n; i++) idx.push(Math.floor(Math.random() * alphabet.length));
    }
    const s = idx.map(i => alphabet[i]).join('');
    return `sm-${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}`;
  }
  /* 남과 겹치기 쉬운 코드 — 예전에 화면·설명서에 예시로 나온 코드, 짧은 코드, 숫자만 / 한 글자 반복 */
  const PUBLIC_EXAMPLE_CODES = ['jimin-0809', 'study', 'test', 'test1234', 'abcd1234', 'studymate', '공부메이트'];
  const SYNC_NEW_MIN = 8;
  function isWeakSyncCode(code) {
    const c = normSyncCode(code);
    if (!c) return false;
    if (PUBLIC_EXAMPLE_CODES.includes(c)) return true;
    if (c.length < SYNC_NEW_MIN) return true;
    if (/^\d+$/.test(c) && c.length < 12) return true;
    if (/^(.)\1+$/.test(c.replace(/-/g, ''))) return true;
    return false;
  }
  function randomSyncCode() {
    const code = makeSyncCode();
    if ($('syncCode')) { $('syncCode').value = code; $('syncCode').focus(); }
    toast('나만의 코드를 만들었어요 · [연결]을 누르면 시작해요');
    return code;
  }
  /* 입력칸 예시도 기기마다 다르게 — 모두가 같은 예시를 그대로 넣어 한 줄을 같이 쓰는 일을 막는다 */
  function setSyncPlaceholder() {
    const input = $('syncCode');
    if (input) input.placeholder = `동기화 코드 (예: ${makeSyncCode()})`;
  }
  /* 이미 약한 코드로 연결된 기기 — 지금 기록을 그대로 새 코드로 옮긴다.
     다른 기기(폰·패드)에도 새 코드를 넣어야 계속 맞춰진다. */
  async function rekeySync() {
    if (!syncOn()) return;
    const next = makeSyncCode();
    const ok = confirm(`동기화 코드를 나만의 새 코드로 바꿀까요?\n\n새 코드: ${next}\n\n`
      + '· 이 기기의 기록은 그대로 새 코드로 옮겨져요\n'
      + '· 폰·패드 등 다른 기기에도 이 새 코드를 넣어야 계속 맞춰져요\n'
      + '· 새 코드는 클립보드에도 복사해 둘게요');
    if (!ok) return;
    syncCfg.code = next;
    syncCfg.lastOkAt = 0;
    saveSyncCfg();
    if ($('syncCode')) $('syncCode').value = next;
    try { await copyText(next); } catch (e) {}
    setSyncState('syncing');
    const pushed = await syncPush({ force: true });
    renderSync();
    toast(pushed ? '새 코드로 옮겼어요 · 다른 기기에도 같은 코드를 넣어 주세요' : '새 코드로 바꿨어요 · 연결되면 자동으로 올라가요');
  }

  /* ─────────────── 앱 설치(PWA) ─────────────── */
  let installEvt = null;
  let installHintText = '';
  const INSTALL_HIDE_KEY = 'studymate.install.hide';

  const inStandalone = () => {
    try {
      if (window.studymate) return true;   // PC 앱(.exe)은 이미 설치형
      if (SM_ANDROID) return true;          // 안드로이드 APK 앱도 설치형 — 웹 설치 배너를 띄우지 않는다
      if (window.matchMedia('(display-mode: standalone)').matches) return true;
      if (window.navigator.standalone === true) return true;
    } catch (e) {}
    return false;
  };

  function installHidden() {
    try { return localStorage.getItem(INSTALL_HIDE_KEY) === '1'; } catch (e) { return false; }
  }

  function showInstall(hint) {
    if (inStandalone() || installHidden()) return;
    installHintText = hint || '';
    const banner = $('installBanner');
    if (banner) {
      banner.hidden = false;
      if ($('installText') && hint) $('installText').textContent = '📲 ' + hint;
    }
    const box = $('installBox');
    if (box) box.hidden = false;
    if ($('installHint')) $('installHint').textContent = hint || '';
  }

  function hideInstall() {
    const banner = $('installBanner');
    if (banner) banner.hidden = true;
    const box = $('installBox');
    if (box) box.hidden = true;
  }

  async function doInstall() {
    if (installEvt) {
      try {
        installEvt.prompt();
        const ch = await installEvt.userChoice;
        if (ch && ch.outcome === 'accepted') { installEvt = null; hideInstall(); toast('설치하고 있어요 · 홈 화면에서 열어 보세요'); }
        else toast('설치를 취소했어요 · 설정에서 다시 할 수 있어요');
      } catch (e) {
        toast('지금은 설치를 띄울 수 없어요 · 브라우저 메뉴에서 설치해 주세요');
      }
      return;
    }
    toast(installHintText || '브라우저 메뉴 → 앱 설치 / 홈 화면에 추가를 눌러 주세요');
  }

  function setupInstall() {
    if (inStandalone()) { hideInstall(); return; }
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      installEvt = e;
      showInstall('앱으로 설치하면 주소창 없이 전체 화면으로 열려요');
    });
    window.addEventListener('appinstalled', () => {
      installEvt = null;
      hideInstall();
      toast('공부메이트를 설치했어요');
    });
    const ua = navigator.userAgent || '';
    const ios = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    const touch = (() => {
      try { return window.matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints || 0) > 0; }
      catch (e) { return false; }
    })();
    if (ios) {
      showInstall('Safari 공유 버튼 → 홈 화면에 추가');
    } else if (touch) {
      /* 안드로이드 크롬·삼성 인터넷은 이벤트가 조금 늦게 온다 — 3초 뒤에도 없으면 메뉴 안내 */
      setTimeout(() => { if (!installEvt) showInstall('브라우저 메뉴 → 앱 설치 / 홈 화면에 추가'); }, 3000);
    }
  }

  /* ═══════════════ 공부 모드 · 학교/취업/공시/직장 (v1.5.0) ═══════════════
     지민 님이 고른 여섯 모드. 모드를 바꿔도 학기·과목·할 일·공부 기록은
     그대로 남고, 모드별로 적은 내용(시간표·지원 현황·시험 일정·업무…)은
     S.modeData 에 담겨 기기 간 동기화에도 함께 실린다.
     · 일반      : 지금까지의 화면 그대로
     · 대학생    : 요일별 수업 시간표 · 과제/시험 D-day · 학점 평균 계산기
     · 고등학생  : 교시 시간표(점심·야자 커스텀) · 오늘 계획 · 모의고사 D-day · 나이스 급식
     · 취준생    : 지원 현황(단계·결과 토글) · 회사 메모 · 면접 1시간 전 알림 · 자격증 D-day
     · 공시생    : 시험 일정 · 과목별 순공/하루 목표 · 모의고사 점수(등락·약점·목표까지)
     · 직장인    : 출퇴근 카운트다운 · 업무 할 일 · 프로젝트 마감 · 연차/미팅 메모 */
  const MODES = {
    general: { name: '일반', icon: '🌿', desc: '기본 스톱워치 · 과목·할 일·목표' },
    college: { name: '대학생', icon: '🎓', desc: '수업 시간표 · 과제·시험 D-day · 학점 계산' },
    high: { name: '고등학생', icon: '🏫', desc: '교시 시간표 · 모의고사 · 오늘 급식' },
    job: { name: '취준생', icon: '💼', desc: '지원 현황 · 면접 알림 · 자격증 D-day' },
    exam: { name: '공시생', icon: '📚', desc: '시험 일정 · 과목별 순공 · 모의고사' },
    worker: { name: '직장인', icon: '🏢', desc: '퇴근까지 남은 시간 · 업무 · 프로젝트' }
  };
  const MODE_TABS = {
    general: ['cal', 'memo', 'subject', 'goal', 'room'],
    college: ['school', 'cal', 'memo', 'subject', 'room'],
    high: ['school', 'cal', 'memo', 'room'],
    job: ['job', 'cal', 'memo', 'room'],
    exam: ['exam', 'cal', 'memo', 'subject', 'room'],
    worker: ['work', 'cal', 'memo', 'room']
  };
  const DAY7 = ['일', '월', '화', '수', '목', '금', '토'];
  /* 모드별 기본 테마 색 — 꾸미기에서 직접 고르면 그 선택을 존중한다 */
  const MODE_ACCENT = { general: 'sage', college: 'sky', high: 'peach', job: 'lavender', exam: 'gold', worker: 'teal' };
  /* 모드별 기본 캐릭터 (v1.5.7) — 모드를 바꾸면 캐릭터도 따라 바뀌고,
     꾸미기에서 직접 고르면 그 모드만 바뀐다(modeChars). 내 사진은 모든 모드 공통. */
  const MODE_CHARACTER = {
    general: 'doodleDog',
    college: 'modeCollege',
    high: 'modeHigh',
    job: 'modeJob',
    exam: 'gongsiFocus',
    worker: 'modeWorker'
  };
  /* 꾸미기 캐릭터 목록 (v1.5.8) — 모드마다 그 모드의 친구만 보인다.
     일반: 멍뭉이 + 미어캣·후드·고양이 / 모드별: 기존 친구 하나 + 새로 그린 친구 하나.
     내가 올린 사진(내 이미지)은 모드와 상관없이 모든 모드에서 쓴다. */
  const MODE_CHAR_POOL = {
    general: ['doodleDog', 'doodleMeerkat', 'doodleHoodie', 'doodleCat'],
    college: ['doodleStudent', 'modeCollege', 'modeCollegeFill', 'modeCollegeNight'],
    high: ['doodleRabbit', 'modeHigh', 'modeHighSleep', 'modeHighPaper'],
    job: ['judyPapers', 'modeJob', 'modeJobInterview', 'modeJobEssay'],
    exam: ['doodleBear', 'gongsiFocus', 'modeExamStudy', 'modeExamTicket'],
    worker: ['judyLaptop', 'modeWorker', 'modeWorkerMeeting', 'modeWorkerCommute']
  };
  function charVisibleInMode(key, mode) {
    return (MODE_CHAR_POOL[mode] || MODE_CHAR_POOL.general).includes(key);
  }
  function modeCharFallback(settings) {
    const s = settings || {};
    const pick = (s.modeChars && CHARACTERS[s.modeChars[s.mode]]) ? s.modeChars[s.mode] : (MODE_CHARACTER[s.mode] || CHARACTER_DEFAULT);
    return CHARACTERS[pick] ? pick : CHARACTER_DEFAULT;
  }
  function modeCharOf(m) { return modeCharFallback({ mode: m, modeChars: (S && S.settings && S.settings.modeChars) || {} }); }
  function isCustomCharKey(k) { return k === 'custom' || k === 'custom2'; }
  /* 함수 하나만 떼어 검사하는 테스트(tools/test-todo-delete.mjs)에서도 안전하게 */
  function isKnownMode(v) { return typeof MODES !== 'undefined' && Object.prototype.hasOwnProperty.call(MODES, v); }

  /* ═══════════════ 내 방 꾸미기 · 저금통 (v1.7.0) ═══════════════
     · 공부한 시간만큼 모은 돈(모든 학기 누적 — 달이 바뀌어도 리셋 안 됨)이 저금통에 쌓인다.
     · 이번 달 누적(#totalLine)은 기존처럼 달이 바뀌면 0원부터 새로 시작한다.
     · 저금통 잔액 = 총 누적(grandTotal) − 산 소품 가격 합계(S.room.purchased).
     · 6개 모드마다 손그림·수채화 방 배경이 있고, 그 방 안에 내 캐릭터와 산 소품을 배치한다.
     · 벌칙 없음 — 공부 안 한 날에도 방·캐릭터는 시들거나 사라지지 않는다. */
  const ROOM_DEFS = {
    general: { name: '아늑한 내 방', tag: '일반', img: 'assets/rooms/room-general.webp', desc: '집처럼 포근한 책상 방' },
    college: { name: '캠퍼스 자취방', tag: '대학생', img: 'assets/rooms/room-college.webp', desc: '캠퍼스 창가 자취방' },
    high: { name: '내 공부방', tag: '고등학생', img: 'assets/rooms/room-high.webp', desc: '교과서 쌓인 내 공부방' },
    job: { name: '집중 서재', tag: '취준생', img: 'assets/rooms/room-job.webp', desc: '서류와 노트북이 놓인 서재' },
    exam: { name: '스탠드 독서실', tag: '공시생', img: 'assets/rooms/room-exam.webp', desc: '스탠드 켜진 조용한 독서실' },
    worker: { name: '퇴근 후 홈오피스', tag: '직장인', img: 'assets/rooms/room-worker.webp', desc: '차분한 저녁 홈오피스' }
  };
  const ROOM_ORDER = ['general', 'college', 'high', 'job', 'exam', 'worker'];
  const ROOM_TIERS = ['입문', '중급', '프리미엄'];
  const ROOM_TIER_NOTE = { '입문': '₩5,000~15,000', '중급': '₩20,000~45,000', '프리미엄': '₩60,000~120,000' };
  const ROOM_TIER_EMO = { '입문': '🌱', '중급': '🪴', '프리미엄': '✨' };
  /* 소품 상점 23종 — slot: 방 무대(700×690) 안의 왼쪽·위·너비(%)와 겹침 순서(z) · ar: 그림 높이÷너비
     v1.7.1 — 방 배경은 최소한의 뼈대만 남기고, 장식 소품 9종(연필꽂이·실내 슬리퍼·벽 달력·에코백·보관 바구니·
     풍경 액자·행잉 플랜트·노트북·빈티지 모니터)을 소품 상점에 새로 들였다. 기존 14종 id·가격은 그대로. */
  const ROOM_ITEMS = [
    { id: 'mug', name: '따뜻한 머그컵', price: 10000, tier: '입문', desc: '따뜻한 차 한 모금', img: 'assets/items/item-mug.webp', ar: 1.188, slot: { x: 23, y: 51, w: 7, z: 4 } },
    { id: 'succulent', name: '작은 다육이 화분', price: 8000, tier: '입문', desc: '책상 위 초록 친구', img: 'assets/items/item-succulent.webp', ar: 1.32, slot: { x: 33.5, y: 47.5, w: 8, z: 4 } },
    { id: 'clock', name: '미니 탁상시계', price: 12000, tier: '입문', desc: '똑딱똑딱 시간 알림', img: 'assets/items/item-clock.webp', ar: 1.335, slot: { x: 79, y: 21, w: 8, z: 3 } },
    { id: 'cushion', name: '파스텔 쿠션', price: 15000, tier: '입문', desc: '폭신한 체크 방석', img: 'assets/items/item-cushion.webp', ar: 0.713, slot: { x: 51, y: 82, w: 11, z: 2 } },
    { id: 'pencilcup', name: '알록달록 연필꽂이', price: 9000, tier: '입문', desc: '책상 위 연필과 펜', img: 'assets/items/item-pencilcup.webp', ar: 1.655, slot: { x: 59, y: 46, w: 5, z: 6 } },
    { id: 'slippers', name: '포근한 실내 슬리퍼', price: 10000, tier: '입문', desc: '바닥에 놓인 몽글 슬리퍼', img: 'assets/items/item-slippers.webp', ar: 0.808, slot: { x: 70, y: 84, w: 12, z: 2 } },
    { id: 'wallcalendar', name: '벽 걸이 달력', price: 12000, tier: '입문', desc: '벽에 건 작은 달력', img: 'assets/items/item-wallcalendar.webp', ar: 1.244, slot: { x: 75, y: 12, w: 9, z: 1 } },
    { id: 'books', name: '책 더미 & 북엔드', price: 22000, tier: '중급', desc: '차곡차곡 쌓인 책들', img: 'assets/items/item-books.webp', ar: 0.908, slot: { x: 24, y: 60, w: 10, z: 2 } },
    { id: 'moodlamp', name: '무드 스탠드', price: 25000, tier: '중급', desc: '은은한 노란 불빛', img: 'assets/items/item-moodlamp.webp', ar: 1.633, slot: { x: 55, y: 37, w: 10, z: 4 } },
    { id: 'corkboard', name: '벽 코르크 보드', price: 28000, tier: '중급', desc: '할 일 메모를 붙이는 보드', img: 'assets/items/item-corkboard.webp', ar: 0.763, slot: { x: 50, y: 22, w: 15, z: 1 } },
    { id: 'rug', name: '체크 러그', price: 30000, tier: '중급', desc: '바닥을 데워 주는 러그', img: 'assets/items/item-rug.webp', ar: 0.65, slot: { x: 36, y: 72, w: 30, z: 1 } },
    { id: 'garland', name: '가랜드 전구', price: 35000, tier: '중급', desc: '반짝반짝 따뜻한 전구', img: 'assets/items/item-garland.webp', ar: 0.233, slot: { x: 24, y: 10, w: 30, z: 3 } },
    { id: 'totebag', name: '에코백', price: 22000, tier: '중급', desc: '벽에 걸어 둔 하트 에코백', img: 'assets/items/item-totebag.webp', ar: 1.644, slot: { x: 86, y: 35, w: 7.5, z: 2 } },
    { id: 'basket', name: '보관 바구니', price: 23000, tier: '중급', desc: '담요를 넣어 둔 라탄 바구니', img: 'assets/items/item-basket.webp', ar: 0.771, slot: { x: 6, y: 78, w: 11, z: 2 } },
    { id: 'framedart', name: '풍경 액자', price: 24000, tier: '중급', desc: '초록 언덕이 담긴 나무 액자', img: 'assets/items/item-framedart.webp', ar: 1.143, slot: { x: 57, y: 12, w: 11, z: 1 } },
    { id: 'hangingplant', name: '행잉 플랜트', price: 26000, tier: '중급', desc: '창가에 매단 초록 플랜트', img: 'assets/items/item-hangingplant.webp', ar: 2.105, slot: { x: 4, y: 3, w: 9, z: 4 } },
    { id: 'laptop', name: '책상 위 노트북', price: 35000, tier: '중급', desc: '공부할 때 펼쳐 두는 노트북', img: 'assets/items/item-laptop.webp', ar: 0.842, slot: { x: 44, y: 43, w: 13, z: 5 } },
    { id: 'monitor', name: '빈티지 모니터', price: 45000, tier: '중급', desc: '책상 위 옛날 모니터', img: 'assets/items/item-monitor.webp', ar: 1.081, slot: { x: 60, y: 34, w: 11, z: 5 } },
    { id: 'curtain', name: '아늑한 창가 커튼', price: 60000, tier: '프리미엄', desc: '창가를 부드럽게 감싸는 커튼', img: 'assets/items/item-curtain.webp', ar: 1.034, slot: { x: 19, y: 15, w: 22, z: 1 } },
    { id: 'monstera', name: '몬스테라 큰 화분', price: 65000, tier: '프리미엄', desc: '방을 싱그럽게 채우는 큰 잎', img: 'assets/items/item-monstera.webp', ar: 1.356, slot: { x: 7, y: 57, w: 17, z: 2 } },
    { id: 'bookshelf', name: '우드 미니 책장', price: 70000, tier: '프리미엄', desc: '책이 차곡차곡 미니 책장', img: 'assets/items/item-bookshelf.webp', ar: 1.319, slot: { x: 65, y: 39, w: 22, z: 1 } },
    { id: 'turntable', name: '빈티지 턴테이블', price: 80000, tier: '프리미엄', desc: '잔잔한 음악이 흐르는 라디오', img: 'assets/items/item-turntable.webp', ar: 0.742, slot: { x: 29, y: 69, w: 12, z: 2 } },
    { id: 'catbed', name: '고양이 방석', price: 90000, tier: '프리미엄', desc: '새근새근 잠든 고양이', img: 'assets/items/item-catbed.webp', ar: 0.738, slot: { x: 64, y: 67, w: 16, z: 2 } }
  ];
  const ROOM_ITEM_MAP = {};
  ROOM_ITEMS.forEach(it => { ROOM_ITEM_MAP[it.id] = it; });
  const ROOM_CHAR_SLOT = { x: 36, y: 42, w: 30 };

  function defaultRoom() {
    return { setupDone: false, followMode: true, roomByMode: {}, customRoom: '', purchased: {}, placed: {}, layout: {}, at: 0 };
  }
  /* v1.7.1 — 소품 자유 배치: 무대(700×690) 안 퍼센트 좌표(x,y) · 크기 배율(s) · 좌우 반전(f) · 순서(z)
     방마다 배경이 달라서 방별로 따로 저장한다. 저장은 S.room.layout[roomId][itemId]. */
  const ROOM_STAGE_RATIO = 700 / 690;
  const ROOM_SCALE_MIN = 0.5, ROOM_SCALE_MAX = 2.2, ROOM_Z_MAX = 40;
  function roomItemBox(it, l) {
    const s = clamp(Number(l && l.s) || 1, ROOM_SCALE_MIN, ROOM_SCALE_MAX);
    const w = Math.min(100, it.slot.w * s);
    const h = Math.min(100, it.slot.w * s * (it.ar || 1) * ROOM_STAGE_RATIO);
    return { s, w, h };
  }
  /* 좌표·크기·순서를 안전한 범위로 다듬는다 — 소품이 방 무대 밖으로 나가지 않게 */
  function normLayoutEntry(it, e) {
    if (!it || !e || typeof e !== 'object') return null;
    const box = roomItemBox(it, e);
    const x0 = Number(e.x), y0 = Number(e.y);
    if (!Number.isFinite(x0) || !Number.isFinite(y0)) return null;
    const x = clamp(x0, 0, Math.max(0, 100 - box.w));
    const y = clamp(y0, 0, Math.max(0, 100 - box.h));
    const z = Number.isFinite(Number(e.z)) ? clamp(Math.round(Number(e.z)), 0, ROOM_Z_MAX) : it.slot.z;
    return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, s: Math.round(box.s * 100) / 100, f: !!e.f, z };
  }
  /* 저장·복원·동기화에서 읽은 내 방 상태를 안전하게 정리한다 (구버전 저장 → 기본값으로) */
  function normRoom(src) {
    const o = (src && typeof src === 'object') ? src : {};
    const out = defaultRoom();
    out.setupDone = !!o.setupDone;
    out.followMode = o.followMode !== false;
    out.at = Number(o.at) || 0;
    if (o.roomByMode && typeof o.roomByMode === 'object') {
      Object.keys(o.roomByMode).forEach(k => {
        const id = o.roomByMode[k];
        if (isKnownMode(k) && typeof id === 'string' && ROOM_DEFS[id]) out.roomByMode[k] = id;
      });
    }
    out.customRoom = (typeof o.customRoom === 'string' && ROOM_DEFS[o.customRoom]) ? o.customRoom : '';
    const pur = (o.purchased && typeof o.purchased === 'object' && !Array.isArray(o.purchased)) ? o.purchased : {};
    Object.keys(pur).forEach(id => {
      if (ROOM_ITEM_MAP[id]) out.purchased[id] = Number(pur[id]) || 1;
    });
    const plc = (o.placed && typeof o.placed === 'object' && !Array.isArray(o.placed)) ? o.placed : {};
    Object.keys(out.purchased).forEach(id => { out.placed[id] = plc[id] !== false; });
    /* v1.7.1 — 자유 배치 맵(방별 · 소품별). 모양이 이상한 값은 버리고 기본 위치를 쓴다 */
    const lay = (o.layout && typeof o.layout === 'object' && !Array.isArray(o.layout)) ? o.layout : {};
    Object.keys(lay).forEach(rid => {
      const src2 = lay[rid];
      if (!ROOM_DEFS[rid] || !src2 || typeof src2 !== 'object' || Array.isArray(src2)) return;
      const m = {};
      Object.keys(src2).forEach(iid => {
        const it = ROOM_ITEM_MAP[iid];
        const e = normLayoutEntry(it, src2[iid]);
        if (it && e) m[iid] = e;
      });
      if (Object.keys(m).length) out.layout[rid] = m;
    });
    return out;
  }
  function roomState() {
    if (!S.room || typeof S.room !== 'object') S.room = defaultRoom();
    const r = S.room;
    if (!r.roomByMode || typeof r.roomByMode !== 'object') r.roomByMode = {};
    if (!r.purchased || typeof r.purchased !== 'object') r.purchased = {};
    if (!r.placed || typeof r.placed !== 'object') r.placed = {};
    if (!r.layout || typeof r.layout !== 'object' || Array.isArray(r.layout)) r.layout = {};
    return r;
  }
  function roomFollowMode() { return roomState().followMode !== false; }
  function currentRoomId() {
    const r = roomState();
    const m = isKnownMode(S.settings.mode) ? S.settings.mode : 'general';
    if (!roomFollowMode() && ROOM_DEFS[r.customRoom]) return r.customRoom;
    const pick = r.roomByMode[m];
    if (ROOM_DEFS[pick]) return pick;
    return MODES[m] && ROOM_DEFS[m] ? m : 'general';
  }
  /* ── 저금통 계산 ── */
  function roomItem(id) { return ROOM_ITEM_MAP[id] || null; }
  function roomOwned(id) { return !!roomState().purchased[id]; }
  function roomPlaced(id) { return roomOwned(id) && roomState().placed[id] !== false; }
  /* ── 자유 배치(v1.7.1) — 저장된 위치가 없으면 기본 slot, 있으면 그 위치를 쓴다 ── */
  function roomLayoutFor(rid, it) {
    const map = roomState().layout[rid] || {};
    const e = map[it.id];
    if (e) return { x: e.x, y: e.y, s: e.s, f: !!e.f, z: e.z };
    return { x: it.slot.x, y: it.slot.y, s: 1, f: false, z: it.slot.z };
  }
  function isDefaultLayout(it, l) {
    return Math.abs(l.x - it.slot.x) < 0.06 && Math.abs(l.y - it.slot.y) < 0.06
      && Math.abs(l.s - 1) < 0.001 && !l.f && l.z === it.slot.z;
  }
  function setRoomItemLayout(rid, it, l) {
    const r = roomState();
    if (!r.layout[rid]) r.layout[rid] = {};
    const e = l ? normLayoutEntry(it, l) : null;
    if (!e || isDefaultLayout(it, e)) delete r.layout[rid][it.id];
    else r.layout[rid][it.id] = e;
    if (!Object.keys(r.layout[rid]).length) delete r.layout[rid];
    r.at = Date.now();
  }
  function roomPlacedList(rid) {
    return ROOM_ITEMS.filter(it => roomPlaced(it.id))
      .map(it => ({ it, l: roomLayoutFor(rid, it) }))
      .sort((a, b) => (a.l.z - b.l.z) || (ROOM_ITEMS.indexOf(a.it) - ROOM_ITEMS.indexOf(b.it)));
  }
  function roomSpent() {
    const r = roomState();
    let sum = 0;
    Object.keys(r.purchased).forEach(id => { const it = ROOM_ITEM_MAP[id]; if (it) sum += it.price; });
    return sum;
  }
  function piggyEarned() { return Math.max(0, grandTotal().earned || 0); }
  function piggyBalance() { return Math.max(0, piggyEarned() - roomSpent()); }
  function josa(word, withJong, noJong) {
    const s = String(word || '');
    const c = s.charCodeAt(s.length - 1);
    const hangul = c >= 0xAC00 && c <= 0xD7A3;
    return hangul && ((c - 0xAC00) % 28) !== 0 ? withJong : noJong;
  }
  function roomCharName(k) {
    return k === 'custom' ? '내 사진' : k === 'custom2' ? '사진 2장' : (CHARACTERS[k] ? CHARACTERS[k].name : '친구');
  }
  function roomCharPool() {
    const m = isKnownMode(S.settings.mode) ? S.settings.mode : 'general';
    return (MODE_CHAR_POOL[m] || MODE_CHAR_POOL.general).filter(k => CHARACTERS[k]);
  }

  /* ── 소품 구매 · 놓기/치우기 ── */
  function buyRoomItem(id) {
    const it = roomItem(id);
    if (!it) return false;
    const r = roomState();
    if (r.purchased[id]) { toast(`${it.name}${josa(it.name, '은', '는')} 이미 있어요`); return false; }
    const bal = piggyBalance();
    if (bal < it.price) {
      toast(`₩${(it.price - bal).toLocaleString('ko-KR')} 더 모으면 살 수 있어요`);
      return false;
    }
    r.purchased[id] = Date.now();
    r.placed[id] = true;
    r.at = Date.now();
    save(true);
    renderRoom(true); updatePiggyUI();
    toast(`${it.name}${josa(it.name, '을', '를')} 샀어요!`);
    return true;
  }
  function toggleRoomItem(id) {
    const it = roomItem(id);
    const r = roomState();
    if (!it || !r.purchased[id]) return false;
    const wasOn = r.placed[id] !== false;
    r.placed[id] = !wasOn;
    r.at = Date.now();
    save(true);
    renderRoom(true); updatePiggyUI();
    toast(wasOn ? `${it.name}${josa(it.name, '을', '를')} 치웠어요` : `${it.name}${josa(it.name, '을', '를')} 놨어요`);
    return true;
  }
  function pickRoom(id) {
    if (!ROOM_DEFS[id]) return;
    const r = roomState();
    const m = isKnownMode(S.settings.mode) ? S.settings.mode : 'general';
    if (roomFollowMode()) r.roomByMode[m] = id; else r.customRoom = id;
    r.at = Date.now();
    save(true);
    renderRoom(true); renderDeco();
    toast(`내 방을 바꿨어요 · ${ROOM_DEFS[id].name}`);
  }
  function pickRoomChar(key) {
    if (!key) return;
    if (key === 'custom' && !S.settings.customChar) return;
    if (key === 'custom2' && !(S.settings.customChar && S.settings.customChar2)) return;
    if (key !== 'custom' && key !== 'custom2' && !CHARACTERS[key]) return;
    S.settings.character = key;
    if (!isCustomCharKey(key) && roomFollowMode()) {
      if (!S.settings.modeChars) S.settings.modeChars = {};
      S.settings.modeChars[S.settings.mode] = key;
    }
    S.settingsAt = Date.now();
    save(true);
    applyCharacter(); renderRoom(true); renderDeco();
    toast(`함께 공부할 친구를 바꿨어요 · ${roomCharName(key)}`);
  }
  function setRoomFollow(on) {
    const r = roomState();
    const cur = currentRoomId();
    r.followMode = !!on;
    if (!on) r.customRoom = cur;
    r.at = Date.now();
    if (on && !isCustomCharKey(S.settings.character)) {
      const want = modeCharOf(S.settings.mode);
      if (CHARACTERS[want]) S.settings.character = want;
    }
    save(true);
    applyCharacter(); renderRoom(true); renderDeco(); renderHero();
    toast(on ? '모드를 바꾸면 그 모드의 방·친구로 함께 바뀌어요' : '지금 고른 방·친구를 모든 모드에서 그대로 써요');
  }

  /* ── 그리기 ── */
  let roomSig = '';
  let lastRoomImg = '';
  function renderRoom(force) {
    const stage = $('roomStage');
    if (!stage) return;
    const r = roomState();
    const m = isKnownMode(S.settings.mode) ? S.settings.mode : 'general';
    const rid = currentRoomId();
    const rd = ROOM_DEFS[rid];
    const sig = JSON.stringify([rid, S.settings.character, S.settings.customChar ? 1 : 0, S.settings.customChar2 ? 1 : 0, m,
      Object.keys(r.purchased).sort().map(k => [k, r.placed[k] !== false]), r.setupDone, r.followMode, r.roomByMode, r.customRoom,
      r.layout[rid] || 0]);
    if (!force && sig === roomSig) return;
    roomSig = sig;
    stage.dataset.room = rid;
    if (lastRoomImg !== rid && $('roomBg')) {
      lastRoomImg = rid;
      $('roomBg').src = rd.img;
      $('roomBg').alt = `${rd.name} 배경`;
    }
    if ($('roomNameLabel')) $('roomNameLabel').textContent = rd.name;
    if ($('roomMetaLabel')) $('roomMetaLabel').textContent = `${roomCharName(S.settings.character)}와 함께 · ${rd.desc}`;
    const itemsBox = $('roomItems');
    if (itemsBox) {
      const placed = roomPlacedList(rid);
      itemsBox.innerHTML = placed.map(({ it, l }) => {
        const box = roomItemBox(it, l);
        const selCls = (roomArrange.on && roomArrange.sel === it.id) ? ' sel' : '';
        return `<img class="room-item${selCls}" data-item="${it.id}" src="${it.img}" alt="${escapeAttr(it.name)}" title="${escapeAttr(it.name)}" draggable="false" style="left:${l.x}%;top:${l.y}%;width:${Math.round(box.w * 100) / 100}%;z-index:${l.z};${l.f ? 'transform:scaleX(-1);' : ''}">`;
      }).join('');
    }
    if ($('roomChar')) {
      $('roomChar').style.left = ROOM_CHAR_SLOT.x + '%';
      $('roomChar').style.top = ROOM_CHAR_SLOT.y + '%';
      $('roomChar').style.width = ROOM_CHAR_SLOT.w + '%';
      $('roomChar').innerHTML = charMarkup(S.settings.character);
    }
    if ($('roomSetup')) $('roomSetup').hidden = !!r.setupDone;
    if ($('roomFollowChk')) $('roomFollowChk').checked = roomFollowMode();
    if ($('roomPicker')) {
      $('roomPicker').innerHTML = ROOM_ORDER.map(k => {
        const d = ROOM_DEFS[k];
        return `<button type="button" class="rp-item${k === rid ? ' on' : ''}" data-room-pick="${k}" aria-pressed="${k === rid}" title="${escapeAttr(d.desc)}">
          <span class="rp-thumb"><img src="${d.img}" alt="" draggable="false"><i>${d.tag}</i></span>
          <span class="rp-name">${escapeHTML(d.name)}</span></button>`;
      }).join('');
    }
    if ($('roomChars')) {
      const extra = [];
      if (S.settings.customChar) extra.push('custom');
      if (S.settings.customChar && S.settings.customChar2) extra.push('custom2');
      $('roomChars').innerHTML = roomCharPool().concat(extra).map(k =>
        `<button type="button" class="rc-item${k === S.settings.character ? ' on' : ''}" data-room-char="${k}" aria-pressed="${k === S.settings.character}" title="${escapeAttr(k === 'custom' ? '내 사진' : k === 'custom2' ? '사진 2장' : (CHARACTERS[k].title || CHARACTERS[k].name))}">
          ${charMarkup(k)}<span>${escapeHTML(roomCharName(k))}</span></button>`).join('');
    }
    renderShop();
    updatePiggyUI();
    if (typeof roomArrangeToolbar === 'function') roomArrangeToolbar();
  }
  function renderShop() {
    const box = $('shopList');
    if (!box) return;
    const bal = piggyBalance();
    let html = '';
    ROOM_TIERS.forEach(tier => {
      const list = ROOM_ITEMS.filter(it => it.tier === tier);
      if (!list.length) return;
      html += `<div class="shop-tier"><span>${ROOM_TIER_EMO[tier]} ${tier}</span><i>${ROOM_TIER_NOTE[tier]}</i></div>`;
      html += list.map(it => {
        const own = roomOwned(it.id), on = roomPlaced(it.id);
        const short = !own && bal < it.price;
        return `<div class="shop-item${own ? ' owned' : ''}${on ? ' placed' : ''}" data-shop-item="${it.id}">
          <span class="si-thumb"><img src="${it.img}" alt="" draggable="false"></span>
          <span class="si-texts"><b>${escapeHTML(it.name)}</b><span>${escapeHTML(it.desc)} · ${own ? (on ? '방에 놓는 중' : '치워 둠') : won(it.price)}</span></span>
          ${own
            ? `<button type="button" class="si-btn toggle${on ? ' on' : ''}" data-room-toggle="${it.id}" aria-pressed="${on}">${on ? '치우기' : '놓기'}</button>`
            : `<button type="button" class="si-btn buy${short ? ' short' : ''}" data-room-buy="${it.id}" title="${short ? `${won(it.price - bal)} 더 모으면 살 수 있어요` : `${won(it.price)}으로 사서 바로 방에 놓기`}">${won(it.price)} 구매</button>`}
        </div>`;
      }).join('');
    });
    box.innerHTML = html;
    if ($('shopCount')) $('shopCount').textContent = `보유 ${ROOM_ITEMS.filter(it => roomOwned(it.id)).length}/${ROOM_ITEMS.length}`;
  }
  /* 저금통 칩(#piggyLine)·내 방 카드 숫자·공부 중 표시를 맞춘다 — renderHero() 끝에서 부른다 */
  function updatePiggyUI() {
    if (typeof $ !== 'function') return;
    const bal = piggyBalance(), earned = piggyEarned(), spent = roomSpent();
    const ym = studyKey().slice(0, 7);
    if ($('piggyLine')) $('piggyLine').textContent = won(bal);
    if ($('piggyChip')) $('piggyChip').title = `🐷 저금통 ${won(bal)} · 총 누적 ${won(earned)} − 소품에 쓴 돈 ${won(spent)}`;
    if ($('roomPiggyBal')) $('roomPiggyBal').textContent = won(bal);
    if ($('roomPiggyEarned')) $('roomPiggyEarned').textContent = won(earned);
    if ($('roomMonthTotal')) $('roomMonthTotal').textContent = won(monthTotal(ym).earned);
    if ($('roomPiggyNote')) {
      $('roomPiggyNote').textContent = `총 누적 ${won(earned)} − 소품에 쓴 돈 ${won(spent)} = 저금통 ${won(bal)} · 이번 달 누적은 달이 바뀌면 0원부터 새로 시작하고, 쌓인 돈은 저금통에 그대로 남아요.`;
    }
    const st = $('roomStage');
    if (st) {
      const on = !!S.timer.running;
      if (st.classList.contains('studying') !== on) st.classList.toggle('studying', on);
      if ($('roomOnChip')) $('roomOnChip').hidden = !on;
    }
  }

  /* ── 내 방 시작하기 (온보딩 시트) ── */
  let rsPick = { room: '', char: '' };
  function renderRoomSetup() {
    const m = isKnownMode(S.settings.mode) ? S.settings.mode : 'general';
    const rid = ROOM_DEFS[rsPick.room] ? rsPick.room : currentRoomId();
    rsPick.room = rid;
    const pool = roomCharPool();
    const curChar = S.settings.character;
    const cr = rsPick.char || ((pool.includes(curChar) || isCustomCharKey(curChar)) ? curChar : modeCharOf(m));
    rsPick.char = cr;
    if ($('rsLead')) $('rsLead').textContent = `1️⃣ 내 방을 골라 주세요 · 지금은 ${MODES[m].icon} ${MODES[m].name} 모드`;
    if ($('rsRooms')) {
      $('rsRooms').innerHTML = ROOM_ORDER.map(k => {
        const d = ROOM_DEFS[k];
        return `<button type="button" class="rp-item${k === rid ? ' on' : ''}" data-rs-room="${k}" aria-pressed="${k === rid}" title="${escapeAttr(d.desc)}">
          <span class="rp-thumb"><img src="${d.img}" alt="" draggable="false"><i>${d.tag}</i></span>
          <span class="rp-name">${escapeHTML(d.name)}</span></button>`;
      }).join('');
    }
    if ($('rsChars')) {
      const extra = [];
      if (S.settings.customChar) extra.push('custom');
      if (S.settings.customChar && S.settings.customChar2) extra.push('custom2');
      $('rsChars').innerHTML = pool.concat(extra).map(k =>
        `<button type="button" class="rc-item${k === cr ? ' on' : ''}" data-rs-char="${k}" aria-pressed="${k === cr}">
          ${charMarkup(k)}<span>${escapeHTML(roomCharName(k))}</span></button>`).join('');
    }
    if ($('rsFollow')) $('rsFollow').checked = roomFollowMode();
  }
  function openRoomSetup() {
    rsPick = { room: currentRoomId(), char: S.settings.character };
    renderRoomSetup();
    openSheet('room');
  }
  function finishRoomSetup() {
    const r = roomState();
    const m = isKnownMode(S.settings.mode) ? S.settings.mode : 'general';
    if ($('rsFollow')) r.followMode = !!$('rsFollow').checked;
    if (ROOM_DEFS[rsPick.room]) {
      if (roomFollowMode()) r.roomByMode[m] = rsPick.room; else r.customRoom = rsPick.room;
    }
    if (rsPick.char) {
      S.settings.character = rsPick.char;
      if (!isCustomCharKey(rsPick.char) && roomFollowMode() && CHARACTERS[rsPick.char]) {
        if (!S.settings.modeChars) S.settings.modeChars = {};
        S.settings.modeChars[m] = rsPick.char;
      }
    }
    r.setupDone = true;
    r.at = Date.now();
    S.settingsAt = Date.now();
    save(true);
    applyCharacter();
    closeSheets();
    renderRoom(true); renderDeco(); renderHero();
    toast('내 방 완성! 공부한 만큼 저금통에 돈이 쌓여요 🐷');
  }
  /* ── 내 방 이벤트 ── */
  function bindRoom() {
    const panel = $('panel-room');
    if (!panel) return;
    panel.addEventListener('click', (e) => {
      const buy = e.target.closest('[data-room-buy]');
      if (buy) { buyRoomItem(buy.dataset.roomBuy); return; }
      const tog = e.target.closest('[data-room-toggle]');
      if (tog) { toggleRoomItem(tog.dataset.roomToggle); return; }
      const rp = e.target.closest('[data-room-pick]');
      if (rp) { pickRoom(rp.dataset.roomPick); return; }
      const ch = e.target.closest('[data-room-char]');
      if (ch) { pickRoomChar(ch.dataset.roomChar); return; }
      if (e.target.closest('#roomDecoBtn') || e.target.closest('#roomSetupBtn')) { openRoomSetup(); return; }
    });
    if ($('roomFollowChk')) $('roomFollowChk').addEventListener('change', (e) => setRoomFollow(e.target.checked));
    const sheet = $('sheet-room');
    if (sheet) {
      sheet.addEventListener('click', (e) => {
        const rr = e.target.closest('[data-rs-room]');
        if (rr) { rsPick.room = rr.dataset.rsRoom; renderRoomSetup(); return; }
        const rc = e.target.closest('[data-rs-char]');
        if (rc) { rsPick.char = rc.dataset.rsChar; renderRoomSetup(); return; }
        if (e.target.closest('#rsDone')) { finishRoomSetup(); return; }
      });
    }
    if ($('decoRoomList')) $('decoRoomList').addEventListener('click', (e) => {
      const rb = e.target.closest('[data-deco-room]');
      if (rb) pickRoom(rb.dataset.decoRoom);
    });
    if ($('piggyChip')) $('piggyChip').addEventListener('click', () => {
      if (foldState.panel) setFold('panel', false);
      switchTab('room');
      renderRoom(true);
    });
    bindRoomArrange();
  }

  /* ── 소품 자유 배치 · 배치 꾸미기 모드 (v1.7.1) ──
     · ‘배치 꾸미기’를 켜면 방 무대 위 소품을 마우스·터치로 끌어서 옮긴다.
     · 고른 소품은 − / + 크기 · 좌우 반전 · 앞으로 / 뒤로 · 기본 위치 툴바로 다듬는다.
     · 바뀐 위치는 S.room.layout[방id][소품id] 에 저장되어 새로고침·기기 간 동기화에도 따라간다. */
  let roomArrange = { on: false, sel: '', resetArm: false };
  let roomDrag = null;
  function roomArrangeToolbar() {
    const bar = $('roomArrangeBar'), btn = $('roomArrangeBtn'), stage = $('roomStage');
    if (!bar || !btn || !stage) return;
    stage.classList.toggle('arranging', !!roomArrange.on);
    bar.hidden = !roomArrange.on;
    btn.setAttribute('aria-pressed', roomArrange.on ? 'true' : 'false');
    btn.textContent = roomArrange.on ? '✓ 배치 완료' : '🎨 배치 꾸미기';
    const rid = currentRoomId();
    const any = roomPlacedList(rid).length > 0;
    const it = roomArrange.sel ? roomItem(roomArrange.sel) : null;
    const selOn = !!(it && roomPlaced(it.id));
    if (!selOn) roomArrange.sel = '';
    if ($('roomArrangeSel')) {
      $('roomArrangeSel').textContent = selOn ? `${it.name} 선택됨` : (any ? '소품을 눌러 고르세요' : '아직 방에 놓인 소품이 없어요');
    }
    if ($('roomArrangeHint')) {
      $('roomArrangeHint').textContent = any
        ? (selOn ? '끄는 대로 움직여요 · 크기·반전·순서도 바꿔 보세요' : '소품을 끌어서 원하는 자리에 놓아 보세요')
        : '아래 소품 상점에서 소품을 사서 놓으면 여기서 꾸밀 수 있어요';
    }
    document.querySelectorAll('#roomArrangeBar [data-rab]').forEach(b => {
      const act = b.dataset.rab;
      if (act === 'done') return;
      if (act === 'resetAll') {
        b.disabled = !any;
        if (!roomArrange.resetArm) b.textContent = '초기화';
        return;
      }
      b.disabled = !selOn;
    });
    document.querySelectorAll('#roomItems .room-item').forEach(el => {
      el.classList.toggle('sel', !!roomArrange.on && el.dataset.item === roomArrange.sel);
    });
  }
  function setRoomArrange(on) {
    roomArrange.on = !!on;
    roomArrange.resetArm = false;
    if (!on) { roomArrange.sel = ''; stopRoomDrag(); }
    roomArrangeToolbar();
  }
  function selectRoomItem(id) {
    if (!roomArrange.on) return;
    roomArrange.sel = (id && roomItem(id)) ? id : '';
    roomArrangeToolbar();
  }
  function stopRoomDrag() {
    if (roomDrag && roomDrag.el) {
      try { roomDrag.el.classList.remove('dragging'); roomDrag.el.releasePointerCapture(roomDrag.pointerId); } catch (err) {}
    }
    roomDrag = null;
  }
  function beginRoomDrag(e, el) {
    if (!roomArrange.on) return;
    const stage = $('roomStage');
    const it = el && el.dataset ? roomItem(el.dataset.item) : null;
    if (!stage || !it || !roomPlaced(it.id)) return;
    selectRoomItem(it.id);
    const er = el.getBoundingClientRect();
    const rid = currentRoomId();
    const cur = roomLayoutFor(rid, it);
    const box = roomItemBox(it, cur);
    roomDrag = {
      id: it.id, rid, el, stage, pointerId: e.pointerId,
      grabX: clamp(e.clientX - er.left, 0, er.width),
      grabY: clamp(e.clientY - er.top, 0, er.height),
      startX: e.clientX, startY: e.clientY, moved: false,
      wPct: box.w, hPct: box.h,
      x: cur.x, y: cur.y, s: box.s, f: cur.f, z: cur.z
    };
    try { el.setPointerCapture(e.pointerId); } catch (err) {}
    el.classList.add('dragging');
  }
  function moveRoomDrag(e) {
    const d = roomDrag;
    if (!d || e.pointerId !== d.pointerId) return;
    if (!d.moved && Math.abs(e.clientX - d.startX) + Math.abs(e.clientY - d.startY) > 3) d.moved = true;
    if (!d.moved) return;
    if (e.cancelable) e.preventDefault();
    const sr = d.stage.getBoundingClientRect();
    if (!sr.width || !sr.height) return;
    d.x = clamp(((e.clientX - sr.left - d.grabX) / sr.width) * 100, 0, Math.max(0, 100 - d.wPct));
    d.y = clamp(((e.clientY - sr.top - d.grabY) / sr.height) * 100, 0, Math.max(0, 100 - d.hPct));
    d.el.style.left = d.x + '%';
    d.el.style.top = d.y + '%';
  }
  function endRoomDrag(e) {
    const d = roomDrag;
    if (!d || (e && e.pointerId !== undefined && e.pointerId !== d.pointerId)) return;
    roomDrag = null;
    try { d.el.classList.remove('dragging'); d.el.releasePointerCapture(d.pointerId); } catch (err) {}
    if (!d.moved) return;
    const it = roomItem(d.id);
    if (!it) return;
    setRoomItemLayout(d.rid, it, { x: d.x, y: d.y, s: d.s, f: d.f, z: d.z });
    save(true);
    renderRoom(true);
  }
  function roomArrangeAction(act) {
    if (act === 'done') { setRoomArrange(false); return; }
    const rid = currentRoomId();
    const r = roomState();
    if (act === 'resetAll') {
      if (!roomPlacedList(rid).length) return;
      if (!roomArrange.resetArm) {
        roomArrange.resetArm = true;
        const rb = document.querySelector('#roomArrangeBar [data-rab="resetAll"]');
        if (rb) rb.textContent = '한 번 더 누르면 초기화';
        setTimeout(() => { if (roomArrange.resetArm) { roomArrange.resetArm = false; roomArrangeToolbar(); } }, 3500);
        return;
      }
      roomArrange.resetArm = false;
      delete r.layout[rid];
      r.at = Date.now();
      save(true);
      renderRoom(true);
      toast('소품을 기본 배치로 되돌렸어요');
      return;
    }
    const it = roomArrange.sel ? roomItem(roomArrange.sel) : null;
    if (!it || !roomPlaced(it.id)) return;
    const cur = roomLayoutFor(rid, it);
    const next = Object.assign({}, cur);
    if (act === 'smaller') next.s = clamp(cur.s / 1.15, ROOM_SCALE_MIN, ROOM_SCALE_MAX);
    else if (act === 'bigger') next.s = clamp(cur.s * 1.15, ROOM_SCALE_MIN, ROOM_SCALE_MAX);
    else if (act === 'flip') next.f = !cur.f;
    else if (act === 'front') { const zs = roomPlacedList(rid).map(o => o.l.z); next.z = clamp(Math.max.apply(null, zs) + 1, 0, ROOM_Z_MAX); }
    else if (act === 'back') { const zs = roomPlacedList(rid).map(o => o.l.z); next.z = clamp(Math.min.apply(null, zs) - 1, 0, ROOM_Z_MAX); }
    else if (act === 'resetOne') {
      setRoomItemLayout(rid, it, null);
      save(true);
      renderRoom(true);
      toast(`${it.name}${josa(it.name, '을', '를')} 기본 위치로 되돌렸어요`);
      return;
    } else return;
    setRoomItemLayout(rid, it, next);
    save(true);
    renderRoom(true);
  }
  function bindRoomArrange() {
    if ($('roomArrangeBtn')) $('roomArrangeBtn').addEventListener('click', () => setRoomArrange(!roomArrange.on));
    const bar = $('roomArrangeBar');
    if (bar) {
      bar.addEventListener('click', (e) => {
        const b = e.target.closest('[data-rab]');
        if (b && !b.disabled) roomArrangeAction(b.dataset.rab);
      });
    }
    const itemsBox = $('roomItems');
    if (itemsBox) {
      itemsBox.addEventListener('pointerdown', (e) => {
        if (!roomArrange.on) return;
        const el = e.target.closest('.room-item');
        if (!el) { selectRoomItem(''); return; }
        if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
        e.preventDefault();
        beginRoomDrag(e, el);
      });
    }
    window.addEventListener('pointermove', moveRoomDrag, { passive: false });
    window.addEventListener('pointerup', endRoomDrag);
    window.addEventListener('pointercancel', endRoomDrag);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && roomArrange.on && !(e.target && e.target.closest && e.target.closest('input,textarea,select'))) {
        setRoomArrange(false);
      }
    });
  }

  const GRADE_POINTS = { 'A+': 4.5, 'A': 4.0, 'B+': 3.5, 'B': 3.0, 'C+': 2.5, 'C': 2.0, 'D+': 1.5, 'D': 1.0, 'F': 0 };

  /* 고등학생 기본 교시 — 점심·야자까지 지민 님이 고칠 수 있다 */
  function defaultPeriods() {
    return [
      { id: 'p1', label: '1교시', start: '09:00', end: '09:50', kind: 'class' },
      { id: 'p2', label: '2교시', start: '10:00', end: '10:50', kind: 'class' },
      { id: 'p3', label: '3교시', start: '11:00', end: '11:50', kind: 'class' },
      { id: 'p4', label: '4교시', start: '12:00', end: '12:50', kind: 'class' },
      { id: 'lunch', label: '점심', start: '12:50', end: '13:40', kind: 'lunch' },
      { id: 'p5', label: '5교시', start: '13:40', end: '14:30', kind: 'class' },
      { id: 'p6', label: '6교시', start: '14:40', end: '15:30', kind: 'class' },
      { id: 'p7', label: '7교시', start: '15:40', end: '16:30', kind: 'class' },
      { id: 'y1', label: '야자1', start: '19:00', end: '20:10', kind: 'night' },
      { id: 'y2', label: '야자2', start: '20:20', end: '21:30', kind: 'night' }
    ];
  }

  /* ── 대학생 학기 (v1.5.1) ──
     학기가 끝나면 지난 과목을 지우지 않고 학기를 하나 더 만들어 넘어간다.
     시간표·과제/시험·성적이 학기마다 따로 쌓이고, 평점은 이번 학기와 전체 누적으로 본다. */
  function semNameFor(dt) {
    const d = dt instanceof Date ? dt : new Date();
    const mo = d.getMonth() + 1;
    const year = d.getFullYear();
    /* 3~8월은 1학기, 9~2월은 2학기 (겨울 계절학기는 2학기에 붙여 둔다) */
    return `${year}-${(mo >= 3 && mo <= 8) ? 1 : 2}학기`;
  }
  /* '2026-2학기' 다음은 '2027-1학기' — 새 학기 이름을 미리 채워 준다 */
  function semNextName(name) {
    const m = String(name || '').match(/(\d{4})\s*-?\s*([12])\s*학기/);
    if (!m) return semNameFor();
    const y = Number(m[1]), t = Number(m[2]);
    return t === 1 ? `${y}-2학기` : `${y + 1}-1학기`;
  }
  function newSemester(name) {
    return { id: 'sm' + uid(), name: str(name, 20) || semNameFor(), classes: [], assignments: [], grades: [] };
  }

  function defaultModeData() {
    const sem = { id: 'smbase', name: semNameFor(), classes: [], assignments: [], grades: [] };
    return {
      college: { at: 0, currentSemesterId: sem.id, semesters: [sem] },
      high: {
        at: 0, periods: defaultPeriods(), lessons: {}, plans: [], mocks: [],
        school: { name: '', code: '', office: '' }, meals: {}
      },
      job: { at: 0, apps: [], certs: [] },
      exam: { at: 0, exams: [], goals: {}, targets: {}, scores: [] },
      worker: {
        at: 0, workStart: '09:00', workEnd: '18:00', workDays: [1, 2, 3, 4, 5],
        tasks: [], projects: [], schedules: []
      }
    };
  }

  const str = (v, n) => String(v == null ? '' : v).slice(0, n || 300);
  const num = (v) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
  const dateStr = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : '');
  const timeStr = (v) => (/^\d{1,2}:\d{2}$/.test(String(v || '')) ? String(v).padStart(5, '0') : '');
  function normModeData(src) {
    const d = defaultModeData();
    if (!src || typeof src !== 'object') return d;
    const arr = (v) => (Array.isArray(v) ? v.filter(x => x && typeof x === 'object') : null);
    const pickArr = (v, fb) => { const a = arr(v); return a || fb; };
    const atOf = (o) => num(o && o.at);

    const c = src.college || {};
    d.college.at = atOf(c);
    const normClass = (x) => ({
      id: str(x.id, 20) || 'c' + uid(), name: str(x.name, 40), day: Math.min(6, Math.max(0, Math.round(num(x.day)))),
      start: timeStr(x.start) || '09:00', end: timeStr(x.end) || '10:00', room: str(x.room, 30)
    });
    const normAssign = (x) => ({
      id: str(x.id, 20) || 'a' + uid(), title: str(x.title, 60),
      kind: x.kind === '시험' ? '시험' : '과제', subject: str(x.subject, 30), due: dateStr(x.due)
    });
    const normGrade = (x) => ({
      id: str(x.id, 20) || 'g' + uid(), name: str(x.name, 40),
      credits: Math.min(12, Math.max(0, num(x.credits))),
      grade: GRADE_POINTS[x.grade] != null ? x.grade : 'A'
    });
    const normSem = (s) => ({
      id: str(s.id, 20) || 'sm' + uid(), name: str(s.name, 20) || semNameFor(),
      classes: pickArr(s.classes, []).map(normClass).filter(x => x.name).slice(0, 80),
      assignments: pickArr(s.assignments, []).map(normAssign).filter(x => x.title).slice(0, 120),
      grades: pickArr(s.grades, []).map(normGrade).filter(x => x.name).slice(0, 80)
    });
    /* v1.5.1 — 학기별 저장. 예전 저장(v1.5.0 이하)의 college.classes·assignments·grades 는
       첫 학기(기본 이름: 지금 학기)로 유실 없이 옮긴다. */
    const sems = (arr(c.semesters) || []).map(normSem).filter(x => x.name);
    const legacy = {
      classes: pickArr(c.classes, []).map(normClass).filter(x => x.name),
      assignments: pickArr(c.assignments, []).map(normAssign).filter(x => x.title),
      grades: pickArr(c.grades, []).map(normGrade).filter(x => x.name)
    };
    const legacyN = legacy.classes.length + legacy.assignments.length + legacy.grades.length;
    if (!sems.length) {
      const first = newSemester(str(c.semesterName, 20) || semNameFor());
      first.classes = legacy.classes;
      first.assignments = legacy.assignments;
      first.grades = legacy.grades;
      d.college.semesters = [first];
    } else {
      if (legacyN) {
        /* 구버전 기기가 예전 모양으로 보내 온 자료 — 덮어쓰지 않고 첫 학기에 없던 것만 더한다 */
        const first = sems[0];
        const seen = new Set();
        sems.forEach(s => {
          s.classes.forEach(x => seen.add('c' + x.id));
          s.assignments.forEach(x => seen.add('a' + x.id));
          s.grades.forEach(x => seen.add('g' + x.id));
        });
        legacy.classes.forEach(x => { if (!seen.has('c' + x.id)) { first.classes.push(x); seen.add('c' + x.id); } });
        legacy.assignments.forEach(x => { if (!seen.has('a' + x.id)) { first.assignments.push(x); seen.add('a' + x.id); } });
        legacy.grades.forEach(x => { if (!seen.has('g' + x.id)) { first.grades.push(x); seen.add('g' + x.id); } });
      }
      d.college.semesters = sems;
    }
    const want = str(c.currentSemesterId, 20);
    d.college.currentSemesterId = d.college.semesters.some(s => s.id === want)
      ? want : d.college.semesters[0].id;

    const h = src.high || {};
    d.high.at = atOf(h);
    d.high.periods = pickArr(h.periods, defaultPeriods())
      .map(x => ({
        id: str(x.id, 20) || 'p' + uid(), label: str(x.label, 12) || '교시',
        start: timeStr(x.start) || '09:00', end: timeStr(x.end) || '09:50',
        kind: ['class', 'lunch', 'night'].includes(x.kind) ? x.kind : 'class'
      }))
      .sort((a, b) => a.start.localeCompare(b.start));
    d.high.lessons = (h.lessons && typeof h.lessons === 'object') ? h.lessons : {};
    /* 주간 교시표 (v1.5.1) — { 교시id: { 요일(1~5): 과목 } } */
    d.high.week = {};
    if (h.week && typeof h.week === 'object') {
      Object.keys(h.week).slice(0, 40).forEach(pid => {
        const row = h.week[pid];
        if (!row || typeof row !== 'object' || !/^[a-z0-9]{1,20}$/i.test(pid)) return;
        const out = {};
        [1, 2, 3, 4, 5].forEach(d2 => {
          const v = str(row[d2], 30);
          if (v) out[d2] = v;
        });
        if (Object.keys(out).length) d.high.week[pid] = out;
      });
    }
    d.high.plans = pickArr(h.plans, []).map(x => ({
      id: str(x.id, 20) || 'pl' + uid(), text: str(x.text, 80), done: !!x.done,
      day: dateStr(x.day) || studyKey(), created: num(x.created) || Date.now()
    })).filter(x => x.text);
    d.high.mocks = pickArr(h.mocks, []).map(x => ({
      id: str(x.id, 20) || 'm' + uid(), name: str(x.name, 40), date: dateStr(x.date)
    })).filter(x => x.name);
    const sc = h.school || {};
    d.high.school = { name: str(sc.name, 60), code: str(sc.code, 20), office: str(sc.office, 20) };
    d.high.meals = (h.meals && typeof h.meals === 'object') ? h.meals : {};

    const j = src.job || {};
    d.job.at = atOf(j);
    d.job.apps = pickArr(j.apps, []).map(x => ({
      id: str(x.id, 20) || 'j' + uid(), company: str(x.company, 40), role: str(x.role, 40),
      stage: ['서류', '인적성', '1차', '2차', '최종'].includes(x.stage) ? x.stage : '서류',
      status: ['진행 중', '합격', '불합격'].includes(x.status) ? x.status : '진행 중',
      nextAt: str(x.nextAt, 20), essay: str(x.essay, 1200), interview: str(x.interview, 1200),
      salary: str(x.salary, 120), updatedAt: num(x.updatedAt)
    })).filter(x => x.company);
    d.job.certs = pickArr(j.certs, []).map(x => ({
      id: str(x.id, 20) || 'ce' + uid(), name: str(x.name, 40), date: dateStr(x.date), target: num(x.target)
    })).filter(x => x.name);

    const e = src.exam || {};
    d.exam.at = atOf(e);
    d.exam.exams = pickArr(e.exams, []).map(x => ({
      id: str(x.id, 20) || 'e' + uid(), name: str(x.name, 40),
      kind: ['원서접수', '필기', '면접'].includes(x.kind) ? x.kind : '필기', date: dateStr(x.date)
    })).filter(x => x.name);
    d.exam.goals = (e.goals && typeof e.goals === 'object') ? e.goals : {};
    d.exam.targets = (e.targets && typeof e.targets === 'object') ? e.targets : {};
    d.exam.scores = pickArr(e.scores, []).map(x => ({
      id: str(x.id, 20) || 's' + uid(), name: str(x.name, 40), date: dateStr(x.date),
      s: (x.s && typeof x.s === 'object') ? x.s : {}
    })).filter(x => x.name);

    const w = src.worker || {};
    d.worker.at = atOf(w);
    d.worker.workStart = timeStr(w.workStart) || '09:00';
    d.worker.workEnd = timeStr(w.workEnd) || '18:00';
    d.worker.workDays = Array.isArray(w.workDays)
      ? [...new Set(w.workDays.map(v => Math.round(num(v))).filter(v => v >= 1 && v <= 7))]
      : [1, 2, 3, 4, 5];
    d.worker.tasks = pickArr(w.tasks, []).map(x => ({
      id: str(x.id, 20) || 't' + uid(), text: str(x.text, 100), done: !!x.done, created: num(x.created) || Date.now()
    })).filter(x => x.text);
    d.worker.projects = pickArr(w.projects, []).map(x => ({
      id: str(x.id, 20) || 'pr' + uid(), name: str(x.name, 50), due: dateStr(x.due)
    })).filter(x => x.name);
    d.worker.schedules = pickArr(w.schedules, []).map(x => ({
      id: str(x.id, 20) || 'sc' + uid(), date: dateStr(x.date),
      kind: ['연차', '미팅', '일정', '반차'].includes(x.kind) ? x.kind : '일정', text: str(x.text, 60)
    })).filter(x => x.text);
    return d;
  }

  /* 모드별 자료 — 없으면 기본값으로 채워 준다 */
  function modeData(m) {
    S.modeData = S.modeData || defaultModeData();
    if (!S.modeData[m] || typeof S.modeData[m] !== 'object') S.modeData[m] = defaultModeData()[m];
    return S.modeData[m];
  }
  function touchMode(m) {
    const d = modeData(m);
    d.at = Date.now();
    S.updatedAt = Date.now();
  }
  /* 대학생 학기 목록 — 비어 있으면 지금 학기 하나를 만들어 준다.
     배열을 새로 갈아끼우지 않는다(불러온 쪽이 push 한 학기가 사라지지 않게). */
  function collegeSems() {
    const c = modeData('college');
    if (!Array.isArray(c.semesters)) c.semesters = [];
    const list = c.semesters;
    for (let i = list.length - 1; i >= 0; i--) {
      if (!list[i] || typeof list[i] !== 'object') list.splice(i, 1);
    }
    if (!list.length) {
      const s = newSemester(semNameFor());
      list.push(s);
      c.currentSemesterId = s.id;
    }
    list.forEach(s => {
      if (!Array.isArray(s.classes)) s.classes = [];
      if (!Array.isArray(s.assignments)) s.assignments = [];
      if (!Array.isArray(s.grades)) s.grades = [];
    });
    return list;
  }
  /* 지금 보고 있는 학기 — 시간표·과제·성적은 모두 이 학기 것을 쓴다 */
  function collegeCur() {
    const c = modeData('college');
    const sems = collegeSems();
    let s = sems.find(x => x.id === c.currentSemesterId);
    if (!s) { s = sems[0]; c.currentSemesterId = s.id; }
    return s;
  }
  /* 학기 평점 — 이수학점(분모)과 평점 합 */
  function semGpa(sem) {
    let cr = 0, cp = 0;
    ((sem && sem.grades) || []).forEach(g => {
      cr += num(g.credits);
      cp += num(g.credits) * (GRADE_POINTS[g.grade] || 0);
    });
    return { cr, gpa: cr > 0 ? cp / cr : 0 };
  }
  /* 전체 학기 누적 평점 — 학기별 (평점×학점)을 모두 더해 나눈다 */
  function collegeTotalGpa() {
    let cr = 0, cp = 0, sems = 0;
    collegeSems().forEach(s => {
      const r = semGpa(s);
      if (r.cr > 0) sems++;
      cr += r.cr;
      cp += r.cr * r.gpa;
    });
    return { cr, gpa: cr > 0 ? cp / cr : 0, sems };
  }
  function todayClasses() {
    const day = new Date().getDay();
    return collegeCur().classes.filter(c => num(c.day) === day).sort((a, b) => a.start.localeCompare(b.start));
  }
  function hoursToday(key) {
    return Number((today() && today().seconds) || 0) / 3600;
  }
  /* 이름으로 그날 과목 초를 찾는다 — 과목 id 는 기기마다 달라 이름으로 맞춘다 */
  function subjectSecondsByName(name, key) {
    const t = term();
    const d = (t.days || {})[key || studyKey()] || {};
    let sec = 0;
    Object.keys(d.subjects || {}).forEach(id => {
      const r = d.subjects[id] || {};
      if ((r.name || '') === name) sec += num(r.seconds);
    });
    return sec;
  }
  function fmtLeftMin(mins) {
    mins = Math.max(0, Math.round(mins));
    if (mins < 60) return mins + '분';
    const h = Math.floor(mins / 60), m = mins % 60;
    return m ? `${h}시간 ${m}분` : `${h}시간`;
  }
  function fmtHMS(sec) {
    sec = Math.max(0, Math.round(sec));
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return `${h}:${pad(m)}:${pad(s)}`;
  }
  const hmToMin = (s) => {
    const [h, m] = String(s || '').split(':').map(Number);
    return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
  };
  const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
  const nowSec = () => { const d = new Date(); return d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds(); };
  function ddayLabel(date) {
    if (!date) return '';
    const t = new Date(todayKey() + 'T00:00:00').getTime();
    const d = new Date(date + 'T00:00:00').getTime();
    if (!Number.isFinite(d)) return '';
    const diff = Math.round((d - t) / 86400000);
    if (diff === 0) return 'D-DAY';
    return diff > 0 ? 'D-' + diff : 'D+' + (-diff);
  }
  function ddayClass(date) {
    if (!date) return '';
    const t = new Date(todayKey() + 'T00:00:00').getTime();
    const d = new Date(date + 'T00:00:00').getTime();
    const diff = Math.round((d - t) / 86400000);
    return diff < 0 ? 'past' : diff === 0 ? 'today' : diff <= 3 ? 'soon' : '';
  }
  /* 연속 공부일 — 하루 10분 이상 쌓인 날이 오늘(또는 어제)부터 며칠 이어졌나 */
  function streakDays() {
    const has = (dt) => {
      const k = keyOf(dt);
      let sec = 0;
      termList().forEach(t => { sec += num(((t.days || {})[k] || {}).seconds); });
      return sec >= 600;
    };
    const d = new Date(studyKey() + 'T00:00:00');
    if (!has(d)) d.setDate(d.getDate() - 1);
    let n = 0;
    while (has(d) && n < 3660) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }

  /* ── 모드 바꾸기 ── */
  function modeTabs() { return MODE_TABS[MODES[S.settings.mode] ? S.settings.mode : 'general']; }
  function renderModeList() {
    const el = $('modeList');
    if (!el) return;
    el.innerHTML = Object.keys(MODES).map(k => {
      const m = MODES[k];
      return `<button type="button" class="mode-card${k === S.settings.mode ? ' on' : ''}" data-mode="${k}">
        <span class="mi" aria-hidden="true">${m.icon}</span>
        <b>${m.name}</b>
        <i>${escapeHTML(m.desc)}</i>
      </button>`;
    }).join('');
    const now = MODES[S.settings.mode] || MODES.general;
    if ($('modeNowLine')) $('modeNowLine').textContent = `지금은 ${now.icon} ${now.name} 모드예요.`;
  }
  function setMode(m) {
    if (!MODES[m]) return;
    S.settings.mode = m;
    S.settings.modeChosen = true;
    S.settingsAt = Date.now();
    save(true);
    applyMode();
    renderHero();
    renderSettings();
    closeSheets();
    toast(`${MODES[m].icon} ${MODES[m].name} 모드로 바꿨어요 · 기록은 그대로예요`);
  }
  function applyMode() {
    if (!isKnownMode(S.settings.mode)) S.settings.mode = 'general';
    const m = S.settings.mode;
    document.documentElement.dataset.mode = m;
    /* 모드 색 프리셋 — 직접 고른 색이 있으면 그대로 둔다 (v1.5.0) */
    if (S.settings.accentPreset !== false) {
      const want = MODE_ACCENT[m] || 'sage';
      if (S.settings.accent !== want) { S.settings.accent = want; }
    }
    applyAccent();
    /* 모드 캐릭터 (v1.5.7) — 내가 올린 사진은 모든 모드 공통, 낙서 친구만 모드별로 바뀐다.
       v1.7.0 — [모드 따라 방·캐릭터 자동 전환]을 끄면 모드를 바꿔도 고른 캐릭터를 그대로 지킨다 */
    if (!isCustomCharKey(S.settings.character) && (typeof roomFollowMode !== 'function' || roomFollowMode())) {
      const wantChar = modeCharOf(m);
      if (S.settings.character !== wantChar) S.settings.character = wantChar;
      applyCharacter();
    }
    if ($('modeChipIco')) $('modeChipIco').textContent = MODES[m].icon;
    if ($('modeChipName')) $('modeChipName').textContent = MODES[m].name;
    if ($('modeChip')) $('modeChip').hidden = false;   /* 모드 바꾸기 입구 — 어느 모드에서나 (v1.5.1) */
    if ($('modeOpenBtn')) $('modeOpenBtn').textContent = `${MODES[m].icon} ${MODES[m].name} 모드 · 바꾸기`;
    /* 이 모드에서 쓰는 탭만 보이게 */
    const tabs = modeTabs();
    [...document.querySelectorAll('#tabs [data-tab]')].forEach(b => {
      const allowed = tabs.includes(b.dataset.tab);
      b.hidden = !allowed;
      b.style.display = allowed ? '' : 'none';
    });
    ['cal', 'memo', 'subject', 'goal', 'school', 'job', 'exam', 'work', 'room'].forEach(t => {
      const p = $('panel-' + t);
      if (p) p.dataset.modeAllowed = tabs.includes(t) ? '1' : '';
    });
    renderSchoolPanel();
    renderJobPanel();
    renderExamPanel();
    renderWorkPanel();
    renderModeList();
    if (typeof renderRoom === 'function') renderRoom(true);
    switchTab(tabs[0]);
    renderModeNow();
  }
  function openModeSheet() {
    renderModeList();
    openSheet('mode');
  }

  /* ── 히어로 아래 한 줄: 지금 수업/교시/퇴근/지원/시험 ── */
  function modeNowInfo() {
    const m = S.settings.mode;
    const icon = (MODES[m] || MODES.general).icon;
    if (m === 'college') {
      const list = todayClasses();
      const nm = nowMin();
      const cur = list.find(c => hmToMin(c.start) <= nm && nm < hmToMin(c.end));
      const next = list.find(c => hmToMin(c.start) > nm);
      const remain = list.filter(c => hmToMin(c.end) > nm).length;
      let main = '오늘 수업이 없어요';
      if (cur) main = `지금 ${cur.name} · 끝까지 ${fmtLeftMin(hmToMin(cur.end) - nm)}`;
      else if (next) main = `${next.name} 시작까지 ${fmtLeftMin(hmToMin(next.start) - nm)}`;
      else if (list.length) main = '오늘 수업은 다 끝났어요';
      const due = collegeCur().assignments.filter(a => a.due).sort((a, b) => a.due.localeCompare(b.due))[0];
      const semName = collegeCur().name;
      const sub = `${semName} · 오늘 수업 ${list.length}개` + (due ? ` · ${due.title} ${ddayLabel(due.due)}` : '');
      return { icon: '🎓', main, sub, tab: 'school', left: remain };
    }
    if (m === 'high') {
      const ps = modeData('high').periods;
      const nm = nowMin();
      const cur = ps.find(p => hmToMin(p.start) <= nm && nm < hmToMin(p.end));
      const next = ps.find(p => hmToMin(p.start) > nm);
      let main = '오늘 시간표를 채워 보세요';
      if (cur) main = `${cur.label} 끝까지 ${fmtLeftMin(hmToMin(cur.end) - nm)}`;
      else if (next) main = `${next.label} 시작까지 ${fmtLeftMin(hmToMin(next.start) - nm)}`;
      else main = '오늘 일정은 다 끝났어요';
      const plans = modeData('high').plans.filter(p => p.day === studyKey());
      const left = plans.filter(p => !p.done).length;
      return { icon: '🏫', main, sub: `오늘 계획 ${left}개 남음 · ${ps.length}칸 시간표`, tab: 'school' };
    }
    if (m === 'worker') {
      const w = modeData('worker');
      const start = hmToMin(w.workStart), end = hmToMin(w.workEnd);
      const dow = new Date().getDay() === 0 ? 7 : new Date().getDay();
      const work = (w.workDays || []).includes(dow);
      const sec = nowSec();
      const focus = `오늘 집중 ${fmtShort(today().seconds)} · ${won(today().earned)}`;
      if (!work) return { icon: '🏢', main: '오늘은 휴무예요', sub: '출근일을 정하려면 직장 탭에서', tab: 'work' };
      if (sec < start * 60) return { icon: '🏢', main: `출근까지 ${fmtHMS(start * 60 - sec)}`, sub: focus, tab: 'work' };
      if (sec >= end * 60) return { icon: '🏢', main: '퇴근 완료 🎉', sub: focus, tab: 'work' };
      return { icon: '🏢', main: `퇴근까지 ${fmtHMS(end * 60 - sec)}`, sub: focus, tab: 'work' };
    }
    if (m === 'job') {
      const apps = modeData('job').apps.filter(a => a.status === '진행 중');
      const upcoming = apps.filter(a => a.nextAt).sort((a, b) => a.nextAt.localeCompare(b.nextAt))[0];
      let main = apps.length ? `진행 중 ${apps.length}곳` : '지원 현황을 적어 보세요';
      let sub = '지원·면접 일정을 한눈에';
      if (upcoming) {
        const t = new Date(upcoming.nextAt).getTime();
        const diff = t - Date.now();
        main = `${upcoming.company} ${upcoming.stage}`;
        sub = diff > 0 ? `${upcoming.stage} 일정까지 ${fmtLeftMin(diff / 60000)}` : `${upcoming.stage} 일정이 지났어요`;
      }
      const cert = modeData('job').certs.filter(c => c.date).sort((a, b) => a.date.localeCompare(b.date))[0];
      if (cert) sub += ` · ${cert.name} ${ddayLabel(cert.date)}`;
      return { icon: '💼', main, sub, tab: 'job' };
    }
    if (m === 'exam') {
      const exams = modeData('exam').exams.filter(e => e.date).sort((a, b) => a.date.localeCompare(b.date));
      const up = exams.find(e => ddayLabel(e.date) && !ddayLabel(e.date).startsWith('D+'));
      const goals = Object.keys(modeData('exam').goals || {});
      let doneN = 0;
      goals.forEach(n => { if (subjectSecondsByName(n) >= num(modeData('exam').goals[n]) * 3600) doneN++; });
      return {
        icon: '📚',
        main: up ? `${up.name} ${up.kind} ${ddayLabel(up.date)}` : '시험 일정을 적어 보세요',
        sub: `오늘 순공 ${fmtShort(today().seconds)}` + (goals.length ? ` · 과목 목표 ${doneN}/${goals.length}` : ''),
        tab: 'exam'
      };
    }
    return null;
  }
  function renderModeNow() {
    const el = $('modeNow');
    const info = el ? modeNowInfo() : null;
    if (el) {
      if (!info) el.hidden = true;
      else {
        el.hidden = false;
        if ($('modeNowIco')) $('modeNowIco').textContent = info.icon;
        if ($('modeNowMain')) $('modeNowMain').textContent = info.main;
        if ($('modeNowSub')) $('modeNowSub').textContent = info.sub || '';
        el.dataset.tab = info.tab || '';
      }
    }
    /* 연속 일 배지는 모드와 상관없이 늘 보여 준다 */
    const n = streakDays();
    if ($('streakBadge')) {
      $('streakBadge').hidden = n < 2;
      $('streakBadge').textContent = n >= 2 ? `🔥 연속 ${n}일` : '';
      $('streakBadge').title = '10분 이상 공부한 날이 이어지고 있어요';
    }
    /* 접힌 미니 탭 — 포모도로면 남은 시간과 집중/휴식 (v1.6.0) */
    const m = S.settings.mode;
    const pomoMini = pomoOn() ? pomoState() : null;
    let mainTime = `${Math.floor(today().seconds / 3600)}:${pad(Math.floor((today().seconds % 3600) / 60))}`;
    let infoText = `순공 ${fmtShort(today().seconds)}`;
    if (pomoMini) {
      const c = pomoClockText(pomoMini.left);
      mainTime = `${c.minText}:${c.secText}`;
      infoText = pomoMini.phase === 'break' ? '☕ 휴식' : `🍅 집중 ${pomoMini.sets}`;
    } else if (m === 'worker') {
      const w = modeData('worker');
      const start = hmToMin(w.workStart), end = hmToMin(w.workEnd);
      const dow = new Date().getDay() === 0 ? 7 : new Date().getDay();
      const work = (w.workDays || []).includes(dow);
      const sec = nowSec();
      if (work && sec < end * 60 && sec >= start * 60) mainTime = fmtHMS(end * 60 - sec).slice(0, -3);
      infoText = `집중 ${fmtShort(today().seconds)}`;
    } else if (m === 'college') {
      const remain = todayClasses().filter(c => hmToMin(c.end) > nowMin()).length;
      infoText = `수업 ${remain} · ${fmtShort(today().seconds)}`;
    } else if (m === 'high') {
      const ps = modeData('high').periods;
      const cur = ps.find(p => hmToMin(p.start) <= nowMin() && nowMin() < hmToMin(p.end));
      infoText = cur ? `${cur.label} 중` : `계획 ${modeData('high').plans.filter(p => p.day === studyKey() && !p.done).length}`;
    } else if (m === 'job') {
      infoText = `지원 ${modeData('job').apps.filter(a => a.status === '진행 중').length}곳`;
    } else if (m === 'exam') {
      infoText = `순공 ${fmtShort(today().seconds)}`;
    } else if (streakDays() >= 2) {
      infoText = `연속 ${streakDays()}일`;
    }
    if ($('miniTime')) $('miniTime').textContent = mainTime;
    if ($('miniInfo')) $('miniInfo').textContent = infoText;
  }

  /* ── 모드별 탭 렌더 ── */
  const MROW = (act, id, inner, extra) =>
    `<div class="mrow"${extra || ''}>${inner}<button type="button" class="mdel" data-act="${act}" data-id="${escapeAttr(id)}" aria-label="지우기">×</button></div>`;
  const MADD = (form, inner) => `<form class="madd" data-form="${form}">${inner}<button type="submit">추가</button></form>`;
  const LINK_ICON = '↗';

  function renderSchoolPanel() {
    const el = $('panel-school');
    if (!el) return;
    const m = S.settings.mode;
    if (m === 'college') el.innerHTML = collegeHtml();
    else if (m === 'high') el.innerHTML = highHtml();
    else el.innerHTML = '';
    placeClassPop();
    placeHighPop();
  }
  /* 고등학생 칸을 누르면 그 칸 아래에 입력 창을 띄운다 */
  function placeHighPop() {
    const pop = $('hgPop');
    const grid = $('hgGrid');
    if (!pop || !grid || !lessonCell) return;
    const cell = grid.querySelector(`[data-lesson-cell="${lessonCell.pid}|${lessonCell.day}"]`);
    const gRect = grid.getBoundingClientRect();
    const r = cell ? cell.getBoundingClientRect() : null;
    const want = r ? (r.bottom - gRect.top + 4) : 8;
    const maxTop = Math.max(6, grid.offsetHeight - pop.offsetHeight - 4);
    pop.style.top = Math.max(6, Math.min(want, maxTop)) + 'px';
  }
  /* 수업을 누르면 그 카드 바로 아래에 고치기 창을 띄운다 */
  function placeClassPop() {
    const pop = $('ttPop');
    const grid = $('ttGrid');
    if (!pop || !grid || !classEditId) return;
    const blk = grid.querySelector(`[data-class-tap="${classEditId}"]`);
    const gRect = grid.getBoundingClientRect();
    const r = blk ? blk.getBoundingClientRect() : null;
    const want = r ? (r.bottom - gRect.top + 6) : 8;
    const maxTop = Math.max(6, grid.offsetHeight - pop.offsetHeight - 4);
    pop.style.top = Math.max(6, Math.min(want, maxTop)) + 'px';
  }

  let semUi = '';   /* 학기 이름 입력칸: '' | 'add' | 'rename' */
  let collegeView = 'tt';   /* 시간표 | 과제·시험 | 학점 */
  let highView = 'tt';      /* 시간표 | 오늘 계획 | 모의고사 | 급식 */
  let classEditId = '';     /* 눌러서 고치는 수업 */
  let classFormOpen = false;/* ＋ 수업 추가 폼이 열렸나 */
  let lessonCell = null;    /* 고등학생 시간표: { pid, day } */

  /* 수업 블록 색 — 과목마다 다른 파스텔 (배경·글자·테두리) */
  function classTone(name) {
    const base = subjectColor(name);
    return { bg: mixHex(base, '#FFFFFF', 0.62), ink: mixHex(base, '#2B2620', 0.62), line: mixHex(base, '#FFFFFF', 0.35) };
  }

  /* 주간 시간표 격자 — 가로 요일 · 세로 시간 */
  const TT_HOUR = 38;
  function weekGridHtml(sem) {
    const list = sem.classes;
    const days = [1, 2, 3, 4, 5];
    if (list.some(c => num(c.day) === 6)) days.push(6);
    if (list.some(c => num(c.day) === 0)) days.push(0);
    const sm = list.map(c => hmToMin(c.start)).filter(v => v || v === 0);
    const em = list.map(c => hmToMin(c.end));
    const from = Math.max(6, Math.floor((sm.length ? Math.min.apply(null, sm) : 9 * 60) / 60));
    const to = Math.min(23, Math.max(from + 3, Math.ceil((em.length ? Math.max.apply(null, em) : 15 * 60) / 60)));
    const hours = [];
    for (let h = from; h < to; h++) hours.push(h);
    const H = hours.length * TT_HOUR;
    const lines = `repeating-linear-gradient(to bottom, var(--line) 0 1px, transparent 1px ${TT_HOUR}px)`;
    const cols = `30px repeat(${days.length}, minmax(0, 1fr))`;

    const blocks = (d) => list.filter(c => num(c.day) === d).map(c => {
      const t0 = hmToMin(c.start), t1 = hmToMin(c.end);
      const top = (t0 - from * 60) / 60 * TT_HOUR + 1;
      const hgt = Math.max(26, (t1 - t0) / 60 * TT_HOUR - 3);
      const tone = classTone(c.name);
      return `<button type="button" class="wk-blk" style="top:${top.toFixed(1)}px;height:${hgt.toFixed(1)}px;background:${tone.bg};color:${tone.ink};border-color:${tone.line}"
        data-class-tap="${escapeAttr(c.id)}" title="${escapeHTML(c.name)} ${escapeHTML(c.start)}~${escapeHTML(c.end)}">
        <b>${escapeHTML(c.name)}</b><i>${escapeHTML(c.room || c.start + '~' + c.end)}</i></button>`;
    }).join('');

    return `<div class="wk" id="ttGrid">
      <div class="wk-head" style="grid-template-columns:${cols}">
        <i></i>${days.map(d => `<b class="${d === 0 ? 'sun' : d === 6 ? 'sat' : ''}">${DAY7[d]}</b>`).join('')}
      </div>
      <div class="wk-body" style="grid-template-columns:${cols};height:${H}px">
        <div class="wk-time">${hours.map((h, i) => `<span style="top:${i * TT_HOUR}px">${pad(h)}</span>`).join('')}</div>
        ${days.map(d => `<div class="wk-col" style="background-image:${lines}" data-day="${d}">${blocks(d)}</div>`).join('')}
      </div>
      ${classPopHtml(sem)}
    </div>`;
  }

  /* 수업을 누르면 뜨는 작은 고치기 창 */
  function classPopHtml(sem) {
    if (!classEditId) return '';
    const c = sem.classes.find(x => x.id === classEditId);
    if (!c) { classEditId = ''; return ''; }
    return `<form class="wk-pop" id="ttPop" data-form="class-edit">
      <div class="wk-pop-h"><b>수업 고치기</b><button type="button" class="mdel" data-act="class-close" aria-label="닫기">×</button></div>
      <input name="name" maxlength="40" value="${escapeAttr(c.name)}" placeholder="과목명" required>
      <div class="wk-pop-row">
        <select name="day">${[1, 2, 3, 4, 5, 6, 0].map(d => `<option value="${d}"${num(c.day) === d ? ' selected' : ''}>${DAY7[d]}</option>`).join('')}</select>
        <input type="time" name="start" value="${escapeAttr(c.start)}" required>
        <input type="time" name="end" value="${escapeAttr(c.end)}" required>
      </div>
      <input name="room" maxlength="30" value="${escapeAttr(c.room)}" placeholder="강의실">
      <div class="wk-pop-row acts">
        <button type="submit" class="btn-ghost sm">저장</button>
        <button type="button" class="btn-ghost sm danger" data-act="class-edit-del" data-id="${escapeAttr(c.id)}">삭제</button>
      </div>
    </form>`;
  }

  function collegeHtml() {
    const sems = collegeSems();
    const sem = collegeCur();
    const semName = sem.name;
    const many = sems.length > 1;

    const chips = sems.map(s => `<button type="button" class="sem-chip${s.id === sem.id ? ' on' : ''}" data-sem-pick="${escapeAttr(s.id)}" aria-pressed="${s.id === sem.id ? 'true' : 'false'}">${escapeHTML(s.name)}</button>`).join('');
    const editor = semUi ? `
      <form class="sem-edit" data-form="sem-${semUi}">
        <input name="name" maxlength="20" value="${escapeAttr(semUi === 'add' ? semNextName(semName) : semName)}" placeholder="2027-1학기" aria-label="학기 이름" required>
        <button type="submit">${semUi === 'add' ? '만들기' : '저장'}</button>
        <button type="button" class="ghost" data-sem-act="cancel">취소</button>
      </form>` : '';

    const tasks = sem.assignments.filter(a => a.due).sort((a, b) => a.due.localeCompare(b.due));
    const cur = semGpa(sem);
    const all = collegeTotalGpa();
    const left = sem.classes.length;

    const ttView = `
    <div class="mcard">
      <div class="mc-head"><b>🎓 이번 주 수업</b><span>${left ? `${left}과목 · ${escapeHTML(semName)}` : escapeHTML(semName)}</span></div>
      ${left ? weekGridHtml(sem) : `<p class="mempty">${escapeHTML(semName)}에 넣은 수업이 아직 없어요. 아래에서 이번 학기 수업을 넣어 주세요.</p>`}
      <button type="button" class="btn-ghost sm wide add-toggle${classFormOpen ? ' on' : ''}" data-act="class-form-toggle">${classFormOpen ? '닫기' : '＋ 수업 추가'}</button>
      ${classFormOpen ? `<form class="madd wrap" data-form="class">
        <input name="name" maxlength="40" placeholder="과목명" required>
        <select name="day">${[1, 2, 3, 4, 5, 6, 0].map(d => `<option value="${d}"${d === 1 ? ' selected' : ''}>${DAY7[d]}</option>`).join('')}</select>
        <input type="time" name="start" value="09:00" required>
        <input type="time" name="end" value="10:30" required>
        <input name="room" maxlength="30" placeholder="강의실">
        <button type="submit">추가</button>
      </form>` : ''}
      <p class="hint">수업 카드를 누르면 바로 고치거나 지울 수 있어요. 끝나는 시각은 21:00까지.</p>
    </div>`;

    const taskView = `
    <div class="mcard">
      <div class="mc-head"><b>📌 과제 · 시험 D-day</b><span>${escapeHTML(semName)} · ${tasks.length}개</span></div>
      ${tasks.length ? tasks.map(a => `
        <div class="dday-row ${ddayClass(a.due)}">
          <i class="dkind">${a.kind === '시험' ? '시험' : '과제'}</i>
          <b>${escapeHTML(a.title)}</b>
          <span class="ddate">${escapeHTML(a.due.slice(5).replace('-', '/'))}</span>
          <em class="dday ${ddayClass(a.due)}">${ddayLabel(a.due)}</em>
          <button type="button" class="mdel" data-act="assign-del" data-id="${escapeAttr(a.id)}" aria-label="지우기">×</button>
        </div>`).join('') : '<p class="mempty">과제·시험을 넣으면 가까운 순서로 보여 줘요.</p>'}
      <form class="madd wrap" data-form="assign">
        <input name="title" maxlength="60" placeholder="과제·시험 이름" required>
        <select name="kind"><option value="과제">과제</option><option value="시험">시험</option></select>
        <input type="date" name="due" required>
        <button type="submit">추가</button>
      </form>
    </div>`;

    const gpaView = `
    <div class="mcard">
      <div class="mc-head"><b>🧮 학점 평균</b><span>${escapeHTML(semName)}${cur.cr ? ` · ${cur.cr}학점` : ' · 4.5 만점'}</span></div>
      <div class="gpa-sum"><b>${cur.gpa ? cur.gpa.toFixed(2) : '—'}</b><span>이번 학기 평점${cur.cr ? ` · ${cur.cr}학점` : ''}</span></div>
      <div class="gpa-total">
        <span>전체 누적</span>
        <b>${all.gpa ? all.gpa.toFixed(2) : '—'}</b>
        <span>${all.cr ? `총 ${all.cr}학점` : '아직 성적 없음'}${all.sems > 1 ? ` · ${all.sems}개 학기` : ''}</span>
      </div>
      ${sem.grades.map(g => `
        <div class="mrow">
          <input class="gname" data-grade-field="name" data-id="${escapeAttr(g.id)}" value="${escapeAttr(g.name)}" maxlength="40" aria-label="과목">
          <input class="gcredit" type="number" min="0" max="12" step="0.5" data-grade-field="credits" data-id="${escapeAttr(g.id)}" value="${g.credits}" aria-label="학점">
          <select data-grade-field="grade" data-id="${escapeAttr(g.id)}" aria-label="성적">
            ${Object.keys(GRADE_POINTS).map(k => `<option value="${k}"${k === g.grade ? ' selected' : ''}>${k}</option>`).join('')}
          </select>
          <button type="button" class="mdel" data-act="grade-del" data-id="${escapeAttr(g.id)}" aria-label="지우기">×</button>
        </div>`).join('')}
      <form class="madd" data-form="grade">
        <input name="name" maxlength="40" placeholder="과목" required>
        <input name="credits" type="number" min="0" max="12" step="0.5" value="3" aria-label="학점" style="width:56px">
        <select name="grade">${Object.keys(GRADE_POINTS).map(k => `<option value="${k}">${k}</option>`).join('')}</select>
        <button type="submit">추가</button>
      </form>
      <p class="hint">과목·학점·성적을 넣으면 평점이 바로 계산돼요. (A+ 4.5 만점)</p>
    </div>`;

    return `
    <div class="sem-bar">
      <div class="sem-chips">${chips}</div>
      <div class="sem-tools">
        <button type="button" data-sem-act="add"${semUi === 'add' ? ' class="on"' : ''}>＋ 새 학기</button>
        <button type="button" data-sem-act="rename"${semUi === 'rename' ? ' class="on"' : ''}>✎ 이름 바꾸기</button>
        ${many ? '<button type="button" data-sem-act="del">이 학기 삭제</button>' : ''}
      </div>
      ${editor}
      <p class="sem-hint">${many ? `${sems.length}개 학기 · ` : ''}학기를 넘겨도 지난 학기 시간표·과제·성적은 그대로 남아요.</p>
    </div>

    <div class="mview-tabs">
      <button type="button" data-col-view="tt" class="${collegeView === 'tt' ? 'on' : ''}">시간표</button>
      <button type="button" data-col-view="task" class="${collegeView === 'task' ? 'on' : ''}">과제·시험<span>${tasks.length}</span></button>
      <button type="button" data-col-view="gpa" class="${collegeView === 'gpa' ? 'on' : ''}">학점<span>${sem.grades.length}</span></button>
    </div>
    ${collegeView === 'task' ? taskView : collegeView === 'gpa' ? gpaView : ttView}`;
  }

  /* 학기 칩 고르기 · 새 학기 · 이름 바꾸기 · 학기 삭제 (v1.5.1) */
  function semAction(kind, id) {
    const c = modeData('college');
    const sems = collegeSems();
    const cur = collegeCur();
    if (kind === 'pick') {
      if (!id || id === cur.id) return;
      if (!sems.some(s => s.id === id)) return;
      c.currentSemesterId = id;
      semUi = '';
      classEditId = '';
      touchMode('college');
      save(true);
      renderSchoolPanel();
      renderModeNow();
      toast(`📚 ${collegeCur().name} 화면이에요`);
    } else if (kind === 'add' || kind === 'rename') {
      semUi = semUi === kind ? '' : kind;
      classEditId = '';
      renderSchoolPanel();
      const inp = document.querySelector('.sem-edit input[name="name"]');
      if (inp) { try { inp.focus(); inp.select(); } catch (err) {} }
    } else if (kind === 'cancel') {
      semUi = '';
      renderSchoolPanel();
    } else if (kind === 'del') {
      if (sems.length < 2) { toast('학기는 하나 이상 있어야 해요'); return; }
      const name = cur.name;
      if (!confirm(`'${name}' 학기를 지울까요?\n이 학기의 시간표·과제·성적이 함께 지워져요. (되돌릴 수 없어요)`)) return;
      const i = sems.findIndex(s => s.id === cur.id);
      const next = sems[i + 1] || sems[i - 1] || sems[0];
      c.semesters = sems.filter(s => s.id !== cur.id);
      c.currentSemesterId = next.id;
      semUi = '';
      classEditId = '';
      afterModeEdit('college');
      toast(`'${name}' 학기를 지웠어요`);
    }
  }

  let highPeriodOpen = false;
  function highWeekHtml(h) {
    const days = [1, 2, 3, 4, 5];
    if (!h.week || typeof h.week !== 'object') h.week = {};
    const cellOf = (pid, d) => {
      const row = h.week[pid];
      return row && typeof row === 'object' ? String(row[d] || '') : '';
    };
    const rows = h.periods.map(p => {
      const cells = days.map(d => {
        const subj = cellOf(p.id, d);
        const tone = subj ? classTone(subj) : null;
        return `<button type="button" class="hg-cell${subj ? ' on' : ''}" data-lesson-cell="${escapeAttr(p.id)}|${d}"
          style="${subj ? `background:${tone.bg};color:${tone.ink};border-color:${tone.line}` : ''}"
          aria-label="${DAY7[d]} ${escapeAttr(p.label)} ${subj ? escapeAttr(subj) : '비어 있음'}">${subj ? escapeHTML(subj) : '<span>＋</span>'}</button>`;
      }).join('');
      const tag = p.kind === 'lunch' ? '점심' : p.kind === 'night' ? '야자' : '';
      return `<div class="hg-row"><span class="hg-lab"><b>${escapeHTML(p.label)}</b><i>${escapeHTML(p.start)}</i>${tag ? `<em>${tag}</em>` : ''}</span>${cells}</div>`;
    }).join('');

    const pop = (() => {
      if (!lessonCell) return '';
      const p = h.periods.find(x => x.id === lessonCell.pid);
      if (!p) { lessonCell = null; return ''; }
      const v = cellOf(lessonCell.pid, lessonCell.day);
      return `<form class="wk-pop hg-pop" id="hgPop" data-form="lesson">
        <div class="wk-pop-h"><b>${escapeHTML(DAY7[lessonCell.day])} ${escapeHTML(p.label)}</b><button type="button" class="mdel" data-act="lesson-close" aria-label="닫기">×</button></div>
        <input name="subject" maxlength="30" value="${escapeAttr(v)}" placeholder="과목 (예: 수학)" autocomplete="off">
        <div class="wk-pop-row acts">
          <button type="submit" class="btn-ghost sm">저장</button>
          ${v ? '<button type="button" class="btn-ghost sm danger" data-act="lesson-clear">지우기</button>' : ''}
        </div>
      </form>`;
    })();

    const periodRows = h.periods.map(p => `
      <div class="mrow p-row">
        <input class="plabel" data-period="${escapeAttr(p.id)}" data-field="label" value="${escapeAttr(p.label)}" maxlength="12" aria-label="이름">
        <input type="time" data-period="${escapeAttr(p.id)}" data-field="start" value="${escapeAttr(p.start)}" aria-label="시작">
        <input type="time" data-period="${escapeAttr(p.id)}" data-field="end" value="${escapeAttr(p.end)}" aria-label="끝">
        <select data-period="${escapeAttr(p.id)}" data-field="kind" aria-label="종류">
          <option value="class"${p.kind === 'class' ? ' selected' : ''}>수업</option>
          <option value="lunch"${p.kind === 'lunch' ? ' selected' : ''}>점심</option>
          <option value="night"${p.kind === 'night' ? ' selected' : ''}>야자</option>
        </select>
        <button type="button" class="mdel" data-act="period-del" data-id="${escapeAttr(p.id)}" aria-label="지우기">×</button>
      </div>`).join('');

    return `<div class="hg" id="hgGrid">
      <div class="hg-head"><span class="hg-lab"></span>${days.map(d => `<b>${DAY7[d]}</b>`).join('')}</div>
      ${rows}
      ${pop}
    </div>
    <button type="button" class="btn-ghost sm wide add-toggle" data-act="period-toggle">${highPeriodOpen ? '교시 설정 닫기' : '⚙️ 교시 설정'}</button>
    ${highPeriodOpen ? `<div class="p-list">${periodRows}</div>
      <form class="madd wrap" data-form="period">
        <input name="label" maxlength="12" placeholder="이름 (8교시·야자3)">
        <input type="time" name="start" value="17:00" required>
        <input type="time" name="end" value="17:50" required>
        <select name="kind"><option value="class">수업</option><option value="lunch">점심</option><option value="night">야자</option></select>
        <button type="submit">칸 추가</button>
      </form>` : ''}`;
  }

  function highHtml() {
    const h = modeData('high');
    const key = studyKey();
    const planRows = h.plans.filter(p => p.day === key);
    const mocks = h.mocks.filter(m => m.date).sort((a, b) => a.date.localeCompare(b.date));
    const school = h.school || {};
    const meal = mealTodayHtml();
    const leftPlan = planRows.filter(p => !p.done).length;

    const ttView = `
    <div class="mcard">
      <div class="mc-head"><b>🏫 이번 주 시간표</b><span>${h.periods.length}칸 · 칸을 눌러 과목 입력</span></div>
      ${highWeekHtml(h)}
      <p class="hint">칸을 누르면 과목을 바로 넣을 수 있어요. 점심·야자 칸도 직접 만들 수 있어요.</p>
    </div>`;

    const planView = `
    <div class="mcard">
      <div class="mc-head"><b>📝 오늘 계획</b><span>${leftPlan}개 남음</span></div>
      ${planRows.length ? planRows.map(p => `
        <div class="mrow plan${p.done ? ' done' : ''}">
          <button type="button" class="mcheck${p.done ? ' on' : ''}" data-act="plan-toggle" data-id="${escapeAttr(p.id)}" aria-label="체크">${p.done ? '✓' : ''}</button>
          <span class="mtxt">${escapeHTML(p.text)}</span>
          <button type="button" class="mdel" data-act="plan-del" data-id="${escapeAttr(p.id)}" aria-label="지우기">×</button>
        </div>`).join('') : '<p class="mempty">오늘 할 일을 적어 두세요.</p>'}
      <form class="madd" data-form="plan">
        <input name="text" maxlength="80" placeholder="오늘 계획 (예: 수학 3단원 문제풀이)" required>
        <button type="submit">추가</button>
      </form>
    </div>`;

    const mockView = `
    <div class="mcard">
      <div class="mc-head"><b>📄 모의고사 D-day</b><span>${mocks.length}개</span></div>
      ${mocks.length ? mocks.map(x => `
        <div class="dday-row ${ddayClass(x.date)}">
          <b>${escapeHTML(x.name)}</b>
          <span class="ddate">${escapeHTML(x.date.slice(5).replace('-', '/'))}</span>
          <em class="dday ${ddayClass(x.date)}">${ddayLabel(x.date)}</em>
          <button type="button" class="mdel" data-act="mock-del" data-id="${escapeAttr(x.id)}" aria-label="지우기">×</button>
        </div>`).join('') : '<p class="mempty">모의고사 날짜를 넣어 두면 D-day로 세어 줘요.</p>'}
      <form class="madd" data-form="mock">
        <input name="name" maxlength="40" placeholder="모의고사 이름" required>
        <input type="date" name="date" required>
        <button type="submit">추가</button>
      </form>
    </div>`;

    const mealView = `
    <div class="mcard" id="mealCard">
      <div class="mc-head"><b>🍚 오늘 급식</b><span id="mealSchool">${school.name ? escapeHTML(school.name) : '학교를 골라 주세요'}</span></div>
      <div class="meal-tabs">
        <button type="button" data-act="meal-day" data-d="0" class="${mealOffset === 0 ? 'on' : ''}">오늘</button>
        <button type="button" data-act="meal-day" data-d="1" class="${mealOffset === 1 ? 'on' : ''}">내일</button>
      </div>
      <div class="meal-body">${meal}</div>
      <details class="meal-set"${school.name ? '' : ' open'}>
        <summary>학교 · 나이스 인증키 설정</summary>
        <form class="madd" data-form="school">
          <input name="q" maxlength="40" placeholder="학교 이름 (예: ○○고등학교)" required>
          <button type="submit">검색</button>
        </form>
        <div id="schoolHits">${schoolHitsHtml()}</div>
        <form class="madd" data-form="neiskey">
          <input name="key" maxlength="100" placeholder="나이스 교육정보 개방 포털 인증키" value="${escapeAttr(neisKeyValue())}">
          <button type="submit">저장</button>
        </form>
        <p class="hint">급식은 <b>나이스 교육정보 개방 포털</b> 공개 API로 불러와요. 인증키가 없거나 방학이면 급식이 없을 수 있어요. 인증키는 이 기기에만 저장돼요.</p>
      </details>
    </div>`;

    return `
    <div class="mview-tabs">
      <button type="button" data-high-view="tt" class="${highView === 'tt' ? 'on' : ''}">시간표</button>
      <button type="button" data-high-view="plan" class="${highView === 'plan' ? 'on' : ''}">오늘 계획<span>${leftPlan}</span></button>
      <button type="button" data-high-view="mock" class="${highView === 'mock' ? 'on' : ''}">모의고사<span>${mocks.length}</span></button>
      <button type="button" data-high-view="meal" class="${highView === 'meal' ? 'on' : ''}">급식</button>
    </div>
    ${highView === 'plan' ? planView : highView === 'mock' ? mockView : highView === 'meal' ? mealView : ttView}`;
  }

  /* ── 급식 (나이스 공개 API) ──
     확인(2026-12-07): 인증키 없이(KEY=sample)는 ERROR-290 으로 막혀 있고,
     포털에서 받은 인증키가 있어야 한다. 대신 CORS(Access-Control-Allow-Origin: *)는
     열려 있어 브라우저에서 바로 부를 수 있다. 키·학교가 없으면 안내 문구만 보여 주고,
     있는 경우 오늘/내일 급식을 불러와 이 기기에 캐시한다. */
  const NEIS_KEY_STORE = 'studymate.neis.key';
  function neisKeyValue() { try { return localStorage.getItem(NEIS_KEY_STORE) || ''; } catch (e) { return ''; } }
  let mealOffset = 0;
  let mealLoading = false;
  let mealError = '';
  let schoolHits = [];
  function mealDate(offset) {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return keyOf(d);
  }
  function mealTodayHtml() {
    const h = modeData('high');
    const key = mealDate(mealOffset);
    const label = mealOffset === 0 ? '오늘' : '내일';
    if (!h.school || !h.school.code) {
      return `<p class="mempty">학교를 검색해 고르면 ${label} 급식을 불러와요.<br><span class="mhint">나이스 인증키가 필요해요 — 아래 설정을 펼쳐 주세요.</span></p>`;
    }
    if (!neisKeyValue()) {
      return `<p class="mempty">나이스 인증키를 넣으면 ${label} 급식과 칼로리를 불러와요.<br><span class="mhint">open.neis.go.kr 에서 무료로 받을 수 있어요.</span></p>`;
    }
    if (mealLoading) return '<p class="mempty">급식을 불러오는 중…</p>';
    if (mealError) return `<p class="mempty">${escapeHTML(mealError)}</p>`;
    const cached = (h.meals || {})[key];
    if (!cached || !Array.isArray(cached.rows)) {
      loadMeal(mealOffset);
      return '<p class="mempty">급식을 불러오는 중…</p>';
    }
    if (!cached.rows.length) return `<p class="mempty">${label} 급식 정보가 없어요. (주말·방학·재량휴업일)</p>`;
    return cached.rows.map(r => `
      <div class="meal-row">
        <div class="meal-name">${escapeHTML(r.name).replace(/\n/g, '<br>')}</div>
        ${r.cal ? `<span class="meal-cal">${escapeHTML(r.cal)}</span>` : ''}
      </div>`).join('');
  }
  function schoolHitsHtml() {
    if (!schoolHits.length) return '';
    return `<div class="school-hits">${schoolHits.map((s, i) =>
      `<button type="button" data-act="school-pick" data-i="${i}"><b>${escapeHTML(s.name)}</b><span>${escapeHTML(s.officeName || '')}</span></button>`).join('')}</div>`;
  }
  function refreshMealDom() {
    const body = document.querySelector('#panel-school .meal-body');
    if (body) body.innerHTML = mealTodayHtml();
    const hits = $('schoolHits');
    if (hits) hits.innerHTML = schoolHitsHtml();
    const sc = $('mealSchool');
    if (sc) sc.textContent = (modeData('high').school || {}).name || '학교를 골라 주세요';
  }
  function neisUrl(path, params) {
    const q = new URLSearchParams(Object.assign({ Type: 'json', KEY: neisKeyValue(), pIndex: '1', pSize: '20' }, params || {}));
    return `https://open.neis.go.kr/hub/${path}?${q.toString()}`;
  }
  async function loadMeal(offset) {
    const h = modeData('high');
    const key = mealDate(offset);
    if (mealLoading || !h.school || !h.school.code || !neisKeyValue()) return;
    mealLoading = true;
    mealError = '';
    refreshMealDom();
    try {
      const url = neisUrl('mealServiceDietInfo', {
        ATPT_OFCDC_SC_CODE: h.school.office, SD_SCHUL_CODE: h.school.code, MLSV_YMD: key.replace(/-/g, '')
      });
      const res = await fetch(url, { cache: 'no-store' });
      const json = await res.json();
      if (json && json.RESULT && json.RESULT.MESSAGE) throw new Error(String(json.RESULT.MESSAGE));
      const info = json && json.mealServiceDietInfo;
      const rows = (info && info[1] && info[1].row) || [];
      const clean = (rows || []).map(r => ({
        name: String(r.DDISH_NM || '').replace(/<br\s*\/?>/gi, '\n').replace(/\([\d.\s]*\)/g, '').trim(),
        cal: String(r.CAL_INFO || '').replace(/\s+/g, ' ').trim(),
        type: String(r.MMEAL_SC_NM || '')
      })).filter(r => r.name);
      h.meals = h.meals || {};
      h.meals[key] = { at: Date.now(), rows: clean };
      /* 캐시는 최근 30일만 남긴다 */
      const keys = Object.keys(h.meals).sort();
      while (keys.length > 30) delete h.meals[keys.shift()];
      touchMode('high');
      save(true);
    } catch (err) {
      const msg = String((err && err.message) || err);
      mealError = /인증키|KEY|ERROR-290/i.test(msg)
        ? '인증키가 맞지 않아요. 아래 설정에서 나이스 인증키를 다시 넣어 주세요.'
        : '급식을 불러오지 못했어요 · 잠시 뒤 다시 시도해 주세요.';
    } finally {
      mealLoading = false;
      refreshMealDom();
    }
  }
  async function searchSchool(q) {
    if (!q) return;
    if (!neisKeyValue()) { toast('먼저 나이스 인증키를 넣어 주세요'); return; }
    schoolHits = [];
    try {
      const res = await fetch(neisUrl('schoolInfo', { SCHUL_NM: q, pSize: '8' }), { cache: 'no-store' });
      const json = await res.json();
      const info = json && json.schoolInfo;
      const rows = (info && info[1] && info[1].row) || [];
      schoolHits = rows.map(r => ({
        name: String(r.SCHUL_NM || ''), code: String(r.SD_SCHUL_CODE || ''),
        office: String(r.ATPT_OFCDC_SC_CODE || ''), officeName: String(r.ATPT_OFCDC_SC_NM || '')
      })).filter(s => s.name && s.code);
      if (!schoolHits.length) toast('학교를 찾지 못했어요 · 이름을 조금 더 정확히 적어 주세요');
    } catch (e) {
      toast('학교를 찾지 못했어요 · 인증키와 네트워크를 확인해 주세요');
    }
    refreshMealDom();
  }

  /* ── 취준생 ── */
  function renderJobPanel() {
    const el = $('panel-job');
    if (!el) return;
    if (S.settings.mode !== 'job') { el.innerHTML = ''; return; }
    const j = modeData('job');
    const apps = [...j.apps].sort((a, b) => (a.status === '진행 중' ? 0 : 1) - (b.status === '진행 중' ? 0 : 1));
    const certs = j.certs.filter(c => c.date).sort((a, b) => a.date.localeCompare(b.date));
    el.innerHTML = `
    <div class="mcard">
      <div class="mc-head"><b>💼 지원 현황</b><span>${j.apps.filter(a => a.status === '진행 중').length}곳 진행 중</span></div>
      ${apps.length ? apps.map(a => `
        <div class="app-card ${a.status === '불합격' ? 'off' : ''}">
          <div class="app-top">
            <div class="app-name"><b>${escapeHTML(a.company)}</b><span>${escapeHTML(a.role || '직무 미입력')}</span></div>
            <button type="button" class="app-stage" data-act="app-stage" data-id="${escapeAttr(a.id)}" title="눌러서 단계 바꾸기">${a.stage} ›</button>
            <button type="button" class="app-status ${a.status === '합격' ? 'ok' : a.status === '불합격' ? 'no' : ''}" data-act="app-status" data-id="${escapeAttr(a.id)}" title="눌러서 결과 바꾸기">${a.status}</button>
            <button type="button" class="mdel" data-act="app-del" data-id="${escapeAttr(a.id)}" aria-label="지우기">×</button>
          </div>
          <div class="app-next">
            <label>면접·다음 일정</label>
            <input type="datetime-local" data-app-next="${escapeAttr(a.id)}" value="${escapeAttr(a.nextAt || '')}">
            <span class="app-dday">${a.nextAt ? nextAtLabel(a.nextAt) : ''}</span>
          </div>
          <details class="app-memo">
            <summary>회사 메모 · 자소서/면접 질문/연봉</summary>
            <label>자소서 문항<textarea data-app-memo="${escapeAttr(a.id)}" data-field="essay" rows="2" maxlength="1200" placeholder="예: 지원 동기 500자">${escapeHTML(a.essay || '')}</textarea></label>
            <label>면접 질문<textarea data-app-memo="${escapeAttr(a.id)}" data-field="interview" rows="2" maxlength="1200" placeholder="예: 갈등 해결 경험">${escapeHTML(a.interview || '')}</textarea></label>
            <label>연봉·처우<input data-app-memo="${escapeAttr(a.id)}" data-field="salary" maxlength="120" value="${escapeAttr(a.salary || '')}" placeholder="예: 3,200만원 · 주 4일"></label>
          </details>
        </div>`).join('') : '<p class="mempty">지원한 회사를 적으면 단계·결과를 눌러 바꿀 수 있어요.</p>'}
      <form class="madd wrap" data-form="app">
        <input name="company" maxlength="40" placeholder="회사" required>
        <input name="role" maxlength="40" placeholder="직무">
        <input type="datetime-local" name="nextAt" aria-label="면접 일정">
        <button type="submit">지원 추가</button>
      </form>
      <p class="hint">단계는 서류 → 인적성 → 1차 → 2차 → 최종, 결과는 진행 중 → 합격 → 불합격 순서로 눌러 바뀌어요. 면접 일정 1시간 전에 알림이 와요.</p>
    </div>

    <div class="mcard">
      <div class="mc-head"><b>🏅 자격증 D-day</b><span>${certs.length}개</span></div>
      ${certs.length ? certs.map(c => `
        <div class="dday-row ${ddayClass(c.date)}">
          <b>${escapeHTML(c.name)}</b>
          <span class="ddate">${escapeHTML(c.date.slice(5).replace('-', '/'))}</span>
          ${c.target ? `<span class="dtarget">목표 ${c.target}점</span>` : ''}
          <em class="dday ${ddayClass(c.date)}">${ddayLabel(c.date)}</em>
          <button type="button" class="mdel" data-act="cert-del" data-id="${escapeAttr(c.id)}" aria-label="지우기">×</button>
        </div>`).join('') : '<p class="mempty">자격증 시험 날짜와 목표 점수를 넣어 두세요.</p>'}
      <form class="madd wrap" data-form="cert">
        <input name="name" maxlength="40" placeholder="자격증 (예: 청소년상담사 3급)" required>
        <input type="date" name="date" required>
        <input name="target" type="number" min="0" max="1000" placeholder="목표 점수">
        <button type="submit">추가</button>
      </form>
    </div>`;
  }
  function nextAtLabel(when) {
    const t = new Date(when).getTime();
    if (!Number.isFinite(t)) return '';
    const diff = t - Date.now();
    if (diff <= 0) return '지난 일정';
    return `${fmtLeftMin(diff / 60000)} 뒤`;
  }

  /* ── 공시생 ── */
  function renderExamPanel() {
    const el = $('panel-exam');
    if (!el) return;
    if (S.settings.mode !== 'exam') { el.innerHTML = ''; return; }
    const e = modeData('exam');
    const exams = e.exams.filter(x => x.date).sort((a, b) => a.date.localeCompare(b.date));
    const t = term();
    const goals = e.goals || {};
    const rows = t.subjects.map(s => ({ name: s.name, sec: subjectSecondsByName(s.name) }));
    const freeSec = Math.max(0, today().seconds - rows.reduce((n, r) => n + r.sec, 0));
    if (freeSec >= 1) rows.push({ name: '자유공부', sec: freeSec });
    const scoreList = [...e.scores].sort((a, b) => (a.date || '').localeCompare(b.date || '') || String(a.name).localeCompare(String(b.name)));
    const latest = scoreList[scoreList.length - 1];
    const prev = scoreList[scoreList.length - 2];
    const names = [...new Set([...t.subjects.map(s => s.name), ...(latest ? Object.keys(latest.s || {}) : [])])];
    const totalOf = (rec) => names.reduce((n, nm) => n + num(rec && rec.s ? rec.s[nm] : 0), 0);
    const weak = latest && names.length
      ? names.map(nm => ({ nm, v: num(latest.s && latest.s[nm]) })).sort((a, b) => a.v - b.v)[0] : null;

    el.innerHTML = `
    <div class="mcard">
      <div class="mc-head"><b>📅 시험 일정</b><span>${exams.length}개</span></div>
      ${exams.length ? exams.map(x => `
        <div class="dday-row ${ddayClass(x.date)}">
          <i class="dkind">${escapeHTML(x.kind)}</i>
          <b>${escapeHTML(x.name)}</b>
          <span class="ddate">${escapeHTML(x.date.slice(5).replace('-', '/'))}</span>
          <em class="dday ${ddayClass(x.date)}">${ddayLabel(x.date)}</em>
          <button type="button" class="mdel" data-act="exam-del" data-id="${escapeAttr(x.id)}" aria-label="지우기">×</button>
        </div>`).join('') : '<p class="mempty">원서접수·필기·면접 날짜를 넣어 두세요.</p>'}
      <form class="madd wrap" data-form="exam">
        <input name="name" maxlength="40" placeholder="시험 이름" required>
        <select name="kind"><option>원서접수</option><option selected>필기</option><option>면접</option></select>
        <input type="date" name="date" required>
        <button type="submit">추가</button>
      </form>
    </div>

    <div class="mcard">
      <div class="mc-head"><b>⏱️ 과목별 순공 · 하루 목표</b><span>${rows.filter(r => num(goals[r.name]) > 0 && r.sec >= num(goals[r.name]) * 3600).length}/${rows.length} 달성</span></div>
      ${rows.length ? rows.map(r => {
        const goal = num(goals[r.name]);
        const pct = goal > 0 ? clamp((r.sec / (goal * 3600)) * 100, 0, 100) : 0;
        const done = goal > 0 && r.sec >= goal * 3600;
        return `<div class="subj-goal${done ? ' done' : ''}">
          <div class="sg-top"><b>${escapeHTML(r.name)}</b><span>${fmtShort(r.sec)}</span>
            <label>하루 <input type="number" min="0" max="16" step="0.5" data-exam-goal="${escapeAttr(r.name)}" value="${goal || ''}" placeholder="0">시간</label>
            ${done ? '<em class="sg-done">달성</em>' : ''}
          </div>
          <div class="sg-bar"><i style="width:${pct}%"></i></div>
        </div>`;
      }).join('') : '<p class="mempty">과목 탭에서 과목을 먼저 추가해 주세요.</p>'}
      <p class="hint">그 과목으로 재운 공부 시간이 오늘 순공에 쌓여요. 목표를 채우면 알림으로 알려 줘요.</p>
    </div>

    <div class="mcard">
      <div class="mc-head"><b>📊 모의고사 점수</b><span>${scoreList.length}회</span></div>
      ${latest ? `
        <div class="score-sum">
          <div><b>${totalOf(latest)}</b><span>${escapeHTML(latest.name)} 합계</span></div>
          <div><b class="${totalOf(latest) - totalOf(prev) >= 0 ? 'up' : 'down'}">${prev ? (totalOf(latest) - totalOf(prev) >= 0 ? '+' : '') + (totalOf(latest) - totalOf(prev)) : '—'}</b><span>지난번 대비</span></div>
          ${weak ? `<div><b>${escapeHTML(weak.nm)}</b><span>가장 약한 과목 (${weak.v}점)</span></div>` : ''}
        </div>` : ''}
      ${scoreList.length ? scoreList.map(rec => `
        <div class="score-rec">
          <div class="sr-head"><b>${escapeHTML(rec.name)}</b><span>${escapeHTML(rec.date || '')}</span>
            <em>합계 ${totalOf(rec)}점</em>
            <button type="button" class="mdel" data-act="score-del" data-id="${escapeAttr(rec.id)}" aria-label="지우기">×</button></div>
          <div class="sr-grid">
            ${names.map(nm => `<label><span>${escapeHTML(nm)}</span>
              <input type="number" min="0" max="200" step="1" data-score="${escapeAttr(rec.id)}" data-subj="${escapeAttr(nm)}" value="${num(rec.s && rec.s[nm]) || ''}" placeholder="0">
              ${num(e.targets && e.targets[nm]) ? `<i>목표 ${num(e.targets[nm])} · ${Math.max(0, num(e.targets[nm]) - num(rec.s && rec.s[nm]))}점 남음</i>` : ''}
            </label>`).join('')}
          </div>
        </div>`).join('') : '<p class="mempty">모의고사 점수를 기록하면 지난번 대비 등락을 보여 줘요.</p>'}
      <form class="madd" data-form="score">
        <input name="name" maxlength="40" placeholder="모의고사 이름 (예: 2026 9월 모평)" required>
        <input type="date" name="date" required>
        <button type="submit">기록 추가</button>
      </form>
      <details class="target-set">
        <summary>과목별 목표 점수</summary>
        ${names.length ? names.map(nm => `<label><span>${escapeHTML(nm)}</span>
          <input type="number" min="0" max="200" step="1" data-exam-target="${escapeAttr(nm)}" value="${num(e.targets && e.targets[nm]) || ''}" placeholder="0"></label>`).join('') : '<p class="mempty">과목이 있으면 목표 점수를 넣을 수 있어요.</p>'}
      </details>
    </div>`;
  }

  /* ── 직장인 ── */
  function renderWorkPanel() {
    const el = $('panel-work');
    if (!el) return;
    if (S.settings.mode !== 'worker') { el.innerHTML = ''; return; }
    const w = modeData('worker');
    const dow = new Date().getDay() === 0 ? 7 : new Date().getDay();
    const work = (w.workDays || []).includes(dow);
    const start = hmToMin(w.workStart), end = hmToMin(w.workEnd);
    const worked = Math.max(0, (end - start) / 60);
    const tasks = w.tasks;
    const projects = w.projects.filter(p => p.due).sort((a, b) => a.due.localeCompare(b.due));
    const scheds = w.schedules.filter(s => s.date).sort((a, b) => a.date.localeCompare(b.date));
    el.innerHTML = `
    <div class="mcard">
      <div class="mc-head"><b>🏢 출퇴근</b><span>${work ? '오늘 근무일' : '오늘 휴무'}</span></div>
      <div class="work-time">
        <label>출근 <input type="time" data-work="workStart" value="${escapeAttr(w.workStart)}"></label>
        <span>~</span>
        <label>퇴근 <input type="time" data-work="workEnd" value="${escapeAttr(w.workEnd)}"></label>
        <em>${worked ? `근무 ${fmtLeftMin(worked * 60)}` : ''}</em>
      </div>
      <div class="work-days">${[1, 2, 3, 4, 5, 6, 7].map(d => `
        <button type="button" data-workday="${d}" class="${(w.workDays || []).includes(d) ? 'on' : ''}">${DAY7[d === 7 ? 0 : d]}</button>`).join('')}</div>
      <div class="work-now">${workNowText()}</div>
      <p class="hint">출퇴근 시각과 근무일을 정하면 위쪽에 ‘퇴근까지 남은 시간’이 실시간으로 떠요.</p>
    </div>

    <div class="mcard">
      <div class="mc-head"><b>✅ 업무 할 일</b><span>${tasks.filter(x => !x.done).length}개 남음</span></div>
      ${tasks.length ? tasks.map(x => `
        <div class="mrow plan${x.done ? ' done' : ''}">
          <button type="button" class="mcheck${x.done ? ' on' : ''}" data-act="task-toggle" data-id="${escapeAttr(x.id)}" aria-label="체크">${x.done ? '✓' : ''}</button>
          <span class="mtxt">${escapeHTML(x.text)}</span>
          <button type="button" class="mdel" data-act="task-del" data-id="${escapeAttr(x.id)}" aria-label="지우기">×</button>
        </div>`).join('') : '<p class="mempty">오늘 할 업무를 적어 두세요.</p>'}
      <form class="madd" data-form="task">
        <input name="text" maxlength="100" placeholder="업무 (예: 주간 보고서 초안)" required>
        <button type="submit">추가</button>
      </form>
    </div>

    <div class="mcard">
      <div class="mc-head"><b>📁 프로젝트 · 보고 마감</b><span>${projects.length}개</span></div>
      ${projects.length ? projects.map(p => `
        <div class="dday-row ${ddayClass(p.due)}">
          <b>${escapeHTML(p.name)}</b>
          <span class="ddate">${escapeHTML(p.due.slice(5).replace('-', '/'))}</span>
          <em class="dday ${ddayClass(p.due)}">${ddayLabel(p.due)}</em>
          <button type="button" class="mdel" data-act="proj-del" data-id="${escapeAttr(p.id)}" aria-label="지우기">×</button>
        </div>`).join('') : '<p class="mempty">보고·프로젝트 마감을 넣어 두세요.</p>'}
      <form class="madd wrap" data-form="proj">
        <input name="name" maxlength="50" placeholder="프로젝트·보고 이름" required>
        <input type="date" name="due" required>
        <button type="submit">추가</button>
      </form>
    </div>

    <div class="mcard">
      <div class="mc-head"><b>🗓️ 연차 · 미팅 · 일정</b><span>${scheds.length}개</span></div>
      ${scheds.length ? scheds.map(s => `
        <div class="dday-row ${ddayClass(s.date)}">
          <i class="dkind">${escapeHTML(s.kind)}</i>
          <b>${escapeHTML(s.text)}</b>
          <span class="ddate">${escapeHTML(s.date.slice(5).replace('-', '/'))}</span>
          <em class="dday ${ddayClass(s.date)}">${ddayLabel(s.date)}</em>
          <button type="button" class="mdel" data-act="sched-del" data-id="${escapeAttr(s.id)}" aria-label="지우기">×</button>
        </div>`).join('') : '<p class="mempty">연차·미팅 약속을 적어 두세요.</p>'}
      <form class="madd wrap" data-form="sched">
        <input type="date" name="date" required>
        <select name="kind"><option>일정</option><option>미팅</option><option>연차</option><option>반차</option></select>
        <input name="text" maxlength="60" placeholder="내용 (예: 3시 팀 미팅)" required>
        <button type="submit">추가</button>
      </form>
    </div>`;
  }
  function workNowText() {
    const w = modeData('worker');
    const start = hmToMin(w.workStart), end = hmToMin(w.workEnd);
    const dow = new Date().getDay() === 0 ? 7 : new Date().getDay();
    if (!(w.workDays || []).includes(dow)) return '오늘은 휴무예요.';
    const sec = nowSec();
    if (sec < start * 60) return `출근까지 ${fmtHMS(start * 60 - sec)} · 오늘 집중 ${fmtShort(today().seconds)}`;
    if (sec >= end * 60) return `퇴근 완료 🎉 · 오늘 집중 ${fmtShort(today().seconds)}`;
    return `퇴근까지 ${fmtHMS(end * 60 - sec)} · 오늘 집중 ${fmtShort(today().seconds)}`;
  }

  /* ── 모드 패널의 입력 처리 ── */
  function bindModePanels() {
    const panel = $('panel-mode-wrap') || document.getElementById('homeView');
    if (!panel) return;

    document.addEventListener('submit', (e) => {
      const form = e.target.closest('[data-form]');
      if (!form) return;
      e.preventDefault();
      const kind = form.dataset.form;
      const fd = new FormData(form);
      const val = (k) => String(fd.get(k) || '').trim();
      const m = S.settings.mode;
      if (kind === 'class' && m === 'college') {
        const start = timeStr(val('start')), end = timeStr(val('end'));
        if (!val('name')) return;
        if (!start || !end || hmToMin(end) <= hmToMin(start)) { toast('시작·끝 시각을 맞춰 주세요'); return; }
        if (hmToMin(end) > 21 * 60) { toast('수업은 밤 9시(21:00)까지 넣을 수 있어요'); return; }
        collegeCur().classes.push({ id: 'c' + uid(), name: val('name'), day: num(val('day')), start, end, room: val('room') });
        afterModeEdit('college', form);
      } else if (kind === 'class-edit' && m === 'college') {
        const c = collegeCur().classes.find(x => x.id === classEditId);
        if (!c) { classEditId = ''; renderSchoolPanel(); return; }
        const start = timeStr(val('start')), end = timeStr(val('end'));
        if (!val('name')) return;
        if (!start || !end || hmToMin(end) <= hmToMin(start)) { toast('시작·끝 시각을 맞춰 주세요'); return; }
        if (hmToMin(end) > 21 * 60) { toast('수업은 밤 9시(21:00)까지 넣을 수 있어요'); return; }
        c.name = val('name'); c.day = num(val('day')); c.start = start; c.end = end; c.room = val('room');
        classEditId = '';
        afterModeEdit('college');
        toast('수업을 고쳤어요');
      } else if (kind === 'assign' && m === 'college') {
        if (!val('title') || !dateStr(val('due'))) { toast('이름과 날짜를 넣어 주세요'); return; }
        collegeCur().assignments.push({ id: 'a' + uid(), title: val('title'), kind: val('kind') === '시험' ? '시험' : '과제', subject: '', due: dateStr(val('due')) });
        afterModeEdit('college', form);
      } else if (kind === 'grade' && m === 'college') {
        if (!val('name')) return;
        collegeCur().grades.push({ id: 'g' + uid(), name: val('name'), credits: num(val('credits')), grade: GRADE_POINTS[val('grade')] != null ? val('grade') : 'A' });
        afterModeEdit('college', form);
      } else if ((kind === 'sem-add' || kind === 'sem-rename') && m === 'college') {
        /* 학기 만들기 · 이름 바꾸기 (v1.5.1) */
        const name = str(val('name'), 20);
        if (!name) { toast('학기 이름을 넣어 주세요'); return; }
        const c = modeData('college');
        const sems = collegeSems();
        const cur = collegeCur();
        if (sems.some(s => s.id !== cur.id && s.name === name)) { toast('같은 이름의 학기가 이미 있어요'); return; }
        if (kind === 'sem-add') {
          const s = newSemester(name);
          sems.push(s);
          c.currentSemesterId = s.id;
          semUi = '';
          afterModeEdit('college');
          toast(`📚 ${name}을(를) 만들었어요 · 이제 이 학기 시간표를 넣어요`);
        } else {
          if (cur.name !== name) cur.name = name;
          semUi = '';
          afterModeEdit('college');
          toast(`학기 이름을 ${name}(으)로 바꿨어요`);
        }
      } else if (kind === 'lesson' && m === 'high') {
        if (!lessonCell) return;
        const h = modeData('high');
        h.week = h.week || {};
        const row = h.week[lessonCell.pid] || (h.week[lessonCell.pid] = {});
        const v = str(val('subject'), 30);
        if (v) row[lessonCell.day] = v; else delete row[lessonCell.day];
        lessonCell = null;
        afterModeEdit('high');
      } else if (kind === 'period' && m === 'high') {
        const start = timeStr(val('start')), end = timeStr(val('end'));
        if (!start || !end || hmToMin(end) <= hmToMin(start)) { toast('시작·끝 시각을 맞춰 주세요'); return; }
        const h = modeData('high');
        h.periods.push({ id: 'p' + uid(), label: val('label') || '교시', start, end, kind: ['class', 'lunch', 'night'].includes(val('kind')) ? val('kind') : 'class' });
        h.periods.sort((a, b) => a.start.localeCompare(b.start));
        afterModeEdit('high', form);
      } else if (kind === 'plan' && m === 'high') {
        if (!val('text')) return;
        modeData('high').plans.push({ id: 'pl' + uid(), text: val('text'), done: false, day: studyKey(), created: Date.now() });
        afterModeEdit('high', form);
      } else if (kind === 'mock' && m === 'high') {
        if (!val('name') || !dateStr(val('date'))) { toast('이름과 날짜를 넣어 주세요'); return; }
        modeData('high').mocks.push({ id: 'm' + uid(), name: val('name'), date: dateStr(val('date')) });
        afterModeEdit('high', form);
      } else if (kind === 'school' && m === 'high') {
        searchSchool(val('q'));
      } else if (kind === 'neiskey' && m === 'high') {
        try { localStorage.setItem(NEIS_KEY_STORE, val('key')); } catch (err) {}
        mealError = '';
        modeData('high').meals = {};
        save(true);
        renderSchoolPanel();
        if (val('key')) refreshMealDom();
        toast(val('key') ? '인증키를 이 기기에 저장했어요' : '인증키를 비웠어요');
      } else if (kind === 'app' && m === 'job') {
        if (!val('company')) return;
        modeData('job').apps.push({ id: 'j' + uid(), company: val('company'), role: val('role'), stage: '서류', status: '진행 중', nextAt: val('nextAt').slice(0, 16), essay: '', interview: '', salary: '', updatedAt: Date.now() });
        afterModeEdit('job', form);
      } else if (kind === 'cert' && m === 'job') {
        if (!val('name') || !dateStr(val('date'))) { toast('이름과 날짜를 넣어 주세요'); return; }
        modeData('job').certs.push({ id: 'ce' + uid(), name: val('name'), date: dateStr(val('date')), target: num(val('target')) });
        afterModeEdit('job', form);
      } else if (kind === 'exam' && m === 'exam') {
        if (!val('name') || !dateStr(val('date'))) { toast('이름과 날짜를 넣어 주세요'); return; }
        modeData('exam').exams.push({ id: 'e' + uid(), name: val('name'), kind: ['원서접수', '필기', '면접'].includes(val('kind')) ? val('kind') : '필기', date: dateStr(val('date')) });
        afterModeEdit('exam', form);
      } else if (kind === 'score' && m === 'exam') {
        if (!val('name')) return;
        modeData('exam').scores.push({ id: 's' + uid(), name: val('name'), date: dateStr(val('date')) || todayKey(), s: {} });
        afterModeEdit('exam', form);
      } else if (kind === 'task' && m === 'worker') {
        if (!val('text')) return;
        modeData('worker').tasks.push({ id: 't' + uid(), text: val('text'), done: false, created: Date.now() });
        afterModeEdit('worker', form);
      } else if (kind === 'proj' && m === 'worker') {
        if (!val('name') || !dateStr(val('due'))) { toast('이름과 날짜를 넣어 주세요'); return; }
        modeData('worker').projects.push({ id: 'pr' + uid(), name: val('name'), due: dateStr(val('due')) });
        afterModeEdit('worker', form);
      } else if (kind === 'sched' && m === 'worker') {
        if (!val('text') || !dateStr(val('date'))) { toast('날짜와 내용을 넣어 주세요'); return; }
        modeData('worker').schedules.push({ id: 'sc' + uid(), date: dateStr(val('date')), kind: val('kind') || '일정', text: val('text') });
        afterModeEdit('worker', form);
      }
    });

    document.addEventListener('click', (e) => {
      /* 학기 칩 · 학기 도구 — 데이터를 바꾸는 곳이라 다른 버튼보다 먼저 (v1.5.1) */
      const modeNow = S.settings.mode;
      const pick = e.target.closest('[data-sem-pick]');
      const semBtn = e.target.closest('[data-sem-act]');
      if ((pick || semBtn) && S.settings.mode === 'college') {
        semAction(pick ? 'pick' : semBtn.dataset.semAct, pick ? pick.dataset.semPick : '');
        return;
      }
      if (e.target.closest('[data-col-view]') && modeNow === 'college') {
        collegeView = e.target.closest('[data-col-view]').dataset.colView;
        classEditId = '';
        renderSchoolPanel();
        return;
      }
      if (e.target.closest('[data-class-tap]') && modeNow === 'college') {
        classEditId = e.target.closest('[data-class-tap]').dataset.classTap;
        renderSchoolPanel();
        return;
      }
      if (e.target.closest('[data-act="class-form-toggle"]') && modeNow === 'college') {
        classFormOpen = !classFormOpen;
        classEditId = '';
        renderSchoolPanel();
        return;
      }
      if (e.target.closest('[data-act="class-close"]') && modeNow === 'college') { classEditId = ''; renderSchoolPanel(); return; }
      if (e.target.closest('[data-act="class-edit-del"]') && modeNow === 'college') {
        const delId = e.target.closest('[data-act="class-edit-del"]').dataset.id;
        const cur2 = collegeCur();
        cur2.classes = cur2.classes.filter(x => x.id !== delId);
        classEditId = '';
        afterModeEdit('college');
        toast('수업을 지웠어요');
        return;
      }
      if (e.target.closest('[data-high-view]') && modeNow === 'high') {
        highView = e.target.closest('[data-high-view]').dataset.highView;
        lessonCell = null;
        renderSchoolPanel();
        return;
      }
      if (e.target.closest('[data-lesson-cell]') && modeNow === 'high') {
        const raw = e.target.closest('[data-lesson-cell]').dataset.lessonCell.split('|');
        lessonCell = { pid: raw[0], day: Math.round(num(raw[1])) };
        renderSchoolPanel();
        placeHighPop();
        return;
      }
      if (e.target.closest('[data-act="lesson-close"]') && modeNow === 'high') { lessonCell = null; renderSchoolPanel(); return; }
      if (e.target.closest('[data-act="lesson-clear"]') && modeNow === 'high') {
        const h = modeData('high');
        if (lessonCell && h.week && h.week[lessonCell.pid]) delete h.week[lessonCell.pid][lessonCell.day];
        lessonCell = null;
        afterModeEdit('high');
        return;
      }
      if (e.target.closest('[data-act="period-toggle"]') && modeNow === 'high') {
        highPeriodOpen = !highPeriodOpen;
        lessonCell = null;
        renderSchoolPanel();
        return;
      }
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const act = b.dataset.act, id = b.dataset.id;
      const m = S.settings.mode;
      if (act === 'class-del' && m === 'college') { const s = collegeCur(); s.classes = s.classes.filter(x => x.id !== id); afterModeEdit('college'); }
      else if (act === 'assign-del' && m === 'college') { const s = collegeCur(); s.assignments = s.assignments.filter(x => x.id !== id); afterModeEdit('college'); }
      else if (act === 'grade-del' && m === 'college') { const s = collegeCur(); s.grades = s.grades.filter(x => x.id !== id); afterModeEdit('college'); }
      else if (act === 'period-del' && m === 'high') { modeData('high').periods = modeData('high').periods.filter(x => x.id !== id); afterModeEdit('high'); }
      else if (act === 'plan-toggle' && m === 'high') {
        const p = modeData('high').plans.find(x => x.id === id);
        if (p) p.done = !p.done;
        afterModeEdit('high');
      } else if (act === 'plan-del' && m === 'high') { modeData('high').plans = modeData('high').plans.filter(x => x.id !== id); afterModeEdit('high'); }
      else if (act === 'mock-del' && m === 'high') { modeData('high').mocks = modeData('high').mocks.filter(x => x.id !== id); afterModeEdit('high'); }
      else if (act === 'meal-day') { mealOffset = b.dataset.d === '1' ? 1 : 0; mealError = ''; renderSchoolPanel(); }
      else if (act === 'school-pick') {
        const s = schoolHits[num(b.dataset.i)];
        if (!s) return;
        modeData('high').school = { name: s.name, code: s.code, office: s.office };
        modeData('high').meals = {};
        mealError = '';
        schoolHits = [];
        save(true);
        afterModeEdit('high');
        toast(`${s.name} 급식을 불러올게요`);
      } else if (act === 'app-stage' && m === 'job') {
        const a = modeData('job').apps.find(x => x.id === id);
        if (!a) return;
        const stages = ['서류', '인적성', '1차', '2차', '최종'];
        a.stage = stages[(stages.indexOf(a.stage) + 1) % stages.length];
        a.updatedAt = Date.now();
        afterModeEdit('job');
      } else if (act === 'app-status' && m === 'job') {
        const a = modeData('job').apps.find(x => x.id === id);
        if (!a) return;
        const st = ['진행 중', '합격', '불합격'];
        a.status = st[(st.indexOf(a.status) + 1) % st.length];
        a.updatedAt = Date.now();
        afterModeEdit('job');
      } else if (act === 'app-del' && m === 'job') { modeData('job').apps = modeData('job').apps.filter(x => x.id !== id); afterModeEdit('job'); }
      else if (act === 'cert-del' && m === 'job') { modeData('job').certs = modeData('job').certs.filter(x => x.id !== id); afterModeEdit('job'); }
      else if (act === 'exam-del' && m === 'exam') { modeData('exam').exams = modeData('exam').exams.filter(x => x.id !== id); afterModeEdit('exam'); }
      else if (act === 'score-del' && m === 'exam') { modeData('exam').scores = modeData('exam').scores.filter(x => x.id !== id); afterModeEdit('exam'); }
      else if (act === 'task-toggle' && m === 'worker') {
        const x = modeData('worker').tasks.find(y => y.id === id);
        if (x) x.done = !x.done;
        afterModeEdit('worker');
      } else if (act === 'task-del' && m === 'worker') { modeData('worker').tasks = modeData('worker').tasks.filter(x => x.id !== id); afterModeEdit('worker'); }
      else if (act === 'proj-del' && m === 'worker') { modeData('worker').projects = modeData('worker').projects.filter(x => x.id !== id); afterModeEdit('worker'); }
      else if (act === 'sched-del' && m === 'worker') { modeData('worker').schedules = modeData('worker').schedules.filter(x => x.id !== id); afterModeEdit('worker'); }
      else if (act === 'char2-del') { removeCustomChar(); }
    });

    document.addEventListener('change', (e) => {
      const t = e.target;
      const m = S.settings.mode;
      if (t.matches('[data-period]')) {
        const p = modeData('high').periods.find(x => x.id === t.dataset.period);
        if (p) {
          const f = t.dataset.field;
          if (f === 'start' || f === 'end') p[f] = timeStr(t.value) || p[f];
          else if (f === 'kind') p.kind = t.value;
          else p[f] = str(t.value, 12) || p[f];
          if (f === 'start' || f === 'end') modeData('high').periods.sort((a, b) => a.start.localeCompare(b.start));
        }
        afterModeEdit('high');
      } else if (t.matches('[data-lesson]')) {
        const h = modeData('high');
        const key = studyKey();
        h.lessons = h.lessons || {};
        h.lessons[key] = h.lessons[key] || {};
        h.lessons[key][t.dataset.lesson] = str(t.value, 30);
        touchMode('high');
        save();
        renderModeNow();
      } else if (t.matches('[data-grade-field]')) {
        const g = collegeCur().grades.find(x => x.id === t.dataset.id);
        if (g) {
          const f = t.dataset.gradeField;
          if (f === 'credits') g.credits = Math.min(12, Math.max(0, num(t.value)));
          else if (f === 'grade') g.grade = GRADE_POINTS[t.value] != null ? t.value : 'A';
          else g.name = str(t.value, 40);
        }
        touchMode('college');
        save(true);
        renderSchoolPanel();
      } else if (t.matches('[data-work]')) {
        const w = modeData('worker');
        const f = t.dataset.work;
        w[f] = timeStr(t.value) || w[f];
        afterModeEdit('worker');
      } else if (t.matches('[data-app-next]')) {
        const a = modeData('job').apps.find(x => x.id === t.dataset.appNext);
        if (a) { a.nextAt = str(t.value, 20).slice(0, 16); a.updatedAt = Date.now(); }
        afterModeEdit('job');
      } else if (t.matches('[data-app-memo]')) {
        const a = modeData('job').apps.find(x => x.id === t.dataset.appMemo);
        if (a) { a[t.dataset.field] = str(t.value, 1200); a.updatedAt = Date.now(); }
        touchMode('job');
        save(true);
      } else if (t.matches('[data-exam-goal]')) {
        const e2 = modeData('exam');
        const name = t.dataset.examGoal;
        const v = Math.min(16, Math.max(0, num(t.value)));
        e2.goals = e2.goals || {};
        if (v > 0) e2.goals[name] = v; else delete e2.goals[name];
        afterModeEdit('exam');
      } else if (t.matches('[data-exam-target]')) {
        const e2 = modeData('exam');
        const name = t.dataset.examTarget;
        const v = Math.min(200, Math.max(0, num(t.value)));
        e2.targets = e2.targets || {};
        if (v > 0) e2.targets[name] = v; else delete e2.targets[name];
        afterModeEdit('exam');
      } else if (t.matches('[data-score]')) {
        const rec = modeData('exam').scores.find(x => x.id === t.dataset.score);
        if (rec) {
          rec.s = rec.s || {};
          const v = Math.min(200, Math.max(0, num(t.value)));
          if (v > 0) rec.s[t.dataset.subj] = v; else delete rec.s[t.dataset.subj];
        }
        afterModeEdit('exam');
      }
    });

    /* 업무일 칩 */
    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-workday]');
      if (!b || S.settings.mode !== 'worker') return;
      const d = Math.round(num(b.dataset.workday));
      const w = modeData('worker');
      const set = new Set(w.workDays || []);
      if (set.has(d)) set.delete(d); else set.add(d);
      w.workDays = [...set].sort((a, b2) => a - b2);
      afterModeEdit('worker');
    });
  }

  /* 모드 자료를 고친 뒤: 저장·동기화·화면 갱신을 한 번에 */
  function afterModeEdit(m, form) {
    touchMode(m);
    save(true);
    if (form) {
      const typed = form.querySelector('input[type="text"], input:not([type])');
      if (typed) typed.value = '';
    }
    if (m === 'college') renderSchoolPanel();
    if (m === 'high') renderSchoolPanel();
    if (m === 'job') renderJobPanel();
    if (m === 'exam') renderExamPanel();
    if (m === 'worker') renderWorkPanel();
    renderModeNow();
  }

  /* ── 추천 글꼴 (v1.5.1) — 파일 없이 눌러서 바로.
     웹폰트는 고를 때만 불러오고(구글 폰트), 안 되면 시스템 글꼴로 자연스럽게 떨어진다. */
  const FONT_PRESETS = [
    { id: 'default', name: '기본', stack: '', link: '' },
    {
      id: 'gothic', name: '깔끔 고딕',
      stack: '"Noto Sans KR", "Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif',
      link: 'https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;700&display=swap'
    },
    {
      id: 'serif', name: '감성 명조',
      stack: '"Gowun Batang", "Noto Serif KR", "Nanum Myeongjo", Batang, "Apple SD Gothic Neo", serif',
      link: 'https://fonts.googleapis.com/css2?family=Gowun+Batang:wght@400;700&display=swap'
    },
    {
      id: 'round', name: '둥근체',
      stack: '"Gowun Dodum", "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif',
      link: 'https://fonts.googleapis.com/css2?family=Gowun+Dodum&display=swap'
    },
    {
      id: 'hand', name: '손글씨체',
      stack: '"Gaegu", "Nanum Pen Script", "Segoe Print", "Comic Sans MS", "Apple SD Gothic Neo", cursive',
      link: 'https://fonts.googleapis.com/css2?family=Gaegu:wght@400;700&display=swap'
    }
  ];
  function fontPreset(id) {
    const key = String(id || 'default');
    return FONT_PRESETS.find(p => p.id === key) || FONT_PRESETS[0];
  }
  function applyFontPreset() {
    const p = fontPreset(S.settings.fontPreset);
    document.documentElement.dataset.font = p.id;
    const root = document.documentElement.style;
    if (p.stack) root.setProperty('--sm-preset-font', p.stack);
    else root.removeProperty('--sm-preset-font');
    if (p.link && !document.getElementById('fontPresetLink-' + p.id)) {
      /* 웹폰트는 그 글꼴을 처음 고를 때 한 번만 받아 온다 (오프라인이면 시스템 글꼴로) */
      const l = document.createElement('link');
      l.id = 'fontPresetLink-' + p.id;
      l.rel = 'stylesheet';
      l.href = p.link;
      l.crossOrigin = 'anonymous';
      document.head.appendChild(l);
    }
  }
  function renderFontPresets() {
    const el = $('fontPresetSelect');
    if (!el) return;
    const cur = fontPreset(S.settings.fontPreset).id;
    el.innerHTML = FONT_PRESETS.map(p =>
      `<option value="${p.id}"${p.id === cur ? ' selected' : ''}>${p.name}</option>`).join('');
    el.value = cur;
  }

  /* ── 내 글꼴 (TTF·OTF) — 이 기기에만 저장 (v1.5.0)
     파일을 IndexedDB 에 넣고 FontFace 로 등록해 위젯 전체 글꼴을 바꾼다.
     동기화에는 싣지 않는다(폰트 파일은 큼). 다른 기기에서는 기본 글꼴로 보이고,
     그 기기에서 다시 올리면 된다. */
  const FONT_KEY = 'studymate.font.v1';
  const FONT_DB = 'studymate-fonts';
  let fontMeta = null;
  let fontFace = null;
  try { fontMeta = JSON.parse(localStorage.getItem(FONT_KEY) || 'null'); } catch (e) { fontMeta = null; }
  function renderFontRow() {
    if (!$('fontName')) return;
    $('fontName').textContent = fontMeta && fontMeta.name ? fontMeta.name : '기본 글꼴';
    if ($('fontClear')) $('fontClear').hidden = !(fontMeta && fontMeta.name);
    if ($('fontHint')) {
      $('fontHint').textContent = fontMeta && fontMeta.name
        ? '올린 내 글꼴을 쓰는 중이에요 · 이 기기에만 저장 (추천 폰트를 눌러도 내 파일이 우선)'
        : '추천 폰트는 눌러서 바로 · 내 파일(.ttf·.otf)을 올리면 그 글꼴이 우선해요';
    }
  }
  function fontDB() {
    return new Promise((res, rej) => {
      if (!window.indexedDB) return rej(new Error('이 브라우저는 글꼴 저장을 지원하지 않아요'));
      const r = indexedDB.open(FONT_DB, 1);
      r.onupgradeneeded = () => { const db = r.result; if (!db.objectStoreNames.contains('files')) db.createObjectStore('files'); };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error || new Error('글꼴 저장소를 열지 못했어요'));
    });
  }
  async function fontStorePut(name, buf) {
    const db = await fontDB();
    return new Promise((res, rej) => {
      const tx = db.transaction('files', 'readwrite');
      tx.objectStore('files').put({ name, buf }, 'current');
      tx.oncomplete = () => res(true);
      tx.onerror = () => rej(tx.error || new Error('글꼴을 저장하지 못했어요'));
    });
  }
  async function fontStoreGet() {
    const db = await fontDB();
    return new Promise((res, rej) => {
      const tx = db.transaction('files', 'readonly');
      const q = tx.objectStore('files').get('current');
      q.onsuccess = () => res(q.result || null);
      q.onerror = () => rej(q.error || new Error('글꼴을 읽지 못했어요'));
    });
  }
  async function fontStoreDel() {
    try {
      const db = await fontDB();
      await new Promise((res) => {
        const tx = db.transaction('files', 'readwrite');
        tx.objectStore('files').delete('current');
        tx.oncomplete = () => res(true);
        tx.onerror = () => res(false);
      });
    } catch (e) {}
  }
  function useFontFace(face) {
    if (!face) return;
    if (fontFace) { try { document.fonts.delete(fontFace); } catch (e) {} }
    fontFace = face;
    try { document.fonts.add(face); } catch (e) {}
    document.documentElement.style.setProperty('--sm-font', `"SMFont", "Pretendard", "Pretendard Variable", "Apple SD Gothic Neo", "Malgun Gothic", "Segoe UI", "Noto Sans KR", system-ui, sans-serif`);
    document.documentElement.classList.add('has-custom-font');
  }
  function clearFontFace() {
    if (fontFace) { try { document.fonts.delete(fontFace); } catch (e) {} }
    fontFace = null;
    document.documentElement.classList.remove('has-custom-font');
    document.documentElement.style.removeProperty('--sm-font');
  }
  async function applyFontFile(file) {
    if (!file) return false;
    if (!/\.(ttf|otf|woff2?|TTF|OTF|WOFF2?)$/.test(file.name || '') && !/font/.test(file.type || '')) {
      toast('폰트 파일(.ttf·.otf)만 올릴 수 있어요'); return false;
    }
    if (file.size > 20 * 1024 * 1024) { toast('20MB 보다 작은 폰트 파일을 골라 주세요'); return false; }
    let buf;
    try { buf = await file.arrayBuffer(); } catch (e) { toast('폰트 파일을 읽지 못했어요'); return false; }
    let face;
    try {
      face = new FontFace('SMFont', buf);
      await face.load();
    } catch (e) {
      toast('이 폰트 파일은 열지 못했어요 · 다른 파일로 해보세요');
      return false;
    }
    useFontFace(face);
    const name = String(file.name || '내 글꼴').replace(/\.[^.]+$/, '').slice(0, 60);
    fontMeta = { name, at: Date.now() };
    try { localStorage.setItem(FONT_KEY, JSON.stringify(fontMeta)); } catch (e) {}
    try { await fontStorePut(name, buf); } catch (e) { toast('글꼴은 지금 켜 둔 동안만 적용돼요'); }
    renderFontRow();
    toast(`'${name}' 글꼴을 적용했어요`);
    return true;
  }
  async function loadStoredFont() {
    let meta = null;
    try { meta = JSON.parse(localStorage.getItem(FONT_KEY) || 'null'); } catch (e) { meta = null; }
    if (!meta || !meta.name) { renderFontRow(); return; }
    try {
      const rec = await fontStoreGet();
      if (!rec || !rec.buf) { renderFontRow(); return; }
      const face = new FontFace('SMFont', rec.buf);
      await face.load();
      useFontFace(face);
      fontMeta = meta;
    } catch (e) { /* 저장소가 지워졌으면 기본 글꼴 */ }
    renderFontRow();
  }
  async function removeFont() {
    if (!fontMeta) { toast('지울 글꼴이 없어요'); return; }
    clearFontFace();
    fontMeta = null;
    try { localStorage.removeItem(FONT_KEY); } catch (e) {}
    await fontStoreDel();
    renderFontRow();
    toast('기본 글꼴로 돌아갔어요');
  }

  /* ── 모드 알림: 면접 1시간 전 · 과목 목표 달성 ── */
  const MODE_NOTI_KEY = 'studymate.mode.noti.v1';
  function modeNotiSeen(key) {
    try {
      const m = JSON.parse(localStorage.getItem(MODE_NOTI_KEY) || '{}');
      return !!m[key];
    } catch (e) { return false; }
  }
  function markModeNoti(key) {
    try {
      const m = JSON.parse(localStorage.getItem(MODE_NOTI_KEY) || '{}');
      const keys = Object.keys(m);
      m[key] = Date.now();
      /* 오래된 기록은 200개까지만 */
      if (keys.length > 200) keys.sort((a, b) => m[a] - m[b]).slice(0, keys.length - 200).forEach(k => delete m[k]);
      localStorage.setItem(MODE_NOTI_KEY, JSON.stringify(m));
    } catch (e) {}
  }
  function notifyMode(title, body) {
    try {
      if (window.Notification && Notification.permission === 'granted') {
        const n = new Notification(title, { body, silent: false, tag: 'studymate-mode' });
        setTimeout(() => { try { n.close(); } catch (e) {} }, 8000);
        return;
      }
    } catch (e) {}
    toast(`${title} · ${body}`);
  }
  function examGoalRows() {
    const e = modeData('exam');
    const goals = e.goals || {};
    const names = Object.keys(goals);
    return names.map(n => ({ name: n, goal: num(goals[n]), sec: subjectSecondsByName(n) }));
  }
  let lastModeTick = 0;
  function modeTick(now) {
    if (now - lastModeTick < 20000) return;
    lastModeTick = now;
    const mode = S.settings.mode;
    /* 면접·다음 일정 1시간 전 알림 (취준생) */
    if (mode === 'job') {
      modeData('job').apps.forEach(a => {
        if (!a.nextAt || a.status === '불합격') return;
        const t = new Date(a.nextAt).getTime();
        const diff = t - now;
        if (diff > 0 && diff <= 60 * 60000) {
          const key = 'job:' + a.id + ':' + a.nextAt;
          if (!modeNotiSeen(key)) {
            markModeNoti(key);
            notifyMode(`${a.company} ${a.stage} 일정`, `${Math.max(1, Math.round(diff / 60000))}분 뒤예요 · 준비해요!`);
          }
        }
      });
    }
    /* 과목별 하루 목표 달성 알림 (공시생) */
    if (mode === 'exam') {
      examGoalRows().forEach(r => {
        if (r.goal > 0 && r.sec >= r.goal * 3600) {
          const key = 'exam:' + studyKey() + ':' + r.name;
          if (!modeNotiSeen(key)) {
            markModeNoti(key);
            notifyMode('오늘 목표 달성!', `${r.name} ${r.goal}시간을 채웠어요 · ${fmtShort(r.sec)}`);
          }
        }
      });
    }
  }

  /* ─────────────── 🔔 알림 · 말풍선 (v1.6.2) ───────────────
     정한 시각(HH:MM)이 되면 위젯 위쪽에 말풍선이 뜬다. 알림은 S.alerts 에 쌓여
     기기 간 동기화에도 함께 실린다. 말풍선은 브라우저 알림 권한과 상관없이 항상 뜨고,
     권한이 있으면 OS 알림도 함께 보낸다(보조). */
  let alertFormOpen = false;
  let alertEditingId = '';
  let alertRep = 'daily';
  let alertQueue = [];
  let alertShowing = null;
  let bubbleTimer = 0;
  let lastAlertCheck = '';

  /* '18:00' → '오후 6:00' */
  function alertTimeLabel(t) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(t || ''));
    if (!m) return String(t || '');
    const hh = Number(m[1]), mm = Number(m[2]);
    const ampm = hh < 12 ? '오전' : '오후';
    const h12 = hh % 12 === 0 ? 12 : hh % 12;
    return `${ampm} ${h12}:${pad(mm)}`;
  }
  function alertById(id) {
    return (S.alerts || []).find(a => a && a.id === id) || null;
  }
  /* 헤더 한 줄 요약 — '2개 · 다음 오후 6:00' */
  function alertSummary(items) {
    const list = items || normAlerts(S.alerts);
    if (!list.length) return '0개';
    const act = list.filter(a => a.on && !(a.rep === 'once' && a.done));
    if (!act.length) return `${list.length}개 · 모두 완료`;
    const d = new Date();
    const nowMin = d.getHours() * 60 + d.getMinutes();
    let best = null, bestDelta = Infinity;
    act.forEach(a => {
      const m = /^(\d{1,2}):(\d{2})$/.exec(a.time || '');
      if (!m) return;
      const am = Number(m[1]) * 60 + Number(m[2]);
      let delta = am - nowMin;
      if (delta <= 0) delta += 1440;
      if (delta < bestDelta) { bestDelta = delta; best = a; }
    });
    if (!best) return `${act.length}개`;
    const m = /^(\d{1,2}):(\d{2})$/.exec(best.time || '');
    const am = Number(m[1]) * 60 + Number(m[2]);
    return `${act.length}개 · 다음 ${am <= nowMin ? '내일 ' : ''}${alertTimeLabel(best.time)}`;
  }
  function alertRowHtml(a) {
    if (a.id === alertEditingId) {
      const once = a.rep === 'once';
      return `<li class="al-item editing" data-al-id="${escapeAttr(a.id)}">
        <div class="al-frow">
          <input class="al-time" data-al-edit-time type="time" step="60" value="${escapeAttr(a.time)}" aria-label="알림 시간">
          <div class="seg al-rep" data-al-edit-rep="${once ? 'once' : 'daily'}" role="group" aria-label="반복">
            <button type="button" data-al-rep="daily" class="${once ? '' : 'on'}">매일</button>
            <button type="button" data-al-rep="once" class="${once ? 'on' : ''}">한 번</button>
          </div>
        </div>
        <div class="al-frow">
          <input class="al-text" data-al-edit-text type="text" maxlength="60" value="${escapeAttr(a.text)}" placeholder="알림 문구" aria-label="알림 문구" spellcheck="false">
          <button type="button" class="al-save" data-al-edit-save>저장</button>
          <button type="button" class="al-cancel" data-al-edit-cancel>취소</button>
        </div>
      </li>`;
    }
    const done = a.rep === 'once' && a.done;
    const chip = done ? '완료' : (a.rep === 'once' ? '한 번' : '매일');
    return `<li class="al-item${a.on ? '' : ' off'}${done ? ' done' : ''}" data-al-id="${escapeAttr(a.id)}">
      <button type="button" class="al-check${a.on ? ' on' : ''}" role="checkbox" aria-checked="${a.on ? 'true' : 'false'}" data-al-check title="${a.on ? '끄기' : (done ? '다시 켜기' : '켜기')}" aria-label="알림 ${a.on ? '끄기' : '켜기'}">✓</button>
      <b class="al-t">${escapeHTML(alertTimeLabel(a.time))}</b>
      <span class="al-txt">${escapeHTML(a.text)}</span>
      <span class="al-rep-chip">${chip}</span>
      <button type="button" class="al-ic" data-al-edit title="수정" aria-label="알림 수정">✎</button>
      <button type="button" class="al-ic del" data-al-del title="삭제" aria-label="알림 삭제">×</button>
    </li>`;
  }
  function renderAlerts() {
    const list = $('alList');
    if (!list) return;
    const items = normAlerts(S.alerts);
    if ($('alSum')) $('alSum').textContent = alertSummary(items);
    if ($('alForm')) $('alForm').hidden = !alertFormOpen || !!alertEditingId;
    if ($('alAddBtn')) $('alAddBtn').textContent = alertFormOpen ? '접기' : '＋ 추가';
    if ($('alEmpty')) $('alEmpty').hidden = items.length > 0 || alertFormOpen;
    if ($('alNote')) $('alNote').hidden = !items.length;
    list.innerHTML = items.map(alertRowHtml).join('');
  }
  function openAlertForm() {
    alertEditingId = '';
    alertFormOpen = true;
    if (foldState.alerts) setFold('alerts', false);
    /* 기본 시간 — 지금에서 10분 뒤, 5분 단위로 올림 */
    const next = new Date(Date.now() + 10 * 60000);
    next.setSeconds(0, 0);
    next.setMinutes(Math.ceil(next.getMinutes() / 5) * 5);
    alertRep = 'daily';
    if ($('alTime')) $('alTime').value = `${pad(next.getHours())}:${pad(next.getMinutes())}`;
    if ($('alText')) $('alText').value = '';
    if ($('alRepSeg')) [...$('alRepSeg').children].forEach(b => b.classList.toggle('on', b.dataset.alRep === alertRep));
    renderAlerts();
    if ($('alText')) setTimeout(() => { try { $('alText').focus(); } catch (e) {} }, 30);
  }
  function saveNewAlert() {
    const time = $('alTime') ? String($('alTime').value || '').slice(0, 5) : '';
    const text = $('alText') ? $('alText').value.trim().slice(0, 60) : '';
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) { toast('알림 시간을 먼저 정해 주세요'); return; }
    if (!text) { toast('알림 문구를 적어 주세요'); if ($('alText')) $('alText').focus(); return; }
    const items = normAlerts(S.alerts);
    if (items.length >= 30) { toast('알림은 30개까지 만들 수 있어요'); return; }
    const now = Date.now();
    items.push({ id: 'a' + uid(), time, text, rep: alertRep === 'once' ? 'once' : 'daily', on: true, done: false, created: now, updatedAt: now, lastFired: '' });
    S.alerts = items;
    alertFormOpen = false;
    lastAlertCheck = '';   // 방금 정한 시간이 지금 이 분이면 바로 울리게
    save(true);
    renderAlerts();
    toast(`알림을 추가했어요 · ${alertRep === 'once' ? '한 번' : '매일'} ${alertTimeLabel(time)}`);
  }
  function saveEditAlert(id) {
    const a = alertById(id);
    const row = $('alList') ? $('alList').querySelector('[data-al-id="' + id + '"]') : null;
    if (!a || !row) { alertEditingId = ''; renderAlerts(); return; }
    const timeEl = row.querySelector('[data-al-edit-time]');
    const textEl = row.querySelector('[data-al-edit-text]');
    const repEl = row.querySelector('[data-al-edit-rep]');
    const time = timeEl ? String(timeEl.value || '').slice(0, 5) : '';
    const text = textEl ? textEl.value.trim().slice(0, 60) : '';
    const rep = repEl && repEl.dataset.alEditRep === 'once' ? 'once' : 'daily';
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) { toast('알림 시간을 먼저 정해 주세요'); return; }
    if (!text) { toast('알림 문구를 적어 주세요'); return; }
    a.time = time; a.text = text; a.rep = rep;
    a.on = true; a.done = false; a.lastFired = '';
    a.updatedAt = Date.now();
    alertEditingId = '';
    lastAlertCheck = '';
    save(true);
    renderAlerts();
    toast('알림을 고쳤어요');
  }
  function deleteAlert(id) {
    const now = Date.now();
    S.alerts = normAlerts(S.alerts).filter(a => a.id !== id);
    S.alertsDel = Object.assign({}, normAlertDel(S.alertsDel), { [id]: now });
    if (alertEditingId === id) alertEditingId = '';
    save(true);
    renderAlerts();
    toast('알림을 지웠어요');
  }
  function toggleAlert(id) {
    const a = alertById(id);
    if (!a) return;
    if (a.on) { a.on = false; toast('알림을 꺼 뒀어요'); }
    else { a.on = true; a.done = false; a.lastFired = ''; toast('알림을 켰어요'); }
    a.updatedAt = Date.now();
    save(true);
    renderAlerts();
  }

  /* ── 말풍선 ── */
  function updateBubMore() {
    const more = $('bubMore');
    if (!more) return;
    more.hidden = !alertQueue.length;
    more.textContent = alertQueue.length ? '+' + alertQueue.length : '';
  }
  function queueAlertBubble(a) {
    alertQueue.push({ id: a.id, time: a.time, text: a.text, rep: a.rep });
    if (alertQueue.length > 10) alertQueue = alertQueue.slice(-10);
    if (alertShowing) updateBubMore();
    else showNextBubble();
  }
  function showNextBubble() {
    const wrap = $('alertBubble');
    if (!wrap || alertShowing || !alertQueue.length) return;
    const item = alertQueue.shift();
    alertShowing = item;
    if ($('bubChar')) $('bubChar').innerHTML = charMarkup(S.settings.character);
    if ($('bubTime')) $('bubTime').textContent = alertTimeLabel(item.time);
    if ($('bubMsg')) $('bubMsg').textContent = item.text;
    updateBubMore();
    const bub = wrap.querySelector('.bubble');
    if (bub) bub.classList.remove('out');
    wrap.hidden = false;
  }
  function closeAlertBubble() {
    const wrap = $('alertBubble');
    if (!wrap || wrap.hidden || !alertShowing) return;
    const bub = wrap.querySelector('.bubble');
    if (bub) bub.classList.add('out');
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => {
      wrap.hidden = true;
      if (bub) bub.classList.remove('out');
      alertShowing = null;
      if (alertQueue.length) showNextBubble();
    }, 190);
  }
  /* OS 알림은 보조 — 권한이 이미 허용돼 있을 때만 보낸다. 거절·미지원이어도 말풍선은 그대로 뜬다. */
  function sendAlertOS(a) {
    try {
      if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
      const title = '🔔 ' + a.text;
      const body = `${alertTimeLabel(a.time)} · 공부메이트 알림`;
      if (!window.studymate && 'serviceWorker' in navigator && navigator.serviceWorker.controller) {
        navigator.serviceWorker.ready.then(reg => {
          if (!reg || !reg.showNotification) return;
          try {
            const p = reg.showNotification(title, {
              body, tag: 'studymate-alert-' + a.id, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png',
              data: { url: location.href }
            });
            if (p && p.catch) p.catch(() => {});
          } catch (err) {}
        }).catch(() => {});
        return;
      }
      const n = new Notification(title, { body, tag: 'studymate-alert-' + a.id, icon: 'icons/icon-192.png' });
      setTimeout(() => { try { n.close(); } catch (err) {} }, 9000);
    } catch (err) { pushBugLog('[alertOS] ' + ((err && err.message) || err)); }
  }
  /* loop() 에서 매 틱 부른다 — 분이 바뀔 때만 알림을 살핀다 */
  function alertTick(nowMs) {
    const d = new Date(nowMs);
    const hhmm = pad(d.getHours()) + ':' + pad(d.getMinutes());
    const stamp = keyOf(d) + 'T' + hhmm;   // 날짜가 바뀌면 다음 날 같은 시각에 다시 울린다
    if (stamp === lastAlertCheck) return;
    lastAlertCheck = stamp;
    const list = normAlerts(S.alerts);
    const due = [];
    list.forEach(a => {
      if (!a.on || a.time !== hhmm || a.lastFired === stamp) return;
      if (a.rep === 'once' && a.done) return;
      a.lastFired = stamp;
      a.updatedAt = nowMs;
      if (a.rep === 'once') { a.done = true; a.on = false; }   // 한 번 알림은 울린 뒤 완료
      due.push(a);
    });
    if (!due.length) return;
    S.alerts = list;
    save(true);
    renderAlerts();
    due.forEach(a => { queueAlertBubble(a); sendAlertOS(a); });
  }
  function bindAlerts() {
    const addBtn = $('alAddBtn');
    if (addBtn) addBtn.addEventListener('click', () => {
      if (alertFormOpen) { alertFormOpen = false; renderAlerts(); return; }
      openAlertForm();
    });
    const form = $('alForm');
    if (form) form.addEventListener('submit', (e) => { e.preventDefault(); saveNewAlert(); });
    if ($('alCancelBtn')) $('alCancelBtn').addEventListener('click', () => { alertFormOpen = false; renderAlerts(); });
    if ($('alRepSeg')) $('alRepSeg').addEventListener('click', (e) => {
      const b = e.target.closest('[data-al-rep]');
      if (!b) return;
      alertRep = b.dataset.alRep === 'once' ? 'once' : 'daily';
      [...$('alRepSeg').children].forEach(x => x.classList.toggle('on', x === b));
    });
    const list = $('alList');
    if (list) {
      list.addEventListener('click', (e) => {
        const row = e.target.closest('[data-al-id]');
        if (!row) return;
        const id = row.dataset.alId;
        const repBtn = e.target.closest('[data-al-rep]');
        if (repBtn) {
          const box = repBtn.closest('[data-al-edit-rep]');
          if (box) {
            box.dataset.alEditRep = repBtn.dataset.alRep === 'once' ? 'once' : 'daily';
            [...box.children].forEach(x => x.classList.toggle('on', x === repBtn));
          }
          return;
        }
        if (e.target.closest('[data-al-edit-save]')) { saveEditAlert(id); return; }
        if (e.target.closest('[data-al-edit-cancel]')) { alertEditingId = ''; renderAlerts(); return; }
        if (e.target.closest('[data-al-check]')) { toggleAlert(id); return; }
        if (e.target.closest('[data-al-edit]')) {
          alertEditingId = id; alertFormOpen = false; renderAlerts();
          const inp = list.querySelector('[data-al-edit-text]');
          if (inp) setTimeout(() => { try { inp.focus(); } catch (err) {} }, 30);
          return;
        }
        if (e.target.closest('[data-al-del]')) { deleteAlert(id); return; }
      });
      list.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== 'Escape') return;
        const row = e.target.closest('[data-al-id]');
        if (!row || !alertEditingId) return;
        e.preventDefault(); e.stopPropagation();
        if (e.key === 'Enter') saveEditAlert(row.dataset.alId);
        else { alertEditingId = ''; renderAlerts(); }
      });
    }
    if ($('bubClose')) $('bubClose').addEventListener('click', closeAlertBubble);
  }

  /* ─────────────── 홈 칸 접기 (v1.6.2) ───────────────
     칸별 접힘은 '이 기기 화면 설정'이라 localStorage 에만 둔다(기기 동기화 안 함).
     hero(타이머) · money(오늘 번 돈) · quote(명언) · alerts(알림) · panel(탭 내용) 다섯 칸. */
  const FOLD_KEY = 'studymate.fold.v1';
  const FOLD_KEYS = ['hero', 'money', 'quote', 'alerts', 'panel'];
  const foldState = { hero: false, money: false, quote: false, alerts: false, panel: false };
  let foldLoaded = false;
  function loadFold() {
    foldLoaded = true;
    let o = null;
    try { o = JSON.parse(localStorage.getItem(FOLD_KEY) || 'null'); } catch (e) { o = null; }
    FOLD_KEYS.forEach(k => { foldState[k] = !!(o && o[k]); });
  }
  function saveFold() {
    const o = {};
    FOLD_KEYS.forEach(k => { o[k] = !!foldState[k]; });
    try { localStorage.setItem(FOLD_KEY, JSON.stringify(o)); } catch (e) {}
  }
  function applyFoldHome() {
    if (!foldLoaded) loadFold();
    const hide = (id, hidden) => { const el = $(id); if (el) el.hidden = !!hidden; };
    const cls = (id, folded) => { const el = $(id); if (el) el.classList.toggle('folded', !!folded); };
    cls('hero', foldState.hero);
    hide('heroBody', foldState.hero); hide('heroSum', !foldState.hero);
    if ($('heroFold')) $('heroFold').setAttribute('aria-expanded', foldState.hero ? 'false' : 'true');
    cls('moneyCard', foldState.money);
    hide('moneyBody', foldState.money); hide('moneySum', !foldState.money);
    if ($('moneyFold')) $('moneyFold').setAttribute('aria-expanded', foldState.money ? 'false' : 'true');
    cls('quoteCard', foldState.quote);
    hide('quoteBody', foldState.quote); hide('quoteSum', !foldState.quote);
    if ($('quoteFold')) $('quoteFold').setAttribute('aria-expanded', foldState.quote ? 'false' : 'true');
    cls('alertCard', foldState.alerts);
    hide('alBody', foldState.alerts);
    if ($('alToggle')) $('alToggle').setAttribute('aria-expanded', foldState.alerts ? 'false' : 'true');
    document.documentElement.classList.toggle('panel-folded', !!foldState.panel);
    hide('panelSumBar', !foldState.panel);
    if ($('panelFoldBtn')) $('panelFoldBtn').setAttribute('aria-expanded', foldState.panel ? 'false' : 'true');
    updatePanelSum();
  }
  function setFold(key, val) {
    if (!FOLD_KEYS.includes(key)) return;
    foldState[key] = (val === undefined) ? !foldState[key] : !!val;
    saveFold();
    applyFoldHome();
  }
  function updatePanelSum() {
    if (!foldState.panel || !$('panelSum')) return;
    const btn = [...$('tabs').querySelectorAll('[data-tab]')].find(b => b.dataset.tab === activeTab);
    const name = btn ? btn.textContent.trim() : '내용';
    let sum = '';
    if (activeTab === 'cal') {
      if (calView === 'year' && $('calYearView') && !$('calYearView').hidden) {
        sum = `${$('yrTitle') ? $('yrTitle').textContent : ''} · ${$('yrSumTime') ? $('yrSumTime').textContent : ''} · ${$('yrSumMoney') ? $('yrSumMoney').textContent : ''}`;
      } else {
        sum = `${$('calTitle') ? $('calTitle').textContent : ''} · 오늘 ${fmtShort(today().seconds)} · ${$('calSum') ? $('calSum').textContent : ''}`;
      }
    } else if (activeTab === 'memo') {
      sum = `메모 ${(S.memos || []).length}개`;
    } else if (activeTab === 'subject') {
      const t = term();
      sum = `${t.name} · 과목 ${(t.subjects || []).length}개`;
    } else if (activeTab === 'goal') {
      sum = `공부로 모은 돈 ${$('goalTotal') ? $('goalTotal').textContent : ''}`;
    } else if (activeTab === 'room') {
      sum = `🐷 저금통 ${won(piggyBalance())} · 소품 ${ROOM_ITEMS.filter(it => roomOwned(it.id)).length}개`;
    } else {
      sum = `${name} 탭 내용`;
    }
    if ($('panelSumTitle') && $('panelSumTitle').textContent !== name) $('panelSumTitle').textContent = name;
    if ($('panelSum').textContent !== sum) $('panelSum').textContent = sum;
  }
  /* 접힌 칸의 한 줄 요약 — renderHero() 끝에서 부른다 */
  function updateHomeFolds(o) {
    if ($('heroSumMain')) {
      let main, sub;
      if (o.pomo) {
        const c = pomoClockText(o.p.left);
        main = `${o.p.phase === 'break' ? '☕ 휴식' : '🍅 집중'} ${c.minText}:${c.secText}`;
        sub = `오늘 ${fmtShort(o.d.seconds)}`;
      } else {
        main = `오늘 ${fmtShort(o.d.seconds)}`;
        sub = `${o.pctText} · ${o.leftText}`;
      }
      if ($('heroSumMain').textContent !== main) $('heroSumMain').textContent = main;
      if ($('heroSumSub').textContent !== sub) $('heroSumSub').textContent = sub;
      if ($('heroSumRun')) $('heroSumRun').hidden = !o.running;
    }
    if ($('moneySum')) {
      const t = `${won(o.earned)} · ${$('earnedPct').textContent}`;
      if ($('moneySum').textContent !== t) $('moneySum').textContent = t;
    }
    updatePanelSum();
  }

  /* ─────────────── 부팅 ─────────────── */
  async function boot() {
    const isDesktopApp = !!(window.studymate && window.studymate.isDesktop);
    document.documentElement.classList.toggle('has-bridge', !!window.studymate);
    /* PC(Electron 위젯)와 웹·폰 앱을 나눠 — PC 전용(접기·고정·×·단축키·자동 실행)은
       웹에서, 웹 전용(앱 설치·알림)은 PC에서 보이지 않는다 (v1.5.1) */
    document.documentElement.classList.toggle('is-desktop', isDesktopApp);
    document.documentElement.classList.toggle('is-web', !isDesktopApp);
    document.documentElement.classList.toggle('is-android', SM_ANDROID);
    applyFontPreset();
    loadSyncCfg();
    await loadDesktopSyncCfg();
    let raw = null;
    if (window.studymate && window.studymate.load) {
      try { raw = await window.studymate.load(); } catch (e) {}
    }
    if (!raw) {
      try { raw = localStorage.getItem(KEY); } catch (e) {}
    }
    let wageNormNeeded = false;
    if (raw) {
      let parsed = null;
      try { parsed = JSON.parse(raw); } catch (e) { parsed = null; }
      /* v1.7.3 — 예전 저장(시급 기본값 세대 표시 없음)은 merge 가 새 기본값·세대 표시를 넣는다.
         바뀐 설정이 클라우드에도 한 번 올라가게 표시해 둔다. */
      wageNormNeeded = !!parsed && !(parsed.settings && Number(parsed.settings.wageRev) === WAGE_REV);
      S = parsed ? merge(parsed) : DEFAULT();
      if (parsed && typeof parsed.updatedAt === 'number') S.updatedAt = Math.max(0, parsed.updatedAt);
      /* v1.4.0 이전 기록에는 updatedAt 이 없다 — 이 기기 것이 바탕본이므로 지금 시각으로 둔다 */
      else if (!S.updatedAt) S.updatedAt = Date.now();
    } else {
      /* 이 기기에서 처음 켠다 — 클라우드에 자료가 있으면 그쪽을 따라간다 */
      S.updatedAt = 0;
    }
    /* 방금 읽어 온 본문을 '저장된 것'으로 두다 — 첫 save() 가 시각을 올려
       새 기기가 '더 최신' 행세를 하지 않게 한다 (v1.4.0) */
    lastContentSig = sigOf(S);
    settingsSig = JSON.stringify(S.settings || {});
    // 닫혀 있던 동안의 시간은 적립하지 않아요
    if (S.timer.running && (!S.timer.lastAt || Date.now() - S.timer.lastAt > 120000)) {
      S.timer.running = false;
      S.timer.lastAt = null;
      /* 앱이 꺼져 있던 동안의 정지는 '누른 정지'가 아니다 — runningChangedAt 은 그대로 둬서
         다른 기기가 아직 돌고 있으면 그 상태를 따라간다 */
    }
    S.timer.runningChangedAt = Number(S.timer.runningChangedAt) || 0;
    S.timer.ownerId = S.timer.ownerId || '';
    if (S.timer.running) S.timer.lastAt = Date.now();

    const sk = studyKey();
    const [sy, sm] = sk.split('-').map(Number);
    viewY = sy;
    viewM = sm - 1;
    selectedKey = sk;
    currentStudyKey = sk;
    currentCalKey = sk;
    currentTodayKey = todayKey();

    if (S.settings.pin) {
      $('pinBtn').classList.add('pinned');
      $('pinBtn').textContent = '고정됨';
      $('pinBtnHome').classList.add('on');
    }

    applyTheme();
    applyCharacter();
    bind();
    syncSheetTop();
    renderDeco();
    applyMode();
    loadStoredFont();
    renderHero();
    renderCalendar();
    renderMemos();
    renderSubjectTab(true);
    renderGoals();
    switchTab(activeTab || 'cal');
    /* v1.6.2 — 저장해 둔 칸 접힘 상태 적용 · 알림 칸 그리기 */
    loadFold();
    applyFoldHome();
    renderAlerts();
    if ($('roomStage')) renderRoom(true);

    setupInstall();
    renderSync();
    if (syncOn()) {
      /* 켜질 때 한 번 맞춘다 — 이 기기가 새로 깔렸으면 클라우드 자료를 먼저 받는다 */
      await syncPull();
    }
    /* 렌더링이 오늘 칸을 비우는 것은 '변경'이 아니다 — 여기서 기준을 잡아야
       새 기기가 자기 빽 자료를 더 새롭다고 올리지 않는다 */
    if (!S.updatedAt) lastContentSig = sigOf(S);
    /* 지금 남아 있는 할 일(오늘 적은 것)을 바로 그날 기록에 넣는다 (v1.4.22) */
    logAllTodos();
    save(true);   // 첫 실행·이전 버전 마이그레이션 결과를 바로 남긴다
    if (wageNormNeeded && syncOn()) scheduleSyncPush();   // v1.7.3 시급 기본값 정리 결과를 기기 간에도 반영

    /* 접은 상자 모양 — 놓은 방향(오른쪽·왼쪽·위·아래·가운데)에 맞춘다 (v1.4.14) */
    const applyDock = (d) => {
      ['right', 'left', 'top', 'bottom', 'float'].forEach(k => document.body.classList.toggle('dock-' + k, k === d));
    };
    if (window.studymate && window.studymate.onMiniDock) {
      window.studymate.onMiniDock(applyDock);
      try { applyDock(await window.studymate.getMiniDock()); } catch (e) { applyDock('right'); }
    }
    /* 창 이동 영역 다시 계산 (v1.4.23) — 1px 짜리 이동 영역을 잠깐 붙였다 떼면 Electron 이 영역을 새로 받는다.
       접었다 펼친 뒤 예전 영역이 남아 ‹ 같은 버튼이 안 눌리던 문제 대비 */
    const refreshRegions = () => {
      const d = document.createElement('div');
      d.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none;-webkit-app-region:drag';
      document.body.appendChild(d);
      requestAnimationFrame(() => requestAnimationFrame(() => d.remove()));
      setTimeout(() => d.remove(), 120);   // 화면을 그리지 않는 동안에도 확실히 뗀다
    };
    if (window.studymate && window.studymate.onRegionsRefresh) window.studymate.onRegionsRefresh(refreshRegions);
    window.addEventListener('focus', () => { if (window.studymate) refreshRegions(); });
    /* 시트(꾸미기·설정·사용법…)가 미끄러져 올라오는 애니메이션 동안에는 Electron 이 이동 영역을
       다시 계산하지 않아, 상단 바(0~36px)의 이동 영역이 남아 ‹ 클릭을 '창 끌기'로 먹었다 (v1.4.28).
       다 열리거나 닫힌 뒤 한 번 더 새로 받는다. */
    if (window.studymate) {
      document.querySelectorAll('.sheet').forEach(sh => sh.addEventListener('transitionend', (e) => {
        if (e.target === sh && e.propertyName === 'transform') refreshRegions();
      }));
    }
    /* 시트 머리줄 빈 곳(.spacer)으로 창 끌기 (v1.5.3) — 머리줄은 이동 영역이 없어서 ‹·제목·✕ 가 항상 눌린다 */
    if (window.studymate && window.studymate.dragStart) {
      document.querySelectorAll('.sheet-head .spacer').forEach(sp => {
        sp.addEventListener('pointerdown', (e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          try { sp.setPointerCapture(e.pointerId); } catch (err) {}
          window.studymate.dragStart();
          const end = () => {
            window.studymate.dragEnd();
            sp.removeEventListener('pointerup', end);
            sp.removeEventListener('pointercancel', end);
            sp.removeEventListener('lostpointercapture', end);
          };
          sp.addEventListener('pointerup', end);
          sp.addEventListener('pointercancel', end);
          sp.addEventListener('lostpointercapture', end);
        });
      });
    }
    /* 접은 상자는 창 이동 영역 대신 직접 끌어 옮긴다 */
    const miniEl = $('mini');
    if (miniEl && window.studymate && window.studymate.dragStart) {
      miniEl.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || e.target.closest('.mini-open')) return;
        e.preventDefault();
        try { miniEl.setPointerCapture(e.pointerId); } catch (err) {}
        window.studymate.dragStart();
        const end = () => {
          window.studymate.dragEnd();
          miniEl.removeEventListener('pointerup', end);
          miniEl.removeEventListener('pointercancel', end);
          miniEl.removeEventListener('lostpointercapture', end);
        };
        miniEl.addEventListener('pointerup', end);
        miniEl.addEventListener('pointercancel', end);
        miniEl.addEventListener('lostpointercapture', end);
      });
    }
    if (window.studymate && window.studymate.onCollapsed) {
      window.studymate.onCollapsed((v) => {
        if (!v) refreshRegions();
        document.body.classList.toggle('collapsed', !!v);
        renderHero();
      });
      try {
        const c = await window.studymate.isCollapsed();
        document.body.classList.toggle('collapsed', !!c);
      } catch (e) {}
    }

    setInterval(loop, 250);
    setInterval(() => { if (!S.timer.running) renderHero(); }, 30000);

    /* 기기 간 자동 동기화 — 5초마다. 시작/일시정지를 누른 기기는 즉시 올리고(force),
       받는 쪽은 이 주기로 따라온다. 초는 Math.max 로만 합쳐 시간이 2배가 되지 않는다 */
    startSyncPullLoop();
    setInterval(() => { if (syncOn() && !syncBusy && !syncPulling) renderSync(); }, 5000);

    /* 처음 켰을 때 한 번 모드를 묻는다 (v1.5.0) — 고르지 않고 닫으면 다음에 또 묻는다 */
    if (!S.settings.modeChosen) setTimeout(() => { try { openModeSheet(); } catch (e) {} }, 600);

    // PWA — 새로 배포한 화면이 저절로 반영되게 (v1.4.2)
    //   폰·패드에서 앱을 지웠다 깔지 않아도, 새 서비스워커로 바뀌면 한 번 새로고침된다.
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      let hadController = !!navigator.serviceWorker.controller;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hadController) { hadController = true; return; }   // 첫 설치(처음 방문)는 그대로
        if (window.__smReloaded) return;
        window.__smReloaded = true;
        try { save(true); } catch (e) {}
        location.reload();      // 새 버전 화면으로 한 번만
      });
      navigator.serviceWorker.register('sw.js').then((reg) => {
        const ping = () => { try { reg.update(); } catch (e) {} };
        if (!hadController) return;
        ping();
        setInterval(ping, 30 * 60 * 1000);                       // 30분마다 새 배포 확인
        document.addEventListener('visibilitychange', () => { if (!document.hidden) ping(); });
      }).catch(() => {});
    }
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
