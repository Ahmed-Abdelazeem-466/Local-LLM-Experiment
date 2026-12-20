package com.ahmed.pocketai;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.util.Log;

import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.OutputStreamWriter;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Arrays;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Persistent ForegroundService hosting all 5 local Pocket AI services:
 *  - :8080 Text LLM router (libllama_router.so + webui) — or fallback static webui server if 0 GGUFs exist yet
 *  - :8081 Vision LLM router (libllama_router.so, Qwen3-VL-4B lazy-loaded)
 *  - :8082 Neural TTS (in-process LocalTtsServer: Piper VITS + Kokoro FP32)
 *  - :8083 Whisper ASR (libwhisper_server.so, base.en-q5_1)
 *  - :8086 Web Search bridge (in-process LocalSearchBridge: Tavily + open-web fallback)
 */
public class LocalAiService extends Service {
    public static final String ACTION_START = "com.ahmed.pocketai.START_ENGINES";
    public static final String ACTION_RESTART = "com.ahmed.pocketai.RESTART_ENGINES";
    public static final String ACTION_STOP = "com.ahmed.pocketai.STOP_ENGINES";

    private static final String TAG = "PocketAI-Service";
    private static final String CHANNEL_ID = "pocketai-runtime";
    private static final int NOTIF_ID = 4070;

    private static volatile LocalAiService activeInstance = null;

    public static volatile boolean serviceRunning = false;
    public static volatile boolean bootComplete = false;
    public static volatile String bootPhase = "Starting Pocket AI engines…";
    public static volatile String lastBootError = "";
    public static volatile boolean textRouterOk = false;
    public static volatile boolean visionRouterOk = false;
    public static volatile boolean ttsOk = false;
    public static volatile boolean asrOk = false;
    public static volatile boolean searchOk = false;
    public static volatile boolean fallbackWebUiMode = false;

    private final ExecutorService lifecyclePool = Executors.newSingleThreadExecutor();
    private Process textRouterProc;
    private Process visionRouterProc;
    private Process asrProc;
    private LocalTtsServer ttsServer;
    private LocalSearchBridge searchBridge;
    private ServerSocket fallbackHttp;
    private volatile boolean fallbackRunning = false;

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private Notification buildNotification(String subtitle) {
        PendingIntent openApp = PendingIntent.getActivity(this, 1,
                new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        PendingIntent stopIntent = PendingIntent.getService(this, 2,
                new Intent(this, LocalAiService.class).setAction(ACTION_STOP),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        return new Notification.Builder(this, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_notif_ai)
                .setContentTitle("Pocket AI")
                .setContentText(subtitle)
                .setContentIntent(openApp)
                .addAction(0, "Stop engines", stopIntent)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .build();
    }

    private void updateNotification(String text) {
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm != null) nm.notify(NOTIF_ID, buildNotification(text));
    }

    @Override
    public void onCreate() {
        super.onCreate();
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm != null) {
            NotificationChannel ch = new NotificationChannel(
                    CHANNEL_ID, "Pocket AI Local Engines", NotificationManager.IMPORTANCE_LOW);
            ch.setDescription("Keeps your on-device AI models, voice, and speech engines running.");
            nm.createNotificationChannel(ch);
        }
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(NOTIF_ID, buildNotification("Starting on-device AI engines…"),
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        } else {
            startForeground(NOTIF_ID, buildNotification("Starting on-device AI engines…"));
        }
        serviceRunning = true;
        activeInstance = this;
        log("LocalAiService created");
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : ACTION_START;
        if (ACTION_STOP.equals(action)) {
            lifecyclePool.execute(() -> {
                stopAllEngines();
                serviceRunning = false;
                bootComplete = false;
                stopForeground(STOP_FOREGROUND_REMOVE);
                stopSelf();
            });
            return START_NOT_STICKY;
        }
        if (ACTION_RESTART.equals(action)) {
            lifecyclePool.execute(() -> {
                stopAllEngines();
                startAllEngines();
            });
            return START_STICKY;
        }
        lifecyclePool.execute(() -> {
            if (!bootComplete || !isLoopbackHealthy(PocketAiApp.PORT_TEXT)) {
                stopAllEngines();
                startAllEngines();
            }
        });
        return START_STICKY;
    }

