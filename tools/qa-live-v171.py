#!/usr/bin/env python3
"""공부메이트 v1.7.1 라이브 검수 — 배포된 GitHub Pages 에서
   · data-app-version=1.7.1 · 서비스워커 캐시 studymate-v54 · STUDYMATE_VERSION 1.7.1
   · 홈: #totalLine `12월 누적 ₩36,120` · 🐷 저금통 칩 `₩36,120` → 내 방 탭
   · 내 방(일반): 깔끔한 빈 방 room-general.webp 로드 · 멍뭉이 · 소품 상점 23종(기존 14 + 새 9) · 온보딩 배너
   · 온보딩 시트 → 6개 모드 전환 → 그 모드 빈 방(room-*.webp)·기본 캐릭터
   · 저금통 1월 전환(`1월 누적 ₩0` · 저금통 ₩36,120 유지) → 새 소품(연필꽂이 ₩9,000) 포함 구매
   · 배치 꾸미기: 마우스 끌기 · −/+ 크기 · 좌우 반전 · 앞으로/뒤로 · 새로고침 유지 · 초기화(2단계) · 완료
   · 390×844 모바일 터치 끌기 · 잔액 부족 차단 · 월간 달력 회귀 · 콘솔 오류 0건 · 스크린샷

실행: LD_LIBRARY_PATH=/workspace/.libs python3 tools/qa-live-v171.py [출력폴더]
"""
import json
import pathlib
import sys
import time

from playwright.sync_api import sync_playwright

URL = "https://jimingim993-hash.github.io/studymate-widget/"
ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "qa-v171"
OUT.mkdir(parents=True, exist_ok=True)
FIXED = "2026-12-28T21:40:00"
WAGE = 10320

errors = []
ok = True


def check(name, cond, detail=""):
    global ok
    ok = ok and bool(cond)
    print(("PASS" if cond else "FAIL"), "—", name, detail)


def day_rec(seconds, earned):
    return {"seconds": seconds, "earned": earned, "memo": "", "events": [], "firstStart": "09:00",
            "subjects": {"s1": {"name": "청소년문제론", "seconds": seconds, "earned": earned}}, "sessions": []}


STATE = {
    "version": 2, "updatedAt": int(time.time() * 1000),
    "settings": {"wage": WAGE, "goalHours": 3, "theme": "light", "character": "doodleDog",
                 "badge": "오늘도 화이팅", "accent": "sage", "dayStart": 7, "mode": "general",
                 "modeChosen": True, "accentPreset": True, "fontPreset": "default",
                 "ddays": {"general": {"name": "기말", "date": "2027-01-15"}},
                 "timerType": "stopwatch", "pomoFocusMin": 25, "pomoBreakMin": 5,
                 "pomoSound": False, "pomoAuto": True},
    "terms": {
        "t2": {"id": "t2", "name": "2026-겨울학기", "activeSubject": "all", "created": 2, "renamedAt": 0,
               "total": {"seconds": 12600, "earned": 36120},
               "subjects": [{"id": "s1", "name": "청소년문제론", "created": 1, "todos": []}],
               "freeTodos": [],
               "days": {"2026-12-01": day_rec(3600, 10320), "2026-12-05": day_rec(1800, 5160),
                        "2026-12-28": day_rec(7200, 20640)}},
    },
    "activeTerm": "t2", "memos": [], "goals": [],
    "timer": {"running": False, "lastAt": None, "runningChangedAt": 0, "ownerId": ""},
    "pomo": {"day": "2026-12-28", "phase": "focus", "left": 1500, "sets": 0, "at": 1},
    "alerts": [], "alertsDel": {},
}


