package com.jmfmobile;

import android.content.Intent;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(SafStoragePlugin.class);
        registerPlugin(DownloadKeepAlivePlugin.class);
        registerPlugin(ReaderKeepAwakePlugin.class);
        super.onCreate(savedInstanceState);
        handleOpenTab(getIntent());
    }

    @Override
    public void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleOpenTab(intent);
    }

    private void handleOpenTab(Intent intent) {
        if (intent == null) {
            return;
        }
        String tab = intent.getStringExtra(DownloadKeepAliveService.EXTRA_OPEN_TAB);
        if ("tasks".equals(tab)) {
            DownloadKeepAlivePlugin.requestOpenTab("tasks");
            intent.removeExtra(DownloadKeepAliveService.EXTRA_OPEN_TAB);
        }
    }
}