    private void log(String msg) {
        Log.i(TAG, msg);
        appendServiceLog("INFO", msg);
    }

    private void logErr(String msg, Throwable t) {
        Log.e(TAG, msg, t);
        appendServiceLog("ERROR", msg + (t != null ? " (" + t.getClass().getSimpleName() + ": " + t.getMessage() + ")" : ""));
    }

    private void appendServiceLog(String level, String msg) {
        try {
            File f = new File(PocketAiApp.logsDir(this), "service.log");
            String ts = new SimpleDateFormat("HH:mm:ss.SSS", Locale.US).format(new Date());
            try (OutputStreamWriter w = new OutputStreamWriter(new FileOutputStream(f, true), StandardCharsets.UTF_8)) {
                w.write(ts + " [" + level + "] " + msg + "\n");
            }
        } catch (Throwable ignored) {}
    }

    private void startAllEngines() {
        bootComplete = false;
        lastBootError = "";
        fallbackWebUiMode = false;
        textRouterOk = visionRouterOk = ttsOk = asrOk = searchOk = false;

        PowerManager.WakeLock bootWake = null;
        try {
            PowerManager pm = getSystemService(PowerManager.class);
            if (pm != null) {
                bootWake = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "PocketAI:EngineBoot");
                bootWake.setReferenceCounted(false);
                bootWake.acquire(60_000L);
            }

            long t0 = System.currentTimeMillis();
            log("Starting all local Pocket AI engines");
            bootPhase = "Preparing WebUI and local folders…";
            PocketAiApp.extractWebUiAssets(this);
            int textCount = PocketAiApp.writeTextModelsIni(this);
            boolean hasVision = PocketAiApp.writeVisionModelsIni(this);
            File asrModel = PocketAiApp.findAsrModel(this);

            String nativeDir = getApplicationInfo().nativeLibraryDir;
            File llamaBin = new File(nativeDir, "libllama_router.so");
            File whisperBin = new File(nativeDir, "libwhisper_server.so");

            // 1. In-process Web Search Bridge (:8086) — instant bind
            bootPhase = "Starting search & voice engines…";
            try {
                searchBridge = new LocalSearchBridge();
                searchBridge.start(PocketAiApp.tavilyKeyFile(this), PocketAiApp.PORT_SEARCH);
                searchOk = isLoopbackHealthy(PocketAiApp.PORT_SEARCH);
                log("Search bridge (:8086) ok=" + searchOk);
            } catch (Throwable t) {
                logErr("Search bridge start failed", t);
                lastBootError = appendErr(lastBootError, "Search: " + t.getMessage());
            }

            // 2. In-process Neural TTS (:8082) — Piper Lessac VITS, instant bind + async warmup
            try {
                ttsServer = new LocalTtsServer();
                File piperDir = new File(PocketAiApp.rootDir(this), PocketAiApp.TTS_PIPER_REL);
                ttsServer.start(piperDir, PocketAiApp.PORT_TTS, 2);
                ttsOk = isLoopbackHealthy(PocketAiApp.PORT_TTS);
                log("TTS server (:8082) ok=" + ttsOk + " engine=" + ttsServer.getActiveEngine());
            } catch (Throwable t) {
                logErr("TTS server start failed", t);
                lastBootError = appendErr(lastBootError, "TTS: " + t.getMessage());
            }

            // 3. Spawn native engines in parallel for fast cold start
            bootPhase = "Starting text, vision & speech engines…";
            updateNotification("Starting local AI models…");

            if (textCount > 0 && llamaBin.isFile()) {
                textRouterProc = spawnNative(
                        Arrays.asList(
                                llamaBin.getAbsolutePath(),
                                "--offline",
                                "--models-preset", PocketAiApp.textIniFile(this).getAbsolutePath(),
                                "--models-max", "1",
                                "--host", "127.0.0.1",
                                "--port", String.valueOf(PocketAiApp.PORT_TEXT),
                                "--path", PocketAiApp.webuiDir(this).getAbsolutePath()
                        ),
                        new File(PocketAiApp.logsDir(this), "text_router.log")
                );
            } else {
                bootPhase = textCount == 0
                        ? "No GGUF models installed yet — starting setup UI…"
                        : "Native llama binary missing — starting fallback UI…";
                startFallbackWebUiServer();
            }

            if (hasVision && llamaBin.isFile()) {
                visionRouterProc = spawnNative(
                        Arrays.asList(
                                llamaBin.getAbsolutePath(),
                                "--offline",
                                "--models-preset", PocketAiApp.visionIniFile(this).getAbsolutePath(),
                                "--models-max", "1",
                                "--host", "127.0.0.1",
                                "--port", String.valueOf(PocketAiApp.PORT_VISION)
                        ),
                        new File(PocketAiApp.logsDir(this), "vision_router.log")
                );
            }

            if (asrModel != null && whisperBin.isFile()) {
                boolean isSmall = asrModel.getName().contains("small");
                // base.en benefits strongly from beam=2 best_of=2 (stops greedy splits like "Domis Day");
                // small.en stays beam=1 best_of=1 for lower latency.
                String beam = isSmall ? "1" : "2";
                asrProc = spawnNative(
                        Arrays.asList(
                                whisperBin.getAbsolutePath(),
                                "-m", asrModel.getAbsolutePath(),
                                "--host", "127.0.0.1",
                                "--port", String.valueOf(PocketAiApp.PORT_ASR),
                                "-t", "4", "-l", "en", "-ng", "-nt", "-bo", beam, "-bs", beam
                        ),
                        new File(PocketAiApp.logsDir(this), "asr.log")
                );
            }

            // Wait for Text Router first so WebUI renders as fast as possible
            if (textRouterProc != null) {
                textRouterOk = waitForHealth(PocketAiApp.PORT_TEXT, 45_000L, textRouterProc);
                log("Text router (:8080) ok=" + textRouterOk + " in " + (System.currentTimeMillis() - t0) + "ms");
                if (!textRouterOk) {
                    lastBootError = appendErr(lastBootError, "Text router did not become healthy (see text_router.log)");
                    startFallbackWebUiServer();
                }
            }

            if (visionRouterProc != null) {
                visionRouterOk = waitForHealth(PocketAiApp.PORT_VISION, 20_000L, visionRouterProc);
                log("Vision router (:8081) ok=" + visionRouterOk);
            }

            if (asrProc != null) {
                asrOk = waitForHealth(PocketAiApp.PORT_ASR, 15_000L, asrProc);
                log("Whisper ASR (:8083) ok=" + asrOk);
            }

            bootComplete = true;
            bootPhase = fallbackWebUiMode
                    ? "Setup mode · import or migrate models"
                    : "All local engines ready";
            int up = (textRouterOk ? 1 : 0) + (visionRouterOk ? 1 : 0) + (ttsOk ? 1 : 0) + (asrOk ? 1 : 0) + (searchOk ? 1 : 0);
            log("Boot finished in " + (System.currentTimeMillis() - t0) + "ms (" + up + "/5 engines active)");
            updateNotification(fallbackWebUiMode
                    ? "Ready for model setup · Tap to open"
                    : (up + "/5 local engines active · Tap to open"));
        } catch (Throwable t) {
            logErr("Boot error", t);
            lastBootError = appendErr(lastBootError, "Boot error: " + t.getMessage());
            bootPhase = "Startup failed: " + t.getMessage();
            bootComplete = true;
            updateNotification("Startup issue · Tap to view");
        } finally {
            if (bootWake != null && bootWake.isHeld()) {
                try { bootWake.release(); } catch (Throwable ignored) {}
            }
        }
    }

    private Process spawnNative(List<String> cmd, File logFile) throws IOException {
        ProcessBuilder pb = new ProcessBuilder(cmd);
        pb.directory(PocketAiApp.rootDir(this));
        pb.redirectErrorStream(true);
        pb.redirectOutput(logFile);
        return pb.start();
    }

    private static boolean waitForHealth(int port, long timeoutMs, Process proc) {
        long deadline = System.currentTimeMillis() + timeoutMs;
        while (System.currentTimeMillis() < deadline) {
            if (isLoopbackHealthy(port)) return true;
            if (proc != null && !proc.isAlive()) return false;
            try { Thread.sleep(250); } catch (InterruptedException e) { Thread.currentThread().interrupt(); return false; }
        }
        return isLoopbackHealthy(port);
    }

    public static boolean isLoopbackHealthy(int port) {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL("http://127.0.0.1:" + port + "/health").openConnection();
            c.setConnectTimeout(1000);
            c.setReadTimeout(1200);
            c.setRequestMethod("GET");
            int code = c.getResponseCode();
            return code >= 200 && code < 300;
        } catch (Exception e) {
            return false;
        } finally {
            if (c != null) c.disconnect();
        }
    }

    private void stopAllEngines() {
        stopFallbackWebUiServer();
        killProcess(textRouterProc); textRouterProc = null;
        killProcess(visionRouterProc); visionRouterProc = null;
        killProcess(asrProc); asrProc = null;
        if (ttsServer != null) { ttsServer.stop(); ttsServer = null; }
        if (searchBridge != null) { searchBridge.stop(); searchBridge = null; }
        textRouterOk = visionRouterOk = ttsOk = asrOk = searchOk = false;
    }

    private static void killProcess(Process p) {
        if (p == null) return;
        try { p.destroy(); } catch (Throwable ignored) {}
        try {
            for (int i = 0; i < 25 && p.isAlive(); i++) Thread.sleep(100);
            if (p.isAlive()) p.destroyForcibly();
        } catch (Throwable ignored) {}
    }

    private static String appendErr(String cur, String add) {
        if (cur == null || cur.isEmpty()) return add;
        return cur + " | " + add;
    }

    /**
     * Minimal loopback static server on :8080 used only when 0 GGUF models are installed yet
     * so the WebUI + App Settings & Model Import sheet still load cleanly.
     */
    private void startFallbackWebUiServer() {
        stopFallbackWebUiServer();
        final File webRoot = PocketAiApp.webuiDir(this);
        try {
            fallbackHttp = new ServerSocket(PocketAiApp.PORT_TEXT, 16, InetAddress.getByName("127.0.0.1"));
            fallbackRunning = true;
            fallbackWebUiMode = true;
            Thread t = new Thread(() -> {
                while (fallbackRunning) {
                    try (Socket s = fallbackHttp.accept()) {
                        s.setSoTimeout(5000);
                        InputStream in = new BufferedInputStream(s.getInputStream());
                        ByteArrayOutputStream line = new ByteArrayOutputStream();
                        int b;
                        while ((b = in.read()) != -1 && b != '\n' && line.size() < 2048) {
                            if (b != '\r') line.write(b);
                        }
                        String[] parts = line.toString("US-ASCII").split(" ");
                        String reqPath = parts.length >= 2 ? parts[1] : "/";
                        int q = reqPath.indexOf('?');
                        if (q >= 0) reqPath = reqPath.substring(0, q);
                        OutputStream out = s.getOutputStream();
                        if ("/health".equals(reqPath)) {
                            byte[] body = "{\"status\":\"setup\"}".getBytes(StandardCharsets.UTF_8);
                            writeStaticResp(out, 200, "application/json", body);
                            continue;
                        }
                        if ("/".equals(reqPath)) reqPath = "/index.html";
                        String clean = reqPath.replace('\\', '/');
                        if (clean.contains("..")) { writeStaticResp(out, 403, "text/plain", new byte[0]); continue; }
                        File f = new File(webRoot, clean.startsWith("/") ? clean.substring(1) : clean);
                        if (!f.isFile()) { writeStaticResp(out, 404, "text/plain", "Not found".getBytes(StandardCharsets.UTF_8)); continue; }
                        byte[] data = readAllBytes(f);
                        writeStaticResp(out, 200, mimeFor(f.getName()), data);
                    } catch (Exception ignored) {
                        if (!fallbackRunning) break;
                    }
                }
            }, "pocket-fallback-http");
            t.setDaemon(true);
            t.start();
        } catch (IOException e) {
            lastBootError = appendErr(lastBootError, "Fallback HTTP: " + e.getMessage());
        }
    }

    private void stopFallbackWebUiServer() {
        fallbackRunning = false;
        if (fallbackHttp != null) {
            try { fallbackHttp.close(); } catch (IOException ignored) {}
            fallbackHttp = null;
        }
    }

    private static byte[] readAllBytes(File f) throws IOException {
        try (FileInputStream fis = new FileInputStream(f); ByteArrayOutputStream bos = new ByteArrayOutputStream((int) f.length())) {
            byte[] buf = new byte[16384];
            int n;
            while ((n = fis.read(buf)) >= 0) bos.write(buf, 0, n);
            return bos.toByteArray();
        }
    }

    private static String mimeFor(String name) {
        if (name.endsWith(".html")) return "text/html; charset=utf-8";
        if (name.endsWith(".css")) return "text/css; charset=utf-8";
        if (name.endsWith(".js")) return "application/javascript; charset=utf-8";
        if (name.endsWith(".webp")) return "image/webp";
        if (name.endsWith(".png")) return "image/png";
        if (name.endsWith(".svg")) return "image/svg+xml";
        if (name.endsWith(".json")) return "application/json";
        return "application/octet-stream";
    }

    private static void writeStaticResp(OutputStream out, int code, String mime, byte[] body) throws IOException {
        String h = "HTTP/1.1 " + code + " OK\r\nContent-Type: " + mime + "\r\nContent-Length: " + body.length
                + "\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n";
        out.write(h.getBytes(StandardCharsets.US_ASCII));
        out.write(body);
        out.flush();
    }

    public static String buildLiveStatusJson(Context ctx) {
        try {
            JSONObject obj = PocketAiApp.buildDeviceSummaryJson(ctx);
            obj.put("bootComplete", bootComplete);
            obj.put("bootPhase", bootPhase);
            obj.put("lastError", lastBootError);
            obj.put("fallbackWebUiMode", fallbackWebUiMode);
            LocalAiService svc = activeInstance;
            boolean tOk = svc != null && svc.textRouterProc != null && svc.textRouterProc.isAlive() && isLoopbackHealthy(PocketAiApp.PORT_TEXT);
            boolean vOk = svc != null && svc.visionRouterProc != null && svc.visionRouterProc.isAlive() && isLoopbackHealthy(PocketAiApp.PORT_VISION);
            boolean voiceOk = svc != null && svc.ttsServer != null && svc.ttsServer.isRunning();
            boolean aOk = svc != null && svc.asrProc != null && svc.asrProc.isAlive() && isLoopbackHealthy(PocketAiApp.PORT_ASR);
            boolean sOk = svc != null && svc.searchBridge != null && svc.searchBridge.isRunning();
            obj.put("engines", new JSONObject()
                    .put("textRouter", tOk)
                    .put("visionRouter", vOk)
                    .put("tts", voiceOk)
                    .put("asr", aOk)
                    .put("search", sOk));
            return obj.toString();
        } catch (Exception e) {
            return "{}";
        }
    }

    @Override
    public void onDestroy() {
        log("LocalAiService destroyed");
        if (activeInstance == this) activeInstance = null;
        stopAllEngines();
        lifecyclePool.shutdownNow();
        serviceRunning = false;
        bootComplete = false;
        super.onDestroy();
    }
}
