# 공부메이트 · StudyMate

공부한 시간이 **2026년 최저시급(10,320원)** 만큼 실시간으로 쌓이는 윈도우 데스크톱 공부 위젯입니다.
바탕화면에 둥근 카드로 떠 있고, 접으면 화면 오른쪽 끝에 얇게 붙어 있습니다.

## 쓰는 법

| 방법 | 파일 | 설명 |
| --- | --- | --- |
| 데스크톱 위젯 | `StudyMate-Widget-1.2.0-portable.exe` | 설치 없이 실행 (첫 실행 시 Windows SmartScreen에서 "추가 정보 → 실행") |
| 설치형 | `StudyMate-Setup-1.2.0.exe` | 시작 메뉴·바탕화면 바로가기 생성 |
| 웹(PWA) | <https://jimingim993-hash.github.io/studymate-widget/> | 설치·경고 없이 브라우저로 바로 실행. Edge/Chrome 주소창의 '앱 설치'로 위젯 창처럼 쓸 수 있음 |
| 오프라인 한 파일 | `공부메이트_위젯.html` | 인터넷 없이 더블클릭으로 열림 |

> **v1.2.0부터** 데스크톱 앱은 켜질 때 **프로그램 안에 들어 있는 `app/` 화면을 먼저** 띄웁니다.
> 그래서 인터넷이 없어도, 예전 캐시가 남아 있어도 항상 과목·학기·명언이 있는 최신 화면이 뜹니다.
> 그 뒤에 웹(<https://jimingim993-hash.github.io/studymate-widget/>)에 더 새 버전이 있으면 조용히 그 화면으로 넘어갑니다.
> 켜질 때마다 서비스 워커·HTTP 캐시를 비우고, 웹 화면에 버전 표시(`data-app-version`)나 과목 칩이 없으면 내장 화면으로 되돌립니다.
> 공부 기록은 `%APPDATA%/StudyMate-gen2/studymate-data.json` 에 저장됩니다.
> (1.0.x·1.1.x가 쓰던 `%APPDATA%/StudyMate/studymate-data.json` 기록은 첫 실행 때 한 번 복사해 옵니다. 원본은 그대로 남습니다.)

## 기능

- **공부 타이머** — 목표 없이 자유롭게(기본) 초 단위 누적, 원하면 목표 시간 설정도 가능, 시작/일시정지/오늘 저장
- **과목별 공부 시간** — 과목(청소년문제론·수어 등)을 추가해 고르면 그 과목 몫으로 따로 쌓이고, 오늘 과목별 시간과 전체 총합계를 한 줄 칩으로 표시. 과목을 지워도 지난 기록은 달력에 그대로 남음
- **연도·학기별 저장** — `2026-2학기`처럼 학기마다 과목 목록·공부 기록·누적이 따로 저장. 상단 학기 칩에서 새 학기 추가·전환·이름 변경
- **시급 적립** — 1초마다 시급만큼 `오늘 번 돈`이 올라가고 달성률·누적 적립금 표시
- **오늘의 공부 명언** — 100개의 공부·집중·성장 명언이 하루 경계(기본 오전 7시)마다 자동으로 바뀜. 같은 날 새로고침해도 그대로, ↻로 그날 다른 명언도 볼 수 있음
- **자동 업데이트** — 켜질 때 내장 화면을 먼저 띄우고, 웹에 더 새 버전이 있으면 그 화면으로 넘어감 (없으면 내장 그대로)
- **캐릭터** — 트랙 위를 걷는 허스키·토끼·고양이·병아리·곰 (꾸미기에서 변경), 1시간마다 트랙 한 바퀴 🏅
- **하루 경계 오전 7시** — 새벽 공부는 전날 몫으로 이어지고, 7시에 자동 정산 후 0부터 다시 시작 (설정에서 00~10시로 변경 가능)
- **접기 / 항상 위 / 트레이** — 오른쪽 끝에 얇게 붙이기, 핀 고정, ×는 트레이로 숨김
- **캘린더 · 메모 · 할 일 · 목표** — 달력 칸마다 그날 공부 시간(1시간20분)과 잔디 톤, 날짜별 번 돈·일정·메모, 빠른 메모, 체크리스트, 위시리스트 진행률
- **자동 저장** — 데스크톱 앱은 `%APPDATA%/StudyMate-gen2/studymate-data.json`, 웹은 localStorage. 설정에서 JSON 백업·복원

## 개발

```bash
npm install
npm start          # Electron 창으로 실행
npm run dist       # Windows exe 빌드 (Windows 또는 크로스 빌드 환경)
python3 tools/build_single.py   # 인터넷 없이 열리는 단일 HTML 생성
```

- `app/` — 화면(HTML·CSS·JS). Electron과 브라우저가 같은 파일을 씁니다.
- `electron/` — 창·트레이·저장 IPC (`frame:false`, `transparent:true`), 켜질 때 내장 `app/index.html`을 먼저 로드하고 웹에 더 새 버전이 있으면 전환
- `tools/test-main-load.mjs` — Electron 없이 화면 로드 흐름 검증 (`node tools/test-main-load.mjs`)
- `.github/workflows/build-windows.yml` — `windows-latest`에서 portable·설치 exe 빌드 (태그 `v*` 푸시 시 릴리스 첨부)
- `.github/workflows/deploy-pages.yml` — `app/`을 GitHub Pages로 배포

개인정보·비밀값은 저장소에 없습니다. 공부 기록은 각 PC에만 저장됩니다.
