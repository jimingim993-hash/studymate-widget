package com.ondochastudio.studymate;

import android.content.Context;
import android.content.SharedPreferences;
import android.provider.Settings;

import org.json.JSONObject;

/**
 * 웹 화면(공부메이트)이 보내 준 현재 상태(JSON)를 보관한다.
 * 서비스·브릿지·액티비티가 같은 값을 본다. SharedPreferences 에도 남겨,
 * 앱 프로세스가 다시 떠도 마지막 상태를 이어 갈 수 있게 한다.
 */
public final class StudyStateStore {
    private static final String PREFS = "studymate_native";
    private static final String K_STATE = "state_json";
    private static final String K_FLOAT_PREF = "floating_pref";
    private static final String K_PILL_X = "pill_x";
    private static final String K_PILL_Y = "pill_y";

    private static final Object LOCK = new Object();
    private static JSONObject sState;

    private StudyStateStore() {}

    private static SharedPreferences prefs(Context c) {
        return c.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    public static JSONObject state(Context c) {
        synchronized (LOCK) {
            if (sState == null) {
                String raw = prefs(c).getString(K_STATE, null);
                JSONObject o = null;
                if (raw != null) {
                    try { o = new JSONObject(raw); } catch (Exception ignored) { o = null; }
                }
                sState = o != null ? o : new JSONObject();
            }
            return sState;
        }
    }

    /** 웹 JS 가 넘긴 상태 JSON 으로 갈아끼운다. */
    public static void update(Context c, String json) {
        if (json == null || json.length() == 0) return;
        try {
            JSONObject o = new JSONObject(json);
            synchronized (LOCK) {
                sState = o;
                SharedPreferences.Editor ed = prefs(c).edit();
                ed.putString(K_STATE, json);
                if (o.has("floating")) ed.putString(K_FLOAT_PREF, o.optBoolean("floating") ? "on" : "off");
                ed.apply();
            }
        } catch (Exception ignored) {}
    }

    public static boolean running(Context c) { return state(c).optBoolean("running", false); }
    public static boolean notiOn(Context c) { return state(c).optBoolean("notiOn", false); }
    public static boolean floating(Context c) { return state(c).optBoolean("floating", false); }
    public static boolean darkTheme(Context c) { return "dark".equals(state(c).optString("theme", "light")); }

    /** 사용자가 '다른 앱 위에 표시' 권한을 허용했는가 */
    public static boolean canOverlay(Context c) {
        try { return Settings.canDrawOverlays(c.getApplicationContext()); } catch (Exception e) { return false; }
    }

    /**
     * 포그라운드 서비스를 돌려야 하는가.
     *  - 공부 중 + 알림 켬        → 상단 알림창에 공부 시간 표시
     *  - 공부 중 + 플로팅 켬(권한 있음) → 다른 앱 위 미니 타이머
     */
    public static boolean needService(Context c) {
        boolean running = running(c);
        if (!running) return false;
        boolean noti = notiOn(c);
        boolean floatOn = floating(c) && canOverlay(c);
        return noti || floatOn;
    }

    /** 네이티브에 저장된 '다른 앱 위에 띄우기' 의사 ("on"/"off"/"") */
    public static String floatPref(Context c) {
        return prefs(c).getString(K_FLOAT_PREF, "");
    }

    /** 플로팅 켜기/끄기 — 알약 ×·길게 누르기·알림창 버튼에서도 바꾼다. */
    public static void setFloating(Context c, boolean on) {
        synchronized (LOCK) {
            JSONObject cur = state(c);
            try {
                JSONObject copy = new JSONObject(cur.toString());
                copy.put("floating", on);
                sState = copy;
            } catch (Exception ignored) {}
            prefs(c).edit()
                    .putString(K_FLOAT_PREF, on ? "on" : "off")
                    .putString(K_STATE, sState.toString())
                    .apply();
        }
    }

    public static int pillX(Context c) { return prefs(c).getInt(K_PILL_X, Integer.MIN_VALUE); }
    public static int pillY(Context c) { return prefs(c).getInt(K_PILL_Y, Integer.MIN_VALUE); }
    public static void setPillPos(Context c, int x, int y) {
        prefs(c).edit().putInt(K_PILL_X, x).putInt(K_PILL_Y, y).apply();
    }
}
