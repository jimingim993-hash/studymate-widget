#!/usr/bin/env python3
"""공부메이트 v1.5.1 라이브 검수 — 배포된 GitHub Pages 에서
   학기별 저장·전환 · 전체 누적 평점 · 내 색 컬러차트 · 추천 글꼴 · PC/웹 화면 나누기 · 사용법 압축 · 콘솔 오류

실행: python3 tools/qa-live-v151.py [출력폴더]
"""
import importlib.util
import json
import pathlib
import sys
import time

from playwright.sync_api import sync_playwright

HERE = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("qa_local", HERE / "qa-v151-local.py")
qa = importlib.util.module_from_spec(spec)
spec.loader.exec_module(qa)

URL = "https://jimingim993-hash.github.io/studymate-widget/"
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path("/workspace/downloads")
OUT.mkdir(parents=True, exist_ok=True)
FIXED = "2026-12-07T14:10:00"
errors, ok = [], True


def check(name, cond, detail=""):
    global ok
    ok = ok and bool(cond)
    print(("PASS" if cond else "FAIL"), "—", name, detail)


def main():
    stamp = int(time.time())
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--no-sandbox"])

        def open_state(st, width=400, height=760, touch=False, desktop=False):
            ctx = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=2,
                                      locale="ko-KR", timezone_id="Asia/Seoul", has_touch=touch,
                                      is_mobile=touch, service_workers="block")
            if desktop:
                ctx.add_init_script("""
                  window.studymate = { isDesktop: true, platform: 'win32',
                    load: async () => null, save: () => {}, dataPath: async () => '',
                    loadSync: async () => null, saveSync: () => {},
                    setCollapsed: () => {}, isCollapsed: async () => false, onCollapsed: () => {},
                    getMiniOnTop: async () => false, setMiniOnTop: async () => false,
                    getAutoStart: async () => ({ openAtLogin: false }), setAutoStart: async () => ({ openAtLogin: true }),
                    hideToTray: () => {}, quit: () => {} };
                """)
            if st is not None:
                ctx.add_init_script("try{localStorage.setItem('studymate.v1', %s)}catch(e){}"
                                    % json.dumps(json.dumps(st)))
            pg = ctx.new_page()
            pg.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
            pg.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
            pg.clock.install(time=FIXED)
            pg.goto(URL + f"?cb={stamp}", wait_until="load")
            pg.wait_for_timeout(2200)
            return ctx, pg

        ctx, pg = open_state(None)
        check("라이브 버전 1.5.2", pg.evaluate("document.documentElement.dataset.appVersion") == "1.5.2",
              pg.evaluate("document.documentElement.dataset.appVersion"))
        ctx.close()

        # 예전 자료(단일 배열) → 첫 학기 이관
        ctx, pg = open_state(qa.base_state("college", qa.LEGACY_COLLEGE))
        panel = pg.inner_text("#panel-school")
        check("라이브 — 학기 칩 생김", "2026-2학기" in pg.inner_text(".sem-chips"), pg.inner_text(".sem-chips"))
        check("라이브 — 시간표 격자에 수업", "청소년문제론" in panel)
        check("라이브 — 주간 격자 수업 3개", pg.evaluate("document.querySelectorAll('.wk-blk').length") == 3)
        pg.click('[data-col-view="gpa"]')
        pg.wait_for_timeout(400)
        check("라이브 — 이번 학기 평점 4.00", "4.00" in pg.inner_text(".gpa-sum"))
        check("라이브 — 전체 누적 8학점", "8학점" in pg.inner_text(".gpa-total"), pg.inner_text(".gpa-total"))
        pg.click('[data-col-view="tt"]')
        pg.wait_for_timeout(300)
        pg.screenshot(path=str(OUT / "v151-live-college-semester.png"))

        # 새 학기 + 전체 누적
        pg.click('[data-sem-act="add"]')
        pg.wait_for_timeout(300)
        check("라이브 — 새 학기 이름 자동 제안", pg.input_value('.sem-edit input[name="name"]') == "2027-1학기")
        pg.click('[data-form="sem-add"] button[type="submit"]')
        pg.wait_for_timeout(700)
        chips = pg.inner_text(".sem-chips")
        check("라이브 — 학기 2개", "2026-2학기" in chips and "2027-1학기" in chips, chips)
        check("라이브 — 새 학기는 빈 시간표", "아직 없어요" in pg.inner_text("#panel-school"))
        pg.click('[data-sem-pick="' + pg.evaluate("JSON.parse(localStorage.getItem('studymate.v1')).modeData.college.semesters[0].id") + '"]')
        pg.wait_for_timeout(600)
        check("라이브 — 학기 전환하면 지난 수업", "수어" in pg.inner_text("#panel-school"))
        ctx.close()

        # 색 타일 · 추천 글꼴 드롭다운
        ctx, pg = open_state(qa.base_state("general"))
        pg.click("#menu [data-nav='deco']")
        pg.wait_for_timeout(500)
        check("라이브 — 부위 버튼 4개",
              pg.evaluate("[...document.querySelectorAll('.pal-part')].map(b => b.textContent.trim())") == ["포인트", "카드", "배경", "글자"])
        tiles = pg.evaluate("[...document.querySelectorAll('.pal-tile')].map(b => b.dataset.palColor)")
        check("라이브 — 색 타일 56칸(8열×7행)", len(tiles) == 56, str(len(tiles)))
        check("라이브 — 맨 아래 줄 그레이스케일", tiles[-8] == '#ffffff' and tiles[-1] == '#1c1c1c', str(tiles[-8:]))
        pg.click('[data-pal-part="point"]')
        pg.click(f'[data-pal-color="{tiles[7]}"]')
        pg.wait_for_timeout(500)
        check("라이브 — 포인트 타일 적용", pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()").lower() == tiles[7])
        opts = pg.evaluate("[...document.querySelectorAll('#fontPresetSelect option')].map(o => o.textContent)")
        check("라이브 — 추천 글꼴 5종 드롭다운", opts == ["기본", "깔끔 고딕", "감성 명조", "둥근체", "손글씨체"], str(opts))
        pg.select_option("#fontPresetSelect", "hand")
        pg.wait_for_timeout(700)
        check("라이브 — 손글씨체 적용", "Gaegu" in pg.evaluate("getComputedStyle(document.body).fontFamily"))
        pg.screenshot(path=str(OUT / "v151-live-deco.png"))
        ctx.close()

        # 상단 정리 + 웹 화면 나누기 + 사용법
        ctx, pg = open_state(qa.base_state("college"))
        vis = pg.evaluate("[...document.querySelectorAll('.topbar nav button')].filter(b => b.offsetParent).map(b => b.id || b.textContent.trim())")
        check("라이브 — 메뉴는 홈·꾸미기·설정·사용법", vis == ["홈", "꾸미기", "설정", "사용법"], str(vis))
        check("라이브 — 웹은 is-web", "is-web" in pg.evaluate("document.documentElement.className").split())
        head = pg.inner_text(".hero-head")
        check("라이브 — 히어로 머리 한 줄(과목 + 모드 칩)", "자유공부" in head and "대학생" in head, head.replace("\n", " | "))
        check("라이브 — 위쪽에 학기 버튼 없음", pg.query_selector(".hero-head #termBtn") is None)
        check("라이브 — 학기 버튼은 과목 탭 안", pg.query_selector("#panel-subject #termBtn") is not None)
        pg.click("#menu [data-nav='guide']")
        pg.wait_for_timeout(400)
        gt = pg.inner_text("#sheet-guide")
        n = pg.evaluate("document.querySelectorAll('#sheet-guide ol > li').length")
        check("라이브 — 사용법 6~7줄", 6 <= n <= 7, f"{n}줄")
        check("라이브 — 방학 Q&A", "방학 때는 대학생 모드 대신 일반 모드를 쓰나요?" in gt)
        check("라이브 — 웹은 설치 안내·단축키 없음", "폰에서 앱처럼" in gt and "단축키" not in gt)
        ctx.close()

        # PC 화면
        ctx, pg = open_state(qa.base_state("college"), desktop=True)
        vis = pg.evaluate("[...document.querySelectorAll('.topbar nav button')].filter(b => b.offsetParent).map(b => b.id || b.textContent.trim())")
        check("라이브 PC — 고정·접기·× 보임", all(v in vis for v in ["pinBtn", "foldBtn", "closeBtn"]), str(vis))
        pg.click("#menu [data-nav='guide']")
        pg.wait_for_timeout(400)
        gt = pg.inner_text("#sheet-guide")
        check("라이브 PC — 창 조작·단축키 안내", "창 조작" in gt and "단축키" in gt and "폰에서 앱처럼" not in gt)
        ctx.close()

        check("라이브 콘솔 오류 0건", len(errors) == 0, "; ".join(errors[:6]))
        browser.close()
    print("\n" + ("ALL PASS" if ok else "SOME FAILED"))
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
