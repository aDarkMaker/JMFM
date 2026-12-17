package com.jmfmobile;

import android.view.WindowManager;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Controls the activity's keep-screen-on flag while the reader requests it. */
@CapacitorPlugin(name = "ReaderKeepAwake")
public class ReaderKeepAwakePlugin extends Plugin {

    @PluginMethod
    public void setKeepAwake(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        getActivity()
            .runOnUiThread(() -> {
                if (enabled) {
                    getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                } else {
                    getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
            });
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        getActivity()
            .runOnUiThread(
                () ->
                    getActivity()
                        .getWindow()
                        .clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            );
        super.handleOnDestroy();
    }
}
