package com.ahmed.pocketai;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Rect;
import android.graphics.Typeface;
import android.media.projection.MediaProjectionManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.io.OutputStreamWriter;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

/**
 * Full-screen edge-to-edge native Android host for Pocket AI.
 * Hosts the local Liquid-Glass WebUI over http://127.0.0.1:8080/ with native permissions,
 * built-in MediaProjection screen capture, file/model picker, clipboard, share sheet, and
 * live ForegroundService controls.
 */
public class MainActivity extends Activity {
    private static final int REQ_RUNTIME_PERMS = 101;
    private static final int REQ_FILE_CHOOSER = 102;
    private static final int REQ_SCREEN_CAPTURE = 103;
    private static final int REQ_IMPORT_MODEL = 104;
    private static final String APP_ORIGIN = "http://127.0.0.1:8080";

    private WebView webView;
    private LinearLayout bootOverlay;
    private TextView bootStatusText;
    private TextView bootDetailText;
    private final Handler uiHandler = new Handler(Looper.getMainLooper());

    private ValueCallback<Uri[]> pendingFileCallback;
    private PermissionRequest pendingWebPermission;
    private String pendingImportModelId;
    private boolean pageLoaded = false;
    private int lastInsetTopPx = 0;
    private int lastInsetBottomPx = 0;

