#!/usr/bin/env python3
"""공부메이트 v1.3.1 — 과목 탭 · 과목별 하위 할 일 · 공부 명언 366선 검수 (Playwright, 로컬 http 서버).

검수 항목
 1. 명언 위 과목 칩 줄(#subjStrip)이 사라지고, 상단에 지금 재는 과목 배지만 남았는지
 2. 하단 탭이 캘린더 · 메모 · 과목 · 목표 로 바뀌었는지
 3. 과목 탭: 과목 추가 · 과목 카드(오늘 시간·선택 토글·삭제) · 자유공부(기본) 카드
 4. 과목 카드마다 하위 할 일 추가·체크·삭제, 진행률(할 일 1/2), 접기/펼치기
 5. 타이머 적립이 고른 과목에만 쌓이고 카드 시간이 바로 바뀌는지
 6. 새로고침 후 과목·할 일 유지, 과목 삭제 후에도 달력 기록 보존
 7. v1.2.0 데이터(할 일 탭 목록·todos 없는 과목) 마이그레이션
 8. 오늘의 공부 명언이 366선 중 하나이고 366일 순환 표시가 뜨는지, ↻가 그날 다른 명언을 보여 주는지
 9. 라이트/다크 스크린샷
사용법: python3 tools/qa-v131.py [출력폴더]
"""
import functools
import http.server
import json
import pathlib
import re
import sys
import threading

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]
APP = ROOT / "app"
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT.parent / "browser"
OUT.mkdir(parents=True, exist_ok=True)


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    handler = functools.partial(Quiet, directory=str(APP))
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]


SRV, PORT = serve()
URL = f"http://127.0.0.1:{PORT}/index.html"

errors = []
fails = []


def check(name, cond, detail=""):
    print(("PASS  " if cond else "FAIL  ") + name + (("  " + detail) if detail else ""))
    if not cond:
        fails.append(name)


def state(pg):
    return json.loads(pg.evaluate("localStorage.getItem('studymate.v1') || 'null'"))


def active_term(pg):
    s = state(pg)
    return s["terms"][s["activeTerm"]]


def card(pg, name):
    return pg.locator("#scardList .scard").filter(has=pg.locator(".sc-title b", has_text=name)).first


def add_todo(pg, name, text):
    box = card(pg, name)
    box.locator("[data-add-stodo] input").fill(text)
    box.locator("[data-add-stodo] input").press("Enter")
    pg.wait_for_timeout(160)


