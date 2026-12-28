#!/usr/bin/env python3
"""공부메이트 v1.7.0 검수 — 손그림·수채화 '내 방 꾸미기' + 저금통 리뉴얼 + v1.6.4 회귀

  · 버전 1.7.0 · 서비스워커 캐시 studymate-v53 · 6종 방·14종 소품 에셋 존재
  · 홈 '오늘 번 돈' 카드 — #totalLine(이번 달 누적) 과 저금통 칩(#piggyChip/#piggyLine) 구분 표시
  · 내 방 탭 — 손그림 방 무대 위 캐릭터(모드별 기본 캐릭터) · 저금통 카드 3종 · 방/친구 고르기 · 소품 상점
  · 6개 모드(일반·대학생·고등학생·취준생·공시생·직장인) 전환 → 방·캐릭터가 그 모드 것으로 바뀜 (에셋 200 OK)
  · 온보딩(내 방 시작하기 시트) → 방·캐릭터 선택 → 완성 → 새로고침(F5) 뒤에도 유지
  · [모드 따라 방·캐릭터 자동 전환] 끔 → 모드를 바꿔도 고른 방·친구 유지 / 켬 → 다시 모드 따라감
  · 꾸미기 시트에서도 내 방 배경 변경
  · 저금통 계산 — 12월 누적 ₩36,120 → 1월 전환: `1월 누적 ₩0` · 저금통 ₩36,120 그대로 · 1월에도 소품 구매 가능
  · 소품 구매 ₩10,000 머그컵 → 저금통 ₩26,120 · 방에 머그컵 배치 · 치우기/놓기 토글 · 잔액 부족 시 구매 차단
  · 공부 중(running) → 방 무대에 집중 표시(공부 중 칩·반짝임) / 멈추면 조용히
  · v1.6.4 회귀 — 캘린더 월|년 1~12월 막대 · 날짜별 내역 · 설정 올해/작년 PDF
  · 반응형 360 / 390(모바일) / 400 / 1280 · 다크 테마 — 겹침·잘림·가로 스크롤 0건 · 콘솔 에러 0건

실행: LD_LIBRARY_PATH=/workspace/.libs python3 tools/qa-v170-local.py [출력폴더]
"""
import json
import pathlib
import sys
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
APP = ROOT / "app"
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path("/workspace/downloads/studymate-v170")
OUT.mkdir(parents=True, exist_ok=True)
PORT = 8817
FIXED = "2026-12-28T21:40:00"          # 월요일 밤 — 공부일 2026-12-28
WAGE = 10320

errors = []
ok = True


def check(name, cond, detail=""):
    global ok
    ok = ok and bool(cond)
    print(("PASS" if cond else "FAIL"), "—", name, detail)


def day_rec(seconds, earned, name="청소년문제론", sid="s1"):
    return {"seconds": seconds, "earned": earned, "memo": "", "events": [], "firstStart": "09:00",
            "subjects": {sid: {"name": name, "seconds": seconds, "earned": earned}}, "sessions": []}


# 12월 기록만: 12-01 1시간 ₩10,320 + 12-05 30분 ₩5,160 + 12-28 2시간 ₩20,640 = 3시간 30분 · ₩36,120
DEC_DAYS = {
    "2026-12-01": day_rec(3600, 10320),
    "2026-12-05": day_rec(1800, 5160),
    "2026-12-28": day_rec(7200, 20640),
}


def base_state(theme="light", mode="general", extra=None):
    st = {
        "version": 2, "updatedAt": int(time.time() * 1000),
        "settings": {"wage": WAGE, "goalHours": 3, "theme": theme, "character": "doodleDog",
                     "badge": "오늘도 화이팅", "accent": "sage", "dayStart": 7, "mode": mode,
                     "modeChosen": True, "accentPreset": True, "fontPreset": "default",
                     "ddays": {"general": {"name": "기말", "date": "2027-01-15"}},
                     "timerType": "stopwatch", "pomoFocusMin": 25, "pomoBreakMin": 5,
                     "pomoSound": False, "pomoAuto": True},
        "terms": {
            "t2": {"id": "t2", "name": "2026-겨울학기", "activeSubject": "all", "created": 2, "renamedAt": 0,
                   "total": {"seconds": 12600, "earned": 36120},
                   "subjects": [{"id": "s1", "name": "청소년문제론", "created": 1, "todos": []}],
                   "freeTodos": [], "days": DEC_DAYS},
        },
        "activeTerm": "t2", "memos": [], "goals": [],
        "timer": {"running": False, "lastAt": None, "runningChangedAt": 0, "ownerId": ""},
        "pomo": {"day": "2026-12-28", "phase": "focus", "left": 1500, "sets": 0, "at": 1},
        "alerts": [], "alertsDel": {},
    }
    if extra:
        extra(st)
    return st


def state_ready(theme="light", purchased=None, placed=None):
    """온보딩을 마친 내 방 상태 (일반 모드 · 아늑한 내 방)"""
    def x(st):
        st["room"] = {"setupDone": True, "followMode": True, "roomByMode": {}, "customRoom": "",
                      "purchased": purchased or {}, "placed": placed or {}, "at": 1000}
    return base_state(theme=theme, extra=x)


def state_multiterm():
    """학기 두 개 — 11월 ₩10,320 + 12월 ₩36,120 = 총 누적 ₩46,440"""
    def x(st):
        st["terms"]["t1"] = {"id": "t1", "name": "2026-1학기", "activeSubject": "all", "created": 1, "renamedAt": 0,
                             "total": {"seconds": 3600, "earned": 10320},
                             "subjects": [{"id": "s1", "name": "청소년문제론", "created": 1, "todos": []}],
                             "freeTodos": [], "days": {"2026-11-20": day_rec(3600, 10320)}}
    return base_state(extra=x)


