package com.ondochastudio.studymate;

import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.webkit.JavascriptInterface;

/**
 * 웹 화면의 window.StudyMateAndroid — 웹(공부메이트)이 네이티브 기능을 부르는 창구.
 * 웹 쪽 훅은 이 객체가 있을 때만 동작하므로 일반 브라우저·PC 앱에는 영향이 없다.
 */
public class StudyMateBridge {
    private final MainActivity activity;
    private final Handler main = new Handler(Looper.getMainLooper());

    StudyMateBridge(MainActivity a) {
        this.activity = a;
    }

    /* ── 기본 정보 ── */

    @JavascriptInterface
    public boolean isNative() {
        return true;
    }

    @JavascriptInterface
    public String getAppVersion() {
        return BuildConfig.VERSION_NAME;
    }

    /* ── 권한 ── */

    @JavascriptInterface
    public boolean hasOverlayPermission() {
        try { return Settings.canDrawOverlays(activity.getApplicationContext()); } catch (Exception e) { return false; }
    }

    /** '다른 앱 위에 표시' 설정 화면을 연다. 이미 허용돼 있으면 true. */
    @JavascriptInterface
    public boolean requestOverlayPermission() {
        if (hasOverlayPermission()) return true;
        main.post(new Runnable() {
            @Override public void run() { activity.openOverlaySettings(); }
        });
        return false;
    }

    @JavascriptInterface
    public boolean hasNotificationPermission() {
        return activity.hasNotiPermission();
    }

    /** Android 13+ 알림 권한을 네이티브 창으로 묻는다. 이미 허용돼 있으면 true. */
    @JavascriptInterface
    public boolean requestNotificationPermission() {
        if (hasNotificationPermission()) return true;
        main.post(new Runnable() {
            @Override public void run() { activity.requestNotiPermission(); }
        });
        return false;
    }

    @JavascriptInterface
    public void openNotificationSettings() {
        main.post(new Runnable() {
            @Override public void run() { activity.openNotificationSettings(); }
        });
    }

    /* ── 플로팅 미니 타이머 ── */

    /** 네이티브에 저장된 플로팅 설정 ("on" / "off" / "") */
    @JavascriptInterface
    public String getFloatingPref() {
        return StudyStateStore.floatPref(activity);
    }

    @JavascriptInterface
    public boolean showFloating(String jsonState) {
        if (jsonState != null && jsonState.length() > 0) StudyStateStore.update(activity, jsonState);
        boolean ok = hasOverlayPermission();
        if (ok) {
            StudyStateStore.setFloating(activity, true);
            StudyService.sync(activity);
        }
        return ok;
    }

    @JavascriptInterface
    public void hideFloating() {
        StudyStateStore.setFloating(activity, false);
        StudyService.sync(activity);
    }

    @JavascriptInterface
    public boolean isFloatingShowing() {
        return StudyService.isFloatingShowing();
    }

    /* ── 상태 ── */

    /** 타이머 상태(JSON)를 네이티브로 넘긴다 — 알림·플로팅 숫자가 실제 타이머와 맞춰진다. */
    @JavascriptInterface
    public void updateStudyState(String jsonState) {
        StudyStateStore.update(activity, jsonState);
        StudyService.sync(activity);
    }

    /** 화면 테마가 바뀌면 상태 표시줄 아이콘·배경도 맞춘다 */
    @JavascriptInterface
    public void setTheme(final String theme) {
        main.post(new Runnable() {
            @Override public void run() { activity.applyNativeTheme("dark".equals(theme)); }
        });
    }
}
