#!/usr/bin/env python3
"""공부메이트 — 달력 칸 공부시간 표시 검수 (여러 날짜 데이터 시딩)."""
import json
import pathlib
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]
APP = (ROOT / "app" / "index.html").resolve()
OUT = ROOT / ".." / "browser"


def rec(minutes, memo=""):
    sec = minutes * 60
    return {"seconds": sec, "earned": sec * 10320 / 3600, "memo": memo, "events": [], "firstStart": "09:00"}


state = {
    "version": 1,
    "settings": {"wage": 10320, "goalHours": 0, "dayStart": 7, "ddayName": "기말",
                 "ddayDate": "2026-12-08", "theme": "light", "character": "husky",
                 "badge": "기말 D-8", "accent": "sage"},
    "days": {
        "2026-11-03": rec(45, "평생교육론 1장"),
        "2026-11-05": rec(80, "청소년상담 기출"),
        "2026-11-10": rec(150, "복수전공 면접 준비"),
        "2026-11-17": rec(240, "수어통역 실습"),
        "2026-11-24": rec(365, "기말 대비 집중"),
        "2026-11-27": rec(25, ""),
        "2026-11-29": rec(190, "HSP 키트 마무리"),
        "2026-11-30": rec(50, "블로그 글 다듬기"),
    },
    "total": {"seconds": 1145 * 60, "earned": 1145 * 60 * 10320 / 3600},
    "memos": [], "todos": [], "goals": [],
    "timer": {"running": False, "lastAt": None},
}

with sync_playwright() as p:
    b = p.chromium.launch(args=["--no-sandbox", "--allow-file-access-from-files"])
    ctx = b.new_context(viewport={"width": 390, "height": 720}, device_scale_factor=2,
                        locale="ko-KR", timezone_id="Asia/Seoul")
    ctx.add_init_script("localStorage.setItem('studymate.v1', %s)" % json.dumps(json.dumps(state)))
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: print("ERR", e))
    pg.goto(APP.as_uri())
    pg.wait_for_timeout(500)
    pg.screenshot(path=str(OUT / "sm-08-calendar.png"))

    # 오늘 진행 중 표시 + 실시간 반영
    pg.click("#playBtn")
    pg.wait_for_timeout(2000)
    pg.screenshot(path=str(OUT / "sm-08b-calendar-live.png"))
    print("today cell:", pg.inner_text(".cell.today").replace("\n", " | "))

    pg.click('[data-tab="memo"]')
    pg.click("#themeBtn")
    pg.click('[data-tab="cal"]')
    pg.wait_for_timeout(600)
    pg.screenshot(path=str(OUT / "sm-14-dark-calendar.png"))
    b.close()
print("done")
