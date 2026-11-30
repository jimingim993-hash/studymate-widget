#!/usr/bin/env python3
"""공부메이트 — 과목별·학기별 기능 검수 (Playwright, 로컬 http 서버).

검수 항목
 1. 기본 학기 2026-2학기 · 예시 과목 3개
 2. 과목 추가(중복 방지) → 선택 → 타이머 적립이 그 과목에만 쌓이는지
 3. 과목 전환 후 추가 적립 → 과목별 합 + 전체 총합계 정확성
 4. 과목 삭제 후 과목 목록에서만 사라지고 날짜별 기록은 보존되는지
 5. 학기 추가(2027-1학기)·전환 시 과목/기록 분리, 원래 학기 복귀 시 기록 유지
 6. 새로고침 후 유지, v1 기록 → 2026-2학기 마이그레이션
 7. 라이트·다크 스크린샷
사용법: python3 tools/qa-subjects.py [출력폴더]
"""
import functools
import http.server
import json
import pathlib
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


def by_name(t):
    return {x["name"]: x for x in t.get("subjects", [])}


def subj_secs(t, name):
    sid = by_name(t).get(name, {}).get("id")
    rec = t["days"].get("2026-11-30", {})
    return int(((rec.get("subjects") or {}).get(sid) or {}).get("seconds", 0))


def total_secs(t, key="2026-11-30"):
    return int(t["days"].get(key, {}).get("seconds", 0))


def snap(pg, name):
    path = OUT / f"sm-{name}.png"
    pg.screenshot(path=str(path))
    print(f"shot {path}")


def timed(pg, ms):
    """타이머를 ms 동안 돌리고 멈춘 뒤(강제 저장) 상태를 읽는다"""
    pg.click("#playBtn")
    pg.wait_for_timeout(ms)
    pg.click("#playBtn")
    pg.wait_for_timeout(350)