    private final Runnable bootPoll = new Runnable() {
        @Override
        public void run() {
            if (isFinishing() || isDestroyed()) return;
            if (bootStatusText != null) bootStatusText.setText(LocalAiService.bootPhase);
            if (bootDetailText != null) {
                StringBuilder d = new StringBuilder();
                d.append(LocalAiService.textRouterOk ? "● Text  " : "○ Text  ");
                d.append(LocalAiService.visionRouterOk ? "● Vision  " : "○ Vision  ");
                d.append(LocalAiService.ttsOk ? "● Voice  " : "○ Voice  ");
                d.append(LocalAiService.asrOk ? "● ASR  " : "○ ASR  ");
                d.append(LocalAiService.searchOk ? "● Search" : "○ Search");
                if (LocalAiService.lastBootError != null && !LocalAiService.lastBootError.isEmpty()) {
                    d.append("\n").append(LocalAiService.lastBootError);
                }
                bootDetailText.setText(d.toString());
            }
            if (!pageLoaded && (LocalAiService.bootComplete || LocalAiService.textRouterOk || LocalAiService.fallbackWebUiMode)) {
                pageLoaded = true;
                webView.loadUrl(APP_ORIGIN + "/");
            }
            if (bootOverlay != null && bootOverlay.getVisibility() == View.VISIBLE) {
                uiHandler.postDelayed(this, 350);
            }
        }
    };

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setDecorFitsSystemWindows(false);

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#f3f5f8"));

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#f3f5f8"));
        WebSettings ws = webView.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setDatabaseEnabled(true);
        ws.setMediaPlaybackRequiresUserGesture(false);
        ws.setAllowFileAccess(true);
        ws.setLoadWithOverviewMode(true);
        ws.setUseWideViewPort(true);
        ws.setCacheMode(WebSettings.LOAD_NO_CACHE);
        webView.addJavascriptInterface(new NativeBridge(), "AndroidNative");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri == null) return false;
                String host = uri.getHost();
                if ("127.0.0.1".equals(host) || "localhost".equals(host)) {
                    return false;
                }
                if ("https".equalsIgnoreCase(uri.getScheme()) || "http".equalsIgnoreCase(uri.getScheme())) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, uri));
                    } catch (Exception ignored) {}
                    return true;
                }
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                pushInsetsToWeb();
                if (bootOverlay != null && url != null && url.startsWith(APP_ORIGIN)) {
                    bootOverlay.animate().alpha(0f).setDuration(220).withEndAction(() -> {
                        bootOverlay.setVisibility(View.GONE);
                        deliverPendingScreenFrameIfAny();
                    }).start();
                }
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                runOnUiThread(() -> handleWebPermissionRequest(request));
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> filePathCallback, FileChooserParams params) {
                if (pendingFileCallback != null) {
                    pendingFileCallback.onReceiveValue(null);
                }
                pendingFileCallback = filePathCallback;
                Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("*/*");
                intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"image/*", "video/*"});
                try {
                    startActivityForResult(Intent.createChooser(intent, "Choose photo or video"), REQ_FILE_CHOOSER);
                    return true;
                } catch (Exception e) {
                    pendingFileCallback = null;
                    return false;
                }
            }
        });

        root.addView(webView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

        bootOverlay = buildBootOverlay();
        root.addView(bootOverlay, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

        // Edge-to-edge inset propagation (status bar / cutout + gesture nav bar + IME keyboard)
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            android.graphics.Insets sys = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
            android.graphics.Insets ime = insets.getInsets(WindowInsets.Type.ime());
            lastInsetTopPx = sys.top;
            lastInsetBottomPx = ime.bottom > 0 ? 0 : sys.bottom;
            // Resize WebView cleanly above keyboard while keeping floating top/bottom glass safe areas
            v.setPadding(0, 0, 0, ime.bottom);
            pushInsetsToWeb();
            return WindowInsets.CONSUMED;
        });

        setContentView(root);
        requestInitialPermissions();
        startForegroundService(new Intent(this, LocalAiService.class).setAction(LocalAiService.ACTION_START));
        uiHandler.post(bootPoll);
    }

    private LinearLayout buildBootOverlay() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(Color.parseColor("#f3f5f8"));
        int pad = dp(28);
        box.setPadding(pad, pad, pad, pad);

        TextView title = new TextView(this);
        title.setText("Pocket AI");
        title.setTextColor(Color.parseColor("#1e2432"));
        title.setTextSize(34f);
        title.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        title.setGravity(Gravity.CENTER);
        box.addView(title);

        TextView sub = new TextView(this);
        sub.setText("100% On-Device Private AI");
        sub.setTextColor(Color.parseColor("#535d70"));
        sub.setTextSize(14f);
        sub.setGravity(Gravity.CENTER);
        sub.setPadding(0, dp(4), 0, dp(24));
        box.addView(sub);

        ProgressBar pb = new ProgressBar(this);
        pb.setIndeterminate(true);
        box.addView(pb);

        bootStatusText = new TextView(this);
        bootStatusText.setText("Starting local engines…");
        bootStatusText.setTextColor(Color.parseColor("#1e2432"));
        bootStatusText.setTextSize(15f);
        bootStatusText.setGravity(Gravity.CENTER);
        bootStatusText.setPadding(0, dp(18), 0, dp(8));
        box.addView(bootStatusText);

        bootDetailText = new TextView(this);
        bootDetailText.setText("○ Text  ○ Vision  ○ Voice  ○ ASR  ○ Search");
        bootDetailText.setTextColor(Color.parseColor("#535d70"));
        bootDetailText.setTextSize(12f);
        bootDetailText.setGravity(Gravity.CENTER);
        box.addView(bootDetailText);

        return box;
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    private void pushInsetsToWeb() {
        if (webView == null) return;
        float density = getResources().getDisplayMetrics().density;
        int topDp = Math.round(lastInsetTopPx / Math.max(1f, density));
        int botDp = Math.round(lastInsetBottomPx / Math.max(1f, density));
        String js = "document.documentElement.style.setProperty('--app-inset-top','" + topDp
                + "px');document.documentElement.style.setProperty('--app-inset-bottom','" + botDp + "px');";
        webView.evaluateJavascript(js, null);
    }

    private void requestInitialPermissions() {
        List<String> needed = new ArrayList<>();
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            needed.add(Manifest.permission.POST_NOTIFICATIONS);
        }
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            needed.add(Manifest.permission.RECORD_AUDIO);
        }
        if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            needed.add(Manifest.permission.CAMERA);
        }
        if (!needed.isEmpty()) {
            requestPermissions(needed.toArray(new String[0]), REQ_RUNTIME_PERMS);
        }
    }

    private void handleWebPermissionRequest(PermissionRequest request) {
        Uri origin = request.getOrigin();
        if (origin == null || !("127.0.0.1".equals(origin.getHost()) || "localhost".equals(origin.getHost()))) {
            request.deny();
            return;
        }
        List<String> missing = new ArrayList<>();
        for (String res : request.getResources()) {
            if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)
                    && checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                missing.add(Manifest.permission.RECORD_AUDIO);
            }
            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res)
                    && checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
                missing.add(Manifest.permission.CAMERA);
            }
        }
        if (missing.isEmpty()) {
            request.grant(request.getResources());
        } else {
            pendingWebPermission = request;
            requestPermissions(missing.toArray(new String[0]), REQ_RUNTIME_PERMS);
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_RUNTIME_PERMS && pendingWebPermission != null) {
            PermissionRequest req = pendingWebPermission;
            pendingWebPermission = null;
            List<String> granted = new ArrayList<>();
            for (String res : req.getResources()) {
                if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)
                        && checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                    granted.add(res);
                } else if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res)
                        && checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                    granted.add(res);
                }
            }
            if (!granted.isEmpty()) req.grant(granted.toArray(new String[0]));
            else req.deny();
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        deliverPendingScreenFrameIfAny();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (!LocalAiService.serviceRunning) {
            pageLoaded = false;
            if (bootOverlay != null) {
                bootOverlay.setAlpha(1f);
                bootOverlay.setVisibility(View.VISIBLE);
            }
            startForegroundService(new Intent(this, LocalAiService.class).setAction(LocalAiService.ACTION_START));
            uiHandler.removeCallbacks(bootPoll);
            uiHandler.post(bootPoll);
        }
        deliverPendingScreenFrameIfAny();
    }

    private void deliverPendingScreenFrameIfAny() {
        byte[] frame = ScreenCaptureService.capturedFrame;
        if (frame == null || webView == null || !pageLoaded) return;
        ScreenCaptureService.capturedFrame = null;
        String b64 = Base64.encodeToString(frame, Base64.NO_WRAP);
        String js = "window.__onNativeScreenFrame && window.__onNativeScreenFrame('data:image/jpeg;base64," + b64 + "');";
        runOnUiThread(() -> webView.evaluateJavascript(js, null));
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_FILE_CHOOSER) {
            ValueCallback<Uri[]> cb = pendingFileCallback;
            pendingFileCallback = null;
            if (cb != null) {
                Uri[] res = (resultCode == RESULT_OK && data != null && data.getData() != null)
                        ? new Uri[]{data.getData()} : null;
                cb.onReceiveValue(res);
            }
            return;
        }
        if (requestCode == REQ_SCREEN_CAPTURE) {
            if (resultCode == RESULT_OK && data != null) {
                Rect bounds = getWindowManager().getMaximumWindowMetrics().getBounds();
                Intent svc = new Intent(this, ScreenCaptureService.class)
                        .putExtra("token", data)
                        .putExtra("w", bounds.width())
                        .putExtra("h", bounds.height());
                startForegroundService(svc);
                Toast.makeText(this, "Switch to any app, then tap Keep frame in notifications.", Toast.LENGTH_LONG).show();
            } else {
                webView.evaluateJavascript("window.__onNativeScreenFrame && window.__onNativeScreenFrame(null);", null);
            }
            return;
        }
        if (requestCode == REQ_IMPORT_MODEL) {
            final String slotId = pendingImportModelId;
            pendingImportModelId = null;
            if (resultCode != RESULT_OK || data == null || data.getData() == null || slotId == null) return;
            final Uri srcUri = data.getData();
            importModelFromUriAsync(slotId, srcUri);
        }
    }

    private void importModelFromUriAsync(String slotId, Uri srcUri) {
        File target = null;
        for (PocketAiApp.ModelSpec spec : PocketAiApp.TEXT_MODELS) {
            if (spec.id.equals(slotId)) {
                target = new File(PocketAiApp.rootDir(this), spec.relPath);
                break;
            }
        }
        if (target == null && "qwen3vl4b".equals(slotId)) {
            target = new File(PocketAiApp.rootDir(this), PocketAiApp.VISION_MODEL_REL);
        }
        if (target == null) return;
        final File dst = target;
        Toast.makeText(this, "Importing model into Pocket AI storage…", Toast.LENGTH_SHORT).show();
        new Thread(() -> {
            try {
                File parent = dst.getParentFile();
                if (parent != null && !parent.exists()) parent.mkdirs();
                File tmp = new File(dst.getAbsolutePath() + ".part");
                try (InputStream in = getContentResolver().openInputStream(srcUri);
                     OutputStream out = new FileOutputStream(tmp)) {
                    if (in == null) throw new Exception("Cannot open file");
                    byte[] buf = new byte[65536];
                    int n;
                    while ((n = in.read(buf)) >= 0) out.write(buf, 0, n);
                }
                if (dst.exists()) dst.delete();
                if (!tmp.renameTo(dst)) throw new Exception("Rename failed");
                runOnUiThread(() -> {
                    Toast.makeText(this, "Model imported! Restarting local engines…", Toast.LENGTH_LONG).show();
                    restartLocalEngines();
                });
            } catch (Exception e) {
                runOnUiThread(() -> Toast.makeText(this, "Import failed: " + e.getMessage(), Toast.LENGTH_LONG).show());
            }
        }).start();
    }

    private void restartLocalEngines() {
        pageLoaded = false;
        if (bootOverlay != null) {
            bootOverlay.setAlpha(1f);
            bootOverlay.setVisibility(View.VISIBLE);
        }
        startForegroundService(new Intent(this, LocalAiService.class).setAction(LocalAiService.ACTION_RESTART));
        uiHandler.removeCallbacks(bootPoll);
        uiHandler.postDelayed(bootPoll, 400);
    }

    @Override
    public void onBackPressed() {
        if (webView != null && pageLoaded) {
            webView.evaluateJavascript(
                    "(function(){var d=document.querySelector('dialog[open]');if(d){d.close();return 'closed';}var cv=document.getElementById('callView');if(cv&&cv.classList.contains('open')&&typeof endLiveCall==='function'){endLiveCall();return 'ended';}return 'pass';})()",
                    value -> {
                        if ("\"pass\"".equals(value) || value == null) {
                            moveTaskToBack(true);
                        }
                    });
        } else {
            moveTaskToBack(true);
        }
    }

    @Override
    protected void onDestroy() {
        uiHandler.removeCallbacks(bootPoll);
        super.onDestroy();
    }

    private final class NativeBridge {
        @JavascriptInterface
        public boolean isAndroidApp() {
            return true;
        }

        @JavascriptInterface
        public void copyText(String text) {
            if (text == null) return;
            runOnUiThread(() -> {
                ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                if (cm != null) {
                    cm.setPrimaryClip(ClipData.newPlainText("Pocket AI", text));
                    Toast.makeText(MainActivity.this, "Copied", Toast.LENGTH_SHORT).show();
                }
            });
        }

        @JavascriptInterface
        public void shareText(String text) {
            if (text == null || text.isEmpty()) return;
            runOnUiThread(() -> {
                Intent share = new Intent(Intent.ACTION_SEND);
                share.setType("text/plain");
                share.putExtra(Intent.EXTRA_TEXT, text);
                startActivity(Intent.createChooser(share, "Share reply"));
            });
        }

        @JavascriptInterface
        public void startScreenCapture() {
            runOnUiThread(() -> {
                MediaProjectionManager mpm = getSystemService(MediaProjectionManager.class);
                if (mpm != null) {
                    startActivityForResult(mpm.createScreenCaptureIntent(), REQ_SCREEN_CAPTURE);
                }
            });
        }

        @JavascriptInterface
        public String getEngineStatus() {
            return LocalAiService.buildLiveStatusJson(MainActivity.this);
        }

        @JavascriptInterface
        public boolean setTavilyKey(String key) {
            try {
                File f = PocketAiApp.tavilyKeyFile(MainActivity.this);
                String trimmed = key == null ? "" : key.trim();
                if (trimmed.isEmpty()) {
                    if (f.exists()) f.delete();
                    return true;
                }
                try (OutputStreamWriter w = new OutputStreamWriter(new FileOutputStream(f), StandardCharsets.UTF_8)) {
                    w.write(trimmed + "\n");
                }
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public void restartEngines() {
            runOnUiThread(() -> restartLocalEngines());
        }

        @JavascriptInterface
        public void stopEnginesAndExit() {
            runOnUiThread(() -> {
                startService(new Intent(MainActivity.this, LocalAiService.class).setAction(LocalAiService.ACTION_STOP));
                finishAndRemoveTask();
            });
        }

        @JavascriptInterface
        public void importModelFile(String modelId) {
            runOnUiThread(() -> {
                pendingImportModelId = modelId;
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("*/*");
                try {
                    startActivityForResult(intent, REQ_IMPORT_MODEL);
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, "File picker unavailable", Toast.LENGTH_SHORT).show();
                }
            });
        }

        @JavascriptInterface
        public void setKeepScreenOn(boolean keepOn) {
            runOnUiThread(() -> {
                if (keepOn) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            });
        }

        @JavascriptInterface
        public String readRecentLogs() {
            StringBuilder sb = new StringBuilder();
            String[] names = {"service.log", "text_router.log", "vision_router.log", "asr.log"};
            for (String n : names) {
                File f = new File(PocketAiApp.logsDir(MainActivity.this), n);
                if (!f.isFile()) continue;
                sb.append("=== ").append(n).append(" ===\n");
                try (BufferedReader br = new BufferedReader(new InputStreamReader(new FileInputStream(f), StandardCharsets.UTF_8))) {
                    List<String> tail = new ArrayList<>();
                    String line;
                    while ((line = br.readLine()) != null) {
                        tail.add(line);
                        if (tail.size() > 18) tail.remove(0);
                    }
                    for (String l : tail) sb.append(l).append('\n');
                } catch (Exception ignored) {}
            }
            return sb.toString();
        }
    }
}
