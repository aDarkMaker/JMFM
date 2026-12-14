package com.jmfmobile;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * JS-facing control for the foreground service that keeps the download queue
 * alive while the app is backgrounded. Also exposes the battery-optimization
 * exemption entry point, since stock Android freezes even foreground services
 * on heavily optimized OEM builds.
 */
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

    /** True when the app already has an exemption from battery optimizations. */
    @PluginMethod
    public void isIgnoringBatteryOptimizations(PluginCall call) {
        PowerManager pm = powerManager();
        boolean ignoring = true;
        if (pm != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            ignoring = pm.isIgnoringBatteryOptimizations(getContext().getPackageName());
        }
        JSObject result = new JSObject();
        result.put("ignoring", ignoring);
        call.resolve(result);
    }

    /** Opens the OEM battery-optimization exemption dialog for this app. */
    @PluginMethod
    public void requestIgnoreBatteryOptimizations(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
            call.resolve();
            return;
        }
        Context context = getContext();
        String pkg = context.getPackageName();
        Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
        intent.setData(Uri.parse("package:" + pkg));
        ComponentName handler = intent.resolveActivity(context.getPackageManager());
        if (handler == null) {
            // Fall back to the read-only list when the OEM hides the dialog.
            intent = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
            call.resolve();
            return;
        }
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        context.startActivity(intent);
        call.resolve();
    }
}
