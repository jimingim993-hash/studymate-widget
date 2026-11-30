#!/usr/bin/env python3
"""공부메이트 v1.3.3 — 새벽(자정~오전 7시) 달력이 하루 먼저 넘어가지 않는지 검수

검수 항목
 1. 버전 표시 data-app-version · window.STUDYMATE_VERSION = 1.3.3, 서비스워커 캐시 v7
 2. DEFAULT().settings 에 dayStart: 7 이 저장됨
 3. 12/1 00:05 에 처음 열기 → 달력 2026. 11 · 선택 11/30 (공부일 기준)
 4. 11/30 23:59:40 → 자정을 넘겨 00:00:10 (타이머 실행) →
    달력 2026. 11 · 선택 11/30 그대로, 공부 시간은 11/30 칸에 계속 쌓임 (12/1 칸 없음)
 5. 12/1 06:59:50 에 열기 → 달력 2026. 11 · 선택 11/30, 07:00:10 이 되면
    달력 2026. 12 · 선택 12/01 로 넘어가고 11/30 은 마감(closed)
 6. 11/30 기록(50분)이 있는 채로 12/1 00:05 에 열기 → 11/30 선택 + 50분 그대로 보임
 7. 12/1 08:00 새로고침 → 달력 2026. 12 · 선택 12/01 · 오늘 0부터
 8. 하루 초기화 시각을 바꾸면 달력 기준 날짜도 그 경계를 따라감 (2시 → 12/1, 4시 → 11/30)
 9. 콘솔/페이지 오류 0, 스크린샷
사용법: python3 tools/qa-v133.py [출력폴더]
"""
import json
import pathlib
import sys

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]
APP = (ROOT / "app" / "index.html").resolve()
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT.parent / "browser"
OUT.mkdir(parents=True, exist_ok=True)

errors = []
fails = []


def check(name, cond, detail=""):
    print(("PASS  " if cond else "FAIL  ") + name + (("  " + str(detail)) if detail != "" else ""))
    if not cond:
        fails.append(name)


def state(pg):
    raw = pg.evaluate("localStorage.getItem('studymate.v1') || 'null'")
    return json.loads(raw) if raw and raw != "null" else None


def days(pg):
    st = state(pg)
    if not st:
        return {}
    return st["terms"][st["activeTerm"]]["days"]


def secs(pg, key):
    rec = days(pg).get(key) or {}
    return float(rec.get("seconds") or 0)


def screen(pg):
    """달력 제목 · 선택 칸 · 오늘 칸 · 히어로 시계 · 오늘 번 돈"""
    return {
        "title": pg.inner_text("#calTitle"),
        "sel": pg.eval_on_selector(".cell.sel", "el => el.dataset.date") if pg.locator(".cell.sel").count() else None,
        "today": pg.eval_on_selector(".cell.today", "el => el.dataset.date") if pg.locator(".cell.today").count() else None,
        "clock": pg.inner_text("#clock").replace("\n", " "),
        "ddTitle": pg.inner_text("#ddTitle"),
        "earned": pg.inner_text("#earned"),
    }


def open_app(browser, at, seed=None, viewport=(400, 740)):
    ctx = browser.new_context(viewport={"width": viewport[0], "height": viewport[1]},
                              device_scale_factor=2, locale="ko-KR", timezone_id="Asia/Seoul")
    if seed is None:
        ctx.add_init_script("try{localStorage.clear()}catch(e){}")
    else:
        ctx.add_init_script("try{localStorage.setItem('studymate.v1', %s)}catch(e){}" % json.dumps(json.dumps(seed)))
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    pg.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
    pg.on("dialog", lambda d: d.accept())
    pg.clock.install(time=at)
    pg.goto(APP.as_uri())
    pg.wait_for_timeout(700)
    return ctx, pg


