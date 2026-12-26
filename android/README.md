# 공부메이트 Android APK (`android/`)

스마트폰에서 공부메이트를 **진짜 안드로이드 앱**으로 쓰는 버전이에요. (2026-12-26 추가)

- 화면은 GitHub Pages 에 올라간 공부메이트 웹(`https://jimingim993-hash.github.io/studymate-widget/`)을 WebView 로 그대로 불러옵니다.
  → **웹이 업데이트되면 APK 를 다시 깔지 않아도 화면·기능이 자동으로 따라옵니다.**
- 웹(PWA)에서 안 되던 두 가지를 네이티브로 해결합니다.
  1. **상단 알림창** — Android 13+ `POST_NOTIFICATIONS` 네이티브 권한을 받아, 공부 중에
     `📚 공부 중 · 과목` / `오늘 0시간 45분 · ₩7,891 · 14:05부터` 를 조용히(`IMPORTANCE_LOW`) 띄웁니다.
     (삼성 인터넷의 "브라우저로 동의" 창을 쓰지 않습니다.)
  2. **다른 앱 위 미니 타이머(플로팅)** — `SYSTEM_ALERT_WINDOW` 권한으로 다른 앱 위에 작은 알약 타이머를 띄웁니다.
     드래그 이동 · 탭하면 앱으로 복귀 · 길게 누르거나 `×` 로 숨기기. 알림창의 `[미니 타이머 켜기/끄기]` 버튼으로도 토글됩니다.

## 기본 정보

| 항목 | 값 |
|---|---|
| 앱 이름 | 공부메이트 |
| 패키지 | `com.ondochastudio.studymate` |
| compileSdk / targetSdk | 35 (Android 15) |
| minSdk | 24 (Android 7.0+) |
| 언어 | Java (Android SDK + AndroidX) |
| 빌드 | Gradle 8.9 wrapper · Android Gradle Plugin 8.7.3 · JDK 17 |
| 아이콘 | `tools/icon-1024.png` → `mipmap-*`(adaptive + legacy + round) |
| 서명 키 | `keystore/studymate-release.jks` (alias `studymate`, PKCS12) |

## 구조

```
android/
├─ settings.gradle.kts · build.gradle.kts · gradle.properties · gradlew · gradle/wrapper/
├─ keystore/studymate-release.jks         ※ 개인 사이드로드용 고정 키 (아래 '서명 키' 참고)
└─ app/
   ├─ build.gradle.kts                    versionName/versionCode · 서명 설정
   └─ src/main/
      ├─ AndroidManifest.xml              권한 · MainActivity · StudyService(specialUse)
      ├─ java/com/ondochastudio/studymate/
      │  ├─ StudyMateApp.java             Application — 알림 채널(조용한 LOW)
      │  ├─ MainActivity.java             WebView · 파일 선택 · 권한 · 뒤로가기 · 테마
      │  ├─ StudyMateBridge.java          window.StudyMateAndroid (웹 ↔ 네이티브)
      │  ├─ StudyService.java             포그라운드 서비스 — 상단 알림 + 초 계산
      │  ├─ FloatingPill.java             다른 앱 위 미니 타이머 알약 (드래그·탭·길게·×)
      │  └─ StudyStateStore.java          웹이 보낸 상태 JSON 보관 + 플로팅 설정
      └─ res/                             아이콘(mipmap-*) · 테마 · 알림 아이콘
```

## 웹 ↔ 네이티브 브릿지 (`window.StudyMateAndroid`)

`app/app.js` 의 `SM_ANDROID` 훅은 이 객체가 있을 때만 동작합니다 — 일반 브라우저·PC `.exe` 에서는 아무 변화가 없어요.

| 메서드 | 하는 일 |
|---|---|
| `isNative(): boolean` | 항상 `true` — 웹이 APK 안인지 판별 |
| `getAppVersion(): string` | APK `versionName` |
| `hasOverlayPermission(): boolean` | `Settings.canDrawOverlays()` |
| `requestOverlayPermission()` | `ACTION_MANAGE_OVERLAY_PERMISSION` 설정 화면 열기 |
| `hasNotificationPermission(): boolean` | Android 13+ `POST_NOTIFICATIONS` 확인 (그 아래는 알림 사용 여부) |
| `requestNotificationPermission()` | 네이티브 런타임 알림 권한 창 띄우기 |
| `openNotificationSettings()` | 앱 알림 설정 화면 열기 |
| `showFloating(jsonState)` / `hideFloating()` / `isFloatingShowing()` | 미니 타이머 켜기/끄기/표시 여부 |
| `updateStudyState(jsonState)` | 타이머 상태(실행 여부 · 오늘 시간 · 번 돈 · 과목 · 시작 시각 · 포모도로 남은 시간 · 테마 · 알림/플로팅 설정). 웹이 1초마다 넘기고, 네이티브도 `stateAt` 이후 경과를 직접 세어 백그라운드에서 JS 가 멈춰도 숫자가 이어짐 |
| `setTheme("light"\|"dark")` | 상태 표시줄 아이콘·배경색 맞춤 |
| `getFloatingPref(): "on"\|"off"\|""` | 네이티브에 남은 플로팅 설정 (알림창 버튼·알약 × 로 껐을 때 웹이 따라옴) |

