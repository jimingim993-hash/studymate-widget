package com.ondochastudio.studymate;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.provider.Settings;
import android.util.Log;

import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;

import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * 공부 중에만 도는 포그라운드 서비스 (specialUse).
 *  1) 상단 알림창에 "📚 공부 중 · {과목} / 오늘 {시간} · {번 돈}" 을 조용히 띄우고 주기적으로 갱신
 *  2) '다른 앱 위에 띄우기'가 켜져 있으면 미니 타이머 알약(FloatingPill)을 띄운다
 * 웹 JS 가 1초마다 상태를 보내 주고, 화면이 백그라운드에서 멈춰도(elapsed) 서비스가 직접 초를 센다.
 */
public class StudyService extends Service {
    private static final String TAG = "StudyService";
    public static final String ACTION_SYNC = "com.ondochastudio.studymate.action.SYNC";
    public static final String ACTION_TOGGLE_FLOATING = "com.ondochastudio.studymate.action.TOGGLE_FLOATING";
    public static final String ACTION_FLOATING_OFF = "com.ondochastudio.studymate.action.FLOATING_OFF";

    private static final int NOTI_ID = 1602;
    private static final long TICK_MS = 1000L;

    private static StudyService sInstance;

    private Handler handler;
    private FloatingPill pill;
    private boolean ticking = false;
    private boolean foregrounded = false;
    private String lastNotiSig = "";

    private final Runnable ticker = new Runnable() {
        @Override public void run() {
            ticking = false;
            if (sInstance != StudyService.this) return;
            if (!StudyStateStore.needService(StudyService.this)) { shutDown(); return; }
            renderOnMain(false);
            schedule();
        }
    };

    /** 브릿지(어느 스레드에서든)에서 부른다 — 필요하면 서비스를 띄우고, 아니면 내린다. */
    public static void sync(Context context) {
        Context app = context.getApplicationContext();
        StudyService inst = sInstance;
        if (StudyStateStore.needService(app)) {
            if (inst != null) { inst.render(true); return; }
            /* 화면 밖(백그라운드)에서 JS 가 부른 경우: Android 12+ 는 백그라운드에서
               포그라운드 서비스를 새로 못 띄우게 막는다 → 앱이 앞에 있을 때만 띄운다. */
            if (!MainActivity.isVisible()) return;
            try {
                ContextCompat.startForegroundService(app,
                        new Intent(app, StudyService.class).setAction(ACTION_SYNC));
            } catch (Exception e) {
                Log.w(TAG, "startForegroundService failed", e);
            }
        } else if (inst != null) {
            inst.shutDown();
        }
    }

    public static boolean isFloatingShowing() {
        StudyService inst = sInstance;
        return inst != null && inst.pill != null && inst.pill.isAttached();
    }

    private void post(Runnable r) {
        if (handler == null) handler = new Handler(Looper.getMainLooper());
        if (Looper.myLooper() == Looper.getMainLooper()) r.run();
        else handler.post(r);
    }

