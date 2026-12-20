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
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.media.projection.MediaProjectionManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.util.Log;
import android.view.Display;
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
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.io.OutputStreamWriter;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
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
    private static final String TAG = "PocketAI-UI";
    private static final int REQ_RUNTIME_PERMS = 101;
    private static final int REQ_FILE_CHOOSER = 102;
    private static final int REQ_SCREEN_CAPTURE = 103;
    private static final int REQ_IMPORT_MODEL = 104;
    private static final String APP_ORIGIN = "http://127.0.0.1:8080";
    private static final int MIC_SAMPLE_RATE = 16000;

    private final Object micLock = new Object();
    private volatile boolean micActive = false;
    private volatile boolean micSendOnStop = false;
    private volatile int micSessionId = 0;
    private Thread micThread = null;
    private AudioRecord activeAudioRecord = null;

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
        enableHighRefreshRate();
        requestInitialPermissions();
        startForegroundService(new Intent(this, LocalAiService.class).setAction(LocalAiService.ACTION_START));
        uiHandler.post(bootPoll);
    }

    /**
     * Requests the display's native 120 Hz mode (matching current screen resolution)
     * and opts WebView into high frame rate rendering on Android 14/15/17+.
     */
    private void enableHighRefreshRate() {
        try {
            Display display = getDisplay();
            if (display != null) {
                Display.Mode cur = display.getMode();
                Display.Mode best = cur;
                for (Display.Mode m : display.getSupportedModes()) {
                    if (m.getPhysicalWidth() == cur.getPhysicalWidth()
                            && m.getPhysicalHeight() == cur.getPhysicalHeight()
                            && m.getRefreshRate() > best.getRefreshRate()) {
                        best = m;
                    }
                }
                WindowManager.LayoutParams lp = getWindow().getAttributes();
                lp.preferredDisplayModeId = best.getModeId();
                lp.preferredRefreshRate = best.getRefreshRate();
                getWindow().setAttributes(lp);
                Log.i(TAG, "Requested display mode " + best.getModeId() + " ("
                        + best.getPhysicalWidth() + "x" + best.getPhysicalHeight()
                        + " @ " + best.getRefreshRate() + " Hz)");
            }
            if (Build.VERSION.SDK_INT >= 34) {
                getWindow().setFrameRateBoostOnTouchEnabled(true);
            }
            if (Build.VERSION.SDK_INT >= 35 && webView != null) {
                webView.setRequestedFrameRate(120f);
            }
        } catch (Throwable t) {
            Log.w(TAG, "High refresh rate request warning: " + t.getMessage());
        }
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
        enableHighRefreshRate();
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
                    "(function(){var d=document.querySelector('dialog[open]');if(d){if(typeof closeSheet==='function'&&d.id)closeSheet(d.id);else d.close();return 'closed';}var cv=document.getElementById('callView');if(cv&&cv.classList.contains('open')&&typeof endLiveCall==='function'){endLiveCall();return 'ended';}return 'pass';})()",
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
        stopNativeMicInternal(false);
        uiHandler.removeCallbacks(bootPoll);
        super.onDestroy();
    }

    /**
     * Native 16 kHz mono PCM AudioRecord capture with lightweight RMS VAD.
     * Bypasses Chromium WebView getUserMedia audio-source conflicts on Android 17
     * and feeds clean 16 kHz WAV straight to local Whisper base.en (:8083).
     */
    private boolean startNativeMicInternal(final boolean fromCall) {
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            runOnUiThread(() -> {
                requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_RUNTIME_PERMS);
                evalJs("window.__onNativeMicError && window.__onNativeMicError('Microphone permission required. Allow it and tap Speak again.');");
            });
            return false;
        }
        stopNativeMicInternal(false);

        final int minBuf = AudioRecord.getMinBufferSize(
                MIC_SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
        final int bufBytes = Math.max(minBuf * 2, 4096);
        AudioRecord rec = null;
        int[] sources = { MediaRecorder.AudioSource.VOICE_RECOGNITION, MediaRecorder.AudioSource.MIC };
        for (int src : sources) {
            try {
                AudioRecord candidate = new AudioRecord(
                        src, MIC_SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO,
                        AudioFormat.ENCODING_PCM_16BIT, bufBytes);
                if (candidate.getState() == AudioRecord.STATE_INITIALIZED) {
                    rec = candidate;
                    Log.i(TAG, "Native AudioRecord initialized with source=" + src + " buf=" + bufBytes);
                    break;
                }
                candidate.release();
            } catch (Throwable t) {
                Log.w(TAG, "AudioRecord source=" + src + " failed: " + t.getMessage());
            }
        }
        if (rec == null) {
            evalJs("window.__onNativeMicError && window.__onNativeMicError('Could not open phone microphone.');");
            return false;
        }

        final AudioRecord recorder = rec;
        final int session;
        synchronized (micLock) {
            session = ++micSessionId;
            activeAudioRecord = recorder;
            micActive = true;
            micSendOnStop = false;
        }

        Thread t = new Thread(() -> {
            ByteArrayOutputStream pcm = new ByteArrayOutputStream(MIC_SAMPLE_RATE * 2 * 6);
            short[] chunk = new short[512]; // 32 ms per chunk at 16 kHz
            long startMs = System.currentTimeMillis();
            long lastSpeechMs = 0L;
            boolean heardSpeech = false;
            boolean notifiedHearing = false;
            try {
                recorder.startRecording();
                while (micActive && micSessionId == session) {
                    int n = recorder.read(chunk, 0, chunk.length);
                    if (n <= 0) {
                        if (n == AudioRecord.ERROR_INVALID_OPERATION || n == AudioRecord.ERROR_BAD_VALUE) break;
                        continue;
                    }
                    long sumSq = 0L;
                    for (int i = 0; i < n; i++) {
                        int s = chunk[i];
                        pcm.write(s & 0xFF);
                        pcm.write((s >> 8) & 0xFF);
                        sumSq += (long) s * (long) s;
                    }
                    double rms = Math.sqrt((double) sumSq / n) / 32768.0;
                    long now = System.currentTimeMillis();
                    if (rms > 0.009) {
                        heardSpeech = true;
                        lastSpeechMs = now;
                        if (!notifiedHearing) {
                            notifiedHearing = true;
                            evalJs("window.__onNativeMicState && window.__onNativeMicState(true);");
                        }
                    }
                    if (heardSpeech && (now - lastSpeechMs) > 850L) {
                        micSendOnStop = true;
                        break;
                    }
                    if ((now - startMs) > 20_000L) {
                        micSendOnStop = heardSpeech;
                        break;
                    }
                }
            } catch (Throwable err) {
                Log.e(TAG, "Native mic read error", err);
                evalJs("window.__onNativeMicError && window.__onNativeMicError('Microphone capture interrupted.');");
                micSendOnStop = false;
            } finally {
                try { recorder.stop(); } catch (Throwable ignored) {}
                try { recorder.release(); } catch (Throwable ignored) {}
                synchronized (micLock) {
                    if (activeAudioRecord == recorder) activeAudioRecord = null;
                    if (micSessionId == session) micActive = false;
                }
            }

            if (micSessionId != session) return;
            boolean shouldSend = micSendOnStop;
            byte[] rawPcm = pcm.toByteArray();
            if (!shouldSend) return;

            if (!heardSpeech && rawPcm.length < MIC_SAMPLE_RATE) {
                evalJs("window.__onNativeMicWav && window.__onNativeMicWav('', " + fromCall + ", false, 0);");
                return;
            }
            byte[] wav = wrapPcm16Wav(rawPcm, MIC_SAMPLE_RATE);
            String b64 = Base64.encodeToString(wav, Base64.NO_WRAP);
            long agoMs = lastSpeechMs > 0 ? Math.max(0L, System.currentTimeMillis() - lastSpeechMs) : 0L;
            evalJs("window.__onNativeMicWav && window.__onNativeMicWav('" + b64 + "', " + fromCall + ", " + heardSpeech + ", " + agoMs + ");");
        }, "pocket-native-mic");
        t.setDaemon(true);
        synchronized (micLock) { micThread = t; }
        t.start();
        return true;
    }

    private void stopNativeMicInternal(boolean send) {
        AudioRecord rec;
        synchronized (micLock) {
            if (!micActive) return;
            micSendOnStop = send;
            micActive = false;
            if (!send) micSessionId++;
            rec = activeAudioRecord;
        }
        if (rec != null) {
            try { rec.stop(); } catch (Throwable ignored) {}
        }
    }

    private void evalJs(final String js) {
        runOnUiThread(() -> {
            if (webView != null && !isDestroyed()) {
                webView.evaluateJavascript(js, null);
            }
        });
    }

    private static byte[] wrapPcm16Wav(byte[] pcmData, int sampleRate) {
        ByteBuffer hdr = ByteBuffer.allocate(44 + pcmData.length).order(ByteOrder.LITTLE_ENDIAN);
        hdr.put((byte) 'R').put((byte) 'I').put((byte) 'F').put((byte) 'F');
        hdr.putInt(36 + pcmData.length);
        hdr.put((byte) 'W').put((byte) 'A').put((byte) 'V').put((byte) 'E');
        hdr.put((byte) 'f').put((byte) 'm').put((byte) 't').put((byte) ' ');
        hdr.putInt(16);
        hdr.putShort((short) 1);
        hdr.putShort((short) 1);
        hdr.putInt(sampleRate);
        hdr.putInt(sampleRate * 2);
        hdr.putShort((short) 2);
        hdr.putShort((short) 16);
        hdr.put((byte) 'd').put((byte) 'a').put((byte) 't').put((byte) 'a');
        hdr.putInt(pcmData.length);
        hdr.put(pcmData);
        return hdr.array();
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
        public boolean setAsrTier(String tier) {
            try {
                PocketAiApp.setPreferredAsrTier(MainActivity.this, tier);
                runOnUiThread(() -> restartLocalEngines());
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
        public boolean startNativeMic(boolean fromCall) {
            return startNativeMicInternal(fromCall);
        }

        @JavascriptInterface
        public void stopNativeMic(boolean send) {
            stopNativeMicInternal(send);
        }

        @JavascriptInterface
        public void setKeepScreenOn(boolean keepOn) {
            runOnUiThread(() -> {
                if (keepOn) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            });
        }

        @JavascriptInterface
        public String loadChatsJson() {
            try {
                File f = new File(PocketAiApp.rootDir(MainActivity.this), "chats.json");
                if (!f.isFile()) return "";
                ByteArrayOutputStream bos = new ByteArrayOutputStream((int) Math.min(f.length(), 4_000_000L));
                try (FileInputStream fis = new FileInputStream(f)) {
                    byte[] buf = new byte[16384];
                    int n;
                    while ((n = fis.read(buf)) >= 0) bos.write(buf, 0, n);
                }
                return bos.toString("UTF-8");
            } catch (Exception e) {
                Log.w(TAG, "loadChatsJson failed: " + e.getMessage());
                return "";
            }
        }

        @JavascriptInterface
        public boolean saveChatsJson(String json) {
            try {
                File f = new File(PocketAiApp.rootDir(MainActivity.this), "chats.json");
                File tmp = new File(PocketAiApp.rootDir(MainActivity.this), "chats.json.tmp");
                try (OutputStreamWriter w = new OutputStreamWriter(new FileOutputStream(tmp), StandardCharsets.UTF_8)) {
                    w.write(json == null ? "[]" : json);
                }
                if (f.exists()) f.delete();
                return tmp.renameTo(f);
            } catch (Exception e) {
                Log.w(TAG, "saveChatsJson failed: " + e.getMessage());
                return false;
            }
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
