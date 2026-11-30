#!/usr/bin/env python3
"""공부메이트 v1.3.1 — 배포된 실제 URL 검수 (GitHub Pages + 서비스 워커).

확인
 1. 라이브 index.html 이 data-app-version="1.3.1"
 2. 하단 탭 캘린더·메모·과목·목표, 과목 칩 줄 없음, 상단 과목 배지
 3. 과목 카드 + 하위 할 일 추가·체크, 새로고침 후 유지
 4. 서비스 워커 캐시 이름 studymate-v5
 5. 콘솔/페이지 오류 0
사용법: python3 tools/qa-live-v131.py
"""
import pathlib
import sys

from playwright.sync_api import sync_playwright

URL = "https://jimingim993-hash.github.io/studymate-widget/"
OUT = pathlib.Path(__file__).resolve().parents[1].parent / "browser"
OUT.mkdir(parents=True, exist_ok=True)

errors = []
fails = []


def check(name, cond, detail=""):
    print(("PASS  " if cond else "FAIL  ") + name + (("  " + detail) if detail else ""))
    if not cond:
        fails.append(name)


with sync_playwright() as p:
    b = p.chromium.launch(args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 400, "height": 740}, device_scale_factor=2,
                        locale="ko-KR", timezone_id="Asia/Seoul")
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    pg.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
    pg.on("dialog", lambda d: d.accept())

    pg.goto(URL, wait_until="load")
    pg.wait_for_timeout(1800)          # 서비스 워커가 v4 로 넘어올 시간
    pg.reload(wait_until="load")
    pg.wait_for_timeout(1200)

    check("라이브 버전 1.3.1", pg.evaluate("document.documentElement.dataset.appVersion") == "1.3.1",
          pg.evaluate("document.documentElement.dataset.appVersion"))
    check("과목 칩 줄 없음", pg.evaluate("!!document.getElementById('subjStrip')") is False)
    tabs = pg.locator("#tabs [data-tab]").all_inner_texts()
    check("하단 탭 = 캘린더·메모·과목·목표", tabs == ["캘린더", "메모", "과목", "목표"], str(tabs))
    check("명언 카드 표시", len(pg.locator("#quoteText").inner_text()) > 4)
    check("라이브 명언 366일 순환 표시", "366일" in pg.locator("#quoteSwitch").inner_text(),
          pg.locator("#quoteSwitch").inner_text())
    check("상단 현재 과목 배지", pg.locator("#subjNow").is_visible())

    pg.locator('#tabs [data-tab="subject"]').click()
    pg.wait_for_timeout(400)
    check("과목 카드 3개 + 자유공부", pg.locator("#scardList .scard").count() == 4,
          str(pg.locator("#scardList .sc-title b").all_inner_texts()))

    # 라이브에서도 과목 추가 → 하위 할 일 → 새로고침 유지
    pg.fill("#subjInput", "청소년상담론")
    pg.press("#subjInput", "Enter")
    pg.wait_for_timeout(300)
    newc = pg.locator("#scardList .scard").filter(has=pg.locator(".sc-title b", has_text="청소년상담론")).first
    newc.locator("[data-add-stodo] input").fill("5장 요약 읽기")
    newc.locator("[data-add-stodo] input").press("Enter")
    pg.wait_for_timeout(300)
    check("과목 추가 + 하위 할 일", newc.locator(".stodos .st").count() == 1,
          newc.locator(".stodos").inner_text())
    newc.locator(".stodos .st .box").click()
    pg.wait_for_timeout(300)
    check("할 일 체크", newc.locator(".sc-count").inner_text() == "할 일 1/1")

    pg.reload(wait_until="load")
    pg.wait_for_timeout(1400)
    pg.locator('#tabs [data-tab="subject"]').click()
    pg.wait_for_timeout(400)
    again = pg.locator("#scardList .scard").filter(has=pg.locator(".sc-title b", has_text="청소년상담론")).first
    check("새로고침 후에도 유지", again.locator(".stodos .st.done").count() == 1)

    caches = pg.evaluate("caches.keys()")
    check("서비스 워커 캐시 studymate-v5", "studymate-v5" in caches, str(caches))

    pg.screenshot(path=str(OUT / "studymate-v131-live-subject.png"))
    b.close()

print()
if errors:
    print("콘솔/페이지 오류:", *errors, sep="\n  ")
print("결과:", "ALL PASS" if not fails and not errors else f"실패 {len(fails)}건 / 오류 {len(errors)}건")
sys.exit(0 if not fails and not errors else 1)