def seed_state():
    rate = 10320 / 3600
    sec = 3000.0
    return {
        "version": 2,
        "settings": {"wage": 10320, "goalHours": 0, "ddayName": "기말", "ddayDate": "2026-12-08",
                     "theme": "light", "character": "husky", "badge": "오늘도 화이팅",
                     "accent": "sage", "quotePick": None},   # dayStart 없음 → 기본 7 로 채워져야 함
        "terms": {"t1": {
            "id": "t1", "name": "2026-2학기", "subjects": [], "freeTodos": [],
            "days": {"2026-11-30": {"seconds": sec, "earned": sec * rate, "memo": "",
                                    "events": [], "firstStart": "22:10"}},
            "total": {"seconds": sec, "earned": sec * rate}, "activeSubject": "all", "created": 1
        }},
        "activeTerm": "t1", "memos": [], "todos": [], "goals": [],
        "timer": {"running": False, "lastAt": None},
    }


with sync_playwright() as p:
    b = p.chromium.launch(args=["--no-sandbox", "--allow-file-access-from-files"])

    # ── 1·2·3 ─ 12/1 00:05 에 처음 열기
    print("\n=== A) 12/1 00:05 첫 실행 (자정 직후) ===")
    ctx, pg = open_app(b, "2026-12-01T00:05:00+09:00")
    check("data-app-version = 1.3.3", pg.evaluate("document.documentElement.dataset.appVersion") == "1.3.3",
          pg.evaluate("document.documentElement.dataset.appVersion"))
    check("window.STUDYMATE_VERSION = 1.3.3", pg.evaluate("window.STUDYMATE_VERSION") == "1.3.3",
          pg.evaluate("window.STUDYMATE_VERSION"))
    st = state(pg)
    check("DEFAULT settings.dayStart = 7", st and st["settings"].get("dayStart") == 7,
          st and st["settings"].get("dayStart"))
    s = screen(pg)
    print("   화면:", s)
    check("자정 직후 달력 = 2026. 11", s["title"] == "2026. 11", s["title"])
    check("자정 직후 선택 칸 = 2026-11-30", s["sel"] == "2026-11-30", s["sel"])
    check("12/1 칸이 '오늘' 테두리", s["today"] in (None, "2026-12-01"), s["today"])
    pg.screenshot(path=str(OUT / "studymate-v133-0005-boot.png"))
    ctx.close()

    # ── 4 ─ 자정을 넘겨도 달력·누적이 전날 그대로
    print("\n=== B) 11/30 23:59:40 → 00:00:10 (타이머 실행) ===")
    ctx, pg = open_app(b, "2026-11-30T23:59:40+09:00")
    before = screen(pg)
    check("자정 전 달력 = 2026. 11 · 선택 11/30", before["title"] == "2026. 11" and before["sel"] == "2026-11-30", before)
    pg.click("#playBtn")
    for _ in range(3):
        pg.clock.fast_forward(10000)
        pg.wait_for_timeout(120)
    s = screen(pg)
    print("   화면:", s)
    check("자정 넘긴 뒤에도 달력 = 2026. 11", s["title"] == "2026. 11", s["title"])
    check("자정 넘긴 뒤에도 선택 칸 = 2026-11-30", s["sel"] == "2026-11-30", s["sel"])
    check("공부 시간이 11/30 칸에 계속 쌓임 (≥ 25초)", secs(pg, "2026-11-30") >= 25, secs(pg, "2026-11-30"))
    check("12/1 칸에는 아직 기록 없음", secs(pg, "2026-12-01") < 1, secs(pg, "2026-12-01"))
    check("타이머는 계속 실행 중", state(pg)["timer"]["running"] is True)
    check("히어로 시계가 11/30 몫", s["clock"].startswith("0시간 00분"), s["clock"])
    pg.screenshot(path=str(OUT / "studymate-v133-0000-crossing.png"))
    ctx.close()

    # ── 5 ─ 07:00 경계에서 한 번에 넘어감
    print("\n=== C) 12/1 06:59:50 → 07:00:10 (경계 통과) ===")
    ctx, pg = open_app(b, "2026-12-01T06:59:50+09:00")
    s = screen(pg)
    check("07:00 전 달력 = 2026. 11 · 선택 11/30", s["title"] == "2026. 11" and s["sel"] == "2026-11-30", s)
    pg.screenshot(path=str(OUT / "studymate-v133-0659.png"))
    pg.click("#playBtn")
    for _ in range(4):
        pg.clock.fast_forward(5000)
        pg.wait_for_timeout(120)
    s = screen(pg)
    print("   화면:", s)
    check("07:00 뒤 달력 = 2026. 12", s["title"] == "2026. 12", s["title"])
    check("07:00 뒤 선택 칸 = 2026-12-01", s["sel"] == "2026-12-01", s["sel"])
    check("11/30 은 마감(closed)", bool((days(pg).get("2026-11-30") or {}).get("closed")), days(pg).get("2026-11-30"))
    check("11/30 에 경계까지 공부 시간 정산 (≥ 18초)", secs(pg, "2026-11-30") >= 18, secs(pg, "2026-11-30"))
    check("12/1 은 0부터 다시 (≤ 3초)", secs(pg, "2026-12-01") <= 3, secs(pg, "2026-12-01"))
    check("히어로 시계도 12/1 몫", s["clock"].startswith("0시간 00분"), s["clock"])
    pg.screenshot(path=str(OUT / "studymate-v133-0700.png"))
    ctx.close()

    # ── 6 ─ 11/30 기록이 있는 채로 12/1 새벽에 열기
    print("\n=== D) 11/30 50분 기록 · 12/1 00:05 에 열기 ===")
    ctx, pg = open_app(b, "2026-12-01T00:05:00+09:00", seed=seed_state())
    s = screen(pg)
    print("   화면:", s)
    check("저장된 기록이 11/30 으로 이어짐 (달력 2026. 11)", s["title"] == "2026. 11", s["title"])
    check("선택 칸 = 2026-11-30", s["sel"] == "2026-11-30", s["sel"])
    check("상세 제목 = 11월 30일", s["ddTitle"].startswith("11월 30일"), s["ddTitle"])
    check("히어로 시계 = 0시간 50분", s["clock"].startswith("0시간 50분"), s["clock"])
    check("11/30 기록 유지 (3000초)", abs(secs(pg, "2026-11-30") - 3000) < 1, secs(pg, "2026-11-30"))
    check("기존 기록에 dayStart 기본값 7 채움", state(pg)["settings"].get("dayStart") == 7,
          state(pg)["settings"].get("dayStart"))
    pg.screenshot(path=str(OUT / "studymate-v133-0005-seeded.png"))
    ctx.close()

    # ── 7 ─ 08:00 새로고침
    print("\n=== E) 12/1 08:00 새로고침 ===")
    ctx, pg = open_app(b, "2026-12-01T08:00:00+09:00")
    s = screen(pg)
    check("08:00 달력 = 2026. 12 · 선택 12/01", s["title"] == "2026. 12" and s["sel"] == "2026-12-01", s)
    ctx.close()

    # ── 8 ─ 하루 초기화 시각을 바꾸면 달력도 그 경계를 따름
    print("\n=== F) 12/1 02:00 에 초기화 시각 변경 ===")
    ctx, pg = open_app(b, "2026-12-01T02:00:00+09:00")
    s = screen(pg)
    check("02:00 (경계 7시) 달력 = 2026. 11 · 선택 11/30", s["title"] == "2026. 11" and s["sel"] == "2026-11-30", s)
    pg.click('#menu [data-nav="settings"]')   # 설정 시트 열기
    pg.wait_for_timeout(300)
    pg.select_option("#setDayStart", "2")
    pg.wait_for_timeout(400)
    s = screen(pg)
    check("경계를 02:00 으로 → 날짜 12/1 로 (2026. 12)", s["title"] == "2026. 12" and s["sel"] == "2026-12-01", s)
    pg.select_option("#setDayStart", "4")
    pg.wait_for_timeout(400)
    s = screen(pg)
    check("경계를 04:00 으로 → 다시 11/30 (2026. 11)", s["title"] == "2026. 11" and s["sel"] == "2026-11-30", s)
    pg.screenshot(path=str(OUT / "studymate-v133-daystart.png"))
    ctx.close()

    b.close()

print()
if errors:
    print("콘솔/페이지 오류:", *errors, sep="\n  ")
print(f"결과: {'ALL PASS' if not fails and not errors else f'실패 {len(fails)}건 / 오류 {len(errors)}건'}")
sys.exit(0 if not fails and not errors else 1)
