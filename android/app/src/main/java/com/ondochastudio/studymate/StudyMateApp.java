package com.ondochastudio.studymate;

import android.app.Application;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.os.Build;

/** 공부메이트 Android 앱 진입점 — 알림 채널(조용한 낮은 중요도)을 만들어 둔다. */
public class StudyMateApp extends Application {
    /** 공부 중 알림 + 플로팅 서비스가 함께 쓰는 조용한 채널 */
    public static final String CHANNEL_LIVE = "studymate_live";

    @Override
    public void onCreate() {
        super.onCreate();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null && nm.getNotificationChannel(CHANNEL_LIVE) == null) {
                NotificationChannel ch = new NotificationChannel(
                        CHANNEL_LIVE, "공부 시간 알림", NotificationManager.IMPORTANCE_LOW);
                ch.setDescription("공부하는 동안 알림창에 오늘 공부 시간과 번 돈을 조용히 띄워요");
                ch.setSound(null, null);
                ch.enableVibration(false);
                ch.setShowBadge(false);
                ch.setLockscreenVisibility(android.app.Notification.VISIBILITY_PUBLIC);
                nm.createNotificationChannel(ch);
            }
        }
    }
}
