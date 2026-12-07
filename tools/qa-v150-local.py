#!/usr/bin/env python3
"""공부메이트 v1.5.0 검수 — 6개 모드 · 디자인 · 학교/취업/공시/직장 · 사진 두 장 · 내 글꼴 · 미니 탭

실제 Chromium(Playwright)으로 로컬 app/ 를 열어 확인하고, 모드별 스크린샷을 남긴다.
실행: python3 tools/qa-v150-local.py [출력폴더]
"""
import json
import pathlib
import sys
import threading
import time
from datetime import datetime
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent / "app"
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path("/workspace/downloads")
OUT.mkdir(parents=True, exist_ok=True)
PORT = 8791
FIXED = "2026-12-07T14:10:00"     # 월요일 오후 — 수업·교시 카운트다운이 보이는 시각
FONT = pathlib.Path("/workspace/NanumGothic-Regular.ttf")

errors = []
ok = True


def check(name, cond, detail=""):
    global ok
    ok = ok and bool(cond)
    print(("PASS" if cond else "FAIL"), "—", name, detail)


def make_photos():
    paths = []
    for i, col in enumerate([(240, 200, 170), (200, 220, 205)]):
        img = Image.new("RGB", (500, 500), (255, 255, 255))
        d = ImageDraw.Draw(img)
        d.ellipse((90, 60, 410, 440), fill=col, outline=(70, 62, 55), width=10)
        d.ellipse((175, 190, 235, 250), fill=(60, 52, 48))
        d.ellipse((265, 190, 325, 250), fill=(60, 52, 48))
        d.arc((190, 270, 310, 360), 20, 160, fill=(150, 95, 88), width=10)
        p = OUT / f"v150-char-{i + 1}.png"
        img.save(p)
        paths.append(p)
    return paths


def day(seconds, subjects):
    return {"seconds": seconds, "earned": seconds * 10320 / 3600, "memo": "", "events": [],
            "firstStart": "09:12", "subjects": subjects}


