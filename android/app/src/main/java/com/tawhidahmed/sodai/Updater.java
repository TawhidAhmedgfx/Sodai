package com.tawhidahmed.sodai;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.os.Build;
import android.util.Base64;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.PublicKey;
import java.security.cert.CertificateFactory;
import java.util.HashMap;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * New versions of the pages, without installing anything. A version is a list of files with their
 * fingerprints, signed with the same key as this APK. Only files that changed are fetched. A version
 * that does not open is dropped, and the one before it comes back.
 */
final class Updater {
    interface Progress { void at(long done, long all); }
    private Updater() { }

    private static SharedPreferences saved(Context c) { return c.getSharedPreferences("pages", Context.MODE_PRIVATE); }
    private static File home(Context c) { return new File(c.getFilesDir(), "pages"); }
    static int code(Context c) { return Math.max(BuildConfig.VERSION_CODE, saved(c).getInt("code", 0)); }
    static int bad(Context c) { return saved(c).getInt("bad", 0); }

    /** Called before the page opens. The folder to show, or null for the pages inside the APK. */
    static String start(Context c) {
        SharedPreferences s = saved(c);
        int code = s.getInt("code", 0);
        if (code == 0) return null;
        // A newer APK brings its own, newer pages
        if (code <= BuildConfig.VERSION_CODE || !new File(home(c), code + "/index.html").exists()) { drop(c, false); return null; }
        if (!s.getBoolean("ok", false)) {
            int tries = s.getInt("tries", 0) + 1;
            if (tries > 2) return back(c);
            s.edit().putInt("tries", tries).commit();
        }
        return new File(home(c), String.valueOf(code)).getPath();
    }
    /** The new pages said that they are open */
    static void ready(Context c) {
        SharedPreferences s = saved(c);
        if (s.getInt("code", 0) == 0 || s.getBoolean("ok", false)) return;
        s.edit().putBoolean("ok", true).putInt("tries", 0).putInt("before", 0).commit();
        File[] all = home(c).listFiles();
        if (all != null) for (File f : all) if (!f.getName().equals(String.valueOf(s.getInt("code", 0)))) delete(f);
    }
    static boolean isReady(Context c) { SharedPreferences s = saved(c); return s.getInt("code", 0) == 0 || s.getBoolean("ok", false); }
    /** Back to the version that worked. Its folder, or null for the pages inside the APK. */
    static String back(Context c) {
        SharedPreferences s = saved(c);
        int broken = s.getInt("code", 0), before = s.getInt("before", 0);
        File old = new File(home(c), String.valueOf(before));
        boolean there = before > BuildConfig.VERSION_CODE && new File(old, "index.html").exists();
        s.edit().putInt("bad", broken).putInt("code", there ? before : 0).putBoolean("ok", there).putInt("tries", 0).putInt("before", 0).commit();
        delete(new File(home(c), String.valueOf(broken)));
        return there ? old.getPath() : null;
    }
    private static void drop(Context c, boolean keepBad) { delete(home(c)); int b = bad(c); saved(c).edit().clear().putInt("bad", keepBad ? b : 0).commit(); }
    private static void delete(File f) { File[] in = f.listFiles(); if (in != null) for (File x : in) delete(x); f.delete(); }

    /** The key that signed this APK. Only its owner can make pages for it. */
    private static Signature signer(PackageInfo p) {
        if (Build.VERSION.SDK_INT >= 28) return p.signingInfo == null ? null : p.signingInfo.getApkContentsSigners()[0];
        return p.signatures == null ? null : p.signatures[0];
    }
    private static int signFlag() { return Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES; }
    private static void check(Context c, String list, String sign) throws Exception {
        PackageInfo p = c.getPackageManager().getPackageInfo(c.getPackageName(), signFlag());
        PublicKey key = CertificateFactory.getInstance("X.509").generateCertificate(new ByteArrayInputStream(signer(p).toByteArray())).getPublicKey();
        java.security.Signature v = java.security.Signature.getInstance("SHA256withRSA");
        v.initVerify(key); v.update(list.getBytes(StandardCharsets.UTF_8));
        if (!v.verify(Base64.decode(sign, Base64.DEFAULT))) throw new SecurityException("wrong signature");
    }

