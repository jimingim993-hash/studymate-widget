#!/usr/bin/env python3
"""공부메이트 v1.7.0 라이브 검수 — 배포된 GitHub Pages 에서
   · data-app-version=1.7.0 · 서비스워커 캐시 studymate-v53 · STUDYMATE_VERSION 1.7.0
   · 홈: #totalLine `12월 누적 ₩36,120` · 🐷 저금통 칩 `₩36,120` → 클릭하면 내 방 탭
   · 내 방(일반): 손그림 방 room-general.webp 로드 · 캐릭터 멍뭉이 · 소품 상점 14종 · 온보딩 배너
   · 온보딩 시트(내 방 시작하기) → 방·친구 고르기 → 완성 → setupDone
   · 6개 모드 전환(대학생·고등학생·취준생·공시생·직장인) → 그 모드 방(room-*.webp)·기본 캐릭터
   · 저금통 1월 전환: `1월 누적 ₩0` · 저금통 ₩36,120 유지 → 1월에 머그컵(₩10,000) 구매 → ₩26,120
   · 놓기/치우기 토글 · 잔액 부족(고양이 방석 ₩90,000 → ₩63,880 더 모으면) 차단
   · 콘솔 오류 0건 · 스크린샷

실행: LD_LIBRARY_PATH=/workspace/.libs python3 tools/qa-live-v170.py [출력폴더]
"""
import json
import pathlib
import sys
import time

from playwright.sync_api import sync_playwright

