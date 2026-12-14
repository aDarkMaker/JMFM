package com.jmfmobile;

import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.PowerManager;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** JS-facing control for the foreground service that keeps downloads alive. */
@CapacitorPlugin(name = "DownloadKeepAlive")
public class DownloadKeepAlivePlugin extends Plugin {

    private PowerManager.WakeLock wakeLock;

    private PowerManager powerManager() {
        return (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
    }

    private void acquireWakeLock() {
        if (wakeLock != null && wakeLock.isHeld()) {
            return;
        }
        PowerManager pm = powerManager();
        if (pm == null) {
            return;
        }
        wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "jmfm:downloads");
        wakeLock.setReferenceCounted(false);
        wakeLock.acquire(6 * 60 * 60 * 1000L);
    }

    private void releaseWakeLock() {
        if (wakeLock != null && wakeLock.isHeld()) {
            wakeLock.release();
        }
        wakeLock = null;
    }

    @Override
    protected void handleOnDestroy() {
        releaseWakeLock();
        super.handleOnDestroy();
    }

    @PluginMethod
    public void start(PluginCall call) {
        Context context = getContext();
        Intent intent = new Intent(context, DownloadKeepAliveService.class);
        intent.setAction(DownloadKeepAliveService.ACTION_START);
        intent.putExtra(DownloadKeepAliveService.EXTRA_TITLE, call.getString("title"));
        intent.putExtra(DownloadKeepAliveService.EXTRA_TEXT, call.getString("text"));
        Integer progress = call.getInt("progress");
        intent.putExtra(
            DownloadKeepAliveService.EXTRA_PROGRESS,
            progress == null ? -1 : progress
        );
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent);
            } else {
                context.startService(intent);
            }
            acquireWakeLock();
            call.resolve();
        } catch (Exception ex) {
            call.reject(ex.getMessage() == null ? "start failed" : ex.getMessage());
        }
    }

    @PluginMethod
    public void update(PluginCall call) {
        Context context = getContext();
        Intent intent = new Intent(context, DownloadKeepAliveService.class);
        intent.setAction(DownloadKeepAliveService.ACTION_UPDATE);
        intent.putExtra(DownloadKeepAliveService.EXTRA_TITLE, call.getString("title"));
        intent.putExtra(DownloadKeepAliveService.EXTRA_TEXT, call.getString("text"));
        Integer progress = call.getInt("progress");
        intent.putExtra(
            DownloadKeepAliveService.EXTRA_PROGRESS,
            progress == null ? -1 : progress
        );
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent);
            } else {
                context.startService(intent);
            }
            call.resolve();
        } catch (Exception ex) {
            call.reject(ex.getMessage() == null ? "update failed" : ex.getMessage());
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        Context context = getContext();
        Intent intent = new Intent(context, DownloadKeepAliveService.class);
        intent.setAction(DownloadKeepAliveService.ACTION_STOP);
        try {
            context.startService(intent);
        } catch (Exception ignored) {
            // Service already gone.
        }
        releaseWakeLock();
        call.resolve();
    }
}