def main():
    with sync_playwright() as p:
        b = p.chromium.launch(args=["--no-sandbox"])

        # ── A. 새 사용자: 기본값 ─────────────────────────────
        ctx = b.new_context(viewport={"width": 400, "height": 740}, device_scale_factor=2,
                            locale="ko-KR", timezone_id="Asia/Seoul")
        pg = ctx.new_page()
        pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.goto(URL, wait_until="load")
        pg.wait_for_timeout(600)

        check("기본 학기 칩 = 2026-2학기", pg.inner_text("#termName").strip() == "2026-2학기",
              pg.inner_text("#termName"))
        t = active_term(pg)
        names = [x["name"] for x in t["subjects"]]
        check("예시 과목 3개", names == ["청소년문제론", "평생교육방법론", "수어"], str(names))
        check("과목 칩 = 전체+3과목+＋", pg.locator("#subjStrip .schip").count() == 5,
              str(pg.locator("#subjStrip .schip").count()))
        snap(pg, "40-subjects-empty")

        # ── B. 과목 추가·선택·적립 ───────────────────────────
        pg.click("#subjAdd")
        pg.wait_for_timeout(450)
        check("＋는 학기·과목 시트를 연다", "open" in (pg.get_attribute("#sheet-term", "class") or ""),
              pg.get_attribute("#sheet-term", "class"))
        pg.fill("#subjInput", "청소년문제론")
        pg.click("#subjForm .send")
        pg.wait_for_timeout(300)
        check("중복 과목 추가 차단", len(active_term(pg)["subjects"]) == 3)

        pg.fill("#subjInput", "평생교육실습")
        pg.click("#subjForm .send")
        pg.wait_for_timeout(350)
        t = active_term(pg)
        check("새 과목 추가", "평생교육실습" in by_name(t), str(list(by_name(t))))
        check("추가한 과목이 바로 선택됨", t["activeSubject"] == by_name(t)["평생교육실습"]["id"])
        pg.click("#sheet-term .back")
        pg.wait_for_timeout(450)

        # 청소년문제론으로 3.2초
        pg.click('#subjStrip .schip:has-text("청소년문제론")')
        pg.wait_for_timeout(250)
        check("과목 선택 반영", active_term(pg)["activeSubject"] == by_name(active_term(pg))["청소년문제론"]["id"])
        check("eyebrow에 과목명", pg.inner_text("#eyebrow").strip() == "청소년문제론", pg.inner_text("#eyebrow"))
        timed(pg, 3300)
        t1 = active_term(pg)
        a1, tot1 = subj_secs(t1, "청소년문제론"), total_secs(t1)
        others1 = sum(subj_secs(t1, n) for n in ("평생교육방법론", "수어", "평생교육실습"))
        check("선택 과목에 적립", 3 <= a1 <= 5, f"과목 {a1}s / 전체 {tot1}s")
        check("다른 과목은 0", others1 == 0, str(others1))
        check("과목 합 = 전체 합", a1 == tot1, f"{a1} vs {tot1}")

        # 수어로 전환 후 3.2초
        pg.click('#subjStrip .schip:has-text("수어")')
        pg.wait_for_timeout(250)
        timed(pg, 3300)
        t2 = active_term(pg)
        a2, b2, tot2 = subj_secs(t2, "청소년문제론"), subj_secs(t2, "수어"), total_secs(t2)
        check("전환 후 다른 과목에 적립", 3 <= b2 <= 6, f"수어 {b2}s")
        check("전환 뒤 첫 과목은 그대로", a1 <= a2 <= a1 + 1, f"{a1} → {a2}")
        check("과목별 합 = 전체 합", a2 + b2 == tot2, f"{a2}+{b2} vs {tot2}")

        # 전체(자유공부)로 2.2초
        pg.click("#subjStrip .schip.total")
        pg.wait_for_timeout(250)
        timed(pg, 2200)
        t3 = active_term(pg)
        a3, b3, tot3 = subj_secs(t3, "청소년문제론"), subj_secs(t3, "수어"), total_secs(t3)
        check("자유공부는 전체에만 쌓임", a3 == a2 and b3 == b2 and tot3 > a3 + b3,
              f"청소년 {a3} · 수어 {b3} · 전체 {tot3}")
        check("전체 칩이 총합 반영", ("초" in pg.inner_text("#subjStrip .schip.total")) or ("분" in pg.inner_text("#subjStrip .schip.total")),
              pg.inner_text("#subjStrip .schip.total").replace("\n", " "))
        check("머니카드 오늘 번 돈 > 0", "₩" in pg.inner_text("#earned"), pg.inner_text("#earned").replace("\n", " "))
        snap(pg, "41-subjects-running")

        # ── C. 과목 삭제 → 기록 보존 ─────────────────────────
        pg.click("#termBtn")
        pg.wait_for_timeout(500)
        snap(pg, "42-term-sheet-light")
        sid = by_name(active_term(pg))["수어"]["id"]
        pg.once("dialog", lambda d: d.accept())
        pg.click(f'[data-del-subject="{sid}"]')
        pg.wait_for_timeout(450)
        t4 = active_term(pg)
        check("삭제한 과목은 목록에서 사라짐", "수어" not in by_name(t4), str(list(by_name(t4))))
        rec = t4["days"]["2026-11-30"].get("subjects") or {}
        check("삭제해도 그날 기록은 남음", sid in rec and rec[sid]["name"] == "수어", str(rec.get(sid)))
        check("삭제해도 학기 총합 유지", total_secs(t4) == tot3, f"{tot3} → {total_secs(t4)}")
        pg.click("#sheet-term .back")
        pg.wait_for_timeout(450)
        check("달력 날짜 상세에 지운 과목명 표시", "수어" in pg.inner_text("#ddSubj"),
              pg.inner_text("#ddSubj").replace("\n", " "))
        snap(pg, "43-day-detail-subjects")

        # ── D. 학기 추가·전환 분리 ───────────────────────────
        pg.click("#termBtn")
        pg.wait_for_timeout(500)
        pg.fill("#newTermYear", "2027")
        pg.select_option("#newTermHalf", "1학기")
        pg.click("#termAddBtn")
        pg.wait_for_timeout(550)
        check("새 학기로 전환", pg.inner_text("#termName").strip() == "2027-1학기", pg.inner_text("#termName"))
        t5 = active_term(pg)
        check("새 학기는 빈 과목", len(t5["subjects"]) == 0, str(t5["subjects"]))
        check("새 학기는 빈 기록", total_secs(t5) == 0, str(total_secs(t5)))
        check("새 학기 화면 0분", "0분" in pg.inner_text("#subjStrip .schip.total"),
              pg.inner_text("#subjStrip .schip.total").replace("\n", " "))
        snap(pg, "44-term-new-empty")

        pg.fill("#subjInput", "수어통역실습")
        pg.click("#subjForm .send")
        pg.wait_for_timeout(350)
        pg.click("#sheet-term .back")
        pg.wait_for_timeout(450)
        timed(pg, 2300)
        t6 = active_term(pg)
        check("새 학기에만 쌓임", 2 <= total_secs(t6) <= 4, str(total_secs(t6)))

        # 원래 학기로 복귀
        pg.click("#termBtn")
        pg.wait_for_timeout(500)
        pg.click('[data-pick-term]:has-text("2026-2학기")')
        pg.wait_for_timeout(550)
        t7 = active_term(pg)
        check("원래 학기 기록 유지", total_secs(t7) >= tot3, f"{tot3} → {total_secs(t7)}")
        check("원래 학기 과목 유지", set(by_name(t7)) == {"청소년문제론", "평생교육방법론", "평생교육실습"},
              str(list(by_name(t7))))
        snap(pg, "45-term-sheet-list")
        pg.click("#sheet-term .back")
        pg.wait_for_timeout(450)

        # ── E. 새로고침 후 유지 ─────────────────────────────
        before = total_secs(active_term(pg))
        pg.reload(wait_until="load")
        pg.wait_for_timeout(750)
        after = total_secs(active_term(pg))
        check("새로고침 후 기록 유지", abs(after - before) <= 1, f"{before} → {after}")
        check("새로고침 후 학기 유지", pg.inner_text("#termName").strip() == "2026-2학기")
        # ── H. JSON 백업 → 초기화 → 복원 왕복 ────────────────
        backup = state(pg)
        backup_path = pathlib.Path("/workspace/tmp/studymate-backup-test.json")
        backup_path.write_text(json.dumps(backup, ensure_ascii=False), encoding="utf-8")
        marks = (total_secs(active_term(pg)), len(by_name(active_term(pg))))

        pg.click('#menu [data-nav="settings"]')
        pg.wait_for_timeout(500)
        pg.once("dialog", lambda d: d.accept())
        pg.click("#resetAllBtn")
        pg.wait_for_timeout(500)
        check("전체 초기화 후 빈 상태", total_secs(active_term(pg)) == 0, str(total_secs(active_term(pg))))
        check("초기화 후 학기 1개", len(state(pg)["terms"]) == 1, str(len(state(pg)["terms"])))

        pg.once("dialog", lambda d: d.accept())
        pg.set_input_files("#restoreFile", str(backup_path))
        pg.wait_for_timeout(700)
        t9 = active_term(pg)
        check("복원 후 과목·기록 살아남", total_secs(t9) == marks[0] and len(by_name(t9)) == marks[1],
              f"{total_secs(t9)}s · 과목 {len(by_name(t9))}")
        check("복원 후 두 학기 유지", len(state(pg)["terms"]) == 2, str(len(state(pg)["terms"])))
        pg.click("#sheet-settings .back")
        pg.wait_for_timeout(450)

        # ── I. 접기 모드 · 사용법 ───────────────────────────
        pg.click("#foldBtn")
        pg.wait_for_timeout(500)
        check("접기 모드 전환", "collapsed" in (pg.get_attribute("body", "class") or ""),
              pg.get_attribute("body", "class"))
        snap(pg, "51-folded")
        pg.click("#miniOpen")
        pg.wait_for_timeout(450)
        pg.click('#menu [data-nav="guide"]')
        pg.wait_for_timeout(500)
        check("사용법에 과목·학기 안내", "2026-2학기" in pg.inner_text("#sheet-guide"), "")
        snap(pg, "52-guide")
        ctx.close()

        # ── J. 하루치를 채운 상태로 라이트/다크 스크린샷 ──────
        s = None
        ctx = b.new_context(viewport={"width": 400, "height": 740}, device_scale_factor=2,
                            locale="ko-KR", timezone_id="Asia/Seoul")
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.goto(URL, wait_until="load")
        pg.wait_for_timeout(500)
        seeded = state(pg)  # 기본 구조를 그대로 받아 값을 채운다
        t = seeded["terms"][seeded["activeTerm"]]
        t["subjects"] = [
            {"id": "s1", "name": "청소년문제론", "created": 1},
            {"id": "s2", "name": "평생교육방법론", "created": 2},
            {"id": "s3", "name": "평생교육실습", "created": 3},
        ]
        t["activeSubject"] = "s1"
        t["days"]["2026-11-30"] = {
            "seconds": 7860, "earned": 22530, "memo": "", "events": [], "firstStart": "09:10",
            "subjects": {
                "s1": {"name": "청소년문제론", "seconds": 4620, "earned": 13243},
                "s2": {"name": "평생교육방법론", "seconds": 1980, "earned": 5676},
                "s3": {"name": "평생교육실습", "seconds": 600, "earned": 1720},
            },
        }
        t["total"] = {"seconds": 7860, "earned": 22530}
        for d, sec in (("2026-11-24", 3600), ("2026-11-25", 5400), ("2026-11-26", 2700),
                       ("2026-11-27", 7200), ("2026-11-28", 1800)):
            t["days"][d] = {"seconds": sec, "earned": round(sec * 10320 / 3600), "memo": "", "events": [],
                            "firstStart": "10:00",
                            "subjects": {"s2": {"name": "평생교육방법론", "seconds": sec,
                                                "earned": round(sec * 10320 / 3600)}}}
        ctx.add_init_script("localStorage.setItem('studymate.v1', %s)" % json.dumps(json.dumps(seeded)))
        pg.goto(URL, wait_until="load")
        pg.wait_for_timeout(800)
        strip = pg.inner_text("#subjStrip").replace("\n", " ")
        check("과목별 시간 표시", "1시간 17분" in strip and "33분" in strip and "10분" in strip, strip)
        check("전체 합계 표시", "2시간 11분" in strip, strip)
        check("달력 오늘 칸 시간", "2시간11분" in pg.inner_text("#calGrid"), "")
        snap(pg, "46-subjects-light")
        pg.click('[data-date="2026-11-25"]')
        pg.wait_for_timeout(450)
        check("날짜 상세 과목 내역", "평생교육방법론" in pg.inner_text("#ddSubj"),
              pg.inner_text("#ddSubj").replace("\n", " "))
        check("날짜 상세 총합(시간+돈)", "1시간 30분" in pg.inner_text("#ddStat"), pg.inner_text("#ddStat"))
        snap(pg, "47-day-detail-light")
        pg.click("#themeBtn")
        pg.wait_for_timeout(550)
        snap(pg, "48-subjects-dark")
        pg.click("#termBtn")
        pg.wait_for_timeout(550)
        snap(pg, "49-term-sheet-dark")
        ctx.close()

        # ── G. v1 기록 마이그레이션 ─────────────────────────
        ctx = b.new_context(viewport={"width": 400, "height": 740}, device_scale_factor=2,
                            locale="ko-KR", timezone_id="Asia/Seoul")
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: errors.append(str(e)))
        legacy = {
            "version": 1,
            "settings": {"wage": 10320, "goalHours": 0, "theme": "light", "badge": "기말 D-8"},
            "days": {"2026-11-29": {"seconds": 4500, "earned": 12900, "memo": "v1 기록",
                                    "events": [], "firstStart": "20:00"}},
            "total": {"seconds": 4500, "earned": 12900},
            "memos": [{"id": "m1", "text": "예전 메모", "ts": 1700000000000}],
            "todos": [], "goals": [], "timer": {"running": False, "lastAt": None},
        }
        ctx.add_init_script("localStorage.setItem('studymate.v1', %s)" % json.dumps(json.dumps(legacy)))
        pg.goto(URL, wait_until="load")
        pg.wait_for_timeout(750)
        mt = active_term(pg)
        check("v1 → 2026-2학기로 이어짐", pg.inner_text("#termName").strip() == "2026-2학기", pg.inner_text("#termName"))
        check("v1 기록 보존", mt["days"].get("2026-11-29", {}).get("seconds") == 4500, str(mt["days"].keys()))
        check("v1 누적 보존", int(mt["total"]["earned"]) == 12900, str(mt["total"]))
        check("v1 메모 보존", len(state(pg)["memos"]) == 1)
        check("v1 화면에 과목 예시", len(mt["subjects"]) == 3, str(len(mt["subjects"])))
        pg.click('[data-date="2026-11-29"]')
        pg.wait_for_timeout(400)
        check("v1 날짜 상세", "1시간 15분" in pg.inner_text("#ddStat"), pg.inner_text("#ddStat"))
        snap(pg, "50-migrated-v1")
        ctx.close()

        b.close()

    print("\nconsole/page errors:", errors if errors else "none")
    print("FAILED:", fails if fails else "none")
    return 1 if (fails or errors) else 0


if __name__ == "__main__":
    sys.exit(main())