URL = "https://jimingim993-hash.github.io/studymate-widget/"
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path("/workspace/downloads/studymate-v170-live")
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
        setupHidden: q('#roomSetup').hidden,
        piggyBal: q('#roomPiggyBal').textContent.trim(), piggyEarned: q('#roomPiggyEarned').textContent.trim(),
        monthTotal: q('#roomMonthTotal').textContent.trim(),
        shopCount: q('#shopCount').textContent.trim(), shopItems: qa('#shopList .shop-item').length,
        tabsVisible: qa('#tabs [data-tab]').filter(b => !b.hidden && b.style.display !== 'none').map(b => b.textContent.trim()),
      };
    }""")


def main(browser):
    ctx = browser.new_context(viewport={"width": 400, "height": 900}, device_scale_factor=2,
                              locale="ko-KR", timezone_id="Asia/Seoul", service_workers="block")
    ctx.add_init_script(
        "try{localStorage.setItem('studymate.v1', %s);}catch(e){}" % json.dumps(json.dumps(STATE)))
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
    check("1a 라이브 data-app-version=1.7.0", ver == "1.7.0", ver)
    sw_txt = pg.evaluate("() => fetch('sw.js', {cache:'no-store'}).then(r => r.text())")
    check("1b 라이브 서비스워커 캐시 studymate-v53", "const CACHE = 'studymate-v53';" in sw_txt
          and "./assets/rooms/room-college.webp" in sw_txt and "./assets/items/item-mug.webp" in sw_txt)
    js_ver = pg.evaluate("window.STUDYMATE_VERSION || ''")
    check("1c 앱 버전 1.7.0 (STUDYMATE_VERSION)", js_ver == "1.7.0", js_ver)
    tl = pg.evaluate("document.querySelector('#totalLine').textContent.trim()")
    pig = pg.evaluate("document.querySelector('#piggyLine').textContent.trim()")
    check("1d 홈 — #totalLine `12월 누적 ₩36,120` · 저금통 칩 `₩36,120` 구분 표시",
          tl == "12월 누적 ₩36,120" and pig == "₩36,120", (tl, pig))
    pg.screenshot(path=str(OUT / "live-1-home-piggy.png"))

    pg.click("#piggyChip")
    pg.wait_for_timeout(700)
    s0 = room_snap(pg)
    check("2a 저금통 칩 → 내 방 탭 · 일반 방(room-general.webp) 로드 · 멍뭉이 · 상점 14종 · 온보딩 배너",
          s0["panelOn"] == ["panel-room"] and s0["room"] == "general" and "room-general.webp" in s0["bg"]
          and s0["bgOk"] and s0["charAlt"] == "멍뭉이" and s0["charOk"] and s0["shopItems"] == 14
          and s0["shopCount"] == "보유 0/14" and s0["setupHidden"] is False
          and s0["tabsVisible"] == ["캘린더", "메모", "과목", "목표", "내 방"], s0)
    check("2b 저금통 카드 — 사용 가능 ₩36,120 · 총 누적 ₩36,120 · 이번 달 누적 ₩36,120",
          s0["piggyBal"] == "₩36,120" and s0["piggyEarned"] == "₩36,120" and s0["monthTotal"] == "₩36,120", s0)
    pg.screenshot(path=str(OUT / "live-2-room-general.png"))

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
    check("3b 내 방 완성 → setupDone 저장 · 배너 숨김 · 일반 방·멍뭉이 유지",
          s1["setupHidden"] is True and st1.get("setupDone") is True and s1["room"] == "general"
          and s1["charAlt"] == "멍뭉이", (s1["setupHidden"], st1))

    # 6개 모드 전환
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
        check(f"4-{mode} 라이브 모드 전환 → {mode} 방(room-{mode}.webp) · 기본 친구 `{char}` · 탭에 내 방",
              sm["room"] == mode and f"room-{mode}.webp" in sm["bg"] and sm["bgOk"]
              and sm["charAlt"] == char and sm["charOk"] and "내 방" in sm["tabsVisible"],
              (sm["room"], sm["bg"][-40:], sm["charAlt"], sm["tabsVisible"]))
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

    # 1월에 소품 구매 — 머그컵 ₩10,000 → ₩26,120
    pg.click("[data-room-buy='mug']")
    pg.wait_for_timeout(700)
    s3 = room_snap(pg)
    toast = pg.evaluate("document.querySelector('#toast').textContent.trim()")
    check("5b 1월에도 저금통으로 구매 — 머그컵(₩10,000) → 잔액 ₩26,120 · 방에 머그컵 배치 · 토스트 `샀어요`",
          s3["piggyBal"] == "₩26,120" and s3["items"] == ["mug"] and "샀어요" in toast
          and s3["shopCount"] == "보유 1/14" and pg.evaluate("document.querySelector('#piggyLine').textContent.trim()") == "₩26,120",
          (s3["piggyBal"], s3["items"], toast))
    pg.evaluate("const x = document.querySelector('#panel-room'); if (x) x.scrollTop = 0;")
    pg.wait_for_timeout(250)
    pg.screenshot(path=str(OUT / "live-6-room-mug.png"))

    # 치우기 / 놓기
    pg.click("[data-room-toggle='mug']")
    pg.wait_for_timeout(600)
    off = room_snap(pg)
    off_btn = pg.evaluate("document.querySelector(\"[data-shop-item='mug'] .si-btn\").textContent.trim()")
    check("5c `치우기` → 방에서 사라짐 · 버튼 `놓기` · 잔액 그대로 ₩26,120",
          off["items"] == [] and off_btn == "놓기" and off["piggyBal"] == "₩26,120", (off["items"], off_btn))
    pg.click("[data-room-toggle='mug']")
    pg.wait_for_timeout(600)
    on = room_snap(pg)
    check("5d `놓기` → 방에 다시 배치 · 버튼 `치우기`",
          on["items"] == ["mug"] and pg.evaluate("document.querySelector(\"[data-shop-item='mug'] .si-btn\").textContent.trim()") == "치우기", on["items"])

    # 잔액 부족
    pg.click("[data-room-buy='catbed']")
    pg.wait_for_timeout(600)
    t_short = pg.evaluate("document.querySelector('#toast').textContent.trim()")
    s4 = room_snap(pg)
    check("5e 잔액 부족 — 고양이 방석(₩90,000) 차단 · `₩63,880 더 모으면 살 수 있어요` · 보유 1/14",
          t_short == "₩63,880 더 모으면 살 수 있어요" and s4["shopCount"] == "보유 1/14" and s4["piggyBal"] == "₩26,120",
          (t_short, s4["shopCount"]))
    pg.evaluate("[...document.querySelectorAll('#shopList .shop-item')].find(e => e.dataset.shopItem === 'catbed').scrollIntoView({block:'center'});")
    pg.wait_for_timeout(300)
    pg.screenshot(path=str(OUT / "live-7-shop-short.png"))

    # 월간 달력 회귀
    pg.click("#tabs [data-tab='cal']")
    pg.wait_for_timeout(600)
    cal = pg.evaluate("""() => ({ title: document.querySelector('#calTitle').textContent.trim(),
      cells: document.querySelectorAll('#calGrid .cell[data-date]').length,
      total: document.querySelector('#totalLine').textContent.trim() })""")
    check("6 라이브 월간 달력 그대로 (2027. 01 · 날짜 칸 · #totalLine `1월 누적 ₩0`)",
          cal["title"] == "2027. 01" and cal["cells"] >= 28 and cal["total"] == "1월 누적 ₩0", cal)
    pg.screenshot(path=str(OUT / "live-8-cal-jan.png"))

    ctx.close()
    check("7 콘솔 에러 0건", len(errors) == 0, errors[:5])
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
