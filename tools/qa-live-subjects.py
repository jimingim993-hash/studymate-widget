#!/usr/bin/env python3
"""공부메이트 — 배포 URL 과목별·학기별 기능 검수 (Playwright).

실제 배포본 https://jimingim993-hash.github.io/studymate-widget/ 에서
과목 추가·선택·적립 → 과목 전환 → 삭제 후 기록 보존 → 학기 추가·전환 → 라이트/다크 스크린샷.
사용법: python3 tools/qa-live-subjects.py [출력폴더]
"""
import json
import pathlib
import sys

from playwright.sync_api import sync_playwright

URL = "https://jimingim993-hash.github.io/studymate-widget/"
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path(__file__).resolve().parents[1].parent / "browser"
OUT.mkdir(parents=True, exist_ok=True)

errors = []
fails = []


def check(name, cond, detail=""):
    print(("PASS  " if cond else "FAIL  ") + name + (("  " + detail) if detail else ""))
    if not cond:
        fails.append(name)


def state(pg):
    return json.loads(pg.evaluate("localStorage.getItem('studymate.v1') || 'null'"))


def term(pg):
    s = state(pg)
    return s["terms"][s["activeTerm"]]


def by_name(t):
    return {x["name"]: x for x in t.get("subjects", [])}


def subj_secs(t, name, key="2026-11-30"):
    sid = by_name(t).get(name, {}).get("id")
    return int(((((t["days"].get(key) or {}).get("subjects")) or {}).get(sid) or {}).get("seconds", 0))


def total_secs(t, key="2026-11-30"):
    return int((t["days"].get(key) or {}).get("seconds", 0))


def snap(pg, name):
    p = OUT / f"sm-{name}.png"
    pg.screenshot(path=str(p))
    print(f"shot {p}")


def timed(pg, ms):
    pg.click("#playBtn")
    pg.wait_for_timeout(ms)
    pg.click("#playBtn")
    pg.wait_for_timeout(400)


def main():
    with sync_playwright() as p:
        b = p.chromium.launch(args=["--no-sandbox"])
        ctx = b.new_context(viewport={"width": 400, "height": 740}, device_scale_factor=2,
                            locale="ko-KR", timezone_id="Asia/Seoul")
        pg = ctx.new_page()
        pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.goto(URL, wait_until="load")
        pg.wait_for_timeout(1800)
        pg.reload(wait_until="load")   # 서비스 워커가 새 버전으로 넘어오게
        pg.wait_for_timeout(1200)

        check("서비스 워커 v3 적용", pg.evaluate("!!navigator.serviceWorker.controller"),
              str(pg.evaluate("navigator.serviceWorker.controller && navigator.serviceWorker.controller.scriptURL")))
        check("배포본 기본 학기 = 2026-2학기", pg.inner_text("#termName").strip() == "2026-2학기",
              pg.inner_text("#termName"))
        t = term(pg)
        check("배포본 예시 과목 3개", [x["name"] for x in t["subjects"]] == ["청소년문제론", "평생교육방법론", "수어"],
              str([x["name"] for x in t["subjects"]]))

        # 과목 추가
        pg.click("#subjAdd")
        pg.wait_for_timeout(600)
        pg.fill("#subjInput", "수어통역연습")
        pg.click("#subjForm .send")
        pg.wait_for_timeout(400)
        pg.click("#sheet-term .back")
        pg.wait_for_timeout(500)
        check("배포본 과목 추가", "수어통역연습" in by_name(term(pg)), str(list(by_name(term(pg)))))

        # 청소년문제론 3.3초
        pg.click('#subjStrip .schip:has-text("청소년문제론")')
        pg.wait_for_timeout(300)
        timed(pg, 3300)
        t1 = term(pg)
        a1, tot1 = subj_secs(t1, "청소년문제론"), total_secs(t1)
        check("배포본 과목 적립", 3 <= a1 <= 5, f"청소년 {a1}s / 전체 {tot1}s")
        check("배포본 과목 합 = 전체", a1 == tot1, f"{a1} vs {tot1}")

        # 수어로 전환 3.3초
        pg.click('#subjStrip .schip:has-text("수어")')
        pg.wait_for_timeout(300)
        timed(pg, 3300)
        t2 = term(pg)
        a2, b2, tot2 = subj_secs(t2, "청소년문제론"), subj_secs(t2, "수어"), total_secs(t2)
        check("배포본 과목 전환 적립", 3 <= b2 <= 6, f"수어 {b2}s")
        check("배포본 두 과목 합 = 전체", a2 + b2 == tot2, f"{a2}+{b2} vs {tot2}")
        strip = pg.inner_text("#subjStrip").replace("\n", " ")
        check("배포본 칩에 과목별 시간", "청소년문제론" in strip and "수어" in strip, strip)
        snap(pg, "60-deployed-subjects-light")

        # 과목 삭제 → 기록 보존
        pg.click("#termBtn")
        pg.wait_for_timeout(600)
        sid = by_name(term(pg))["수어"]["id"]
        pg.once("dialog", lambda d: d.accept())
        pg.click(f'[data-del-subject="{sid}"]')
        pg.wait_for_timeout(500)
        t3 = term(pg)
        check("배포본 과목 삭제", "수어" not in by_name(t3), str(list(by_name(t3))))
        rec = (t3["days"].get("2026-11-30") or {}).get("subjects") or {}
        check("배포본 삭제 후 기록 보존", sid in rec and int(rec[sid]["seconds"]) == b2, str(rec.get(sid)))
        snap(pg, "61-deployed-term-sheet")
        pg.click("#sheet-term .back")
        pg.wait_for_timeout(500)
        check("배포본 날짜 상세에 지운 과목", "수어" in pg.inner_text("#ddSubj"),
              pg.inner_text("#ddSubj").replace("\n", " "))

        # 학기 추가·전환
        pg.click("#termBtn")
        pg.wait_for_timeout(600)
        pg.fill("#newTermYear", "2027")
        pg.select_option("#newTermHalf", "1학기")
        pg.click("#termAddBtn")
        pg.wait_for_timeout(650)
        check("배포본 새 학기 전환", pg.inner_text("#termName").strip() == "2027-1학기", pg.inner_text("#termName"))
        t4 = term(pg)
        check("배포본 새 학기 분리", len(t4["subjects"]) == 0 and total_secs(t4) == 0,
              f"과목 {len(t4['subjects'])} · {total_secs(t4)}s")
        pg.click('[data-pick-term]:has-text("2026-2학기")')
        pg.wait_for_timeout(650)
        t5 = term(pg)
        check("배포본 원래 학기 복귀", total_secs(t5) >= tot2, f"{tot2} → {total_secs(t5)}")
        pg.click("#sheet-term .back")
        pg.wait_for_timeout(500)

        # 라이트 · 다크
        snap(pg, "62-deployed-home-light")
        pg.click("#themeBtn")
        pg.wait_for_timeout(600)
        snap(pg, "63-deployed-home-dark")
        pg.click("#themeBtn")
        pg.wait_for_timeout(500)
        pg.click('[data-date="2026-11-30"]')
        pg.wait_for_timeout(400)
        snap(pg, "64-deployed-day-detail")
        ctx.close()
        b.close()

    print("\nconsole/page errors:", errors if errors else "none")
    print("FAILED:", fails if fails else "none")
    return 1 if (fails or errors) else 0


if __name__ == "__main__":
    sys.exit(main())