def static_checks():
    pkg = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
    js = (APP / "app.js").read_text(encoding="utf-8")
    html = (APP / "index.html").read_text(encoding="utf-8")
    main_js = (ROOT / "electron" / "main.js").read_text(encoding="utf-8")
    sw = (APP / "sw.js").read_text(encoding="utf-8")
    tml = (ROOT / "tools" / "test-main-load.mjs").read_text(encoding="utf-8")
    css = (APP / "styles.css").read_text(encoding="utf-8")
    readme = (ROOT / "README.md").read_text(encoding="utf-8")
    check("1a 버전 1.7.0 (package/app.js/index.html/electron/test-main-load)",
          pkg["version"] == "1.7.0" and "const APP_VERSION = '1.7.0';" in js
          and 'data-app-version="1.7.0"' in html and "const APP_VERSION = '1.7.0';" in main_js
          and "const APP_VERSION = '1.7.0';" in tml)
    check("1b 서비스워커 캐시 studymate-v53", "const CACHE = 'studymate-v53';" in sw)
    check("1c 내 방 요소 — data-tab=room · #panel-room · #piggyChip · #sheet-room · #decoRoomList",
          all(x in html for x in ['data-tab="room"', 'id="panel-room"', 'id="roomStage"', 'id="roomBg"',
                                  'id="roomItems"', 'id="roomChar"', 'id="piggyChip"', 'id="piggyLine"',
                                  'id="roomPiggyBal"', 'id="roomPiggyEarned"', 'id="roomMonthTotal"',
                                  'id="roomSetup"', 'id="roomSetupBtn"', 'id="roomPicker"', 'id="roomChars"',
                                  'id="roomFollowChk"', 'id="shopList"', 'id="sheet-room"', 'id="rsRooms"',
                                  'id="rsChars"', 'id="rsDone"', 'id="decoRoomList"']))
    check("1d 내 방 JS — ROOM_DEFS(6) · ROOM_ITEMS(14) · 저금통 계산 · 구매/토글 · 렌더 · 온보딩",
          all(x in js for x in ["const ROOM_DEFS = {", "const ROOM_ITEMS = [", "function piggyEarned(",
                                "function piggyBalance(", "function roomSpent(", "function buyRoomItem(",
                                "function toggleRoomItem(", "function renderRoom(", "function renderShop(",
                                "function currentRoomId(", "function setRoomFollow(", "function openRoomSetup(",
                                "function finishRoomSetup(", "base.room = normRoom(raw.room)", "out.room = {"]))
    room_block = js[js.index("const ROOM_ITEMS = ["): js.index("];", js.index("const ROOM_ITEMS = ["))]
    ids = [seg.split("'")[0] for seg in room_block.split("{ id: '")[1:]]
    check("1e 소품 상점 14종 (입문·중급·프리미엄 가격 범위)",
          len(ids) == 14 and ids == ["mug", "succulent", "clock", "cushion", "books", "moodlamp", "corkboard",
                                     "rug", "garland", "curtain", "monstera", "bookshelf", "turntable", "catbed"]
          and all(f"item-{i}.webp" in js for i in ids)
          and all(f"./assets/items/item-{i}.webp" in sw for i in ids), ids)
    check("1f 방 배경 6종 에셋 (room-general/college/high/job/exam/worker.webp) + sw 캐시 · CSS 클래스",
          all(f"assets/rooms/room-{r}.webp" in js and f"./assets/rooms/room-{r}.webp" in sw
              for r in ["general", "college", "high", "job", "exam", "worker"])
          and all((APP / "assets" / "rooms" / f"room-{r}.webp").stat().st_size > 20000
                  for r in ["general", "college", "high", "job", "exam", "worker"])
          and all(c in css for c in [".room-stage", ".room-item", ".room-char", ".piggy-chip", ".room-piggy",
                                      ".shop-item", ".si-btn", ".rp-item", ".rc-item", ".room-focus"]))
    room_defs_block = js[js.index("const ROOM_DEFS = {"): js.index("};", js.index("const ROOM_DEFS = {"))]
    check("1g 모드별 탭에 room 포함 · ROOM_DEFS 6모드",
          all(f"{m}: {{ name:" in room_defs_block for m in ["general", "college", "high", "job", "exam", "worker"])
          and "general: ['cal', 'memo', 'subject', 'goal', 'room']" in js
          and "college: ['school', 'cal', 'memo', 'subject', 'room']" in js
          and "worker: ['work', 'cal', 'memo', 'room']" in js)
    check("1h README v1.7.0 안내 · exe 파일명",
          "v1.7.0" in readme and "StudyMate-Widget-1.7.0-portable.exe" in readme
          and "StudyMate-Setup-1.7.0.exe" in readme, )
    dist = ROOT / "dist" / "공부메이트_위젯.html"
    if dist.exists():
        d = dist.read_text(encoding="utf-8")
        check("1i 단일 파일(dist)에 방·소품 WebP 가 data URL 로 들어가고 남은 assets 경로 0건 · 4.5MB 미만",
              "data:image/webp;base64," in d and "assets/rooms/" not in d and "assets/items/" not in d
              and dist.stat().st_size < 4.5 * 1024 * 1024, f"{dist.stat().st_size / 1024:.0f}KB")


def scroll_room(pg, sel, pad=6):
    pg.evaluate("""([sel, pad]) => {
      const p = document.querySelector('#panel-room');
      const el = document.querySelector(sel);
      const d = el.getBoundingClientRect().top - p.getBoundingClientRect().top + p.scrollTop - pad;
      p.scrollTop = Math.max(0, d);
    }""", [sel, pad])
    pg.wait_for_timeout(200)