def room_snap(pg):
    return pg.evaluate("""() => {
      const q = s => document.querySelector(s), qa = s => [...document.querySelectorAll(s)];
      const chImg = q('#roomChar img');
      return {
        panelOn: qa('.panel.on').map(p => p.id), room: q('#roomStage').dataset.room,
        bg: q('#roomBg').getAttribute('src') || '', bgOk: q('#roomBg').complete && q('#roomBg').naturalWidth > 300,
        charAlt: chImg ? chImg.getAttribute('alt') : '', charOk: chImg ? (chImg.complete && chImg.naturalWidth > 60) : false,
        items: qa('#roomItems .room-item').map(i => i.dataset.item),
        itemsOk: qa('#roomItems .room-item').every(i => i.complete && i.naturalWidth > 40),
        setupHidden: q('#roomSetup').hidden,
        piggyBal: q('#roomPiggyBal').textContent.trim(), piggyEarned: q('#roomPiggyEarned').textContent.trim(),
        monthTotal: q('#roomMonthTotal').textContent.trim(),
        shopCount: q('#shopCount').textContent.trim(), shopItems: qa('#shopList .shop-item').length,
        tabsVisible: qa('#tabs [data-tab]').filter(b => !b.hidden && b.style.display !== 'none').map(b => b.textContent.trim()),
      };
    }""")


def bar_state(pg):
    return pg.evaluate("""() => { const q = s => document.querySelector(s);
      return { barHidden: q('#roomArrangeBar').hidden, btn: q('#roomArrangeBtn').textContent.trim(),
        pressed: q('#roomArrangeBtn').getAttribute('aria-pressed'), arranging: q('#roomStage').classList.contains('arranging'),
        sel: q('#roomArrangeSel').textContent.trim(), resetLabel: q('#roomArrangeBar [data-rab="resetAll"]').textContent.trim() }; }""")


def item_snap(pg, iid):
    return pg.evaluate("""(iid) => {
      const el = document.querySelector(`#roomItems .room-item[data-item='${iid}']`);
      const st = document.querySelector('#roomStage');
      if (!el) return null;
      const b = el.getBoundingClientRect(), s = st.getBoundingClientRect(), cs = getComputedStyle(el);
      return { style: el.getAttribute('style') || '', left: (b.left - s.left) / s.width * 100, top: (b.top - s.top) / s.height * 100,
        w: b.width / s.width * 100, z: cs.zIndex, tf: cs.transform, outline: cs.outlineStyle, sel: el.classList.contains('sel') };
    }""", iid)


def room_layout(pg, rid=None):
    return pg.evaluate("""(rid) => { const L = (JSON.parse(localStorage.getItem('studymate.v1')).room || {}).layout || {};
      return rid ? (L[rid] || {}) : L; }""", rid)


def open_room(pg):
    if pg.evaluate("document.querySelectorAll('.sheet.open').length"):
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(250)
    pg.click("#tabs [data-tab='room']")
    pg.wait_for_timeout(500)
    pg.evaluate("""() => { const p = document.querySelector('#panel-room'), st = document.querySelector('#roomStage');
      p.scrollTop = Math.max(0, st.offsetTop - 70); }""")
    pg.wait_for_timeout(250)


def drag_mouse(pg, iid, dx, dy, steps=8):
    bb = pg.query_selector(f"#roomItems .room-item[data-item='{iid}']").bounding_box()
    cx, cy = bb['x'] + bb['width'] / 2, bb['y'] + bb['height'] / 2
    pg.mouse.move(cx, cy)
    pg.mouse.down()
    for i in range(1, steps + 1):
        pg.mouse.move(cx + dx * i / steps, cy + dy * i / steps)
        pg.wait_for_timeout(18)
    pg.mouse.up()
    pg.wait_for_timeout(400)


