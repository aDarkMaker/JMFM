package com.jmfmobile;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(SafStoragePlugin.class);
        registerPlugin(DownloadKeepAlivePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
