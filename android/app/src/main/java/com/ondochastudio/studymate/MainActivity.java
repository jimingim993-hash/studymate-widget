package com.ondochastudio.studymate;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.util.Log;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.activity.ComponentActivity;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import java.lang.ref.WeakReference;
import java.util.Locale;

/**
 * 공부메이트 Android 앱의 화면.
 * GitHub Pages 에 올라가 있는 웹 화면(https://jimingim993-hash.github.io/studymate-widget/)을
 * WebView 로 띄우므로, 웹이 업데이트되면 APK 를 다시 깔지 않아도 UI·기능이 자동으로 따라온다.
 * 여기에 더해 window.StudyMateAndroid 브릿지로 네이티브 알림·다른 앱 위 미니 타이머·권한을 쓴다.
 */
public class MainActivity extends ComponentActivity {
    private static final String TAG = "StudyMateMain";
    private static final String START_URL = "https://jimingim993-hash.github.io/studymate-widget/";
    private static final String HOST = "jimingim993-hash.github.io";
    private static final String PATH_PREFIX = "/studymate-widget";

    private static final int BG_LIGHT = 0xFFFBF6EE;
    private static final int BG_DARK = 0xFF221F1B;
    private static final int INK_LIGHT = 0xFF342E28;
    private static final int INK_DARK = 0xFFF4ECE1;

    private static WeakReference<MainActivity> sRef = new WeakReference<>(null);

    private WebView webView;
    private FrameLayout rootView;
    private View splash;
    private View errorView;
    private boolean visible = false;
    private boolean pageLoaded = false;
    private boolean darkNow = false;

    private ValueCallback<Uri[]> filePathCallback;
    private ActivityResultLauncher<Intent> fileChooserLauncher;
    private ActivityResultLauncher<String> notiPermLauncher;

    /** 앱이 지금 화면에 떠 있는가 — 백그라운드에서 포그라운드 서비스를 새로 띄우지 않게 하는 데 쓴다 */
    public static boolean isVisible() {
        MainActivity a = sRef.get();
        return a != null && a.visible;
    }

    /** 네이티브(알림창 버튼·알약 ×)에서 플로팅 설정을 바꿨을 때 웹에 알린다 */
    public static void notifyFloatingChanged(final boolean on) {
        final MainActivity a = sRef.get();
        if (a == null) return;
        a.runOnUiThread(new Runnable() {
            @Override public void run() {
                a.evaluateJs("window.__smAndroidFloating && window.__smAndroidFloating(" + (on ? "true" : "false") + ")");
            }
        });
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        sRef = new WeakReference<>(this);
        darkNow = StudyStateStore.darkTheme(this);

        fileChooserLauncher = registerForActivityResult(
                new ActivityResultContracts.StartActivityForResult(), result -> {
                    if (filePathCallback == null) return;
                    Uri[] uris = null;
                    Intent data = result.getData();
                    if (result.getResultCode() == Activity.RESULT_OK && data != null) {
                        if (data.getClipData() != null && data.getClipData().getItemCount() > 0) {
                            int n = data.getClipData().getItemCount();
                            uris = new Uri[n];
                            for (int i = 0; i < n; i++) uris[i] = data.getClipData().getItemAt(i).getUri();
                        } else if (data.getData() != null) {
                            uris = new Uri[]{ data.getData() };
                        }
                    }
                    filePathCallback.onReceiveValue(uris);
                    filePathCallback = null;
                });

        notiPermLauncher = registerForActivityResult(
                new ActivityResultContracts.RequestPermission(), granted -> {
                    evaluateJs("window.__smAndroidRefresh && window.__smAndroidRefresh()");
                    StudyService.sync(this);
                });

        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);

        rootView = new FrameLayout(this);
        rootView.setBackgroundColor(darkNow ? BG_DARK : BG_LIGHT);