    /** Fetches a version and makes it the next one to open. Returns its folder. */
    static String fetch(Context c, String list, String sign, String base, Progress to) throws Exception {
        check(c, list, sign);
        JSONObject m = new JSONObject(list);
        int code = m.getInt("code");
        if (!m.getString("app").equals(BuildConfig.FLAVOR.equals("admin") ? "admin" : "main")) throw new SecurityException("another app");
        if (code <= code(c) || m.getInt("shell") > BuildConfig.VERSION_CODE) throw new SecurityException("not newer");
        web(base);
        File dir = new File(home(c), code + "-new"), done = new File(home(c), String.valueOf(code));
        delete(dir); delete(done);
        Map<String, String> have = new HashMap<>(); // fingerprint -> file we already have
        String now = saved(c).getInt("code", 0) == 0 ? null : new File(home(c), String.valueOf(saved(c).getInt("code", 0))).getPath();
        list(c, now, "", have);
        JSONArray files = m.getJSONArray("files");
        long all = 0, got = 0;
        for (int i = 0; i < files.length(); i++) if (!have.containsKey(files.getJSONObject(i).getString("h"))) all += files.getJSONObject(i).getLong("s");
        to.at(0, all);
        for (int i = 0; i < files.length(); i++) {
            JSONObject f = files.getJSONObject(i);
            String h = f.getString("h");
            File out = new File(dir, f.getString("p"));
            if (!out.getCanonicalPath().startsWith(dir.getCanonicalPath() + File.separator)) throw new SecurityException("bad path");
            out.getParentFile().mkdirs();
            if (have.containsKey(h)) { try (InputStream in = open(c, now, have.get(h))) { copy(in, out, null, 0, 0); } }
            else {
                final long before = got, total = all;
                download(base + h, out, f.getLong("s"), (n, x) -> to.at(before + n, total));
                got += f.getLong("s");
            }
            if (!hash(new FileInputStream(out)).equals(h)) throw new IOException("file changed on the way");
        }
        if (!new File(dir, "index.html").exists() || !dir.renameTo(done)) throw new IOException("not complete");
        SharedPreferences s = saved(c);
        s.edit().putInt("before", s.getInt("code", 0)).putInt("code", code).putBoolean("ok", false).putInt("tries", 0).commit();
        return done.getPath();
    }

    /** A new APK, for the rare version that changes more than the pages. It must be this app, from the same maker. */
    static File apk(Context c, String url, String sha, long size, Progress to) throws Exception {
        web(url);
        File f = new File(c.getCacheDir(), "update.apk");
        if (!f.exists() || !hash(new FileInputStream(f)).equals(sha)) { delete(f); download(url, f, size, to); }
        if (!hash(new FileInputStream(f)).equals(sha)) { delete(f); throw new IOException("file changed on the way"); }
        PackageManager m = c.getPackageManager();
        PackageInfo p = m.getPackageArchiveInfo(f.getPath(), signFlag()), me = m.getPackageInfo(c.getPackageName(), signFlag());
        if (p == null || !c.getPackageName().equals(p.packageName) || !signer(me).equals(signer(p))) { delete(f); throw new SecurityException("another app"); }
        return f;
    }

    private static void web(String url) { if (!url.startsWith("https://") && !BuildConfig.DEBUG) throw new SecurityException("https only"); }
    private static void download(String url, File out, long size, Progress to) throws IOException {
        IOException last = null;
        for (int i = 0; i < 3; i++) {
            HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection();
            try {
                h.setConnectTimeout(15000); h.setReadTimeout(20000);
                if (h.getResponseCode() != 200) throw new IOException("server " + h.getResponseCode());
                try (InputStream in = h.getInputStream()) { copy(in, out, to, size, size); }
                return;
            } catch (IOException e) { last = e; try { Thread.sleep(1500); } catch (InterruptedException x) { throw e; } }
            finally { h.disconnect(); }
        }
        throw last;
    }
    private static void copy(InputStream in, File out, Progress to, long all, long max) throws IOException {
        try (FileOutputStream o = new FileOutputStream(out)) {
            byte[] b = new byte[32768]; long n = 0;
            for (int k; (k = in.read(b)) > 0; ) { o.write(b, 0, k); n += k; if (max > 0 && n > max) throw new IOException("too long"); if (to != null) to.at(n, all); }
        }
    }
    private static String hash(InputStream in) throws Exception {
        MessageDigest d = MessageDigest.getInstance("SHA-256");
        try (InputStream i = in) { byte[] b = new byte[32768]; for (int k; (k = i.read(b)) > 0; ) d.update(b, 0, k); }
        StringBuilder s = new StringBuilder(); for (byte x : d.digest()) s.append(String.format("%02x", x)); return s.toString();
    }
    /** The files on screen now: from the folder of a fetched version, or from the APK */
    private static InputStream open(Context c, String dir, String path) throws IOException { return dir == null ? c.getAssets().open("public/" + path) : new FileInputStream(new File(dir, path)); }
    private static void list(Context c, String dir, String at, Map<String, String> to) throws Exception {
        String[] names = dir == null ? c.getAssets().list(at.isEmpty() ? "public" : "public/" + at) : new File(dir, at).list();
        if (names == null) return;
        for (String n : names) {
            String p = at.isEmpty() ? n : at + "/" + n;
            try { to.put(hash(open(c, dir, p)), p); } catch (IOException folder) { list(c, dir, p, to); }
        }
    }
}