def state(mode):
    d_today = day(5400, {"s1": {"name": "청소년문제론", "seconds": 3600, "earned": 10320},
                         "s2": {"name": "평생교육방법론", "seconds": 1200, "earned": 3440}})
    base = {
        "version": 2, "updatedAt": int(time.time() * 1000),
        "settings": {"wage": 10320, "goalHours": 3, "ddayName": "기말", "ddayDate": "2026-12-18",
                     "theme": "light", "character": "doodleDog", "badge": "오늘도 화이팅",
                     "accent": "sage", "dayStart": 7, "mode": mode, "modeChosen": True,
                     "accentPreset": True},
        "terms": {"t1": {"id": "t1", "name": "2026-2학기", "activeSubject": "all",
                         "created": 1, "renamedAt": 0,
                         "total": {"seconds": 5400, "earned": 15480},
                         "subjects": [
                             {"id": "s1", "name": "청소년문제론", "created": 1, "todos": []},
                             {"id": "s2", "name": "평생교육방법론", "created": 1, "todos": []},
                             {"id": "s3", "name": "수어", "created": 1, "todos": []},
                         ],
                         "freeTodos": [{"id": "td1", "text": "기말 3장 요약", "done": False,
                                        "created": 1, "day": "2026-12-07"}],
                         "days": {
                             "2026-12-04": day(1800, {}),
                             "2026-12-05": day(4200, {"s1": {"name": "청소년문제론", "seconds": 4200, "earned": 12040}}),
                             "2026-12-06": day(3600, {"s2": {"name": "평생교육방법론", "seconds": 3600, "earned": 10320}}),
                             "2026-12-07": d_today,
                         }}},
        "activeTerm": "t1", "memos": [], "goals": [],
        "timer": {"running": False, "lastAt": None, "runningChangedAt": 0, "ownerId": ""},
    }
    md = {"college": {"at": 0, "classes": [], "assignments": [], "grades": []},
          "high": {"at": 0, "lessons": {}, "plans": [], "mocks": [],
                   "school": {"name": "", "code": "", "office": ""}, "meals": {}},
          "job": {"at": 0, "apps": [], "certs": []},
          "exam": {"at": 0, "exams": [], "goals": {}, "targets": {}, "scores": []},
          "worker": {"at": 0, "workStart": "09:00", "workEnd": "18:00", "workDays": [1, 2, 3, 4, 5],
                     "tasks": [], "projects": [], "schedules": []}}
    if mode == "college":
        md["college"] = {"at": 1, "classes": [
            {"id": "c1", "name": "청소년문제론", "day": 1, "start": "09:00", "end": "10:30", "room": "공학관 302"},
            {"id": "c2", "name": "평생교육방법론", "day": 1, "start": "11:00", "end": "12:30", "room": "인문관 105"},
            {"id": "c3", "name": "수어", "day": 1, "start": "13:00", "end": "14:50", "room": "특수교육관 B1"},
            {"id": "c4", "name": "청소년상담", "day": 2, "start": "10:00", "end": "11:30", "room": "공학관 201"},
            {"id": "c5", "name": "평생교육실습", "day": 3, "start": "15:00", "end": "17:00", "room": "실습실 2"},
        ], "assignments": [
            {"id": "a1", "title": "청소년문제론 3장 요약", "kind": "과제", "due": "2026-12-09"},
            {"id": "a2", "title": "평생교육방법론 발표자료", "kind": "과제", "due": "2026-12-11"},
            {"id": "a3", "title": "청소년상담 기말", "kind": "시험", "due": "2026-12-18"},
        ], "grades": [
            {"id": "g1", "name": "청소년문제론", "credits": 3, "grade": "A+"},
            {"id": "g2", "name": "평생교육방법론", "credits": 3, "grade": "B+"},
            {"id": "g3", "name": "수어", "credits": 2, "grade": "A"},
        ]}
    elif mode == "high":
        md["high"].update({"at": 1,
            "lessons": {"2026-12-07": {"p5": "수학", "p6": "영어", "p7": "국어", "y1": "자습"}},
            "plans": [{"id": "p1", "text": "수학 3단원 오답 정리", "done": False, "day": "2026-12-07", "created": 1},
                      {"id": "p2", "text": "영어 단어 100개", "done": True, "day": "2026-12-07", "created": 1}],
            "mocks": [{"id": "m1", "name": "2026 9월 모평", "date": "2026-12-11"},
                      {"id": "m2", "name": "2027 수능", "date": "2027-11-18"}],
            "school": {"name": "대구대학교사범대학부설고등학교", "code": "", "office": ""}})
    elif mode == "job":
        md["job"] = {"at": 1, "apps": [
            {"id": "j1", "company": "카카오엔터테인먼트", "role": "콘텐츠 기획", "stage": "1차", "status": "진행 중",
             "nextAt": "2026-12-07T15:20", "essay": "지원 동기: 콘텐츠로 사람을 잇는 일", "interview": "갈등 해결 경험", "salary": ""},
            {"id": "j2", "company": "네이버웹툰", "role": "서비스 운영", "stage": "서류", "status": "진행 중",
             "nextAt": "", "essay": "", "interview": "", "salary": ""},
            {"id": "j3", "company": "대구사회복지관", "role": "사회복지사", "stage": "최종", "status": "합격",
             "nextAt": "", "essay": "", "interview": "", "salary": "3,200만원"},
        ], "certs": [{"id": "ce1", "name": "청소년상담사 3급", "date": "2026-12-20", "target": 70},
                    {"id": "ce2", "name": "수어통역사", "date": "2027-02-14", "target": 80}]}
    elif mode == "exam":
        md["exam"] = {"at": 1, "exams": [
            {"id": "e1", "name": "지방직 9급", "kind": "원서접수", "date": "2026-12-15"},
            {"id": "e2", "name": "지방직 9급", "kind": "필기", "date": "2027-01-10"},
            {"id": "e3", "name": "지방직 9급", "kind": "면접", "date": "2027-02-20"},
        ], "goals": {"청소년문제론": 2, "평생교육방법론": 1, "수어": 0.5},
           "targets": {"청소년문제론": 90, "평생교육방법론": 85, "수어": 80},
           "scores": [
               {"id": "sc1", "name": "9월 모평", "date": "2026-09-10", "s": {"청소년문제론": 70, "평생교육방법론": 72, "수어": 68}},
               {"id": "sc2", "name": "11월 모평", "date": "2026-11-12", "s": {"청소년문제론": 78, "평생교육방법론": 74, "수어": 81}},
           ]}
    elif mode == "worker":
        md["worker"] = {"at": 1, "workStart": "09:00", "workEnd": "22:00", "workDays": [1, 2, 3, 4, 5],
                        "tasks": [{"id": "t1", "text": "주간 보고서 초안", "done": False, "created": 1},
                                  {"id": "t2", "text": "팀 미팅 자료 정리", "done": True, "created": 1}],
                        "projects": [{"id": "pr1", "name": "연말 캠페인 기획안", "due": "2026-12-12"},
                                     {"id": "pr2", "name": "4분기 실적 보고", "due": "2026-12-24"}],
                        "schedules": [{"id": "sc1", "date": "2026-12-09", "kind": "연차", "text": "오후 반차"},
                                      {"id": "sc2", "date": "2026-12-10", "kind": "미팅", "text": "3시 팀 미팅"}]}
    base["modeData"] = md
    return base