ROOM_LAYOUT_JS = """() => {
  const q = s => document.querySelector(s), qa = s => [...document.querySelectorAll(s)];
  const R = e => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height }; };
  const out = [];
  const vw = window.innerWidth;
  if (document.documentElement.scrollWidth > vw + 0.5) out.push('doc 가로 넘침 ' + document.documentElement.scrollWidth + '>' + vw);
  if (document.body.scrollWidth > vw + 0.5) out.push('body 가로 넘침');
  const panel = q('#panel-room');
  if (panel.scrollWidth > panel.clientWidth + 0.5) out.push('panel 가로 넘침 ' + panel.scrollWidth + '>' + panel.clientWidth);
  const pr = R(panel);
  const inPanel = (el, name) => { const r = R(el); if (r.l < pr.l - 0.6 || r.r > pr.r + 0.6) out.push(name + ' 패널 밖'); };
  ['#roomStage', '.room-piggy', '#roomPicker', '#roomChars', '#shopList'].forEach(s => { const el = q(s); if (el) inPanel(el, s); });
  const st = q('#roomStage'), sr = R(st);
  if (sr.w < 200) out.push('무대 너무 좁음 ' + sr.w);
  if (Math.abs((sr.w / sr.h) - (700 / 690)) > 0.04) out.push('무대 비율 어긋남 ' + (sr.w / sr.h).toFixed(3));
  const ch = q('#roomChar img');
  if (ch) {
    const cr = R(ch);
    if (cr.l < sr.l - 1 || cr.r > sr.r + 1 || cr.t < sr.t - 1 || cr.b > sr.b + 1) out.push('캐릭터가 무대 밖');
    if (cr.w < sr.w * 0.2) out.push('캐릭터 너무 작음 ' + cr.w);
  } else out.push('캐릭터 그림 없음');
  const cards = qa('.rp-card');
  if (cards.length !== 3) out.push('저금통 카드 ' + cards.length);
  cards.forEach((c, i) => {
    const r = R(c);
    if (i) { const p = R(cards[i - 1]); if (r.l < p.r - 0.5) out.push('저금통 카드 겹침 ' + i); }
    const b = c.querySelector('b');
    if (b && b.scrollWidth > b.clientWidth + 1) out.push('저금통 금액 잘림 ' + i + ' ' + b.textContent);
  });
  const seq = [q('.room-head'), st, q('.room-piggy'),
    (q('#roomSetup') && !q('#roomSetup').hidden) ? q('#roomSetup') : null,
    q('#roomPicker'), q('#roomChars'), q('.room-follow'), q('#shopList')].filter(Boolean);
  for (let i = 1; i < seq.length; i++) {
    const a = R(seq[i - 1]), b = R(seq[i]);
    if (a.b > b.t + 1) out.push('블록 겹침 ' + i + ' ' + (a.b - b.t).toFixed(1));
  }
  const rp = qa('#roomPicker .rp-item');
  if (rp.length !== 6) out.push('방 고르기 ' + rp.length);
  rp.forEach((b, i) => {
    inPanel(b, '방 버튼');
    const r = R(b);
    if (i % 3) { const p = R(rp[i - 1]); if (r.l < p.r - 0.5) out.push('방 버튼 겹침 ' + i); }
    const th = b.querySelector('.rp-thumb');
    if (th && th.scrollWidth > th.clientWidth + 1) out.push('방 썸네일 넘침 ' + i);
  });
  const items = qa('#shopList .shop-item');
  if (items.length < 12) out.push('상점 줄 ' + items.length);
  items.forEach((it, i) => {
    const r = R(it);
    if (r.l < pr.l - 0.6 || r.r > pr.r + 0.6) out.push('상점 줄 패널 밖 ' + i);
    if (it.scrollWidth > it.clientWidth + 1) out.push('상점 줄 가로 넘침 ' + i);
    const btn = it.querySelector('.si-btn'), tx = it.querySelector('.si-texts');
    if (btn && tx) {
      const br = R(btn), tr = R(tx);
      if (br.l < tr.r - 0.5) out.push('상점 버튼↔이름 겹침 ' + i);
      if (br.r > r.r + 0.5) out.push('상점 버튼 잘림 ' + i);
      if (btn.scrollWidth > btn.clientWidth + 1) out.push('상점 버튼 글자 잘림 ' + i);
    }
  });
  const tabs = qa('#tabs [data-tab]').filter(b => !b.hidden && b.style.display !== 'none');
  tabs.forEach(b => { if (b.scrollWidth > b.clientWidth + 1) out.push('탭 글자 잘림 ' + b.textContent); });
  const tb = q('#tabs .tabbtns');
  if (tb && tb.scrollWidth > tb.clientWidth + 1) out.push('탭 줄 넘침');
  const chip = q('#piggyChip'), mc = q('#moneyCard');
  if (chip && mc) {
    const cr = R(chip), mr = R(mc);
    if (cr.l < mr.l - 0.6 || cr.r > mr.r + 0.6 || cr.b > mr.b + 0.6) out.push('저금통 칩이 오늘 번 돈 카드 밖');
    if (chip.scrollWidth > chip.clientWidth + 1) out.push('저금통 칩 글자 넘침');
  }
  return out;
}"""


