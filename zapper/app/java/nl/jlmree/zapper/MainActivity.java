package nl.jlmree.zapper;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.view.HapticFeedbackConstants;
import android.view.KeyEvent;
import android.view.WindowManager;
import android.webkit.*;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

public class MainActivity extends Activity {
    private WebView web;
    private Net net;
    private boolean loaded;
    private String shared;
    private final ExecutorService pool = Executors.newCachedThreadPool();

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        Net.Events ev = new Net.Events() { public void event(String type, String data) { js("App.net(" + q(type) + "," + q(data) + ")"); } };
        net = new Net(ev);
        Update.luister = ev;
        web = new WebView(this);
        web.setBackgroundColor(0xFF10201F);
        web.setOverScrollMode(android.view.View.OVER_SCROLL_NEVER);
        web.setVerticalScrollBarEnabled(false);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setTextZoom(100);
        web.setWebViewClient(new WebViewClient() {
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return true; }
            @Override public void onPageFinished(WebView v, String u) { loaded = true; share(); }
        });
        web.setWebChromeClient(new WebChromeClient());
        web.addJavascriptInterface(new Bridge(), "Native");
        setContentView(web);
        take(b == null ? getIntent() : null);
        web.loadUrl("file:///android_asset/index.html");
    }

    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); take(i); if (loaded) share(); }
    private void take(Intent i) {
        if (i == null || !Intent.ACTION_SEND.equals(i.getAction())) return;
        String t = i.getStringExtra(Intent.EXTRA_TEXT), h = i.getStringExtra(Intent.EXTRA_SUBJECT);
        if (t != null) shared = (h == null ? "" : h) + "\n" + t;
    }
    private void share() { if (shared != null) { js("App.shared(" + q(shared) + ")"); shared = null; } }

    private static String q(String s) {
        return JSONObject.quote(s == null ? "" : s).replace("\u2028", "\\u2028").replace("\u2029", "\\u2029");
    }
    private void js(final String code) { runOnUiThread(new Runnable() { public void run() { if (web != null) web.evaluateJavascript(code, null); } }); }

    @Override protected void onResume() { super.onResume(); if (loaded) js("App.resume()"); }
    @Override protected void onPause() { if (loaded) js("App.pause()"); super.onPause(); }
    @Override public void onBackPressed() {
        web.evaluateJavascript("App.back()", new ValueCallback<String>() { public void onReceiveValue(String r) { if (!"true".equals(r)) finish(); } });
    }
    /** Volumeknoppen van de telefoon bedienen de tv. */
    @Override public boolean dispatchKeyEvent(KeyEvent e) {
        int k = e.getKeyCode();
        if (k == KeyEvent.KEYCODE_VOLUME_UP || k == KeyEvent.KEYCODE_VOLUME_DOWN) {
            if (e.getAction() == KeyEvent.ACTION_DOWN) js("App.volume(" + (k == KeyEvent.KEYCODE_VOLUME_UP) + ")");
            return true;
        }
        return super.dispatchKeyEvent(e);
    }
    @Override protected void onDestroy() { Update.luister = null; new Thread(new Runnable() { public void run() { net.close(); } }).start(); pool.shutdownNow(); web.destroy(); web = null; super.onDestroy(); }

    class Bridge {
        @JavascriptInterface public int versie() {
            try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionCode; } catch (Exception e) { return 0; }
        }
        @JavascriptInterface public void update(final String sha) {
            pool.execute(new Runnable() { public void run() { Update.haal(getApplicationContext(), sha); } });
        }
        @JavascriptInterface public void wsOpen(int id, String url, String pin) { net.open(id, url, pin); }
        @JavascriptInterface public boolean wsSend(String t) {
            // Aanroep komt binnen op de JavaBridge-thread, dus netwerkverkeer mag hier.
            return net.send(t);
        }
        @JavascriptInterface public void wsClose() { net.close(); }
        @JavascriptInterface public void http(final int id, final String m, final String u, final String body, final int timeout) {
            pool.execute(new Runnable() { public void run() { String r = Net.http(m, u, body, timeout); js("App.net('http'," + q(id + "|" + r) + ")"); } });
        }
        @JavascriptInterface public void scan() { pool.execute(new Runnable() { public void run() { net.scan(8001); } }); }
        @JavascriptInterface public void wake(final String mac) { pool.execute(new Runnable() { public void run() { Net.wake(mac); } }); }
        @JavascriptInterface public void buzz(final String soort) {
            runOnUiThread(new Runnable() { public void run() {
                if (web == null) return;
                boolean nieuw = android.os.Build.VERSION.SDK_INT >= 30; // 16 = CONFIRM, 17 = REJECT
                int k = "licht".equals(soort) ? HapticFeedbackConstants.CLOCK_TICK
                      : "zwaar".equals(soort) ? HapticFeedbackConstants.LONG_PRESS
                      : "goed".equals(soort) ? (nieuw ? 16 : HapticFeedbackConstants.LONG_PRESS)
                      : "fout".equals(soort) ? (nieuw ? 17 : HapticFeedbackConstants.LONG_PRESS)
                      : HapticFeedbackConstants.VIRTUAL_KEY;
                web.performHapticFeedback(k);
            } });
        }
        @JavascriptInterface public void awake(final boolean on) {
            runOnUiThread(new Runnable() { public void run() {
                if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            } });
        }
    }
}
