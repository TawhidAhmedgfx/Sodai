package com.tawhidahmed.sodai;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/** Lets the web part of the app control NewsService. */
@CapacitorPlugin(name = "SodaiBackground", permissions = { @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }) })
public class BackgroundPlugin extends Plugin {
    /** True while the app is on screen: the app itself then shows the news */
    static volatile boolean onScreen = false;

    @Override public void load() { NewsService.makeChannels(getContext()); open(getActivity().getIntent()); }
    @Override protected void handleOnResume() { onScreen = true; Speaker.forget(); }
    @Override protected void handleOnPause() { onScreen = false; }
    @Override protected void handleOnDestroy() { onScreen = false; }
    @Override protected void handleOnNewIntent(Intent i) { open(i); }

    /** A tapped notification carries an order number */
    private void open(Intent i) {
        long order = i == null ? 0 : i.getLongExtra("order", 0);
        if (order <= 0) return;
        i.removeExtra("order");
        JSObject o = new JSObject();
        o.put("path", "/order/" + order);
        notifyListeners("open", o, true);
    }

    @PluginMethod
    public void start(PluginCall call) {
        String url = call.getString("url", ""), key = call.getString("key", ""), token = call.getString("token", "");
        if (!(url.startsWith("https://") || BuildConfig.DEBUG) || token.isEmpty()) { call.reject("bad settings"); return; }
        getContext().getSharedPreferences("news", Context.MODE_PRIVATE).edit().putString("url", url).putString("key", key).putString("token", token)
            .putBoolean("location", call.getBoolean("location", false)).putString("text", call.getString("text", "")).putBoolean("voice", call.getBoolean("voice", false)).apply();
        try {
            ContextCompat.startForegroundService(getContext(), new Intent(getContext(), NewsService.class));
            call.resolve();
        } catch (Exception e) { call.reject("service did not start", e); }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        getContext().getSharedPreferences("news", Context.MODE_PRIVATE).edit().clear().apply();
        getContext().stopService(new Intent(getContext(), NewsService.class));
        call.resolve();
    }

    @SuppressLint("HardwareIds")
    @PluginMethod
    public void info(PluginCall call) {
        Context c = getContext();
        JSObject o = new JSObject();
        o.put("deviceId", Settings.Secure.getString(c.getContentResolver(), Settings.Secure.ANDROID_ID));
        o.put("versionCode", BuildConfig.VERSION_CODE);
        o.put("batteryFree", ((PowerManager) c.getSystemService(Context.POWER_SERVICE)).isIgnoringBatteryOptimizations(c.getPackageName()));
        o.put("notifications", NotificationManagerCompat.from(c).areNotificationsEnabled());
        call.resolve(o);
    }

    @PluginMethod
    public void askNotifications(PluginCall call) {
        if (Build.VERSION.SDK_INT < 33 || getPermissionState("notifications") == PermissionState.GRANTED) { answer(call); return; }
        requestPermissionForAlias("notifications", call, "answer");
    }
    @PermissionCallback
    private void answer(PluginCall call) {
        JSObject o = new JSObject();
        o.put("granted", NotificationManagerCompat.from(getContext()).areNotificationsEnabled());
        call.resolve(o);
    }

    @SuppressLint("BatteryLife")
    @PluginMethod
    public void askBattery(PluginCall call) {
        try { getActivity().startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getContext().getPackageName()))); } catch (Exception ignored) { }
        call.resolve();
    }

    @PluginMethod
    public void setBars(PluginCall call) {
        try {
            int top = Color.parseColor(call.getString("top", "")), bottom = Color.parseColor(call.getString("bottom", ""));
            boolean lightTop = call.getBoolean("lightTop", true), lightBottom = call.getBoolean("lightBottom", true);
            getActivity().runOnUiThread(() -> ((MainActivity) getActivity()).setBars(top, bottom, lightTop, lightBottom));
            call.resolve();
        } catch (IllegalArgumentException e) { call.reject("bad colour"); }
    }

    private void reply(PluginCall call, boolean ok) { JSObject o = new JSObject(); o.put("ok", ok); call.resolve(o); }
    @PluginMethod public void canSpeak(PluginCall call) { Speaker.ready(getContext(), (ok) -> reply(call, ok)); }
    @PluginMethod public void speak(PluginCall call) { Speaker.say(getContext(), call.getString("text", ""), (ok) -> reply(call, ok)); }
    @PluginMethod public void hush(PluginCall call) { Speaker.hush(); call.resolve(); }
    @PluginMethod public void getVoice(PluginCall call) {
        try { getActivity().startActivity(new Intent(android.speech.tts.TextToSpeech.Engine.ACTION_INSTALL_TTS_DATA)); call.resolve(); }
        catch (Exception e) { call.reject("no voice settings"); }
    }
}
