package com.tawhidahmed.sodai;

import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(BackgroundPlugin.class);
        super.onCreate(savedInstanceState);
        // Older web views do not reach behind the status bar: that strip shows the window, so it gets the app's blue
        int blue = Color.parseColor("#23279A");
        getWindow().getDecorView().setBackgroundColor(blue);
        ((View) getBridge().getWebView().getParent()).setBackgroundColor(blue);
    }
}