with sync_playwright() as p:
    b = p.chromium.launch(args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 400, "height": 740}, device_scale_factor=2,
                        locale="ko-KR", timezone_id="Asia/Seoul")
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    pg.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
    pg.on("dialog", lambda d: d.accept())

    pg.goto(URL, wait_until="load")
    pg.wait_for_timeout(700)

    # 1) 상단 정리 · 버전
    check("버전 표시 1.3.1", pg.evaluate("document.documentElement.dataset.appVersion") == "1.3.1")
    check("명언 위 과목 칩 줄 제거", pg.evaluate("!!document.getElementById('subjStrip')") is False)
    check("상단 현재 과목 배지 있음", pg.locator("#subjNow #subjNowName").inner_text() == "자유공부",
          pg.locator("#subjNow").inner_text())
    q = pg.locator("#quoteText").inner_text()
    check("오늘의 명언 표시", len(q) > 4 and pg.locator("#quoteAuthor").inner_text().startswith("—"), q)
    js_src = (ROOT / "app" / "app.js").read_text(encoding="utf-8")
    qblock = js_src[js_src.index("const QUOTES = ["):js_src.index("const QUOTE_STEP")]
    quote_list = re.findall(r"\n    \['(.*?)', '(.*?)'\],", qblock)
    check("명언 목록 366개", len(quote_list) == 366, str(len(quote_list)))
    check("오늘 명언이 366선 중 하나", any(q == t for t, _ in quote_list), q)
    check("옛 자기수용 명언 없음", all("칼 로저스" not in t for t, _ in quote_list) and "칼 로저스" not in q)
    check("명언 카드에 366일 순환 표시", "366일" in pg.locator("#quoteSwitch").inner_text(),
          pg.locator("#quoteSwitch").inner_text())

    # 2) 탭 이름
    tabs = pg.locator("#tabs [data-tab]").all_inner_texts()
    check("하단 탭 = 캘린더·메모·과목·목표", tabs == ["캘린더", "메모", "과목", "목표"], str(tabs))

    # 3) 과목 탭 구조
    pg.locator('#tabs [data-tab="subject"]').click()
    pg.wait_for_timeout(250)
    check("과목 패널 열림", pg.locator("#panel-subject").is_visible())
    cards = pg.locator("#scardList .scard")
    check("기본 과목 3개 + 자유공부 카드", cards.count() == 4, f"{cards.count()}장")
    names = [x for x in pg.locator("#scardList .sc-title b").all_inner_texts()]
    check("카드 순서 = 과목들 … 자유공부(기본) 마지막",
          names[:3] == ["청소년문제론", "평생교육방법론", "수어"] and names[-1].startswith("자유공부"), str(names))
    first = card(pg, "청소년문제론")
    check("카드에 오늘 시간 표시", first.locator(".sc-time").inner_text().startswith("오늘 "),
          first.locator(".sc-time").inner_text())
    check("카드에 선택 토글", first.locator(".sc-pick").inner_text() == "이 과목으로 공부하기")
    check("카드에 삭제 ×", first.locator(".sc-del").count() == 1)
    check("자유공부 카드에는 삭제 없음", pg.locator("#scardList .scard.free .sc-del").count() == 0)

    # 4) 과목 추가
    pg.fill("#subjInput", "청소년상담론")
    pg.press("#subjInput", "Enter")
    pg.wait_for_timeout(250)
    check("과목 추가 후 카드 5장", pg.locator("#scardList .scard").count() == 5,
          str(pg.locator("#scardList .sc-title b").all_inner_texts()))
    newc = card(pg, "청소년상담론")
    check("추가한 과목이 바로 선택중", newc.locator(".sc-pick").inner_text() == "선택중")
    check("상단 배지도 청소년상담론", pg.locator("#subjNowName").inner_text() == "청소년상담론")

    # 5) 하위 할 일 추가 · 체크 · 삭제
    add_todo(pg, "청소년상담론", "5장 요약 읽기")
    add_todo(pg, "청소년상담론", "기출 1회독")
    rows = card(pg, "청소년상담론").locator(".stodos .st")
    check("할 일 2개 표시", rows.count() == 2, str(card(pg, "청소년상담론").locator(".stodos").inner_text()))
    check("진행률 0/2", card(pg, "청소년상담론").locator(".sc-count").inner_text() == "할 일 0/2")
    card(pg, "청소년상담론").locator(".stodos .st").first.locator(".box").click()
    pg.wait_for_timeout(200)
    check("첫 할 일 체크됨", "done" in (card(pg, "청소년상담론").locator(".stodos .st").first.get_attribute("class") or ""))
    check("진행률 1/2", card(pg, "청소년상담론").locator(".sc-count").inner_text() == "할 일 1/2")
    check("진행 바 50%", "50%" in (card(pg, "청소년상담론").locator(".sc-bar i").get_attribute("style") or ""),
          card(pg, "청소년상담론").locator(".sc-bar i").get_attribute("style"))

    # 접기/펼치기
    card(pg, "청소년상담론").locator(".sc-fold").click()
    pg.wait_for_timeout(150)
    check("카드 접힘", "closed" in (card(pg, "청소년상담론").get_attribute("class") or ""))
    check("접힌 카드 본문 숨김", not card(pg, "청소년상담론").locator(".stodos").is_visible())
    card(pg, "청소년상담론").locator(".sc-fold").click()
    pg.wait_for_timeout(150)
    check("카드 다시 펼쳐짐(할 일 유지)", card(pg, "청소년상담론").locator(".stodos .st").count() == 2)

    # 6) 타이머 적립 → 그 과목 카드 시간
    before = pg.locator("#subjNowName").inner_text()
    pg.click("#playBtn")
    pg.wait_for_timeout(2300)
    pg.click("#playBtn")
    pg.wait_for_timeout(200)
    t = active_term(pg)
    sid = t["activeSubject"]
    day_key = pg.evaluate("(() => { const d=new Date(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); })()")
    secs = (t["days"].get(day_key, {}).get("subjects", {}).get(sid, {}) or {}).get("seconds", 0)
    check("타이머가 고른 과목에 적립", secs >= 1, f"{secs:.1f}초 · {before}")
    check("카드 시간이 0분 아님", card(pg, "청소년상담론").locator(".sc-time").inner_text() != "오늘 0분",
          card(pg, "청소년상담론").locator(".sc-time").inner_text())
    check("할 일 체크는 적립과 무관하게 유지", card(pg, "청소년상담론").locator(".sc-count").inner_text() == "할 일 1/2")

    # 할 일 삭제
    card(pg, "청소년상담론").locator(".stodos .st").nth(1).locator(".del").click()
    pg.wait_for_timeout(200)
    check("할 일 삭제 후 1개", card(pg, "청소년상담론").locator(".stodos .st").count() == 1)
    check("진행률 1/1", card(pg, "청소년상담론").locator(".sc-count").inner_text() == "할 일 1/1")

    # 자유공부(기본) 할 일
    add_todo(pg, "자유공부", "자유공부 계획 정리")
    check("자유공부 카드에 할 일", pg.locator("#scardList .scard.free .stodos .st").count() == 1)
    pg.locator("#scardList .scard.free .sc-pick").click()
    pg.wait_for_timeout(200)
    check("자유공부로 전환", pg.locator("#subjNowName").inner_text() == "자유공부")
    check("자유공부 카드 선택중", pg.locator("#scardList .scard.free .sc-pick").inner_text() == "선택중")

    # 기본 과목으로 다시 (다크/라이트 스크린샷용)
    card(pg, "청소년문제론").locator(".sc-pick").click()
    pg.wait_for_timeout(200)

    # 7) 새로고침 후 유지
    pg.reload(wait_until="load")
    pg.wait_for_timeout(700)
    pg.locator('#tabs [data-tab="subject"]').click()
    pg.wait_for_timeout(250)
    check("새로고침 후 과목 카드 유지", pg.locator("#scardList .scard").count() == 5)
    check("새로고침 후 하위 할 일 유지", card(pg, "청소년상담론").locator(".stodos .st").count() == 1)
    check("새로고침 후 자유공부 할 일 유지", pg.locator("#scardList .scard.free .stodos .st").count() == 1)

    # 8) 학기 시트 · 학기별 분리 · 사용법/설정 버전
    pg.click("#termBtn")
    pg.wait_for_timeout(400)
    check("학기 시트에 '과목 탭 열기' 버튼", pg.locator("#termToSubjects").is_visible())
    pg.click("#termToSubjects")
    pg.wait_for_timeout(300)
    check("'과목 탭 열기'가 과목 탭으로 이동",
          not pg.locator("#sheet-term").evaluate("el => el.classList.contains('open')")
          and pg.locator('#tabs [data-tab="subject"]').evaluate("el => el.classList.contains('on')"))

    pg.click("#termBtn")
    pg.wait_for_timeout(350)
    pg.fill("#newTermYear", "2027")
    pg.select_option("#newTermHalf", "1학기")
    pg.click("#termAddBtn")
    pg.wait_for_timeout(400)
    pg.click("#sheet-term [data-close]")
    pg.wait_for_timeout(250)
    names = pg.locator("#scardList .sc-title b").all_inner_texts()
    check("새 학기는 과목·할 일이 빈 상태", names == ["자유공부 (기본)"], str(names))
    check("빈 과목 안내 문구", pg.locator("#scardList .sc-empty").count() == 1)

    pg.click("#termBtn")
    pg.wait_for_timeout(350)
    pg.locator("#termList .term-pick", has_text="2026-2학기").click()
    pg.wait_for_timeout(400)
    pg.click("#sheet-term [data-close]")
    pg.wait_for_timeout(250)
    check("학기 돌아오면 과목·할 일 그대로", card(pg, "청소년상담론").locator(".stodos .st").count() == 1
          and pg.locator("#scardList .scard").count() == 5)

    pg.click('[data-nav="guide"]')
    pg.wait_for_timeout(350)
    check("사용법 버전 v1.3.1", "v1.3.1" in pg.locator("#sheet-guide .note").inner_text())
    check("사용법에 과목 탭·할 일 안내", "할 일" in pg.locator("#sheet-guide").inner_text())
    pg.click("#sheet-guide [data-close]")
    pg.wait_for_timeout(250)
    pg.click('[data-nav="settings"]')
    pg.wait_for_timeout(350)
    check("설정에 버전 표시", "v1.3.1" in pg.locator("#savePath").inner_text(), pg.locator("#savePath").inner_text())
    pg.click("#sheet-settings [data-close]")
    pg.wait_for_timeout(250)
    pg.locator('#tabs [data-tab="subject"]').click()
    pg.wait_for_timeout(250)

    # 대표 스크린샷 — 검수 잔여 기록이 없는 새 컨텍스트에서 깔끔하게
    ctx_shot = b.new_context(viewport={"width": 400, "height": 740}, device_scale_factor=2,
                             locale="ko-KR", timezone_id="Asia/Seoul")
    sp = ctx_shot.new_page()
    sp.on("pageerror", lambda e: errors.append("pageerror(shot): " + str(e)))
    sp.goto(URL, wait_until="load")
    sp.wait_for_timeout(800)
    sp.locator('#tabs [data-tab="subject"]').click()
    sp.wait_for_timeout(300)
    add_todo(sp, "청소년문제론", "5장 요약 읽기")
    add_todo(sp, "청소년문제론", "기출 1회독")
    card(sp, "청소년문제론").locator(".stodos .st").first.locator(".box").click()
    sp.wait_for_timeout(300)
    card(sp, "청소년문제론").locator(".sc-pick").click()   # '선택중' 상태도 보이게
    sp.wait_for_timeout(2300)   # 토스트가 사라진 뒤
    sp.locator("#panel-subject").evaluate("el => { el.scrollTop = 0; }")
    sp.wait_for_timeout(400)
    shot_subj = OUT / "studymate-v131-subject.png"
    sp.screenshot(path=str(shot_subj))

    sp.click("#themeBtn")
    sp.wait_for_timeout(400)
    sp.screenshot(path=str(OUT / "studymate-v131-subject-dark.png"))
    sp.click("#themeBtn")
    sp.wait_for_timeout(300)

    sp.locator('#tabs [data-tab="cal"]').click()
    sp.wait_for_timeout(400)
    shot_home = OUT / "studymate-v131-home.png"
    sp.screenshot(path=str(shot_home))
    ctx_shot.close()

    # 9) 과목 삭제 → 기록 보존
    pg.locator('#tabs [data-tab="subject"]').click()
    pg.wait_for_timeout(200)
    card(pg, "청소년상담론").locator(".sc-del").click()
    pg.wait_for_timeout(300)
    check("과목 삭제 후 카드 4장", pg.locator("#scardList .scard").count() == 4)
    t = active_term(pg)
    kept = [v for k, v in (t["days"].get(day_key, {}).get("subjects", {}) or {}).items() if v.get("name") == "청소년상담론"]
    check("삭제해도 날짜별 공부 기록은 보존", len(kept) == 1 and kept[0].get("seconds", 0) >= 1,
          json.dumps(kept, ensure_ascii=False))

    # 10) v1.2.0 데이터 마이그레이션 (todos 없는 과목 + 할 일 탭 목록)
    old = {
        "version": 2,
        "settings": {"wage": 10320, "goalHours": 0, "theme": "light", "character": "husky",
                     "badge": "오늘도 화이팅", "accent": "sage", "ddayName": "기말", "ddayDate": "2026-12-08"},
        "terms": {"tOLD": {"id": "tOLD", "name": "2026-2학기",
                           "subjects": [{"id": "s1", "name": "청소년문제론", "created": 1}],
                           "days": {}, "total": {"seconds": 0, "earned": 0},
                           "activeSubject": "all", "created": 1}},
        "activeTerm": "tOLD",
        "memos": [], "todos": [{"id": "d1", "text": "기말 범위 정리", "done": False, "ts": 1},
                               {"id": "d2", "text": "도서관 책 반납", "done": True, "ts": 2}],
        "goals": [], "timer": {"running": False, "lastAt": None}
    }
    # 새 컨텍스트에서 앱 스크립트보다 먼저 v1.2.0 데이터를 심는다
    # (같은 탭에서 reload 하면 beforeunload 저장이 방금 심은 값을 덮어쓴다)
    ctx2 = b.new_context(viewport={"width": 400, "height": 740}, device_scale_factor=2,
                         locale="ko-KR", timezone_id="Asia/Seoul")
    pg2 = ctx2.new_page()
    pg2.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    pg2.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
    pg2.add_init_script("try { localStorage.setItem('studymate.v1', " + json.dumps(json.dumps(old)) + "); } catch (e) {}")
    pg2.goto(URL, wait_until="load")
    pg2.wait_for_timeout(800)
    pg2.locator('#tabs [data-tab="subject"]').click()
    pg2.wait_for_timeout(250)
    pg = pg2
    st = state(pg)
    term = st["terms"][st["activeTerm"]]
    check("예전 할 일이 자유공부 할 일로 이동", [x["text"] for x in term.get("freeTodos", [])] == ["기말 범위 정리", "도서관 책 반납"],
          json.dumps(term.get("freeTodos"), ensure_ascii=False))
    check("옛 todos 목록은 비워짐", st.get("todos") == [])
    check("todos 없던 과목 카드도 정상", card(pg, "청소년문제론").locator(".stodos .st-empty").count() == 1)
    check("이동한 할 일이 화면에 보임", pg.locator("#scardList .scard.free .stodos .st.done").count() == 1)

    # 11) 07:00 하루 경계 리셋 (가짜 시계로 06:59:50 → 07:00:10)
    from datetime import datetime, timedelta, timezone as tz
    kst = tz(timedelta(hours=9))
    ctx3 = b.new_context(viewport={"width": 400, "height": 740}, device_scale_factor=2,
                         locale="ko-KR", timezone_id="Asia/Seoul")
    pg3 = ctx3.new_page()
    pg3.on("pageerror", lambda e: errors.append("pageerror(clock): " + str(e)))
    pg3.clock.install(time=datetime(2026, 11, 30, 6, 59, 50, tzinfo=kst))
    pg3.goto(URL, wait_until="load")
    pg3.wait_for_timeout(500)
    pg3.click("#playBtn")
    pg3.clock.fast_forward(20000)          # 07:00:10 — 경계를 넘긴다
    pg3.wait_for_timeout(400)
    clock_txt = pg3.locator("#miniTime").inner_text()
    pg3.click("#playBtn")                  # 일시정지 → 즉시 저장
    pg3.wait_for_timeout(300)
    st3 = state(pg3)
    term3 = st3["terms"][st3["activeTerm"]]
    prev = term3["days"].get("2026-11-29", {})
    newd = term3["days"].get("2026-11-30", {})
    check("07:00 경계: 전날(11/29)에 새벽 공부 정산", (prev.get("seconds") or 0) >= 9, str(prev.get("seconds")))
    new_secs = (newd or {}).get("seconds") or 0
    check("07:00 경계: 새 날(11/30)은 0부터 다시", newd is not None and 5 <= new_secs < 15,
          f"{new_secs:.1f}초 · 화면 {clock_txt}")

    pg3.locator('#tabs [data-tab="cal"]').click()
    pg3.wait_for_timeout(200)
    base_q = pg3.locator("#quoteText").inner_text()
    pg3.click("#quoteNext")
    pg3.wait_for_timeout(300)
    next_q = pg3.locator("#quoteText").inner_text()
    check("↻를 누르면 그날 다른 명언", next_q != base_q and len(next_q) > 4, f"{base_q} → {next_q}")
    pg3.reload(wait_until="load")
    pg3.wait_for_timeout(900)
    check("↻ 선택은 그날 안에서 유지", pg3.locator("#quoteText").inner_text() == next_q,
          pg3.locator("#quoteText").inner_text())

    b.close()

print()
print("스크린샷:", shot_home, "/", shot_subj)
if errors:
    print("콘솔/페이지 오류:", *errors, sep="\n  ")
print("결과:", "ALL PASS" if not fails and not errors else f"실패 {len(fails)}건 / 오류 {len(errors)}건")
SRV.shutdown()
sys.exit(0 if not fails and not errors else 1)
