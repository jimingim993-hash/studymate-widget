# GitHub Actions 워크플로 보관본

이 폴더의 파일은 GitHub 저장소의 `.github/workflows/` 에 그대로 올려 쓰는 원본입니다.
(Pickle의 GitHub 앱 토큰에는 `workflows` 쓰기 권한이 없어, 웹에서 업로드했습니다.)

- `build-windows.yml` → `.github/workflows/build-windows.yml` (windows-latest에서 exe 빌드)
- `build-android.yml` → `.github/workflows/build-android.yml` (ubuntu-latest에서 공부메이트 Android APK 빌드 → `android-v{version}` Release) — 2026-12-26 추가
- Pages 배포는 저장소가 공개(또는 Pro)일 때 `.github/workflows/` 에 Pages 워크플로를 추가해 켤 수 있습니다.
