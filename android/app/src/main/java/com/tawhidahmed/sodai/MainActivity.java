package com.tawhidahmed.sodai;

import android.content.res.Configuration;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.ColorFilter;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.graphics.drawable.Drawable;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.ServerPath;

/**
 * Keeps the web page between the status bar and the gesture bar, the same way on every Android
 * version, and paints the strips behind those bars in the colour of the page next to them.
 */
public class MainActivity extends BridgeActivity {
    private final Strips strips = new Strips();
    private boolean lightTop = true, lightBottom = true;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(BackgroundPlugin.class);
        registerPlugin(UpdatePlugin.class);
        String pages = Updater.start(this);
        if (pages != null) bridgeBuilder.setServerPath(new ServerPath(ServerPath.PathType.BASE_PATH, pages));
        super.onCreate(savedInstanceState);
        Window w = getWindow();
        WindowCompat.setDecorFitsSystemWindows(w, false);
        w.setStatusBarColor(Color.TRANSPARENT);
        w.setNavigationBarColor(Color.TRANSPARENT);
        if (Build.VERSION.SDK_INT >= 29) { w.setStatusBarContrastEnforced(false); w.setNavigationBarContrastEnforced(false); }
        strips.top = strips.bottom = ContextCompat.getColor(this, R.color.ic_launcher_background);
        View content = findViewById(android.R.id.content);
        content.setBackground(strips);
        ViewCompat.setOnApplyWindowInsetsListener(content, (v, all) -> {
            Insets bars = all.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            int keyboard = all.getInsets(WindowInsetsCompat.Type.ime()).bottom;
            v.setPadding(bars.left, bars.top, bars.right, Math.max(bars.bottom, keyboard));
            strips.topHeight = bars.top;
            strips.invalidateSelf();
            // The page is already clear of the bars, so it must not add the space a second time
            return WindowInsetsCompat.CONSUMED;
        });
        icons();
    }

    void setBars(int top, int bottom, boolean lightTop, boolean lightBottom) {
        // Before Android 8 the buttons at the bottom are always white
        strips.top = top; strips.bottom = Build.VERSION.SDK_INT < 26 && !lightBottom ? Color.BLACK : bottom;
        this.lightTop = lightTop; this.lightBottom = lightBottom;
        strips.invalidateSelf();
        icons();
    }

    /** light = white icons, for a dark strip */
    private void icons() {
        WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        c.setAppearanceLightStatusBars(!lightTop);
        c.setAppearanceLightNavigationBars(!lightBottom);
    }

    @Override public void onConfigurationChanged(Configuration c) {
        super.onConfigurationChanged(c);
        getWindow().getDecorView().post(this::icons);
    }
    @Override public void onResume() {
        super.onResume();
        getWindow().getDecorView().post(this::icons);
    }

    private static class Strips extends Drawable {
        private final Paint paint = new Paint();
        int top = 0xFF059669, bottom = 0xFF059669, topHeight = 0;
        @Override public void draw(Canvas c) {
            paint.setColor(bottom); c.drawRect(getBounds(), paint);
            paint.setColor(top); c.drawRect(0, 0, getBounds().right, topHeight, paint);
        }
        @Override public void setAlpha(int a) { }
        @Override public void setColorFilter(ColorFilter f) { }
        @Override public int getOpacity() { return PixelFormat.OPAQUE; }
    }
}
