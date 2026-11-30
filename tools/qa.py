#!/usr/bin/env python3
"""공부메이트 StudyMate — 시각·기능 검수 스크립트 (Playwright).

390×720 뷰포트에서 주요 화면을 촬영하고 기능 값을 콘솔에 찍는다.
사용법:  python3 tools/qa.py [출력폴더]
"""
import pathlib
import sys
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]
APP = (ROOT / "app" / "index.html").resolve()
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / ".." / "browser"
OUT.mkdir(parents=True, exist_ok=True)

errors = []


def snap(pg, name):
    path = OUT / f"sm-{name}.png"
    pg.screenshot(path=str(path))
    print(f"shot {path.name}")


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--no-sandbox", "--allow-file-access-from-files"])
        ctx = browser.new_context(
            viewport={"width": 390, "height": 720},
            device_scale_factor=2,
            locale="ko-KR",
            timezone_id="Asia/Seoul",
        )
        pg = ctx.new_page()
        pg.on("console", lambda m: (errors.append(m.text) if m.type == "error" else None))
        pg.on("pageerror", lambda e: errors.append(str(e)))

        pg.goto(APP.as_uri())
        pg.wait_for_timeout(700)
        snap(pg, "01-home")

        # 1) 타이머 시작 → 금액 상승
        pg.click("#playBtn")
        pg.wait_for_timeout(3200)
        earned = pg.inner_text("#earned")
        clock = pg.inner_text("#clock")
        pct = pg.inner_text("#pctText")
        print("after start:", clock.replace("\n", " "), earned, pct)
        snap(pg, "02-running")

        # 2) 캐릭터 이동 확인
        pos = pg.evaluate("document.getElementById('walker').style.left")
        print("walker left:", pos)

        pg.click("#playBtn")
        pg.wait_for_timeout(300)

        # 3) 다크
        pg.click("#themeBtn")
        pg.wait_for_timeout(450)
        snap(pg, "03-dark")
        pg.click("#themeBtn")
        pg.wait_for_timeout(300)

        # 4) 접기 / 펼치기
        pg.click("#foldBtn")
        pg.wait_for_timeout(450)
        snap(pg, "04-folded")
        pg.click("#miniOpen")
        pg.wait_for_timeout(450)

        # 5) 꾸미기
        pg.click('[data-nav="deco"]')
        pg.wait_for_timeout(450)
        snap(pg, "05-deco")
        pg.click('[data-char="rabbit"]')
        pg.click('[data-accent="peach"]')
        pg.wait_for_timeout(500)
        snap(pg, "06-deco-peach")
        pg.click('#sheet-deco .back')
        pg.wait_for_timeout(400)
        snap(pg, "07-home-rabbit")

        # 6) 캘린더 · 일정 · 메모
        pg.click(".cell.today")
        pg.fill("#ddEventInput", "기말고사 12/8")
        pg.click("#ddAddForm button")
        pg.fill("#ddMemo", "오늘은 평생교육론 3장 복습")
        pg.wait_for_timeout(300)
        snap(pg, "08-calendar")

        # 7) 메모 탭
        pg.click('[data-tab="memo"]')
        pg.wait_for_timeout(250)
        pg.fill("#memoInput", "수어통역사 실습 과제 마감 금요일")
        pg.click("#memoForm .send")
        pg.wait_for_timeout(250)
        pg.fill("#memoInput", "HSP 키트 표지 색 다시 보기")
        pg.click("#memoForm .send")
        pg.wait_for_timeout(300)
        snap(pg, "09-memo")

        # 8) 할 일
        pg.click('[data-tab="todo"]')
        pg.wait_for_timeout(250)
        for t in ["평생교육론 3장 읽기", "청소년상담 기출 1회", "블로그 글 다듬기"]:
            pg.fill("#todoInput", t)
            pg.click("#todoForm .send")
            pg.wait_for_timeout(120)
        pg.click('[data-toggle-todo]')
        pg.wait_for_timeout(250)
        snap(pg, "10-todo")

        # 9) 목표
        pg.click('[data-tab="goal"]')
        pg.wait_for_timeout(250)
        pg.fill("#goalTitle", "무선 이어폰")
        pg.fill("#goalAmount", "120000")
        pg.click("#goalForm button")
        pg.fill("#goalTitle", "겨울 코트")
        pg.fill("#goalAmount", "250000")
        pg.click("#goalForm button")
        pg.wait_for_timeout(350)
        snap(pg, "11-goal")

        # 9-2) 목표 시간 모드 전환 확인
        pg.click('[data-nav="settings"]')
        pg.wait_for_timeout(350)
        pg.click('[data-goal-mode="goal"]')
        pg.wait_for_timeout(400)
        pg.click('#sheet-settings .back')
        pg.wait_for_timeout(350)
        snap(pg, "11b-goal-mode")
        pg.click('[data-nav="settings"]')
        pg.wait_for_timeout(300)
        pg.click('[data-goal-mode="free"]')
        pg.wait_for_timeout(300)
        pg.click('#sheet-settings .back')
        pg.wait_for_timeout(250)

        # 10) 설정
        pg.click('[data-nav="settings"]')
        pg.wait_for_timeout(450)
        snap(pg, "12-settings")
        pg.click('#sheet-settings .back')
        pg.wait_for_timeout(350)

        # 11) 사용법
        pg.click('[data-nav="guide"]')
        pg.wait_for_timeout(450)
        snap(pg, "13-guide")
        pg.click('#sheet-guide .back')

        # 12) 저장 확인
        stored = pg.evaluate("localStorage.getItem('studymate.v1')")
        print("localStorage bytes:", len(stored or ""))
        print("goals:", pg.evaluate("JSON.parse(localStorage.getItem('studymate.v1')).goals.length"))

        # 13) 다크 + 캘린더
        pg.click("#themeBtn")
        pg.click('[data-tab="cal"]')
        pg.wait_for_timeout(450)
        snap(pg, "14-dark-calendar")

        print("errors:", errors if errors else "none")
        browser.close()


if __name__ == "__main__":
    main()
