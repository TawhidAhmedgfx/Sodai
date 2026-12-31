package com.tawhidahmed.sodai;

import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.util.Log;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Lets the page update itself. The work is in Updater. */
@CapacitorPlugin(name = "SodaiUpdate")
public class UpdatePlugin extends Plugin {
    private final ExecutorService work = Executors.newSingleThreadExecutor();
    private final Handler main = new Handler(Looper.getMainLooper());
    private String next;
    private long told = 0;

    private void progress(long done, long all) {
        long now = System.currentTimeMillis();
        if (now - told < 80 && done < all) return;
        told = now;
        JSObject o = new JSObject(); o.put("done", done); o.put("all", all);
        notifyListeners("progress", o);
    }

    @PluginMethod public void info(PluginCall call) {
        JSObject o = new JSObject(); o.put("shell", BuildConfig.VERSION_CODE); o.put("code", Updater.code(getContext())); o.put("bad", Updater.bad(getContext())); call.resolve(o);
    }
    @PluginMethod public void ready(PluginCall call) { Updater.ready(getContext()); call.resolve(); }

    @PluginMethod public void fetch(PluginCall call) {
        work.execute(() -> {
            try { next = Updater.fetch(getContext(), call.getString("list", ""), call.getString("sign", ""), call.getString("base", ""), this::progress); call.resolve(); }
            catch (Exception e) { Log.w("SodaiUpdate", "fetch", e); call.reject(e instanceof SecurityException ? "refused" : "network", e); }
        });
    }
    /** Opens the fetched version. If it stays silent for 20 seconds, the old one comes back. */
    @PluginMethod public void open(PluginCall call) {
        if (next == null) { call.reject("nothing to open"); return; }
        call.resolve();
        main.post(() -> bridge.setServerBasePath(next));
        main.postDelayed(() -> {
            if (Updater.isReady(getContext())) return;
            Log.w("SodaiUpdate", "the new pages did not open");
            String old = Updater.back(getContext());
            if (old != null) bridge.setServerBasePath(old); else bridge.setServerAssetPath("public");
        }, 20000);
    }

    @PluginMethod public void install(PluginCall call) {
        work.execute(() -> {
            try {
                File f = Updater.apk(getContext(), call.getString("url", ""), call.getString("sha", ""), call.getLong("size", 0L), this::progress);
                JSObject o = new JSObject();
                if (Build.VERSION.SDK_INT >= 26 && !getContext().getPackageManager().canRequestPackageInstalls()) { o.put("allowed", false); call.resolve(o); return; }
                Uri u = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", f);
                getActivity().startActivity(new Intent(Intent.ACTION_VIEW).setDataAndType(u, "application/vnd.android.package-archive").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK));
                o.put("allowed", true); call.resolve(o);
            } catch (Exception e) { Log.w("SodaiUpdate", "install", e); call.reject(e instanceof SecurityException ? "refused" : "network", e); }
        });
    }
    /** The phone asks once whether this app may install its own updates */
    @PluginMethod public void allowInstall(PluginCall call) {
        if (Build.VERSION.SDK_INT < 26) { call.resolve(); return; }
        startActivityForResult(call, new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName())), "allowed");
    }
    @ActivityCallback private void allowed(PluginCall call, ActivityResult r) { if (call != null) call.resolve(); }
}