        webView = new WebView(this);
        webView.setBackgroundColor(darkNow ? BG_DARK : BG_LIGHT);
        rootView.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        rootView.addView(buildSplash(), new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        errorView = buildErrorView();
        rootView.addView(errorView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        setContentView(rootView);

        /* Android 15(edge-to-edge 강제) 대응 — 상태 표시줄·내비게이션 바·키보드 높이만큼 안쪽으로 */
        ViewCompat.setOnApplyWindowInsetsListener(rootView, (v, insets) -> {
            Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars()
                    | WindowInsetsCompat.Type.displayCutout());
            Insets ime = insets.getInsets(WindowInsetsCompat.Type.ime());
            v.setPadding(bars.left, bars.top, bars.right, Math.max(bars.bottom, ime.bottom));
            return WindowInsetsCompat.CONSUMED;
        });

        configureWebView();
        applyThemeNow(darkNow, false);
        webView.loadUrl(START_URL);

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() {
                handleBack();
            }
        });
    }

    private int dp(float v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    private View buildSplash() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(darkNow ? BG_DARK : BG_LIGHT);
        TextView t = new TextView(this);
        t.setText("공부메이트");
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, 22);
        t.setGravity(Gravity.CENTER);
        t.setTextColor(darkNow ? INK_DARK : INK_LIGHT);
        TextView s = new TextView(this);
        s.setText("불러오는 중…");
        s.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        s.setGravity(Gravity.CENTER);
        s.setPadding(0, dp(8), 0, 0);
        s.setTextColor(darkNow ? 0xFFC2B7A8 : 0xFF6F665C);
        box.addView(t);
        box.addView(s);
        splash = box;
        return box;
    }

    private View buildErrorView() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setPadding(dp(28), dp(28), dp(28), dp(28));
        box.setBackgroundColor(darkNow ? BG_DARK : BG_LIGHT);
        box.setVisibility(View.GONE);

        TextView t = new TextView(this);
        t.setText("공부메이트를 불러오지 못했어요\n인터넷 연결을 확인한 뒤 다시 불러와 주세요");
        t.setGravity(Gravity.CENTER);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        t.setLineSpacing(dp(4), 1f);
        t.setTextColor(darkNow ? INK_DARK : INK_LIGHT);

        Button b = new Button(this);
        b.setText("다시 불러오기");
        b.setAllCaps(false);
        b.setOnClickListener(v -> {
            if (errorView != null) errorView.setVisibility(View.GONE);
            if (splash != null) splash.setVisibility(View.VISIBLE);
            pageLoaded = false;
            if (webView != null) webView.loadUrl(START_URL);
        });
        LinearLayout.LayoutParams bp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        bp.topMargin = dp(16);
        box.addView(t);
        box.addView(b, bp);
        return box;
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void configureWebView() {
        WebSettings ws = webView.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setDatabaseEnabled(true);
        ws.setJavaScriptCanOpenWindowsAutomatically(true);
        ws.setMediaPlaybackRequiresUserGesture(false);
        ws.setLoadsImagesAutomatically(true);
        ws.setCacheMode(WebSettings.LOAD_DEFAULT);
        ws.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        ws.setAllowFileAccess(false);
        ws.setAllowContentAccess(true);
        ws.setSupportZoom(false);
        ws.setBuiltInZoomControls(false);
        ws.setDisplayZoomControls(false);
        ws.setUseWideViewPort(true);
        ws.setLoadWithOverviewMode(true);
        ws.setTextZoom(100);
        String ua = ws.getUserAgentString();
        if (ua == null) ua = "";
        ws.setUserAgentString(ua + " StudyMateAndroid/" + BuildConfig.VERSION_NAME);

        try { CookieManager.getInstance().setAcceptCookie(true); } catch (Exception ignored) {}
        webView.addJavascriptInterface(new StudyMateBridge(this), "StudyMateAndroid");
        webView.setWebViewClient(new SmWebViewClient());
        webView.setWebChromeClient(new SmChromeClient());
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
    }

    private class SmWebViewClient extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return handleUrl(request.getUrl());
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            pageLoaded = true;
            if (splash != null) splash.setVisibility(View.GONE);
            if (errorView != null && url != null && url.startsWith("https://" + HOST)) {
                errorView.setVisibility(View.GONE);
            }
            evaluateJs("window.__smAndroidRefresh && window.__smAndroidRefresh()");
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request != null && request.isForMainFrame()) showError();
        }
    }

    private class SmChromeClient extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                         FileChooserParams params) {
            if (filePathCallback != null) {
                filePathCallback.onReceiveValue(null);
                filePathCallback = null;
            }
            filePathCallback = callback;
            try {
                Intent intent = params != null ? params.createIntent() : null;
                if (intent == null) {
                    intent = new Intent(Intent.ACTION_GET_CONTENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType("*/*");
                }
                fileChooserLauncher.launch(intent);
                return true;
            } catch (ActivityNotFoundException e) {
                filePathCallback = null;
                callback.onReceiveValue(null);
                return false;
            } catch (Exception e) {
                filePathCallback = null;
                callback.onReceiveValue(null);
                return false;
            }
        }

        @Override
        public boolean onConsoleMessage(android.webkit.ConsoleMessage m) {
            if (m != null) Log.d(TAG + "-Console", m.message() + " @" + m.lineNumber());
            return true;
        }

        @Override
        public void onProgressChanged(WebView view, int newProgress) {
            if (newProgress >= 70 && pageLoaded && splash != null) splash.setVisibility(View.GONE);
        }
    }

    /** 공부메이트(GitHub Pages) 안의 이동은 WebView 에서, 바깥 링크는 기본 브라우저로 */
    private boolean handleUrl(Uri uri) {
        if (uri == null) return false;
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
        if ("http".equals(scheme) || "https".equals(scheme)) {
            String host = uri.getHost();
            String path = uri.getPath();
            if (HOST.equalsIgnoreCase(host) && path != null && path.startsWith(PATH_PREFIX)) return false;
            openExternal(uri);
            return true;
        }
        if ("javascript".equals(scheme) || "about".equals(scheme)) return false;
        openExternal(uri);
        return true;
    }

    private void openExternal(Uri uri) {
        try {
            Intent i = new Intent(Intent.ACTION_VIEW, uri);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(i);
        } catch (Exception e) {
            Log.w(TAG, "openExternal: " + uri, e);
        }
    }

    private void showError() {
        pageLoaded = false;
        if (splash != null) splash.setVisibility(View.GONE);
        if (errorView != null) errorView.setVisibility(View.VISIBLE);
    }

    /* ───────────────────────── 뒤로가기 ───────────────────────── */

    private void handleBack() {
        if (webView == null) { finish(); return; }
        if (webView.canGoBack()) { webView.goBack(); return; }
        /* 열린 시트(설정·꾸미기·사용법…)가 있으면 웹이 닫는다 */
        webView.evaluateJavascript(
                "(function(){try{return !!(window.__smHandleBack && window.__smHandleBack());}catch(e){return false;}})()",
                value -> {
                    if (value != null && value.contains("true")) return;
                    moveTaskToBack(true);
                });
    }

    /* ───────────────────────── 생명주기 ───────────────────────── */

    @Override
    protected void onResume() {
        super.onResume();
        visible = true;
        if (webView != null) {
            try { webView.onResume(); } catch (Exception ignored) {}
        }
        evaluateJs("window.__smAndroidRefresh && window.__smAndroidRefresh()");
        StudyService.sync(this);
    }

    @Override
    protected void onPause() {
        visible = false;
        super.onPause();
        /* WebView.onPause() 는 부르지 않는다 — 백그라운드에서도 JS 가 조금 더 오래 상태를 보낼 수 있게 */
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            try { webView.removeJavascriptInterface("StudyMateAndroid"); } catch (Exception ignored) {}
            try {
                ViewGroup parent = (ViewGroup) webView.getParent();
                if (parent != null) parent.removeView(webView);
                webView.destroy();
            } catch (Exception ignored) {}
            webView = null;
        }
        if (sRef.get() == this) sRef = new WeakReference<>(null);
        super.onDestroy();
    }

    void evaluateJs(String js) {
        if (webView == null || !pageLoaded) return;
        try { webView.evaluateJavascript(js, null); } catch (Exception ignored) {}
    }

    /* ───────────────────────── 권한 ───────────────────────── */

    public boolean hasNotiPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return ContextCompat.checkSelfPermission(this, android.Manifest.permission.POST_NOTIFICATIONS)
                    == PackageManager.PERMISSION_GRANTED;
        }
        try { return NotificationManagerCompat.from(this).areNotificationsEnabled(); }
        catch (Exception e) { return true; }
    }

    public void requestNotiPermission() {
        if (hasNotiPermission()) {
            evaluateJs("window.__smAndroidRefresh && window.__smAndroidRefresh()");
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            try { notiPermLauncher.launch(android.Manifest.permission.POST_NOTIFICATIONS); }
            catch (Exception e) { openNotificationSettings(); }
        } else {
            openNotificationSettings();
        }
    }

    public void openNotificationSettings() {
        try {
            Intent i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
            i.putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
            startActivity(i);
        } catch (Exception e) {
            try { startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.parse("package:" + getPackageName()))); } catch (Exception ignored) {}
        }
    }

    public void openOverlaySettings() {
        try {
            Intent i = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:" + getPackageName()));
            startActivity(i);
        } catch (Exception e) {
            try { startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION)); } catch (Exception ignored) {}
        }
    }

    /* ───────────────────────── 테마(상태 표시줄) ───────────────────────── */

    public void applyNativeTheme(final boolean dark) {
        runOnUiThread(new Runnable() {
            @Override public void run() { applyThemeNow(dark, true); }
        });
    }

    private void applyThemeNow(boolean dark, boolean updateWeb) {
        darkNow = dark;
        int bg = dark ? BG_DARK : BG_LIGHT;
        try {
            if (rootView != null) rootView.setBackgroundColor(bg);
            if (webView != null) webView.setBackgroundColor(bg);
            if (splash != null) splash.setBackgroundColor(bg);
            if (errorView != null) errorView.setBackgroundColor(bg);
            getWindow().getDecorView().setBackgroundColor(bg);
            WindowInsetsControllerCompat wic = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
            if (wic != null) {
                wic.setAppearanceLightStatusBars(!dark);
                wic.setAppearanceLightNavigationBars(!dark);
            }
        } catch (Exception ignored) {}
    }
}