웹 → 네이티브 콜백(웹이 정의): `window.__smAndroidRefresh()`, `window.__smAndroidFloating(on)`, `window.__smHandleBack()`.

### 흐름 요약

- 공부 **시작** → 웹이 `updateStudyState({running:true, notiOn, floating, …})` → `needService` 면 `StudyService` 가 포그라운드로 뜸
  - `notiOn` → 상단 알림창(`📚 공부 중 · 과목`)
  - `floating` + 권한 → 미니 타이머 알약
- **일시정지** → 서비스가 내려가고 알림·알약이 사라짐
- 설정 → **알림에 공부 시간 띄우기 [켬]** → (권한 없으면) 안드로이드 권한 창 → [허용]
- 설정 → **다른 앱 위에 미니 타이머 띄우기 [켬]** → (권한 없으면) '다른 앱 위에 표시' 설정 화면 → 돌아오면 자동 반영
- 알림창 `[미니 타이머 켜기/끄기]` · 알약 `×` · 길게 누르기 → 어느 쪽으로 꺼도 앱 설정·알림과 함께 맞춰짐

## 빌드

### GitHub Actions (자동)
`.github/workflows/build-android.yml` — `android/**` 또는 워크플로우가 `main` 에 바뀌면 자동 실행되고,
`workflow_dispatch` · `android-v*` 태그로도 실행됩니다.

> Pickle 의 GitHub 앱 토큰에는 `workflows` 쓰기 권한이 없어 `.github/workflows/` 에 직접 올리지 못합니다.
> 원본은 `tools/github-workflows/build-android.yml` 에 두었고, GitHub 웹에서 `.github/workflows/build-android.yml` 로 한 번 올려 주면 그때부터 자동으로 돕니다.

- JDK 17(Temurin) · Android SDK API 35 / build-tools 35.0.0 · Gradle wrapper 8.9
- 산출물: `StudyMate-Android-v{version}.apk` (+ `.sha256`) → Actions artifact + **GitHub Release `android-v{version}`**
- 검증 단계에서 `aapt2 dump badging`(패키지·권한·SDK)과 `apksigner verify`(서명)를 찍습니다.
- Release 는 `make_latest: false` 라서 Windows 릴리스(`v1.6.2` 등)가 Latest 로 남습니다.

### 로컬
```bash
cd android
export JAVA_HOME=<JDK 17>   ANDROID_HOME=<Android SDK: platforms;android-35, build-tools;35.0.0>
./gradlew assembleRelease   # → app/build/outputs/apk/release/app-release.apk
```

### 버전 올리기
`android/app/build.gradle.kts` 의 `versionName`(예: `1.6.2`)과 `versionCode`(예: `10602` → `10603`)를 올려 커밋하면
새 `android-v{version}` Release 가 만들어집니다. 웹 버전(`app/app.js` 의 `APP_VERSION`)과 맞춰 두면 편해요.

## 서명 키 (`keystore/studymate-release.jks`)

- **일부러 저장소에 넣어 둔 고정 키**입니다. 매번 같은 키로 서명해야 새 APK 가 기존 설치 위에 덮어써집니다.
- 비밀번호도 `build.gradle.kts` 에 그대로 있습니다(`studymate-ondo-2026`, alias `studymate`).
  **개인 사이드로드 전용**이라 비밀이 아니에요 — Play 스토어 배포·공개 배포용 키가 아닙니다.
- 이 키를 바꾸면 지금 깔린 공부메이트 앱을 지우고 다시 설치해야 합니다.
- 공개 저장소라 누구나 같은 인증서로 서명할 수 있으므로, 설치는 꼭 이 저장소의 Release(`android-v*`)에서 받은 파일로 해 주세요.

## 참고

- WebView 는 `jimingim993-hash.github.io/studymate-widget` 안만 앱 안에서 열고, 바깥 링크는 기본 브라우저로 보냅니다.
- 로컬 저장소(`localStorage` — 동기화 코드 `sm-…`, 공부 기록 등)는 앱 데이터에 그대로 남아 재시작 후에도 사라지지 않습니다.
- `android/local.properties` · `.gradle/` · `app/build/` 는 `.gitignore` 로 제외됩니다.