def visible_tabs(pg):
    return pg.evaluate("""() => [...document.querySelectorAll('#tabs [data-tab]')]
        .filter(b => !b.hidden && getComputedStyle(b).display !== 'none').map(b => b.textContent.trim())""")


def main():
    photos = make_photos()
    handler = lambda *a, **k: SimpleHTTPRequestHandler(*a, directory=str(ROOT), **k)
    srv = ThreadingHTTPServer(("127.0.0.1", PORT), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{PORT}/index.html"

    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--no-sandbox"])

        def open_state(st, width=400, height=740, touch=False):
            """localStorage 를 '앱 스크립트보다 먼저' 심고 연다 — beforeunload 저장에 덮이지 않게."""
            ctx = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=2,
                                      locale="ko-KR", timezone_id="Asia/Seoul", has_touch=touch,
                                      is_mobile=touch, service_workers="block")
            if st is not None:
                js = "try{localStorage.setItem('studymate.v1', %s)}catch(e){}" % json.dumps(json.dumps(st))
                ctx.add_init_script(js)
            pg = ctx.new_page()
            pg.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
            pg.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
            pg.clock.install(time=FIXED)
            pg.goto(url, wait_until="load")
            pg.wait_for_timeout(1200)
            return ctx, pg

        # ── 1) 첫 실행: 모드 고르기 ──
        ctx, pg = open_state(None)
        check("첫 실행 — 모드 고르기 시트가 열림", pg.evaluate("document.querySelector('#sheet-mode').classList.contains('open')"))
        cards = pg.evaluate("[...document.querySelectorAll('#modeList [data-mode]')].map(b => b.dataset.mode)")
        check("모드 6종(일반·대학생·고등학생·취준생·공시생·직장인)", cards == ["general", "college", "high", "job", "exam", "worker"], str(cards))
        pg.click("#modeLater")
        pg.wait_for_timeout(300)
        check("'나중에' → 일반 모드로 시작", pg.evaluate("document.documentElement.dataset.mode") == "general")
        ctx.close()

        # ── 2) 모드별 화면 + 스크린샷 ──
        accents = {}
        want_tabs = {
            "general": ["캘린더", "메모", "과목", "목표"],
            "college": ["학교", "캘린더", "메모", "과목"],
            "high": ["학교", "캘린더", "메모"],
            "job": ["취업", "캘린더", "메모"],
            "exam": ["공시", "캘린더", "메모", "과목"],
            "worker": ["직장", "캘린더", "메모"]}
        for mode in ["general", "college", "high", "job", "exam", "worker"]:
            ctx, pg = open_state(state(mode))
            check(f"{mode} — 모드 적용", pg.evaluate("document.documentElement.dataset.mode") == mode)
            accents[mode] = pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()")
            check(f"{mode} — 모드 전용 탭", visible_tabs(pg) == want_tabs[mode], str(visible_tabs(pg)))
            pg.screenshot(path=str(OUT / f"v150-mode-{mode}-desktop.png"))
            ctx.close()
            ctx2, pg2 = open_state(state(mode), 390, 844, touch=True)
            pg2.screenshot(path=str(OUT / f"v150-mode-{mode}-mobile.png"))
            ctx2.close()
        check("6개 모드 악센트가 모두 다름", len(set(accents.values())) == 6, str(accents))

        # ── 3) 일반 모드: 연속 일 배지 ──
        ctx, pg = open_state(state("general"))
        check("연속 ○일 배지", pg.evaluate("document.querySelector('#streakBadge').hidden") is False
              and "연속" in pg.inner_text("#streakBadge"), pg.inner_text("#streakBadge"))
        ctx.close()

        # ── 4) 대학생: 주간 시간표·카운트다운·과제·학점 (v1.5.1 격자) ──
        ctx, pg = open_state(state("college"))
        now_main = pg.inner_text("#modeNowMain")
        check("대학생 — 지금 수업 끝까지 카운트다운", "수어" in now_main and "끝까지" in now_main, now_main)
        check("대학생 — 주간 격자 시간표", pg.evaluate("document.querySelectorAll('.wk-blk').length") == 5,
              str(pg.evaluate("document.querySelectorAll('.wk-blk').length")))
        pg.click('[data-act="class-form-toggle"]')
        pg.wait_for_timeout(300)
        pg.fill('[data-form="class"] input[name="name"]', "야간상담실습")
        pg.select_option('[data-form="class"] select[name="day"]', "1")
        pg.fill('[data-form="class"] input[name="start"]', "19:00")
        pg.fill('[data-form="class"] input[name="end"]', "21:30")
        pg.fill('[data-form="class"] input[name="room"]', "상담실")
        pg.click('[data-form="class"] button[type="submit"]')
        pg.wait_for_timeout(600)
        check("대학생 — 밤 9시 넘는 수업은 거절", pg.evaluate("document.querySelectorAll('.wk-blk').length") == 5)
        pg.fill('[data-form="class"] input[name="name"]', "야간상담실습")
        pg.fill('[data-form="class"] input[name="start"]', "19:00")
        pg.fill('[data-form="class"] input[name="end"]', "21:00")
        pg.fill('[data-form="class"] input[name="room"]', "상담실")
        pg.click('[data-form="class"] button[type="submit"]')
        pg.wait_for_timeout(700)
        check("대학생 — 수업 추가(21:00까지)", "야간상담실습" in pg.inner_text("#panel-school"))
        pg.click('[data-col-view="gpa"]')
        pg.wait_for_timeout(400)
        gpa = pg.inner_text(".gpa-sum")
        check("대학생 — 학점 평균 자동 계산 (A+3·B+3·A2 = 4.00)", "4.00" in gpa, gpa)
        pg.fill('[data-form="grade"] input[name="name"]', "수어통역실습")
        pg.fill('[data-form="grade"] input[name="credits"]', "2")
        pg.select_option('[data-form="grade"] select[name="grade"]', "A+")
        pg.click('[data-form="grade"] button[type="submit"]')
        pg.wait_for_timeout(600)
        check("대학생 — 학점 추가 후 평점 갱신 (4.10)", "4.10" in pg.inner_text(".gpa-sum"), pg.inner_text(".gpa-sum"))
        pg.click('[data-col-view="task"]')
        pg.wait_for_timeout(400)
        panel = pg.inner_text("#panel-school")
        check("대학생 — 과제·시험 D-day 정렬", "D-2" in panel and "D-11" in panel)
        ctx.close()

        # ── 5) 고등학생 ──
        ctx, pg = open_state(state("high"))
        now_main = pg.inner_text("#modeNowMain")
        check("고등학생 — N교시 끝까지 카운트다운", "5교시" in now_main and "끝까지" in now_main, now_main)
        check("고등학생 — 주간 교시표 칸", pg.evaluate("document.querySelectorAll('.hg-cell').length") >= 40)
        pg.click('[data-high-view="plan"]')
        pg.wait_for_timeout(400)
        pg.fill('[data-form="plan"] input[name="text"]', "오늘 영어 듣기 1회")
        pg.click('[data-form="plan"] button[type="submit"]')
        pg.wait_for_timeout(600)
        check("고등학생 — 오늘 계획 추가", "오늘 영어 듣기 1회" in pg.inner_text("#panel-school"))
        pg.click('[data-high-view="mock"]')
        pg.wait_for_timeout(400)
        check("고등학생 — 모의고사 D-day", "2027 수능" in pg.inner_text("#panel-school"))
        pg.click('[data-high-view="meal"]')
        pg.wait_for_timeout(500)
        check("고등학생 — 급식 API 제한 시 안전한 안내", "나이스 인증키" in pg.inner_text("#panel-school"))
        ctx.close()

        # ── 6) 취준생 ──
        ctx, pg = open_state(state("job"))
        check("취준생 — 지원 현황 렌더", "카카오엔터테인먼트" in pg.inner_text("#panel-job"))
        pg.click('[data-act="app-stage"][data-id="j1"]')
        pg.wait_for_timeout(500)
        check("취준생 — 단계 토글(1차→2차)", "2차" in pg.inner_text('[data-act="app-stage"][data-id="j1"]'))
        pg.click('[data-act="app-status"][data-id="j2"]')
        pg.wait_for_timeout(500)
        check("취준생 — 결과 토글(진행 중→합격)", "합격" in pg.inner_text('[data-act="app-status"][data-id="j2"]'))
        pg.fill('[data-app-next="j1"]', "2026-12-07T14:55")
        pg.dispatch_event('[data-app-next="j1"]', "change")
        pg.wait_for_timeout(21500)
        check("취준생 — 면접 1시간 전 알림", "면접" in pg.inner_text("#toast") or "일정" in pg.inner_text("#toast"), pg.inner_text("#toast"))
        check("취준생 — 자격증 D-day", "청소년상담사 3급" in pg.inner_text("#panel-job"))
        ctx.close()

        # ── 7) 공시생 ──
        ctx, pg = open_state(state("exam"))
        ip = pg.inner_text("#panel-exam")
        check("공시생 — 시험 일정 D-day", "지방직 9급" in ip and "D-8" in ip)
        check("공시생 — 지난번 대비 등락", "+23" in ip, ip[:500])
        check("공시생 — 가장 약한 과목 표시", "가장 약한 과목" in ip and "평생교육방법론" in ip)
        check("공시생 — 목표 점수까지 남은 점수", "목표 90" in ip and "점 남음" in ip)
        pg.fill('[data-score="sc2"][data-subj="평생교육방법론"]', "88")
        pg.dispatch_event('[data-score="sc2"][data-subj="평생교육방법론"]', "change")
        pg.wait_for_timeout(700)
        check("공시생 — 점수 수정 시 합계 갱신", "+37" in pg.inner_text("#panel-exam"), pg.inner_text(".score-sum"))
        ctx.close()

        # ── 8) 직장인 ──
        ctx, pg = open_state(state("worker"))
        now_main = pg.inner_text("#modeNowMain")
        check("직장인 — 퇴근까지 남은 시간", "퇴근까지" in now_main, now_main)
        check("직장인 — 오늘 집중/번 돈", "오늘 집중" in pg.inner_text("#modeNowSub"), pg.inner_text("#modeNowSub"))
        pg.fill('[data-form="task"] input[name="text"]', "발표 리허설")
        pg.click('[data-form="task"] button[type="submit"]')
        pg.wait_for_timeout(600)
        check("직장인 — 업무 할 일 추가", "발표 리허설" in pg.inner_text("#panel-work"))
        check("직장인 — 프로젝트 마감 D-day", "연말 캠페인 기획안" in pg.inner_text("#panel-work"))
        pg.evaluate("document.body.classList.add('collapsed')")
        pg.wait_for_timeout(400)
        mini = pg.inner_text("#miniInfo")
        check("미니 탭 — 집중 시간 표시", "집중" in mini, mini)
        check("미니 탭 — 퇴근 카운트다운", ":" in pg.inner_text("#miniTime"), pg.inner_text("#miniTime"))
        pg.screenshot(path=str(OUT / "v150-mini-worker.png"))
        ctx.close()

        # ── 9) 사진 두 장 + 내 글꼴 ──
        ctx, pg = open_state(state("general"))
        pg.click("#menu [data-nav='deco']")
        pg.wait_for_timeout(400)
        pg.set_input_files("#charFile", str(photos[0]))
        pg.wait_for_timeout(1500)
        check("사진 1장 — 캐릭터 적용", pg.evaluate("!!document.querySelector('.walker img.char-photo')"))
        pg.set_input_files("#charFile2", str(photos[1]))
        pg.wait_for_timeout(1800)
        check("사진 2장 — 번갈아 움직이는 애니메이션", pg.evaluate("!!document.querySelector('.walker .char2 img:nth-child(2)')"))
        check("사진 2장 — 꾸미기 칸 표시", pg.evaluate("[...document.querySelectorAll('#charList [data-char]')].some(b => b.dataset.char === 'custom2')"))
        pg.screenshot(path=str(OUT / "v150-two-photos.png"))
        if FONT.exists():
            pg.set_input_files("#fontFile", str(FONT))
            pg.wait_for_timeout(2000)
            check("내 글꼴 — 업로드 후 전체 적용", pg.evaluate("document.documentElement.classList.contains('has-custom-font')"))
            check("내 글꼴 — 이름 표시", "NanumGothic" in pg.inner_text("#fontName"), pg.inner_text("#fontName"))
            pg.screenshot(path=str(OUT / "v150-custom-font.png"))
        ctx.close()

        # ── 10) 기존 주간 리포트 PDF ──
        ctx, pg = open_state(state("college"))
        pg.click("#menu [data-nav='settings']")
        pg.wait_for_timeout(500)
        pg.click('.set-fold-head[data-fold="record"]')
        pg.wait_for_timeout(500)
        popups = []
        pg.on("popup", lambda pp: popups.append(pp))
        pg.click('[data-report="week"]')
        pg.wait_for_timeout(2500)
        check("주간 리포트 PDF — 리포트 화면 열림", len(popups) > 0)
        if popups:
            ptxt = popups[0].content()
            check("주간 리포트 — 공부메이트 리포트 내용", "공부메이트" in ptxt and ("주간" in ptxt))
            popups[0].close()
        ctx.close()

        # ── 11) 콘솔 오류 0건 ──
        check("콘솔 오류 0건", len(errors) == 0, "; ".join(errors[:8]))
        browser.close()
    srv.shutdown()
    print("\n" + ("ALL PASS" if ok else "SOME FAILED"))
    print("screenshots:", OUT)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
