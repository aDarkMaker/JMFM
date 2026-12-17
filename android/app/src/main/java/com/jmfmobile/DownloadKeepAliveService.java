package com.jmfmobile;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.IBinder;
import androidx.core.content.ContextCompat;
import androidx.core.app.NotificationCompat;

/**
 * Keeps the process alive while the download queue runs, so the WebView is not
 * frozen or killed when the app goes to the background or the screen locks.
 */
public class DownloadKeepAliveService extends Service {

    static final String CHANNEL_ID = "jmfm_downloads";
    static final int NOTIFICATION_ID = 0x4a4d46;

    static final String ACTION_START = "com.jmfmobile.DOWNLOAD_START";
    static final String ACTION_UPDATE = "com.jmfmobile.DOWNLOAD_UPDATE";
    static final String ACTION_STOP = "com.jmfmobile.DOWNLOAD_STOP";

    static final String EXTRA_TITLE = "title";
    static final String EXTRA_TEXT = "text";
    static final String EXTRA_PROGRESS = "progress";
    static final String EXTRA_OPEN_TAB = "jmf_open_tab";
    static final int COMPLETED_NOTIFICATION_ID = 0x4a4d47;
    static final String COMPLETED_CHANNEL_ID = "jmfm_downloads_done";

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) {
            return START_STICKY;
        }
        String action = intent.getAction();
        if (ACTION_STOP.equals(action)) {
            stopForeground(STOP_FOREGROUND_REMOVE);
            stopSelf();
            return START_NOT_STICKY;
        }

        String title = intent.getStringExtra(EXTRA_TITLE);
        String text = intent.getStringExtra(EXTRA_TEXT);
        int progress = intent.getIntExtra(EXTRA_PROGRESS, -1);
        startForeground(NOTIFICATION_ID, buildNotification(title, text, progress));
        return START_STICKY;
    }

    private int iconRes() {
        return getApplicationInfo().icon;
    }

    private Notification buildNotification(String title, String text, int progress) {
        ensureChannel(this);
        Intent open = new Intent(this, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pending = PendingIntent.getActivity(
            this,
            0,
            open,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(iconRes())
            .setContentTitle(title == null ? getString(R.string.app_name) : title)
            .setContentText(text == null ? "" : text)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setSilent(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setContentIntent(pending);

        if (progress >= 0) {
            builder.setProgress(100, Math.min(100, progress), false);
        } else {
            builder.setProgress(0, 0, true);
        }
        return builder.build();
    }

    static void ensureChannel(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return;
        }
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null) {
            return;
        }
        if (manager.getNotificationChannel(CHANNEL_ID) != null) {
            return;
        }
        NotificationChannel channel = new NotificationChannel(
            CHANNEL_ID,
            "Downloads",
            NotificationManager.IMPORTANCE_LOW
        );
        channel.setDescription("Keeps downloads running in the background");
        channel.setShowBadge(false);
        channel.setSound(null, null);
        manager.createNotificationChannel(channel);
    }

    static void ensureCompletedChannel(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return;
        }
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null || manager.getNotificationChannel(COMPLETED_CHANNEL_ID) != null) {
            return;
        }
        NotificationChannel channel = new NotificationChannel(
            COMPLETED_CHANNEL_ID,
            "Downloads complete",
            NotificationManager.IMPORTANCE_DEFAULT
        );
        channel.setDescription("Lets you return to completed downloads");
        manager.createNotificationChannel(channel);
    }

    static void notifyCompleted(Context context, String title, String text) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(context, android.Manifest.permission.POST_NOTIFICATIONS) !=
                PackageManager.PERMISSION_GRANTED) {
            return;
        }
        ensureCompletedChannel(context);
        Intent open = new Intent(context, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        open.putExtra(EXTRA_OPEN_TAB, "tasks");
        PendingIntent pending = PendingIntent.getActivity(
            context,
            1,
            open,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, COMPLETED_CHANNEL_ID)
            .setSmallIcon(context.getApplicationInfo().icon)
            .setContentTitle(title)
            .setContentText(text)
            .setAutoCancel(true)
            .setContentIntent(pending);
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager != null) {
            manager.notify(COMPLETED_NOTIFICATION_ID, builder.build());
        }
    }
}