def main(browser):
    static_checks()

    asset_status = {}
    events = []

    def on_response(res):
        u = res.url
        if "/assets/" in u:
            events.append((u.split("/assets/")[-1], res.status))

    handler = lambda *a, **k: SimpleHTTPRequestHandler(*a, directory=str(APP), **k)
    srv = ThreadingHTTPServer(("127.0.0.1", PORT), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{PORT}/index.html"

    def open_state(st, fixed=FIXED, width=400, height=900, touch=False, seed=True):
        ctx = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=2,
                                  locale="ko-KR", timezone_id="Asia/Seoul", has_touch=touch, is_mobile=touch,
                                  service_workers="block")
        if seed:
            ctx.add_init_script(
                "try{if(!localStorage.getItem('__seeded')){"
                "localStorage.setItem('studymate.v1', %s);"
                "localStorage.setItem('__seeded','1');}}catch(e){}" % json.dumps(json.dumps(st)))
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
        pg.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
        pg.on("dialog", lambda d: d.accept())
        pg.on("response", on_response)
        pg.clock.install(time=fixed)
        pg.goto(url, wait_until="load")
        pg.wait_for_timeout(1400)
        if pg.evaluate("document.querySelectorAll('.sheet.open').length"):
            pg.keyboard.press("Escape")
            pg.wait_for_timeout(300)
        return ctx, pg

    def open_mode(pg, mode):
        pg.click("#modeChip")
        pg.wait_for_timeout(350)
        pg.click(f"#modeList [data-mode='{mode}']")
        pg.wait_for_timeout(550)

    def room_snap(pg):
        return pg.evaluate("""() => {
          const q = s => document.querySelector(s), qa = s => [...document.querySelectorAll(s)];
          const chImg = q('#roomChar img');
          return {
            tabOn: qa('#tabs [data-tab]').filter(b => b.classList.contains('on')).map(b => b.dataset.tab),
            panelOn: qa('.panel.on').map(p => p.id),
            room: q('#roomStage').dataset.room,
            bg: q('#roomBg').getAttribute('src') || '', bgOk: q('#roomBg').complete && q('#roomBg').naturalWidth > 300,
            name: q('#roomNameLabel').textContent.trim(), meta: q('#roomMetaLabel').textContent.trim(),
            charAlt: chImg ? chImg.getAttribute('alt') : '', charOk: chImg ? (chImg.complete && chImg.naturalWidth > 60) : false,
            items: qa('#roomItems .room-item').map(i => i.dataset.item),
            itemsOk: qa('#roomItems .room-item').every(i => i.complete && i.naturalWidth > 40),
            piggyBal: q('#roomPiggyBal').textContent.trim(), piggyEarned: q('#roomPiggyEarned').textContent.trim(),
            monthTotal: q('#roomMonthTotal').textContent.trim(),
            setupHidden: q('#roomSetup').hidden, follow: q('#roomFollowChk').checked,
            picks: qa('#roomPicker .rp-item.on').map(b => b.dataset.roomPick),
            chars: qa('#roomChars .rc-item').map(b => b.dataset.roomChar),
            charOn: qa('#roomChars .rc-item.on').map(b => b.dataset.roomChar),
            shopCount: q('#shopCount').textContent.trim(),
            shopItems: qa('#shopList .shop-item').length,
            studying: q('#roomStage').classList.contains('studying'),
            onChipHidden: q('#roomOnChip').hidden,
            focusOpacity: getComputedStyle(q('.room-focus')).opacity,
            tabsVisible: qa('#tabs [data-tab]').filter(b => !b.hidden && b.style.display !== 'none').map(b => b.textContent.trim()),
          };
        }""")

    def home_piggy(pg):
        return pg.evaluate("""() => ({
          total: document.querySelector('#totalLine').textContent.trim(),
          piggy: document.querySelector('#piggyLine').textContent.trim(),
          chipText: document.querySelector('#piggyChip').textContent.replace(/\\s+/g, ' ').trim(),
          version: document.documentElement.dataset.appVersion,
        })""")

    def store(pg):
        return pg.evaluate("JSON.parse(localStorage.getItem('studymate.v1') || '{}')")

    # ── 2) 홈: 월 누적과 저금통 구분 표시 ──
    ctx, pg = open_state(base_state())
    h0 = home_piggy(pg)
    check("2a 버전 1.7.0 · #totalLine `12월 누적 ₩36,120` · 저금통 칩 `🐷 저금통 ₩36,120` 구분 표시",
          h0["version"] == "1.7.0" and h0["total"] == "12월 누적 ₩36,120" and h0["piggy"] == "₩36,120"
          and "저금통" in h0["chipText"] and "36,120" in h0["chipText"], h0)
    pg.screenshot(path=str(OUT / "v170-1-home-piggy.png"))
    pg.click("#piggyChip")
    pg.wait_for_timeout(450)
    s1 = room_snap(pg)
    check("2b 저금통 칩 클릭 → `내 방` 탭 열림 · 일반 모드 방(아늑한 내 방 · room-general.webp · 멍뭉이)",
          s1["panelOn"] == ["panel-room"] and s1["room"] == "general" and "room-general.webp" in s1["bg"]
          and s1["bgOk"] and s1["charAlt"] == "멍뭉이" and s1["charOk"] and s1["name"] == "아늑한 내 방", s1)
    check("2c 일반 모드 탭 5개 — 캘린더·메모·과목·목표·내 방",
          s1["tabsVisible"] == ["캘린더", "메모", "과목", "목표", "내 방"], s1["tabsVisible"])
    check("2d 저금통 카드 3종 — 사용 가능 ₩36,120 · 총 누적 ₩36,120 · 이번 달 누적 ₩36,120",
          s1["piggyBal"] == "₩36,120" and s1["piggyEarned"] == "₩36,120" and s1["monthTotal"] == "₩36,120", s1)
    check("2e 소품 상점 14종 · 보유 0/14 · 아직 온보딩 전이라 `내 방 시작하기` 배너 보임",
          s1["shopItems"] == 14 and s1["shopCount"] == "보유 0/14" and s1["setupHidden"] is False
          and s1["picks"] == ["general"], (s1["shopItems"], s1["shopCount"], s1["setupHidden"], s1["picks"]))
    pg.screenshot(path=str(OUT / "v170-2-room-general.png"))
    scroll_room(pg, "#roomPiggyBal")
    pg.wait_for_timeout(200)
    pg.screenshot(path=str(OUT / "v170-3-room-top-info.png"))
    scroll_room(pg, "#roomPicker")
    pg.wait_for_timeout(200)
    pg.screenshot(path=str(OUT / "v170-4-room-onboard-picker.png"))

    # ── 3) 온보딩 — 방 고르기 → 친구 고르기 → 완성 → 새로고침 유지 ──
    pg.click("#roomSetupBtn")
    pg.wait_for_timeout(450)
    os1 = pg.evaluate("""() => ({
      open: document.querySelector('#sheet-room').classList.contains('open'),
      lead: document.querySelector('#rsLead').textContent.trim(),
      rooms: [...document.querySelectorAll('#rsRooms .rp-item')].map(b => b.dataset.rsRoom),
      roomOn: [...document.querySelectorAll('#rsRooms .rp-item.on')].map(b => b.dataset.rsRoom),
      chars: [...document.querySelectorAll('#rsChars .rc-item')].map(b => b.dataset.rsChar),
      charOn: [...document.querySelectorAll('#rsChars .rc-item.on')].map(b => b.dataset.rsChar),
    })""")
    check("3a `내 방 시작하기` → 온보딩 시트 ① 방 6종(일반 선택) ② 일반 모드 친구 4종(멍뭉이 선택)",
          os1["open"] and os1["rooms"] == ["general", "college", "high", "job", "exam", "worker"]
          and os1["roomOn"] == ["general"] and os1["chars"] == ["doodleDog", "doodleMeerkat", "doodleHoodie", "doodleCat"]
          and os1["charOn"] == ["doodleDog"] and "내 방을 골라" in os1["lead"], os1)
    pg.screenshot(path=str(OUT / "v170-5-onboarding-sheet.png"))
    pg.click("#rsRooms [data-rs-room='exam']")
    pg.wait_for_timeout(250)
    pg.click("#rsChars [data-rs-char='doodleMeerkat']")
    pg.wait_for_timeout(250)
    pg.click("#rsDone")
    pg.wait_for_timeout(600)
    s2 = room_snap(pg)
    st2 = store(pg)
    check("3b 시트에서 스탠드 독서실 + 미어캣 고르고 완성 → 방·캐릭터 적용 · 배너 숨김 · setupDone 저장",
          s2["room"] == "exam" and "room-exam.webp" in s2["bg"] and s2["charAlt"] == "미어캣"
          and s2["setupHidden"] is True and st2.get("room", {}).get("setupDone") is True
          and st2.get("room", {}).get("roomByMode", {}).get("general") == "exam"
          and st2.get("settings", {}).get("character") == "doodleMeerkat"
          and st2.get("settings", {}).get("modeChars", {}).get("general") == "doodleMeerkat",
          (s2["room"], s2["charAlt"], st2.get("room")))
    pg.screenshot(path=str(OUT / "v170-6-onboard-done.png"))
    pg.reload(wait_until="load")
    pg.wait_for_timeout(1300)
    if pg.evaluate("document.querySelectorAll('.sheet.open').length"):
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(250)
    pg.click("#tabs [data-tab='room']")
    pg.wait_for_timeout(400)
    s3 = room_snap(pg)
    check("3c 새로고침(F5) 뒤에도 방(스탠드 독서실)·친구(미어캣)·온보딩 완료 유지",
          s3["room"] == "exam" and "room-exam.webp" in s3["bg"] and s3["charAlt"] == "미어캣"
          and s3["setupHidden"] is True, (s3["room"], s3["charAlt"]))

    # ── 4) 6개 모드 전환 — 방·캐릭터가 모드 따라 바뀐다 ──
    modes = [("college", "캠퍼스"), ("high", "교실"), ("job", "지원서"), ("exam", "열공"), ("worker", "사무실")]
    for mode, char in modes:
        open_mode(pg, mode)
        pg.click("#tabs [data-tab='room']")
        pg.wait_for_timeout(420)
        pg.evaluate("const x = document.querySelector('#panel-room'); if (x) x.scrollTop = 0;")
        pg.wait_for_timeout(200)
        sm = room_snap(pg)
        check(f"4-{mode} 모드 전환 → {mode} 방 · 기본 캐릭터 `{char}` · 탭에 내 방 포함",
              sm["room"] == mode and f"room-{mode}.webp" in sm["bg"] and sm["bgOk"]
              and sm["charAlt"] == char and sm["charOk"] and "내 방" in sm["tabsVisible"]
              and f"room-{mode}.webp" in sm["bg"], (sm["room"], sm["charAlt"], sm["tabsVisible"]))
        pg.screenshot(path=str(OUT / f"v170-7-mode-{mode}.png"))
        if mode == "worker":
            scroll_room(pg, "#roomPicker")
            pg.wait_for_timeout(200)
            pg.screenshot(path=str(OUT / "v170-7-mode-worker-tabs.png"))
    # 모드별 대학생 화면(캠퍼스 자취방)은 대표 스크린샷으로 한 장 더
    open_mode(pg, "college")
    pg.click("#tabs [data-tab='room']")
    pg.wait_for_timeout(450)
    pg.evaluate("const x = document.querySelector('#panel-room'); if (x) x.scrollTop = 0;")
    pg.wait_for_timeout(250)
    pg.screenshot(path=str(OUT / "v170-room-college.png"))

    # 에셋 200 OK 확인
    bad = [(n, s) for n, s in events if s != 200]
    seen = {n for n, s in events}
    need_assets = [f"rooms/room-{m}.webp" for m in ["general", "college", "high", "job", "exam", "worker"]]
    check("4z 모든 방 배경·캐릭터·소품 에셋 200 OK (실패 0건)",
          len(bad) == 0 and all(a in seen for a in need_assets), (bad[:5], len(seen)))

    # ── 5) [모드 따라 방·캐릭터 자동 전환] 끄기/켜기 ──
    open_mode(pg, "worker")
    pg.click("#tabs [data-tab='room']")
    pg.wait_for_timeout(400)
    pg.click("#roomPicker [data-room-pick='job']")
    pg.wait_for_timeout(350)
    pg.click("#roomChars [data-room-char='judyLaptop']")
    pg.wait_for_timeout(350)
    s5 = room_snap(pg)
    check("5a 직장인 모드에서 방=집중 서재(job) · 친구=주디(노트북) 고르기",
          s5["room"] == "job" and s5["charAlt"] == "주디(노트북)" and s5["picks"] == ["job"]
          and s5["charOn"] == ["judyLaptop"], (s5["room"], s5["charAlt"], s5["picks"]))
    pg.screenshot(path=str(OUT / "v170-8-worker-custom.png"))
    pg.click("#roomFollowChk")
    pg.wait_for_timeout(400)
    st5 = store(pg)
    check("5b 자동 전환 끔 → followMode=false · customRoom=job 으로 고정",
          st5["room"]["followMode"] is False and st5["room"]["customRoom"] == "job", st5["room"])
    open_mode(pg, "exam")
    pg.click("#tabs [data-tab='room']")
    pg.wait_for_timeout(400)
    s6 = room_snap(pg)
    check("5c 자동 전환이 꺼진 채 모드(공시생)를 바꿔도 고른 방(집중 서재)·친구(주디 노트북) 유지",
          s6["room"] == "job" and "room-job.webp" in s6["bg"] and s6["charAlt"] == "주디(노트북)"
          and s6["follow"] is False, (s6["room"], s6["charAlt"], s6["follow"]))
    pg.click("#roomFollowChk")
    pg.wait_for_timeout(450)
    s7 = room_snap(pg)
    check("5d 자동 전환 다시 켬 → 공시생 모드의 방(exam)·기본 친구(열공)로 따라감",
          s7["room"] == "exam" and "room-exam.webp" in s7["bg"] and s7["charAlt"] == "열공"
          and s7["follow"] is True, (s7["room"], s7["charAlt"], s7["follow"]))

    # 꾸미기 시트에서도 방 배경 변경
    pg.click("#menu [data-nav='deco']")
    pg.wait_for_timeout(500)
    d1 = pg.evaluate("""() => ({
      open: document.querySelector('#sheet-deco').classList.contains('open'),
      rooms: [...document.querySelectorAll('#decoRoomList .rp-item')].map(b => b.dataset.decoRoom),
      on: [...document.querySelectorAll('#decoRoomList .rp-item.on')].map(b => b.dataset.decoRoom),
    })""")
    check("5e 꾸미기 시트에 내 방 배경 6종 (지금 방 exam 선택됨)",
          d1["open"] and d1["rooms"] == ["general", "college", "high", "job", "exam", "worker"]
          and d1["on"] == ["exam"], d1)
    pg.click("#decoRoomList [data-deco-room='high']")
    pg.wait_for_timeout(450)
    pg.keyboard.press("Escape")
    pg.wait_for_timeout(400)
    s8 = room_snap(pg)
    check("5f 꾸미기에서 고등학생 방(high) 선택 → 공시생 모드의 내 방 배경이 high 로 바뀜",
          s8["room"] == "high" and "room-high.webp" in s8["bg"] and s8["picks"] == ["high"], (s8["room"], s8["picks"]))
    ctx.close()

    # ── 6) 소품 구매 · 배치 · 토글 · 잔액 부족 ──
    ctx, pg = open_state(state_ready())
    pg.click("#tabs [data-tab='room']")
    pg.wait_for_timeout(450)
    s0 = room_snap(pg)
    check("6a 시작 상태 — 보유 0/14 · 방에 소품 없음 · 저금통 ₩36,120",
          s0["shopCount"] == "보유 0/14" and s0["items"] == [] and s0["piggyBal"] == "₩36,120", s0["shopCount"])
    pg.screenshot(path=str(OUT / "v170-9-shop-before.png"))
    scroll_room(pg, "[data-shop-item='mug']")
    pg.wait_for_timeout(200)
    pg.screenshot(path=str(OUT / "v170-10-shop-mug-before.png"))
    m1 = pg.evaluate("""() => ({
      btn: document.querySelector("[data-room-buy='mug']").textContent.trim(),
      tierHas: !!document.querySelector("[data-shop-item='mug']"),
    })""")
    check("6b 머그컵 구매 버튼 `₩10,000 구매`",
          m1["btn"] == "₩10,000 구매" and m1["tierHas"], m1)
    pg.click("[data-room-buy='mug']")
    pg.wait_for_timeout(500)
    s9 = room_snap(pg)
    st9 = store(pg)
    toast9 = pg.evaluate("document.querySelector('#toast').textContent.trim()")
    mug_btn = pg.evaluate("""() => { const b = document.querySelector("[data-shop-item='mug'] .si-btn"); return { t: b.textContent.trim(), p: b.getAttribute('aria-pressed'), cls: b.className }; }""")
    check("6c 머그컵 구매 → 토스트 `따뜻한 머그컵을 샀어요!` · 저금통 ₩36,120 → ₩26,120 · 방에 머그컵 배치",
          "샀어요" in toast9 and "머그컵" in toast9 and s9["piggyBal"] == "₩26,120"
          and home_piggy(pg)["piggy"] == "₩26,120" and s9["items"] == ["mug"] and s9["itemsOk"]
          and s9["shopCount"] == "보유 1/14" and st9["room"]["purchased"].get("mug") is not None
          and st9["room"]["placed"].get("mug") is True, (toast9, s9["piggyBal"], s9["items"], s9["shopCount"]))
    check("6d 구매한 머그컵은 `치우기` 토글로 바뀜 (aria-pressed=true)",
          mug_btn["t"] == "치우기" and mug_btn["p"] == "true" and "toggle" in mug_btn["cls"], mug_btn)
    pg.screenshot(path=str(OUT / "v170-11-shop-after.png"))
    scroll_room(pg, "#roomStage")
    pg.wait_for_timeout(250)
    pg.screenshot(path=str(OUT / "v170-12-room-mug-placed.png"))

    pg.click("[data-room-toggle='mug']")
    pg.wait_for_timeout(450)
    s10 = room_snap(pg)
    t10 = pg.evaluate("document.querySelector('#toast').textContent.trim()")
    b10 = pg.evaluate("document.querySelector(\"[data-shop-item='mug'] .si-btn\").textContent.trim()")
    check("6e `치우기` → 방에서 머그컵 사라짐 · 버튼 `놓기` · 토스트 `치웠어요` · 잔액 그대로 ₩26,120",
          s10["items"] == [] and b10 == "놓기" and "치웠어요" in t10 and s10["piggyBal"] == "₩26,120"
          and store(pg)["room"]["placed"].get("mug") is False, (s10["items"], b10, t10))
    pg.click("[data-room-toggle='mug']")
    pg.wait_for_timeout(450)
    s11 = room_snap(pg)
    check("6f `놓기` → 방에 머그컵 다시 배치 · 버튼 `치우기`",
          s11["items"] == ["mug"] and pg.evaluate("document.querySelector(\"[data-shop-item='mug'] .si-btn\").textContent.trim()") == "치우기"
          and store(pg)["room"]["placed"].get("mug") is True, s11["items"])

    # 잔액 부족 — 고양이 방석 ₩90,000 (잔액 ₩26,120 → ₩63,880 부족)
    pg.click("[data-room-buy='catbed']")
    pg.wait_for_timeout(450)
    t12 = pg.evaluate("document.querySelector('#toast').textContent.trim()")
    s12 = room_snap(pg)
    st12 = store(pg)
    check("6g 잔액 부족 — 고양이 방석(₩90,000) 구매 차단 · `₩63,880 더 모으면 살 수 있어요` · 보유 그대로 1/14",
          t12 == "₩63,880 더 모으면 살 수 있어요" and "catbed" not in st12["room"]["purchased"]
          and s12["shopCount"] == "보유 1/14" and s12["piggyBal"] == "₩26,120"
          and s12["items"] == ["mug"], (t12, s12["shopCount"], s12["piggyBal"]))
    pg.screenshot(path=str(OUT / "v170-13-shop-short.png"))

    # 하나 더 사서 계산 확인 — 다육이 ₩8,000 → ₩18,120, 쿠션 ₩15,000 → ₩3,120
    pg.click("[data-room-buy='succulent']")
    pg.wait_for_timeout(400)
    pg.click("[data-room-buy='cushion']")
    pg.wait_for_timeout(400)
    s13 = room_snap(pg)
    check("6h 연속 구매 — 다육이(₩8,000)·쿠션(₩15,000) → 잔액 ₩3,120 · 보유 3/14 · 방에 세 소품",
          s13["piggyBal"] == "₩3,120" and s13["shopCount"] == "보유 3/14"
          and sorted(s13["items"]) == ["cushion", "mug", "succulent"], (s13["piggyBal"], s13["shopCount"], s13["items"]))
    pg.click("[data-room-buy='moodlamp']")   # ₩25,000 > ₩3,120 → ₩21,880 부족
    pg.wait_for_timeout(400)
    t13 = pg.evaluate("document.querySelector('#toast').textContent.trim()")
    check("6i 무드 스탠드(₩25,000) — `₩21,880 더 모으면 살 수 있어요` 로 차단",
          t13 == "₩21,880 더 모으면 살 수 있어요" and "moodlamp" not in store(pg)["room"]["purchased"], t13)

    # 새로고침 유지
    pg.reload(wait_until="load")
    pg.wait_for_timeout(1300)
    if pg.evaluate("document.querySelectorAll('.sheet.open').length"):
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(250)
    pg.click("#tabs [data-tab='room']")
    pg.wait_for_timeout(400)
    s14 = room_snap(pg)
    check("6j 새로고침 뒤에도 산 소품 3종·배치·잔액 ₩3,120 유지",
          sorted(s14["items"]) == ["cushion", "mug", "succulent"] and s14["piggyBal"] == "₩3,120"
          and s14["shopCount"] == "보유 3/14", (s14["items"], s14["piggyBal"]))

    # ── 7) 공부 중 집중 표시 ──
    pg.click("#playBtn")
    pg.wait_for_timeout(900)
    s15 = room_snap(pg)
    check("7a 공부 시작(running) → 방 무대에 집중 표시 — studying 클래스 · `● 공부 중` 칩 · 은은한 반짝임",
          s15["studying"] is True and s15["onChipHidden"] is False and float(s15["focusOpacity"]) > 0.8
          and pg.evaluate("getComputedStyle(document.querySelector('.room-char')).animationName") == "roomBreath",
          (s15["studying"], s15["onChipHidden"], s15["focusOpacity"]))
    pg.screenshot(path=str(OUT / "v170-14-room-studying.png"))
    pg.click("#playBtn")
    pg.wait_for_timeout(600)
    s16 = room_snap(pg)
    check("7b 일시정지 → 집중 표시 꺼짐 (조용)",
          s16["studying"] is False and s16["onChipHidden"] is True, (s16["studying"], s16["onChipHidden"]))
    ctx.close()

    # ── 8) 저금통 1월 전환 — 이번 달 누적만 0원, 저금통 유지 ──
    ctx, pg = open_state(base_state())
    pg.click("#tabs [data-tab='room']")
    pg.wait_for_timeout(400)
    check("8a 12월 28일 — 12월 누적 ₩36,120 · 저금통 ₩36,120 · 내 방 이번 달 누적 ₩36,120",
          home_piggy(pg)["total"] == "12월 누적 ₩36,120" and home_piggy(pg)["piggy"] == "₩36,120"
          and room_snap(pg)["monthTotal"] == "₩36,120")
    pg.clock.fast_forward(293100000)      # 2026-12-28 21:40 → 2027-01-01 07:05
    pg.wait_for_timeout(1200)
    hp = home_piggy(pg)
    s17 = room_snap(pg)
    check("8b 1월 전환 → #totalLine `1월 누적 ₩0` (리셋) · 저금통 칩 ₩36,120 그대로 · 총 누적 ₩36,120 · 이번 달 누적 ₩0",
          hp["total"] == "1월 누적 ₩0" and hp["piggy"] == "₩36,120"
          and s17["piggyBal"] == "₩36,120" and s17["piggyEarned"] == "₩36,120" and s17["monthTotal"] == "₩0",
          (hp, s17["piggyBal"], s17["monthTotal"]))
    pg.screenshot(path=str(OUT / "v170-15-jan-reset.png"))
    pg.click("[data-room-buy='mug']")
    pg.wait_for_timeout(500)
    s18 = room_snap(pg)
    check("8c 공부한 달이 지나도 저금통으로 구매 가능 — 1월에 머그컵(₩10,000) 구매 → 잔액 ₩26,120",
          "mug" in store(pg)["room"]["purchased"] and s18["piggyBal"] == "₩26,120" and s18["items"] == ["mug"]
          and home_piggy(pg)["total"] == "1월 누적 ₩0", (s18["piggyBal"], s18["items"]))
    ctx.close()

    # 여러 학기 누적 — 11월(다른 학기)까지 저금통에 합산
    ctx, pg = open_state(state_multiterm())
    pg.clock.fast_forward(293100000)      # 2027-01-01 07:05
    pg.wait_for_timeout(1200)
    hp2 = home_piggy(pg)
    check("8d 학기 두 개(11월 ₩10,320 + 12월 ₩36,120) → 1월: `1월 누적 ₩0` · 저금통 `₩46,440` (모든 학기 합산 유지)",
          hp2["total"] == "1월 누적 ₩0" and hp2["piggy"] == "₩46,440", hp2)
    pg.screenshot(path=str(OUT / "v170-16-jan-multiterm.png"))
    ctx.close()

    # ── 9) v1.6.4 회귀 — 캘린더 월|년 + 설정 올해/작년 PDF ──
    ctx, pg = open_state(state_ready())
    pg.click("#calViewSeg [data-cal-view='year']")
    pg.wait_for_timeout(500)
    yr = pg.evaluate("""() => {
      const q = s => document.querySelector(s), qa = s => [...document.querySelectorAll(s)];
      return { hiddenMonth: q('#calMonthView').hidden, hiddenYear: q('#calYearView').hidden,
        cols: qa('.yr-col').length, zeros: qa('.yr-col.zero').map(c => c.dataset.yrMonth),
        sums: [q('#yrSumTime').textContent.trim(), q('#yrSumMoney').textContent.trim(), q('#yrSumDays').textContent.trim()],
        title: q('#yrTitle').textContent.trim(), sel: qa('.yr-col.yr-on').map(c => c.dataset.yrMonth),
        head: q('#yrMonthHead').textContent.trim(),
        days: qa('#yrDayList .yr-day').map(b => b.innerText.replace(/\\s+/g, ' ').trim()) };
    }""")
    check("9a 캘린더 `년` 보기 — 1~12월 막대 12개 · 요약 3시간 30분·₩36,120·3일 · 12월 날짜별 내역 3줄",
          yr["hiddenMonth"] is True and yr["hiddenYear"] is False and yr["cols"] == 12
          and yr["title"] == "2026년" and yr["sel"] == ["12"]
          and yr["sums"] == ["3시간 30분", "₩36,120", "3일"]
          and yr["head"] == "12월 · 3시간 30분 · ₩36,120 · 3일"
          and yr["days"] == ["12-01 (화) 1시간 0분 ₩10,320", "12-05 (토) 30분 ₩5,160", "12-28 (월) 2시간 0분 ₩20,640"],
          (yr["cols"], yr["sums"], yr["days"]))
    pg.screenshot(path=str(OUT / "v170-17-year-view.png"))
    # 날짜 클릭 → 월간 달력 복귀
    pg.click("#yrDayList .yr-day")     # 12-01
    pg.wait_for_timeout(500)
    back = pg.evaluate("""() => ({ hiddenYear: document.querySelector('#calYearView').hidden,
        sel: document.querySelector('#calGrid .cell.sel') ? document.querySelector('#calGrid .cell.sel').dataset.date : '' })""")
    check("9b 연간 내역의 날짜 클릭 → 월간 달력으로 이동해 그 날 선택",
          back["hiddenYear"] is True and back["sel"] == "2026-12-01", back)

    # 설정 올해/작년 PDF
    pg.evaluate("""() => { window.__blob = null;
      if (!window.__wrapOrig) { const orig = URL.createObjectURL;
        URL.createObjectURL = (b) => { window.__blob = b; return orig(b); };
        window.open = () => ({}); window.__wrapOrig = true; } }""")
    pg.click("#menu [data-nav='settings']")
    pg.wait_for_timeout(450)
    pg.click("#sheet-settings [data-fold='record']")
    pg.wait_for_timeout(350)
    btns = pg.evaluate("[...document.querySelectorAll('#sheet-settings [data-report]')].map(b => b.dataset.report + ':' + b.textContent.trim())")
    pg.click("#sheet-settings [data-report='year']")
    pg.wait_for_timeout(700)
    html_setting = pg.evaluate("window.__blob ? window.__blob.text() : ''")
    pg.evaluate("window.__blob = null")
    pg.click("#sheet-settings [data-report='lastyear']")
    pg.wait_for_timeout(700)
    html_last = pg.evaluate("window.__blob ? window.__blob.text() : ''")
    check("9c 설정 `올해`/`작년` 버튼 그대로 — 연간 리포트 PDF 생성 (올해 2026 … ₩36,120 · 작년 2025 빈 해)",
          "year:올해" in btns and "lastyear:작년" in btns and len(html_setting) > 1500
          and "2026" in html_setting and "36,120" in html_setting
          and "2025" in html_last and len(html_last) > 1000, (btns, len(html_setting), len(html_last)))
    pg.keyboard.press("Escape")
    pg.wait_for_timeout(300)
    # 월 누적 그대로
    check("9d #totalLine `12월 누적 ₩36,120` · 저금통 칩도 그대로",
          home_piggy(pg)["total"] == "12월 누적 ₩36,120" and home_piggy(pg)["piggy"] == "₩36,120")
    ctx.close()

    # ── 10) 반응형 · 다크 테마 ──
    for (w, h, touch, theme, tag) in [
        (360, 800, True, "light", "360"),
        (390, 844, True, "light", "390"),
        (400, 900, False, "light", "400"),
        (1280, 900, False, "light", "1280"),
        (390, 844, True, "dark", "dark-390"),
        (400, 900, False, "dark", "dark-400"),
    ]:
        st = state_ready(theme=theme,
                         purchased={"mug": 10, "succulent": 11, "cushion": 12, "bookshelf": 13},
                         placed={"mug": True, "succulent": True, "cushion": True, "bookshelf": True})
        c, p = open_state(st, width=w, height=h, touch=touch)
        p.click("#tabs [data-tab='room']")
        p.wait_for_timeout(500)
        issues = p.evaluate(ROOM_LAYOUT_JS)
        check(f"10-{tag} 내 방 레이아웃 ({w}px{'+터치' if touch else ''}{'·다크' if theme == 'dark' else ''}) — 겹침·잘림·가로 넘침 0건",
              issues == [], issues[:6])
        p.screenshot(path=str(OUT / f"v170-18-responsive-{tag}.png"))
        if tag in ("390", "dark-390"):
            p.evaluate("const x=document.querySelector('#panel-room'); x.scrollTop = x.scrollHeight;")
            p.wait_for_timeout(250)
            p.screenshot(path=str(OUT / f"v170-18-responsive-{tag}-shop.png"))
        if tag == "dark-390":
            cs = p.evaluate("""() => { const cs = getComputedStyle;
              return { theme: document.documentElement.dataset.theme,
                       stage: cs(document.querySelector('#roomStage')).backgroundColor,
                       card: cs(document.querySelector('.rp-card:not(.hi)')).backgroundColor,
                       shop: cs(document.querySelector('.shop-item:not(.owned)')).backgroundColor,
                       buy: cs(document.querySelector('.si-btn.buy')).backgroundColor }; }""")
            check("10z 다크 테마 — 방 무대·카드·상점 줄·버튼이 다크 값으로 바뀐다",
                  cs["theme"] == "dark" and cs["stage"] == "rgb(38, 34, 29)"
                  and cs["card"] == "rgb(51, 46, 40)" and cs["shop"] == "rgb(43, 39, 34)"
                  and cs["buy"] == "rgb(51, 46, 40)", cs)
        c.close()

    srv.shutdown()

    check("11 콘솔 에러 0건", len(errors) == 0, errors[:5])
    print("\n" + ("ALL PASS" if ok and not errors else "SOME FAILED"))
    return 0 if ok and not errors else 1


if __name__ == "__main__":
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        try:
            rc = main(b)
        finally:
            b.close()
    sys.exit(rc)