def main(browser):
    ctx = browser.new_context(viewport={"width": 400, "height": 900}, device_scale_factor=2,
                              locale="ko-KR", timezone_id="Asia/Seoul", service_workers="block")
    ctx.add_init_script(
        "try{if(!localStorage.getItem('__seeded')){localStorage.setItem('studymate.v1', %s);"
        "localStorage.setItem('__seeded','1');}}catch(e){}" % json.dumps(json.dumps(STATE)))
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    pg.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
    pg.on("dialog", lambda d: d.accept())
    pg.clock.install(time=FIXED)
    pg.goto(URL, wait_until="load")
    pg.wait_for_timeout(2500)
    if pg.evaluate("document.querySelectorAll('.sheet.open').length"):
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(300)

    ver = pg.evaluate("document.documentElement.getAttribute('data-app-version')")
    check("1a 라이브 data-app-version=1.7.1", ver == "1.7.1", ver)
    sw_txt = pg.evaluate("() => fetch('sw.js', {cache:'no-store'}).then(r => r.text())")
    new_items = ["pencilcup", "slippers", "wallcalendar", "totebag", "basket", "framedart", "hangingplant", "laptop", "monitor"]
    check("1b 라이브 서비스워커 캐시 studymate-v54 · 새 소품 9종 에셋 캐시 목록 포함",
          "const CACHE = 'studymate-v54';" in sw_txt
          and "./assets/rooms/room-college.webp" in sw_txt and "./assets/items/item-mug.webp" in sw_txt
          and all(f"./assets/items/item-{i}.webp" in sw_txt for i in new_items))
    js_ver = pg.evaluate("window.STUDYMATE_VERSION || ''")
    check("1c 앱 버전 1.7.1 (STUDYMATE_VERSION)", js_ver == "1.7.1", js_ver)
    tl = pg.evaluate("document.querySelector('#totalLine').textContent.trim()")
    pig = pg.evaluate("document.querySelector('#piggyLine').textContent.trim()")
    check("1d 홈 — #totalLine `12월 누적 ₩36,120` · 저금통 칩 `₩36,120` 구분 표시",
          tl == "12월 누적 ₩36,120" and pig == "₩36,120", (tl, pig))
    pg.screenshot(path=str(OUT / "live-1-home-piggy.png"))

    pg.click("#piggyChip")
    pg.wait_for_timeout(700)
    s0 = room_snap(pg)
    check("2a 저금통 칩 → 내 방 탭 · 빈 방(room-general.webp) 로드 · 멍뭉이 · 상점 23종(보유 0/23) · 온보딩 배너",
          s0["panelOn"] == ["panel-room"] and s0["room"] == "general" and "room-general.webp" in s0["bg"]
          and s0["bgOk"] and s0["charAlt"] == "멍뭉이" and s0["charOk"] and s0["shopItems"] == 23
          and s0["shopCount"] == "보유 0/23" and s0["setupHidden"] is False
          and s0["tabsVisible"] == ["캘린더", "메모", "과목", "목표", "내 방"], s0)
    check("2b 저금통 카드 — 사용 가능 ₩36,120 · 총 누적 ₩36,120 · 이번 달 누적 ₩36,120 · 기본 방에 놓인 소품 0개",
          s0["piggyBal"] == "₩36,120" and s0["piggyEarned"] == "₩36,120" and s0["monthTotal"] == "₩36,120"
          and s0["items"] == [], s0)
    b0 = bar_state(pg)
    check("2c 평소 — `🎨 배치 꾸미기` 버튼 보임 · 배치 툴바 숨김",
          b0["barHidden"] is True and b0["btn"] == "🎨 배치 꾸미기" and b0["arranging"] is False, b0)
    pg.screenshot(path=str(OUT / "live-2-empty-room.png"))

    # 온보딩 시트
    pg.click("#roomSetupBtn")
    pg.wait_for_timeout(600)
    ob = pg.evaluate("""() => ({
      open: document.querySelector('#sheet-room').classList.contains('open'),
      rooms: [...document.querySelectorAll('#rsRooms .rp-item')].map(b => b.dataset.rsRoom),
      chars: [...document.querySelectorAll('#rsChars .rc-item')].map(b => b.dataset.rsChar),
    })""")
    check("3a 온보딩 시트 — 방 6종 · 일반 모드 친구 4종",
          ob["open"] and ob["rooms"] == ["general", "college", "high", "job", "exam", "worker"]
          and ob["chars"] == ["doodleDog", "doodleMeerkat", "doodleHoodie", "doodleCat"], ob)
    pg.screenshot(path=str(OUT / "live-3-onboarding-sheet.png"))
    pg.click("#rsDone")
    pg.wait_for_timeout(700)
    s1 = room_snap(pg)
    st1 = pg.evaluate("JSON.parse(localStorage.getItem('studymate.v1') || '{}').room || {}")
    check("3b 내 방 완성 → setupDone 저장 · 배너 숨김 · 빈 방·멍뭉이 유지",
          s1["setupHidden"] is True and st1.get("setupDone") is True and s1["room"] == "general"
          and s1["charAlt"] == "멍뭉이", (s1["setupHidden"], st1.get("setupDone")))

    # 6개 모드 전환 — 각 모드의 빈 방 배경이 라이브에서 로드
    for mode, char in [("college", "캠퍼스"), ("high", "교실"), ("job", "지원서"), ("exam", "열공"), ("worker", "사무실")]:
        pg.click("#modeChip")
        pg.wait_for_timeout(450)
        pg.click(f"#modeList [data-mode='{mode}']")
        pg.wait_for_timeout(700)
        pg.click("#tabs [data-tab='room']")
        pg.wait_for_timeout(650)
        pg.evaluate("const x = document.querySelector('#panel-room'); if (x) x.scrollTop = 0;")
        pg.wait_for_timeout(250)
        sm = room_snap(pg)
        check(f"4-{mode} 라이브 모드 전환 → {mode} 빈 방(room-{mode}.webp) · 기본 친구 `{char}` · 탭에 내 방",
              sm["room"] == mode and f"room-{mode}.webp" in sm["bg"] and sm["bgOk"]
              and sm["charAlt"] == char and sm["charOk"] and "내 방" in sm["tabsVisible"],
              (sm["room"], sm["bg"][-40:], sm["charAlt"]))
        pg.screenshot(path=str(OUT / f"live-4-mode-{mode}.png"))

    # 일반 모드로 돌아와 1월 전환
    pg.click("#modeChip")
    pg.wait_for_timeout(450)
    pg.click("#modeList [data-mode='general']")
    pg.wait_for_timeout(700)
    pg.click("#tabs [data-tab='room']")
    pg.wait_for_timeout(600)
    pg.clock.fast_forward(293100000)      # 2026-12-28 21:40 → 2027-01-01 07:05
    pg.wait_for_timeout(1500)
    tl2 = pg.evaluate("document.querySelector('#totalLine').textContent.trim()")
    pig2 = pg.evaluate("document.querySelector('#piggyLine').textContent.trim()")
    s2 = room_snap(pg)
    check("5a 라이브 1월 전환 — #totalLine `1월 누적 ₩0` · 저금통 ₩36,120 그대로 · 이번 달 누적 ₩0",
          tl2 == "1월 누적 ₩0" and pig2 == "₩36,120" and s2["piggyBal"] == "₩36,120"
          and s2["piggyEarned"] == "₩36,120" and s2["monthTotal"] == "₩0",
          (tl2, pig2, s2["piggyBal"], s2["monthTotal"]))
    pg.screenshot(path=str(OUT / "live-5-jan-reset.png"))

    # 1월에 새 소품 포함 구매 — 머그컵 ₩10,000 · 연필꽂이 ₩9,000 · 다육이 ₩8,000 → 잔액 ₩9,120
    pg.click("[data-room-buy='mug']")
    pg.wait_for_timeout(600)
    pg.click("[data-room-buy='pencilcup']")
    pg.wait_for_timeout(600)
    toast_new = pg.evaluate("document.querySelector('#toast').textContent.trim()")
    pg.click("[data-room-buy='succulent']")
    pg.wait_for_timeout(600)
    s3 = room_snap(pg)
    check("5b 1월에도 저금통으로 구매 — 새 소품 `알록달록 연필꽂이`(₩9,000) 포함 3종 → 잔액 ₩9,120 · 보유 3/23 · 토스트",
          s3["piggyBal"] == "₩9,120" and sorted(s3["items"]) == ["mug", "pencilcup", "succulent"] and s3["itemsOk"]
          and s3["shopCount"] == "보유 3/23" and "샀어요" in toast_new
          and pg.evaluate("document.querySelector('#piggyLine').textContent.trim()") == "₩9,120",
          (s3["piggyBal"], s3["items"], toast_new))
    pg.evaluate("const x = document.querySelector('#panel-room'); if (x) x.scrollTop = 0;")
    pg.wait_for_timeout(250)
    pg.screenshot(path=str(OUT / "live-6-room-3items.png"))

    # ── 배치 꾸미기 (라이브) ──
    open_room(pg)
    pg.evaluate("""() => document.querySelector("#roomItems .room-item[data-item='mug']").scrollIntoView({ block: 'center' })""")
    pg.wait_for_timeout(300)
    mug0 = item_snap(pg, "mug")
    pg.click("#roomArrangeBtn")
    pg.wait_for_timeout(400)
    b1 = bar_state(pg)
    mug1 = item_snap(pg, "mug")
    pe1 = pg.evaluate("getComputedStyle(document.querySelector('#roomItems .room-item')).pointerEvents")
    check("6a 라이브 `🎨 배치 꾸미기` 켬 → arranging · 버튼 `✓ 배치 완료` · 툴바 보임 · 소품 점선 테두리 · pointer-events auto",
          b1["arranging"] is True and b1["btn"] == "✓ 배치 완료" and b1["pressed"] == "true"
          and b1["barHidden"] is False and b1["sel"] == "소품을 눌러 고르세요"
          and mug1["outline"] == "dashed" and pe1 == "auto", (b1, pe1, mug1["outline"]))
    drag_mouse(pg, "mug", 64, 36)
    mug2 = item_snap(pg, "mug")
    lay1 = room_layout(pg, "general")
    check("6b 라이브 마우스 끌기 — 머그컵 위치 이동(왼쪽 +16%p 내외) · 선택 표시 · room.layout.general.mug 저장",
          abs(mug2["left"] - mug0["left"]) > 10 and mug2["sel"] is True and "따뜻한 머그컵 선택됨" in bar_state(pg)["sel"]
          and "mug" in lay1 and abs(lay1["mug"]["x"] - mug2["left"]) < 0.4 and abs(lay1["mug"]["y"] - mug2["top"]) < 0.4,
          (mug0["left"], mug2["left"], lay1.get("mug")))
    pg.screenshot(path=str(OUT / "live-7-arrange-drag.png"))

    pg.click("#roomArrangeBar [data-rab='bigger']")
    pg.wait_for_timeout(300)
    pg.click("#roomArrangeBar [data-rab='flip']")
    pg.wait_for_timeout(300)
    pg.click("#roomArrangeBar [data-rab='front']")
    pg.wait_for_timeout(300)
    lay2 = room_layout(pg, "general")["mug"]
    mug3 = item_snap(pg, "mug")
    check("6c 라이브 툴바 — `+` 크기(배율 1.15) · `⇆` 좌우 반전(scaleX(-1)) · `앞으로`(겹침 순서 최상위 z)",
          abs(lay2["s"] - 1.15) < 0.001 and lay2["f"] is True and "matrix(-1" in mug3["tf"]
          and lay2["z"] > max(float(mug2["z"]), 4), (lay2, mug3["tf"]))
    pg.screenshot(path=str(OUT / "live-8-arrange-tools.png"))

    # 새로고침(F5) 뒤에도 배치 유지
    pg.reload(wait_until="load")
    pg.wait_for_timeout(2500)
    if pg.evaluate("document.querySelectorAll('.sheet.open').length"):
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(250)
    open_room(pg)
    lay_re = room_layout(pg, "general").get("mug") or {}
    mug_re = item_snap(pg, "mug")
    check("6d 라이브 새로고침(F5) 뒤에도 자유 배치 유지 — 위치·크기·반전·순서 그대로 · 배치 모드는 꺼짐",
          abs(mug_re["left"] - mug3["left"]) < 0.5 and abs(mug_re["top"] - mug3["top"]) < 0.5
          and abs(lay_re.get("s", 0) - 1.15) < 0.001 and lay_re.get("f") is True and lay_re.get("z") == lay2["z"]
          and bar_state(pg)["arranging"] is False, (mug_re["style"], lay_re))
    pg.screenshot(path=str(OUT / "live-9-after-reload.png"))

    # 초기화(2단계) → 기본 배치 복귀 → 다시 예쁘게 배치해 스크린샷
    pg.click("#roomArrangeBtn")
    pg.wait_for_timeout(350)
    pg.click("#roomArrangeBar [data-rab='resetAll']")
    pg.wait_for_timeout(200)
    arm = bar_state(pg)["resetLabel"]
    pg.click("#roomArrangeBar [data-rab='resetAll']")
    pg.wait_for_timeout(400)
    mug_r0 = item_snap(pg, "mug")
    check("6e 라이브 `초기화` — 첫 클릭 `한 번 더 누르면 초기화` 확인 · 두 번째 클릭에 기본 배치 복귀(머그컵 23%·51%·7%·z4·반전 없음) · layout 삭제",
          arm == "한 번 더 누르면 초기화" and abs(mug_r0["left"] - 23) < 0.5 and abs(mug_r0["top"] - 51) < 0.5
          and abs(mug_r0["w"] - 7) < 0.06 and int(mug_r0["z"]) == 4 and "mug" not in room_layout(pg, "general"),
          (arm, mug_r0["style"], room_layout(pg, "general")))

    # 세 소품을 손수 끌어 아늑한 자리로 배치 (스크린샷용)
    pg.evaluate("""() => document.querySelector("#roomItems .room-item[data-item='mug']").scrollIntoView({ block: 'center' })""")
    pg.wait_for_timeout(250)
    sr = pg.evaluate("() => { const b = document.querySelector('#roomStage').getBoundingClientRect(); return {l:b.left,t:b.top,w:b.width,h:b.height}; }")
    def move_to(iid, fx, fy):
        bb = pg.query_selector(f"#roomItems .room-item[data-item='{iid}']").bounding_box()
        drag_mouse(pg, iid, sr["l"] + sr["w"] * fx - (bb["x"] + bb["width"] / 2), sr["t"] + sr["h"] * fy - (bb["y"] + bb["height"] / 2))
    move_to("mug", 0.20, 0.56)        # 책상 왼쪽
    move_to("succulent", 0.34, 0.52)  # 책상 가운데
    move_to("pencilcup", 0.60, 0.47)  # 책상 오른쪽
    move_to("mug", 0.18, 0.57)
    pg.click("#roomArrangeBar [data-rab='done']")
    pg.wait_for_timeout(450)
    lay_final = room_layout(pg, "general")
    b_done = bar_state(pg)
    check("6f 라이브 세 소품을 각자 자리로 끌어 배치 → `완료` 로 종료(툴바 숨김·버튼 `🎨 배치 꾸미기`) · layout 3개 저장",
          set(lay_final.keys()) == {"mug", "succulent", "pencilcup"} and b_done["barHidden"] is True
          and b_done["arranging"] is False and b_done["btn"] == "🎨 배치 꾸미기", (list(lay_final.keys()), b_done))
    # 새로고침해도 배치가 그대로인지 한 번 더 확인하고, 방 무대가 온전히 보이게 놓아 스크린샷
    pg.reload(wait_until="load")
    pg.wait_for_timeout(2500)
    if pg.evaluate("document.querySelectorAll('.sheet.open').length"):
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(250)
    pg.click("#tabs [data-tab='room']")
    pg.wait_for_timeout(600)
    pg.evaluate("""() => { const p = document.querySelector('#panel-room'), st = document.querySelector('#roomStage');
      p.scrollTop = st.offsetTop + 10; }""")
    pg.wait_for_timeout(350)
    lay_final2 = room_layout(pg, "general")
    check("6f2 라이브 다시 새로고침해도 배치 3개 그대로 · 방 무대가 온전히 보임",
          set(lay_final2.keys()) == {"mug", "succulent", "pencilcup"}
          and abs(lay_final2["mug"]["x"] - lay_final["mug"]["x"]) < 0.2, list(lay_final2.keys()))
    pg.screenshot(path=str(OUT / "live-10-arranged-room.png"))

    # 잔액 부족 — 고양이 방석 ₩90,000 (잔액 ₩9,120 → ₩80,880 부족)
    pg.evaluate("[...document.querySelectorAll('#shopList .shop-item')].find(e => e.dataset.shopItem === 'catbed').scrollIntoView({block:'center'});")
    pg.wait_for_timeout(300)
    pg.click("[data-room-buy='catbed']")
    pg.wait_for_timeout(600)
    t_short = pg.evaluate("document.querySelector('#toast').textContent.trim()")
    s4 = room_snap(pg)
    check("6g 잔액 부족 — 고양이 방석(₩90,000) 차단 · `₩80,880 더 모으면 살 수 있어요` · 보유 3/23 · 잔액 ₩9,120",
          t_short == "₩80,880 더 모으면 살 수 있어요" and s4["shopCount"] == "보유 3/23" and s4["piggyBal"] == "₩9,120",
          (t_short, s4["shopCount"]))
    pg.screenshot(path=str(OUT / "live-11-shop-short.png"))

    # 월간 달력 회귀
    pg.click("#tabs [data-tab='cal']")
    pg.wait_for_timeout(600)
    cal = pg.evaluate("""() => ({ title: document.querySelector('#calTitle').textContent.trim(),
      cells: document.querySelectorAll('#calGrid .cell[data-date]').length,
      total: document.querySelector('#totalLine').textContent.trim() })""")
    check("7 라이브 월간 달력 그대로 (2027. 01 · 날짜 칸 · #totalLine `1월 누적 ₩0`)",
          cal["title"] == "2027. 01" and cal["cells"] >= 28 and cal["total"] == "1월 누적 ₩0", cal)
    pg.screenshot(path=str(OUT / "live-12-cal-jan.png"))
    ctx.close()

    # ── 390×844 모바일 터치 끌기 (라이브) ──
    st_m = json.loads(json.dumps(STATE))
    st_m["room"] = {"setupDone": True, "followMode": True, "roomByMode": {}, "customRoom": "",
                    "purchased": {"mug": 1, "succulent": 2}, "placed": {"mug": True, "succulent": True}, "at": 1000}
    ctx2 = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, locale="ko-KR",
                               timezone_id="Asia/Seoul", has_touch=True, is_mobile=True, service_workers="block")
    ctx2.add_init_script(
        "try{if(!localStorage.getItem('__seeded')){localStorage.setItem('studymate.v1', %s);"
        "localStorage.setItem('__seeded','1');}}catch(e){}" % json.dumps(json.dumps(st_m)))
    p2 = ctx2.new_page()
    p2.on("pageerror", lambda e: errors.append("pageerror(m): " + str(e)))
    p2.on("console", lambda m: errors.append("console(m): " + m.text) if m.type == "error" else None)
    p2.clock.install(time=FIXED)
    p2.goto(URL, wait_until="load")
    p2.wait_for_timeout(2500)
    if p2.evaluate("document.querySelectorAll('.sheet.open').length"):
        p2.keyboard.press("Escape")
        p2.wait_for_timeout(300)
    open_room(p2)
    p2.click("#roomArrangeBtn")
    p2.wait_for_timeout(400)
    p2.evaluate("""() => document.querySelector("#roomItems .room-item[data-item='succulent']").scrollIntoView({ block: 'center' })""")
    p2.wait_for_timeout(350)
    st0 = item_snap(p2, "succulent")
    bb = p2.query_selector("#roomItems .room-item[data-item='succulent']").bounding_box()
    cx, cy = bb['x'] + bb['width'] / 2, bb['y'] + bb['height'] / 2
    scroll0 = p2.evaluate("document.querySelector('#panel-room').scrollTop")
    cdp = ctx2.new_cdp_session(p2)
    cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": cx, "y": cy, "id": 1}]})
    for i in range(1, 9):
        cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": cx + 36 * i / 8, "y": cy + 46 * i / 8, "id": 1}]})
        p2.wait_for_timeout(22)
    cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
    p2.wait_for_timeout(500)
    st1m = item_snap(p2, "succulent")
    lay_m = room_layout(p2, "general")
    scroll1 = p2.evaluate("document.querySelector('#panel-room').scrollTop")
    check("8a 390×844 모바일 라이브 터치 끌기 — 다육이 이동(+36px,+46px) · room.layout.general.succulent 저장 · 선택 표시 · 스크롤 안 됨",
          abs(st1m["left"] - st0["left"]) > 5 and "succulent" in lay_m and st1m["sel"] is True
          and abs(lay_m["succulent"]["x"] - st1m["left"]) < 0.4 and abs(scroll1 - scroll0) < 1,
          (st0["left"], st1m["left"], lay_m.get("succulent"), scroll0, scroll1))
    p2.screenshot(path=str(OUT / "live-13-mobile-touch.png"))
    p2.click("#roomArrangeBar [data-rab='done']")
    p2.wait_for_timeout(300)
    check("8b 모바일 `완료` → 배치 모드 종료", bar_state(p2)["arranging"] is False and bar_state(p2)["barHidden"] is True)
    ctx2.close()

    check("9 콘솔 에러 0건", len(errors) == 0, errors[:5])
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