    @Override
    public void onCreate() {
        super.onCreate();
        sInstance = this;
        handler = new Handler(Looper.getMainLooper());
        pill = new FloatingPill(this, new FloatingPill.Listener() {
            @Override public void onTap() { openApp(); }
            @Override public void onDismiss() {
                post(new Runnable() {
                    @Override public void run() {
                        StudyStateStore.setFloating(StudyService.this, false);
                        MainActivity.notifyFloatingChanged(false);
                        sync(StudyService.this);
                    }
                });
            }
        });
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null && intent.getAction() != null ? intent.getAction() : ACTION_SYNC;
        if (ACTION_TOGGLE_FLOATING.equals(action)) toggleFloating();
        else if (ACTION_FLOATING_OFF.equals(action)) {
            StudyStateStore.setFloating(this, false);
            MainActivity.notifyFloatingChanged(false);
        }

        /* startForegroundService 로 불렸으면 필요 여부와 상관없이 먼저 startForeground 를 불러야 한다 */
        ensureForeground();
        if (StudyStateStore.needService(this)) {
            renderOnMain(true);
            schedule();
            return START_STICKY;
        }
        shutDown();
        return START_NOT_STICKY;
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onDestroy() {
        if (handler != null) handler.removeCallbacks(ticker);
        ticking = false;
        if (pill != null) pill.hide();
        if (sInstance == this) sInstance = null;
        super.onDestroy();
    }

    /* ───────────────────────── 알림·알약 그리기 ───────────────────────── */

    private void schedule() {
        if (ticking || handler == null) return;
        ticking = true;
        handler.postDelayed(ticker, TICK_MS);
    }

    /** 메인 스레드로 올려서 그린다. */
    private void render(final boolean force) {
        post(new Runnable() {
            @Override public void run() {
                if (sInstance == StudyService.this) renderOnMain(force);
            }
        });
    }

    private void ensureForeground() {
        try {
            Snap sn = Snap.of(StudyStateStore.state(this), System.currentTimeMillis());
            boolean live = sn.running && sn.notiOn;
            boolean floatOn = sn.floating && StudyStateStore.canOverlay(this);
            Notification n = buildNotification(sn, live, floatOn);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                startForeground(NOTI_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
            } else {
                startForeground(NOTI_ID, n);
            }
            foregrounded = true;
            lastNotiSig = sigOf(sn, live, floatOn);
        } catch (Exception e) {
            Log.w(TAG, "startForeground failed", e);
            foregrounded = false;
        }
    }

    private void renderOnMain(boolean force) {
        if (!StudyStateStore.needService(this)) { shutDown(); return; }
        Snap sn = Snap.of(StudyStateStore.state(this), System.currentTimeMillis());
        boolean live = sn.running && sn.notiOn;
        boolean canOverlay = StudyStateStore.canOverlay(this);
        boolean floatOn = sn.floating && canOverlay;

        /* 2) 다른 앱 위 미니 타이머 알약 */
        boolean wantPill = sn.running && floatOn;
        if (wantPill && pill != null) {
            pill.show(sn.dark);
            String badge = sn.breakPhase ? "☕" : "▶";
            String time = sn.breakPhase ? Snap.hms(sn.pomoLeftNow()) : Snap.hms(sn.elapsedNow());
            String sub = sn.subject + " · " + sn.todayText() + " · " + sn.wonText();
            pill.update(time, sub, badge);
        } else if (pill != null) {
            pill.hide();
        }

        /* 1) 상단 알림창 — 글자가 바뀔 때만 갱신 */
        String sig = sigOf(sn, live, floatOn);
        if (force || !sig.equals(lastNotiSig)) {
            lastNotiSig = sig;
            try {
                NotificationManager nm = getSystemService(NotificationManager.class);
                if (nm != null) nm.notify(NOTI_ID, buildNotification(sn, live, floatOn));
            } catch (Exception e) {
                Log.w(TAG, "notify failed", e);
            }
        }
    }

    private static String sigOf(Snap sn, boolean live, boolean floatOn) {
        return (live ? "L" : "F") + "|" + sn.title() + "|" + sn.body() + "|" + floatOn;
    }

    private Notification buildNotification(Snap sn, boolean live, boolean floatOn) {
        String title = live ? sn.title() : "공부메이트 · 미니 타이머";
        String text = live ? sn.body()
                : (sn.todayText() + " · " + sn.wonText() + " · 다른 앱 위에 미니 타이머가 떠 있어요");

        Intent open = new Intent(this, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentPi = PendingIntent.getActivity(this, 1, open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        PendingIntent togglePi = PendingIntent.getService(this, 2,
                new Intent(this, StudyService.class).setAction(ACTION_TOGGLE_FLOATING),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        String floatLabel = floatOn ? "미니 타이머 끄기" : "미니 타이머 켜기";

        NotificationCompat.Builder b = new NotificationCompat.Builder(this, StudyMateApp.CHANNEL_LIVE)
                .setSmallIcon(R.drawable.ic_stat_studymate)
                .setContentTitle(title)
                .setContentText(text)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(text))
                .setContentIntent(contentPi)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setSilent(true)
                .setShowWhen(false)
                .setCategory(NotificationCompat.CATEGORY_STOPWATCH)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
                .addAction(0, floatLabel, togglePi);
        if (sn.pomo && sn.running && sn.pomoTotal > 0) {
            int total = Math.max(1, sn.pomoTotal);
            int left = Math.max(0, Math.min(total, sn.pomoLeftNow()));
            b.setProgress(total, total - left, false);
        }
        return b.build();
    }

    /* ───────────────────────── 동작 ───────────────────────── */

    private void toggleFloating() {
        boolean cur = StudyStateStore.floating(this);
        boolean want = !cur;
        if (want && !StudyStateStore.canOverlay(this)) {
            /* 권한이 없으면 '다른 앱 위에 표시' 설정 화면을 바로 연다 — 허용하고 돌아오면 뜬다 */
            StudyStateStore.setFloating(this, true);
            MainActivity.notifyFloatingChanged(true);
            try {
                Intent i = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                        Uri.parse("package:" + getPackageName()));
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(i);
            } catch (Exception e) {
                Log.w(TAG, "overlay settings", e);
            }
            return;
        }
        StudyStateStore.setFloating(this, want);
        MainActivity.notifyFloatingChanged(want);
    }

    private void openApp() {
        try {
            Intent i = new Intent(this, MainActivity.class);
            i.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            startActivity(i);
        } catch (Exception e) {
            Log.w(TAG, "openApp", e);
        }
    }

    private void shutDown() {
        post(new Runnable() {
            @Override public void run() {
                if (handler != null) handler.removeCallbacks(ticker);
                ticking = false;
                if (pill != null) pill.hide();
                if (foregrounded) {
                    try { ServiceCompat.stopForeground(StudyService.this, ServiceCompat.STOP_FOREGROUND_REMOVE); }
                    catch (Exception ignored) {}
                    foregrounded = false;
                }
                stopSelf();
            }
        });
    }

    /* ───────────────────────── 상태 계산 ───────────────────────── */

    /** 웹 JS 가 보낸 JSON 을 읽어 '지금' 기준 숫자·문구를 만든다. */
    static final class Snap {
        boolean running;
        boolean pomo;
        boolean breakPhase;
        boolean dark;
        boolean notiOn;
        boolean floating;
        String subject;
        long todaySeconds;
        long earned;
        long startAt;
        long stateAt;
        int pomoLeft;
        int pomoTotal;
        long now;

        static Snap of(JSONObject o, long now) {
            Snap s = new Snap();
            s.running = o.optBoolean("running", false);
            s.pomo = o.optBoolean("pomo", false);
            s.breakPhase = s.pomo && "break".equals(o.optString("phase", ""));
            String subj = o.optString("subject", "");
            s.subject = (subj == null || subj.trim().length() == 0) ? "공부" : subj.trim();
            s.todaySeconds = Math.max(0, o.optLong("todaySeconds", 0));
            s.earned = Math.max(0, o.optLong("earned", 0));
            s.startAt = o.optLong("startAt", 0);
            s.stateAt = o.optLong("stateAt", now);
            s.pomoLeft = Math.max(0, o.optInt("pomoLeft", 0));
            s.pomoTotal = Math.max(0, o.optInt("pomoTotal", 0));
            s.dark = "dark".equals(o.optString("theme", "light"));
            s.notiOn = o.optBoolean("notiOn", false);
            s.floating = o.optBoolean("floating", false);
            s.now = now;
            if (s.stateAt > now) s.stateAt = now;
            return s;
        }

        /** JS 가 마지막으로 상태를 보낸 뒤 흐른 시간(초) — 백그라운드에서 JS 가 멈춰도 초를 잇는다 */
        long lagSec() {
            if (!running) return 0;
            long d = (now - stateAt) / 1000L;
            if (d < 0) d = 0;
            if (d > 6 * 3600L) d = 6 * 3600L;   // 비정상적으로 긴 공백은 과적립 방지
            return d;
        }

        long todayNow() {
            if (!running || breakPhase) return todaySeconds;
            return todaySeconds + lagSec();
        }

        int pomoLeftNow() {
            long sub = running ? lagSec() : 0;
            return (int) Math.max(0, pomoLeft - sub);
        }

        /** 지금 이어서 공부한 시간(초) — 일시정지하면 0부터 다시 */
        int elapsedNow() {
            if (!running || startAt <= 0) return 0;
            long d = (now - startAt) / 1000L;
            if (d < 0) d = 0;
            return (int) Math.min(d, 24 * 3600L);
        }

        String todayText() {
            long t = todayNow();
            long h = t / 3600L;
            long m = (t % 3600L) / 60L;
            return "오늘 " + h + "시간 " + two(m) + "분";
        }

        String wonText() {
            return String.format(Locale.KOREA, "₩%,d", Math.max(0, earned));
        }

        String sinceText() {
            if (startAt <= 0) return "";
            try {
                SimpleDateFormat f = new SimpleDateFormat("HH:mm", Locale.KOREA);
                return " · " + f.format(new Date(startAt)) + "부터";
            } catch (Exception e) {
                return "";
            }
        }

        String title() {
            return breakPhase ? "☕ 휴식 중" : "📚 공부 중 · " + subject;
        }

        String body() {
            if (breakPhase) {
                int l = pomoLeftNow();
                return two(l / 60L) + ":" + two(l % 60L) + " 남음 · " + todayText() + " · " + wonText();
            }
            return todayText() + " · " + wonText() + sinceText();
        }

        static String two(long v) {
            return String.format(Locale.KOREA, "%02d", Math.max(0, v));
        }

        /** 0:45:12 / 45:12 */
        static String hms(int sec) {
            long s = Math.max(0, sec);
            long h = s / 3600L, m = (s % 3600L) / 60L, r = s % 60L;
            if (h > 0) return String.format(Locale.KOREA, "%d:%02d:%02d", h, m, r);
            return String.format(Locale.KOREA, "%02d:%02d", m, r);
        }
    }
}
