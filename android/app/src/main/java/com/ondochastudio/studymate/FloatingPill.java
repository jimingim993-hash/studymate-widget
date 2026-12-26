package com.ondochastudio.studymate;

import android.content.Context;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.DisplayMetrics;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.view.WindowManager;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * 다른 앱 위에 떠 있는 미니 타이머 알약 (SYSTEM_ALERT_WINDOW).
 *  - 드래그해서 위치 이동 (위치는 기억)
 *  - 탭 → 공부메이트 앱으로 복귀
 *  - 길게 누르기 / × → 숨기기
 * 파스텔 크림(라이트) · 다크 테마에 맞춰 색이 바뀐다.
 */
public class FloatingPill {
    public interface Listener {
        void onTap();
        void onDismiss();
    }

    private final Context ctx;
    private final Listener listener;
    private final WindowManager wm;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final int touchSlop;

    private LinearLayout pill;
    private TextView badge;
    private TextView timeView;
    private TextView subView;
    private LinearLayout.LayoutParams badgeLp;
    private WindowManager.LayoutParams lp;
    private boolean attached = false;
    private boolean dark = false;

    // 드래그·탭·길게 누르기
    private float downRawX, downRawY;
    private int startX, startY;
    private boolean dragging = false;
    private boolean pressConsumed = false;
    private Runnable longPress;

    public FloatingPill(Context context, Listener l) {
        this.ctx = context.getApplicationContext();
        this.listener = l;
        this.wm = (WindowManager) ctx.getSystemService(Context.WINDOW_SERVICE);
        this.touchSlop = ViewConfiguration.get(ctx).getScaledTouchSlop();
    }

    public boolean isAttached() {
        return attached;
    }

    private int dp(float v) {
        return Math.round(v * ctx.getResources().getDisplayMetrics().density);
    }

    /** 알약을 띄운다. 이미 같은 테마로 떠 있으면 그대로 둔다. */
    public void show(boolean wantDark) {
        if (attached && dark == wantDark) return;
        hide();
        this.dark = wantDark;
        build();
        attach();
    }

    public void hide() {
        if (attached && pill != null) {
            try { wm.removeView(pill); } catch (Exception ignored) {}
        }
        attached = false;
        pill = null;
        badge = null;
        timeView = null;
        subView = null;
    }

    /** 글자만 바꾼다 (초마다 불린다) */
    public void update(String time, String sub, String badgeText) {
        if (!attached || timeView == null) return;
        if (!timeView.getText().toString().equals(time)) timeView.setText(time);
        if (subView != null && !subView.getText().toString().equals(sub)) subView.setText(sub);
        if (badge != null && !badge.getText().toString().equals(badgeText)) badge.setText(badgeText);
    }

    private void build() {
        final int bg = dark ? 0xFF2B2722 : 0xFFFBF4E8;
        final int stroke = dark ? 0xFF453E34 : 0xFFE6DCCB;
        final int ink = dark ? 0xFFF4ECE1 : 0xFF342E28;
        final int ink2 = dark ? 0xFFC2B7A8 : 0xFF6F665C;
        final int badgeBg = dark ? 0xFFB2DDC0 : 0xFFA8D5B5;
        final int badgeInk = dark ? 0xFF1F2A22 : 0xFF234232;

        pill = new LinearLayout(ctx);
        pill.setOrientation(LinearLayout.HORIZONTAL);
        pill.setGravity(Gravity.CENTER_VERTICAL);
        GradientDrawable shape = new GradientDrawable();
        shape.setShape(GradientDrawable.RECTANGLE);
        shape.setColor(bg);
        shape.setCornerRadius(dp(27));
        shape.setStroke(Math.max(1, dp(1)), stroke);
        pill.setBackground(shape);
        pill.setElevation(dp(6));
        pill.setPadding(dp(10), dp(8), dp(8), dp(8));
        pill.setContentDescription("공부메이트 미니 타이머");

        badge = new TextView(ctx);
        badge.setGravity(Gravity.CENTER);
        badge.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        badge.setTypeface(null, android.graphics.Typeface.BOLD);
        GradientDrawable circle = new GradientDrawable();
        circle.setShape(GradientDrawable.OVAL);
        circle.setColor(badgeBg);
        badge.setBackground(circle);
        badge.setTextColor(badgeInk);
        badge.setIncludeFontPadding(false);
        badgeLp = new LinearLayout.LayoutParams(dp(30), dp(30));
        badgeLp.rightMargin = dp(8);
        badge.setLayoutParams(badgeLp);
        badge.setText("▶");

        LinearLayout col = new LinearLayout(ctx);
        col.setOrientation(LinearLayout.VERTICAL);
        col.setLayoutParams(new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT));

