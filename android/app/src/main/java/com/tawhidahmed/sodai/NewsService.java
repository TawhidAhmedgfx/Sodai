package com.tawhidahmed.sodai;

import android.Manifest;
import android.app.ActivityManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.PowerManager;
import android.util.Log;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Runs only while there is something to wait for: an open shop, an online rider or a running order.
 * Every 15 seconds (5 while a rider has an order) it asks the server for news and, for a rider, sends the place. It works with the
 * screen off and without Google's push service. The server says when it may stop.
 */
public class NewsService extends Service implements LocationListener {
    private static final String TAG = "SodaiNews";
    private static final int ID = 1;
    private long every = 15000;
    private HandlerThread thread;
    private Handler work;
    private PowerManager.WakeLock lock;
    private volatile Location place;
    private int idle = 0;

    static void makeChannels(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager m = c.getSystemService(NotificationManager.class);
        NotificationChannel on = new NotificationChannel("on", "অ্যাপ চালু আছে", NotificationManager.IMPORTANCE_LOW);
        on.setShowBadge(false);
        NotificationChannel news = new NotificationChannel("news", "অর্ডারের খবর", NotificationManager.IMPORTANCE_HIGH);
        NotificationChannel call = new NotificationChannel("call", "নতুন অর্ডার ও ডেলিভারির ডাক", NotificationManager.IMPORTANCE_HIGH);
        call.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE), new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
        call.enableVibration(true);
        call.setVibrationPattern(new long[] { 0, 600, 300, 600 });
        call.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        for (NotificationChannel x : new NotificationChannel[] { on, news, call }) m.createNotificationChannel(x);
    }

    @Override public IBinder onBind(Intent i) { return null; }
    private SharedPreferences saved() { return getSharedPreferences("news", MODE_PRIVATE); }
    private boolean mayLocate() {
        return ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
            || ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    @Override public void onCreate() {
        super.onCreate();
        makeChannels(this);
        lock = ((PowerManager) getSystemService(POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "sodai:news");
        lock.setReferenceCounted(false);
        thread = new HandlerThread("news");
        thread.start();
        work = new Handler(thread.getLooper());
    }

    /** True while the app is on screen: the app itself then shows the news. Android is asked each time, because a page that was killed cannot say goodbye. */
    private boolean onScreen() {
        List<ActivityManager.RunningAppProcessInfo> all = ((ActivityManager) getSystemService(ACTIVITY_SERVICE)).getRunningAppProcesses();
        if (all != null) for (ActivityManager.RunningAppProcessInfo p : all)
            if (p.processName.equals(getPackageName())) return p.importance <= ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND;
        return false;
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent == null ? "again" : String.valueOf(intent.getAction()); // no intent: Android brings the service back
        if (action.equals("stop")) { saved().edit().clear().commit(); stopSelf(); return START_NOT_STICKY; }
        if (action.equals("start")) {
            SharedPreferences.Editor e = saved().edit();
            for (String k : new String[] { "url", "key", "token", "text", "title", "lang", "words" }) e.putString(k, intent.getStringExtra(k));
            for (String k : new String[] { "location", "voice" }) e.putBoolean(k, intent.getBooleanExtra(k, false));
            e.commit();
        }
        boolean location = saved().getBoolean("location", false) && mayLocate();
        Notification n = new NotificationCompat.Builder(this, "on").setSmallIcon(R.drawable.ic_stat).setColor(0xFF059669).setContentTitle(saved().getString("title", "Sodai"))
            .setContentText(saved().getString("text", "")).setOngoing(true).setGroup("on").setContentIntent(tap(0)).build();
        try { show(n, location); }
        catch (Exception e) {
            // After a restart by Android the location type can be refused: go on without it
            Log.w(TAG, "start", e);
            location = false;
            try { show(n, false); } catch (Exception e2) { Log.e(TAG, "stopped", e2); stopSelf(); return START_NOT_STICKY; }
        }
        if (!saved().contains("token")) { stopSelf(); return START_NOT_STICKY; }
        idle = 0;
        Speaker.language(saved().getString("lang", "bn"));
        locate(location);
        work.removeCallbacksAndMessages(null);
        work.post(look);
        return START_STICKY;
    }

    private void show(Notification n, boolean location) {
        int type = Build.VERSION.SDK_INT < 29 ? 0 : location ? ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION : Build.VERSION.SDK_INT >= 34 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE : 0;
        ServiceCompat.startForeground(this, ID, n, type);
    }

    private void locate(boolean on) {
        LocationManager m = (LocationManager) getSystemService(LOCATION_SERVICE);
        m.removeUpdates(this);
        if (!on) { place = null; return; }
        for (String p : new String[] { LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER }) {
            try { if (m.getAllProviders().contains(p)) m.requestLocationUpdates(p, Math.max(3000, every - 1000), every < 15000 ? 4 : 8, this, thread.getLooper()); }
            catch (SecurityException e) { Log.w(TAG, "location", e); }
        }
    }
    @Override public void onLocationChanged(Location l) {
        Location old = place;
        // GPS wins over the network guess while it is fresh
        if (old == null || l.getAccuracy() <= old.getAccuracy() * 1.5f || l.getTime() - old.getTime() > 40000) place = l;
    }
    @Override public void onProviderEnabled(String p) { }
    @Override public void onProviderDisabled(String p) { }
    @Override public void onStatusChanged(String p, int s, Bundle b) { }

    private final Runnable look = new Runnable() {
        @Override public void run() {
            lock.acquire(10 * 60000L);
            try { ask(); } catch (Exception e) { Log.w(TAG, "no answer: " + e.getMessage()); }
            work.postDelayed(this, every);
        }
    };

    private void ask() throws Exception {
        SharedPreferences s = saved();
        String token = s.getString("token", null);
        if (token == null) { stopSelf(); return; }
        JSONObject body = new JSONObject().put("p_token", token);
        Location l = place;
        if (l != null) body.put("p_lat", l.getLatitude()).put("p_lng", l.getLongitude());
        HttpURLConnection c = (HttpURLConnection) new URL(s.getString("url", "") + "/rest/v1/rpc/device_poll").openConnection();
        try {
            c.setConnectTimeout(12000); c.setReadTimeout(12000);
            c.setRequestMethod("POST"); c.setDoOutput(true);
            c.setRequestProperty("Content-Type", "application/json");
            c.setRequestProperty("apikey", s.getString("key", ""));
            c.getOutputStream().write(body.toString().getBytes(StandardCharsets.UTF_8));
            if (c.getResponseCode() != 200) { Log.w(TAG, "server " + c.getResponseCode()); return; }
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            try (InputStream in = c.getInputStream()) { byte[] b = new byte[4096]; for (int n; (n = in.read(b)) > 0; ) out.write(b, 0, n); }
            JSONObject r = new JSONObject(out.toString("UTF-8"));
            long e = Math.max(4, r.optInt("every", 15)) * 1000L;
            if (e != every) { every = e; if (s.getBoolean("location", false) && mayLocate()) locate(true); }
            JSONArray items = r.getJSONArray("items");
            for (int i = 0; i < items.length(); i++) for (String k : new String[] { "title", "body" }) { JSONObject x = items.getJSONObject(i); x.put(k, words(s.getString("words", ""), x.optString(k))); }
            JSONObject top = null;
            for (int i = 0; i < items.length(); i++) { JSONObject x = items.getJSONObject(i); tell(x); if (top == null || loud(x)) top = x; }
            if (top != null && s.getBoolean("voice", false) && !onScreen() && !top.optString("kind").equals("chat")) speak(top);
            idle = r.optBoolean("keep") ? 0 : idle + 1;
            if (idle >= 3) stopSelf();
        } finally { c.disconnect(); }
    }

    /** The server writes in Bangla. In English the page gives a list of [form, text] with it, see forService() in src/lang. */
    private static String words(String list, String t) {
        if (list == null || list.isEmpty() || t.isEmpty()) return t;
        try {
            JSONArray a = new JSONArray(list);
            for (int i = 0; i < a.length(); i++) {
                Matcher m = Pattern.compile(a.getJSONArray(i).getString(0), Pattern.DOTALL).matcher(t.trim());
                if (!m.matches()) continue;
                String o = a.getJSONArray(i).getString(1);
                for (int g = 1; g <= m.groupCount(); g++) o = o.replace("{" + (g - 1) + "}", words(list, m.group(g)));
                return o;
            }
        } catch (Exception e) { Log.w(TAG, "words", e); }
        return t;
    }

    private static boolean loud(JSONObject n) { String k = n.optString("kind"); return k.equals("new_order") || k.equals("offer"); }
    /** After the bell. Same rules as spoken() in src/lib/voice.ts: no order numbers, "20 taka" and not the sign. */
    private void speak(JSONObject n) {
        String k = n.optString("kind"), t = n.optString("title") + "। " + (k.equals("offer") || k.equals("queue") || k.equals("arrived") || k.equals("fare") ? n.optString("body") : "");
        String say = t.replaceAll("#\\S+", "").replaceAll("\\([^)]*\\)", "").replaceAll("৳\\s*([\\d০-৯,]+)", saved().getString("lang", "bn").equals("en") ? "$1 taka" : "$1 টাকা").replaceAll("TrxID \\S+", "").replaceAll("\\s+", " ").trim();
        work.postDelayed(() -> Speaker.say(this, say, (ok) -> { }), loud(n) ? 4000 : 1200);
    }

    private void tell(JSONObject n) {
        if (onScreen()) return;
        String kind = n.optString("kind"), body = n.optString("body");
        boolean call = loud(n);
        NotificationCompat.Builder b = new NotificationCompat.Builder(this, call ? "call" : "news").setSmallIcon(R.drawable.ic_stat).setColor(0xFF059669)
            .setContentTitle(n.optString("title")).setContentText(body).setStyle(new NotificationCompat.BigTextStyle().bigText(body)).setAutoCancel(true)
            .setContentIntent(tap(n.isNull("order_id") ? 0 : n.optLong("order_id"))).setPriority(NotificationCompat.PRIORITY_HIGH).setCategory(call ? NotificationCompat.CATEGORY_CALL : NotificationCompat.CATEGORY_STATUS)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC).setDefaults(call && Build.VERSION.SDK_INT < 26 ? Notification.DEFAULT_ALL : 0);
        if (call) b.setTimeoutAfter(5 * 60000L);
        // Without a group of its own Android bundles the news with "Sodai is on", and a tap on the bundle opens the app but not the order
        b.setGroup("news-" + n.optLong("id"));
        Notification x = b.build();
        ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).notify(1000 + (int) (n.optLong("id") % 1000000), x);
    }

    private PendingIntent tap(long order) {
        Intent i = new Intent(this, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP).putExtra("order", order);
        return PendingIntent.getActivity(this, (int) order, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    @Override public void onDestroy() {
        ((LocationManager) getSystemService(LOCATION_SERVICE)).removeUpdates(this);
        work.removeCallbacksAndMessages(null);
        thread.quitSafely();
        if (lock.isHeld()) lock.release();
        super.onDestroy();
    }
}
