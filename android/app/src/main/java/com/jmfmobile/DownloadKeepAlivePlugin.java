package com.jmfmobile;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Environment;
import android.os.PowerManager;
import android.os.StatFs;
import androidx.core.content.ContextCompat;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.PermissionState;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/** JS-facing control for the foreground service that keeps downloads alive. */
@CapacitorPlugin(
    name = "DownloadKeepAlive",
    permissions = {
        @Permission(alias = "notifications", strings = {Manifest.permission.POST_NOTIFICATIONS})
    }
)
public class DownloadKeepAlivePlugin extends Plugin {

    private PowerManager.WakeLock wakeLock;
    private static String pendingOpenTab;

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

    static void requestOpenTab(String tab) {
        pendingOpenTab = tab;
    }

    @PluginMethod
    public void getFreeBytes(PluginCall call) {
        try {
            StatFs stat = new StatFs(Environment.getExternalStorageDirectory().getAbsolutePath());
            long bytes = stat.getAvailableBytes();
            com.getcapacitor.JSObject result = new com.getcapacitor.JSObject();
            result.put("bytes", bytes);
            call.resolve(result);
        } catch (Exception ex) {
            call.reject(ex.getMessage() == null ? "getFreeBytes failed" : ex.getMessage());
        }
    }

    @PluginMethod
    public void getNotificationPermission(PluginCall call) {
        boolean granted = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            ContextCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS) ==
                PackageManager.PERMISSION_GRANTED;
        com.getcapacitor.JSObject result = new com.getcapacitor.JSObject();
        result.put("granted", granted);
        call.resolve(result);
    }

    @PluginMethod
    public void requestNotificationPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            com.getcapacitor.JSObject result = new com.getcapacitor.JSObject();
            result.put("granted", true);
            call.resolve(result);
            return;
        }
        if (getPermissionState("notifications") == PermissionState.GRANTED) {
            com.getcapacitor.JSObject result = new com.getcapacitor.JSObject();
            result.put("granted", true);
            call.resolve(result);
            return;
        }
        requestPermissionForAlias("notifications", call, "notificationPermissionCallback");
    }

    @PermissionCallback
    private void notificationPermissionCallback(PluginCall call) {
        com.getcapacitor.JSObject result = new com.getcapacitor.JSObject();
        result.put("granted", getPermissionState("notifications") == PermissionState.GRANTED);
        call.resolve(result);
    }

    @PluginMethod
    public void notifyCompleted(PluginCall call) {
        String title = call.getString("title", "JMFM");
        String text = call.getString("text", "");
        boolean shown = false;
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            ContextCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS) ==
                PackageManager.PERMISSION_GRANTED) {
            DownloadKeepAliveService.notifyCompleted(getContext(), title, text);
            shown = true;
        }
        com.getcapacitor.JSObject result = new com.getcapacitor.JSObject();
        result.put("shown", shown);
        call.resolve(result);
    }

    @PluginMethod
    public void consumeOpenTab(PluginCall call) {
        com.getcapacitor.JSObject result = new com.getcapacitor.JSObject();
        result.put("tab", pendingOpenTab);
        pendingOpenTab = null;
        call.resolve(result);
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        if (pendingOpenTab != null) {
            com.getcapacitor.JSObject data = new com.getcapacitor.JSObject();
            data.put("tab", pendingOpenTab);
            notifyListeners("openTab", data);
        }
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
