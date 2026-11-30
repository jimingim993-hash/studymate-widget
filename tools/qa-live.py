#!/usr/bin/env python3
"""배포된 실제 URL 검수 — 오늘의 공부 명언이 라이브 페이지에서 뜨고, 07:00에 바뀌는지.
사용법: python3 tools/qa-live.py
"""
import pathlib
from playwright.sync_api import sync_playwright

URL = "https://jimingim993-hash.github.io/studymate-widget/"
OUT = pathlib.Path(__file__).resolve().parents[1].parent / "browser"
OUT.mkdir(parents=True, exist_ok=True)
errors = []


def quote(pg):
    return (pg.inner_text("#quoteText"), pg.inner_text("#quoteAuthor"), pg.inner_text("#quoteSwitch"))


with sync_playwright() as p:
    b = p.chromium.launch(args=["--no-sandbox"])

    # 1) 라이브 페이지 · 라이트 / 다크
    ctx = b.new_context(viewport={"width": 400, "height": 740}, device_scale_factor=2,
                        locale="ko-KR", timezone_id="Asia/Seoul")
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    pg.goto(URL, wait_until="load")
    pg.wait_for_timeout(1500)  # 서비스 워커가 새 버전으로 넘어올 시간
    pg.reload(wait_until="load")
    pg.wait_for_timeout(1200)
    print("live light ->", quote(pg))
    pg.screenshot(path=str(OUT / "sm-30-deployed-light.png"))
    pg.click("#themeBtn")
    pg.wait_for_timeout(500)
    pg.screenshot(path=str(OUT / "sm-31-deployed-dark.png"))
    print("live dark ->", quote(pg), "| sw:", pg.evaluate("!!navigator.serviceWorker.controller"))
    ctx.close()

    # 2) 배포된 페이지를 06:59:50 으로 열어 07:00 자동 전환 확인
    ctx = b.new_context(viewport={"width": 400, "height": 740}, device_scale_factor=2,
                        locale="ko-KR", timezone_id="Asia/Seoul")
    pg = ctx.new_page()
    pg.clock.install(time="2026-12-01T06:59:50+09:00")
    pg.goto(URL, wait_until="load")
    pg.wait_for_timeout(1500)
    print("\n=== 배포 페이지 07:00 경계 ===")
    print("06:59:50 ->", quote(pg))
    pg.clock.fast_forward(21_000)
    pg.wait_for_timeout(1200)
    print("07:00:11 ->", quote(pg))
    pg.screenshot(path=str(OUT / "sm-32-deployed-0700.png"))
    ctx.close()

    print("errors:", errors if errors else "none")
    b.close()