        timeView = new TextView(ctx);
        timeView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17);
        timeView.setTypeface(android.graphics.Typeface.DEFAULT_BOLD);
        timeView.setTextColor(ink);
        timeView.setIncludeFontPadding(false);
        timeView.setText("00:00");

        subView = new TextView(ctx);
        subView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 10.5f);
        subView.setTextColor(ink2);
        subView.setIncludeFontPadding(false);
        subView.setPadding(0, dp(2), 0, 0);
        subView.setText("오늘 0시간 00분");

        col.addView(timeView);
        col.addView(subView);

        TextView close = new TextView(ctx);
        close.setText("×");
        close.setTextSize(TypedValue.COMPLEX_UNIT_SP, 19);
        close.setTextColor(ink2);
        close.setIncludeFontPadding(false);
        close.setPadding(dp(10), dp(2), dp(6), dp(4));
        close.setContentDescription("미니 타이머 숨기기");
        close.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                if (listener != null) listener.onDismiss();
            }
        });

        pill.addView(badge);
        pill.addView(col);
        pill.addView(close);

        pill.setOnTouchListener(new View.OnTouchListener() {
            @Override public boolean onTouch(View v, MotionEvent ev) {
                switch (ev.getActionMasked()) {
                    case MotionEvent.ACTION_DOWN:
                        downRawX = ev.getRawX();
                        downRawY = ev.getRawY();
                        startX = lp != null ? lp.x : 0;
                        startY = lp != null ? lp.y : 0;
                        dragging = false;
                        pressConsumed = false;
                        longPress = new Runnable() {
                            @Override public void run() {
                                if (!dragging) {
                                    pressConsumed = true;
                                    if (listener != null) listener.onDismiss();
                                }
                            }
                        };
                        handler.postDelayed(longPress, 550);
                        return true;
                    case MotionEvent.ACTION_MOVE: {
                        if (lp == null) return true;
                        float dx = ev.getRawX() - downRawX;
                        float dy = ev.getRawY() - downRawY;
                        if (!dragging && (Math.abs(dx) > touchSlop || Math.abs(dy) > touchSlop)) {
                            dragging = true;
                            if (longPress != null) handler.removeCallbacks(longPress);
                        }
                        if (dragging) {
                            lp.x = startX + Math.round(dx);
                            lp.y = startY + Math.round(dy);
                            if (attached && pill != null) {
                                try { wm.updateViewLayout(pill, lp); } catch (Exception ignored) {}
                            }
                        }
                        return true;
                    }
                    case MotionEvent.ACTION_UP:
                    case MotionEvent.ACTION_CANCEL:
                        if (longPress != null) handler.removeCallbacks(longPress);
                        if (dragging) {
                            dragging = false;
                            clampAndSave();
                        } else if (ev.getActionMasked() == MotionEvent.ACTION_UP && !pressConsumed) {
                            if (listener != null) listener.onTap();
                        }
                        return true;
                    default:
                        return false;
                }
            }
        });
    }

    private void attach() {
        if (!StudyStateStore.canOverlay(ctx) || pill == null || wm == null) return;
        int[] size = screenSize();
        int x = StudyStateStore.pillX(ctx);
        int y = StudyStateStore.pillY(ctx);
        if (x == Integer.MIN_VALUE || y == Integer.MIN_VALUE) {
            x = dp(12);
            y = Math.round(size[1] * 0.28f);
        }
        x = Math.max(0, Math.min(x, Math.max(0, size[0] - dp(48))));
        y = Math.max(dp(28), Math.min(y, Math.max(dp(28), size[1] - dp(72))));

        int type = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                : WindowManager.LayoutParams.TYPE_PHONE;
        lp = new WindowManager.LayoutParams(
                WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.WRAP_CONTENT,
                type,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                        | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
                PixelFormat.TRANSLUCENT);
        lp.gravity = Gravity.TOP | Gravity.START;
        lp.x = x;
        lp.y = y;
        try {
            wm.addView(pill, lp);
            attached = true;
        } catch (Exception e) {
            attached = false;
        }
    }

    private void clampAndSave() {
        if (lp == null || pill == null) return;
        int[] size = screenSize();
        int w = pill.getWidth() > 0 ? pill.getWidth() : dp(190);
        int h = pill.getHeight() > 0 ? pill.getHeight() : dp(52);
        int maxX = Math.max(0, size[0] - w);
        int maxY = Math.max(dp(28), size[1] - h - dp(8));
        lp.x = Math.max(0, Math.min(lp.x, maxX));
        lp.y = Math.max(dp(28), Math.min(lp.y, maxY));
        try { wm.updateViewLayout(pill, lp); } catch (Exception ignored) {}
        StudyStateStore.setPillPos(ctx, lp.x, lp.y);
    }

    private int[] screenSize() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            Rect r = wm.getCurrentWindowMetrics().getBounds();
            return new int[]{ r.width(), r.height() };
        }
        DisplayMetrics dm = new DisplayMetrics();
        if (wm != null && wm.getDefaultDisplay() != null) {
            wm.getDefaultDisplay().getRealMetrics(dm);
            return new int[]{ dm.widthPixels, dm.heightPixels };
        }
        DisplayMetrics fallback = ctx.getResources().getDisplayMetrics();
        return new int[]{ fallback.widthPixels, fallback.heightPixels };
    }
}
