package com.ahmed.pocketai;

import android.app.ActivityManager;
import android.content.Context;
import android.content.res.AssetManager;
import android.os.StatFs;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStreamWriter;
import java.nio.charset.StandardCharsets;

/**
 * Paths, model catalog, webui asset extraction, and llama.cpp mobile-tuned INI generation.
 * All files live inside context.getFilesDir() (direct fast UFS 3.1 partition, zero FUSE overhead).
 */
public final class PocketAiApp {
    public static final String WEBUI_BUILD_TAG = "pocketai-v1.0.0-r6";
    public static final int PORT_TEXT = 8080;
    public static final int PORT_VISION = 8081;
    public static final int PORT_TTS = 8082;
    public static final int PORT_ASR = 8083;
    public static final int PORT_SEARCH = 8086;

    public static final class ModelSpec {
        public final String id;
        public final String name;
        public final String relPath;
        public final boolean startupDefault;
        public final boolean supportsThinking;

        public ModelSpec(String id, String name, String relPath, boolean startupDefault, boolean supportsThinking) {
            this.id = id;
            this.name = name;
            this.relPath = relPath;
            this.startupDefault = startupDefault;
            this.supportsThinking = supportsThinking;
        }
    }

    // Top 4 text models selected by Ahmed (Granite-3.1-3B dropped; LFM2-8B-A1B default)
    public static final ModelSpec[] TEXT_MODELS = new ModelSpec[] {
        new ModelSpec("lfm8b", "LFM2-8B-A1B MoE", "models/text/LFM2-8B-A1B-Q4_0.gguf", true, false),
        new ModelSpec("granite4tiny", "Granite-4.0-H-Tiny MoE", "models/text/granite-4.0-h-tiny-Q4_K_M.gguf", false, false),
        new ModelSpec("qwen4", "Qwen3-4B", "models/text/Qwen3-4B-Instruct-2507-Q4_K_M.gguf", false, false),
        new ModelSpec("qwen35", "Qwen3.5-2B", "models/text/Qwen3.5-2B-Q4_K_M.gguf", false, true)
    };

    public static final String VISION_MODEL_REL = "models/vision/qwen3vl-4b.gguf";
    public static final String VISION_MMPROJ_REL = "models/vision/mmproj.gguf";
    public static final String ASR_SMALL_REL = "asr/ggml-small.en-q5_1.bin";
    public static final String ASR_BASE_REL = "asr/ggml-base.en-q5_1.bin";
    public static final String ASR_TINY_REL = "asr/ggml-tiny.en.bin";
    public static final String ASR_PREF_REL = "asr_model.pref";
    public static final String TTS_PIPER_REL = "tts/piper";
    public static final String TAVILY_KEY_REL = "tavily.key";

    private PocketAiApp() {}

    public static File rootDir(Context ctx) {
        return ctx.getFilesDir();
    }

    public static File webuiDir(Context ctx) {
        return new File(rootDir(ctx), "webui");
    }

    public static File logsDir(Context ctx) {
        File d = new File(rootDir(ctx), "logs");
        if (!d.exists()) d.mkdirs();
        return d;
    }

    public static File textIniFile(Context ctx) {
        return new File(rootDir(ctx), "text-models.ini");
    }

    public static File visionIniFile(Context ctx) {
        return new File(rootDir(ctx), "vision-models.ini");
    }

    public static File tavilyKeyFile(Context ctx) {
        return new File(rootDir(ctx), TAVILY_KEY_REL);
    }

    public static String getPreferredAsrTier(Context ctx) {
        File pref = new File(rootDir(ctx), ASR_PREF_REL);
        if (pref.isFile()) {
            try (InputStream in = new java.io.FileInputStream(pref)) {
                byte[] buf = new byte[32];
                int n = in.read(buf);
                if (n > 0) {
                    String s = new String(buf, 0, n, StandardCharsets.UTF_8).trim().toLowerCase();
                    if ("small".equals(s) || "base".equals(s)) return s;
                }
            } catch (IOException ignored) {}
        }
        return "base";
    }

    public static void setPreferredAsrTier(Context ctx, String tier) throws IOException {
        String val = "small".equalsIgnoreCase(tier) ? "small" : "base";
        try (OutputStreamWriter w = new OutputStreamWriter(new FileOutputStream(new File(rootDir(ctx), ASR_PREF_REL)), StandardCharsets.UTF_8)) {
            w.write(val + "\n");
        }
    }

    public static boolean isSmallAsrInstalled(Context ctx) {
        File f = new File(rootDir(ctx), ASR_SMALL_REL);
        return f.isFile() && f.length() > 10_000_000L;
    }

    public static File findAsrModel(Context ctx) {
        String pref = getPreferredAsrTier(ctx);
        File small = new File(rootDir(ctx), ASR_SMALL_REL);
        File base = new File(rootDir(ctx), ASR_BASE_REL);
        if ("small".equals(pref) && small.isFile() && small.length() > 10_000_000L) return small;
        if (base.isFile() && base.length() > 1_000_000L) return base;
        if (small.isFile() && small.length() > 10_000_000L) return small;
        File tiny = new File(rootDir(ctx), ASR_TINY_REL);
        if (tiny.isFile() && tiny.length() > 1_000_000L) return tiny;
        return null;
    }

    public static int countInstalledTextModels(Context ctx) {
        int count = 0;
        for (ModelSpec spec : TEXT_MODELS) {
            File f = new File(rootDir(ctx), spec.relPath);
            if (f.isFile() && f.length() > 10_000_000L) count++;
        }
        return count;
    }

    public static boolean isVisionInstalled(Context ctx) {
        File m = new File(rootDir(ctx), VISION_MODEL_REL);
        File p = new File(rootDir(ctx), VISION_MMPROJ_REL);
        return m.isFile() && m.length() > 10_000_000L && p.isFile() && p.length() > 1_000_000L;
    }

    public static boolean isPiperInstalled(Context ctx) {
        return new File(new File(rootDir(ctx), TTS_PIPER_REL), "model.onnx").isFile();
    }

    public static void ensureDirectories(Context ctx) {
        File r = rootDir(ctx);
        String[] dirs = {
            "webui", "logs", "models/text", "models/vision", "asr", "tts/piper"
        };
        for (String d : dirs) {
            File f = new File(r, d);
            if (!f.exists()) f.mkdirs();
        }
    }

    public static void extractWebUiAssets(Context ctx) throws IOException {
        ensureDirectories(ctx);
        File dstDir = webuiDir(ctx);
        File stamp = new File(dstDir, ".build-tag");
        if (stamp.isFile()) {
            try (InputStream in = new java.io.FileInputStream(stamp)) {
                byte[] buf = new byte[128];
                int n = in.read(buf);
                if (n > 0 && WEBUI_BUILD_TAG.equals(new String(buf, 0, n, StandardCharsets.UTF_8).trim())) {
                    return;
                }
            } catch (IOException ignored) {}
        }
        AssetManager am = ctx.getAssets();
        String[] names = am.list("webui");
        if (names == null || names.length == 0) {
            throw new IOException("No webui assets bundled in APK");
        }
        byte[] buf = new byte[16384];
        for (String name : names) {
            File out = new File(dstDir, name);
            try (InputStream in = am.open("webui/" + name);
                 BufferedOutputStream os = new BufferedOutputStream(new FileOutputStream(out))) {
                int n;
                while ((n = in.read(buf)) >= 0) {
                    os.write(buf, 0, n);
                }
            }
        }
        try (OutputStreamWriter w = new OutputStreamWriter(new FileOutputStream(stamp), StandardCharsets.UTF_8)) {
            w.write(WEBUI_BUILD_TAG);
        }
    }

    /**
     * Generates text-models.ini with all 6 mobile llama.cpp optimizations for whichever Top-4 models exist on device.
     */
    public static int writeTextModelsIni(Context ctx) throws IOException {
        File root = rootDir(ctx);
        StringBuilder sb = new StringBuilder(1024);
        sb.append("; Auto-generated by Pocket AI (mobile-tuned llama.cpp flags)\n");
        sb.append("[*]\n");
        sb.append("ctx-size = 2048\n");
        sb.append("parallel = 1\n");
        sb.append("threads = 4\n");
        sb.append("threads-batch = 4\n");
        sb.append("cpu-range = 4-7\n");
        sb.append("cpu-range-batch = 4-7\n");
        sb.append("cpu-strict = 0\n");
        sb.append("cpu-strict-batch = 0\n");
        sb.append("poll = 0\n");
        sb.append("batch-size = 512\n");
        sb.append("ubatch-size = 256\n");
        sb.append("gpu-layers = 0\n");
        sb.append("flash-attn = on\n");
        sb.append("cache-type-k = q8_0\n");
        sb.append("cache-type-v = q8_0\n");
        sb.append("cache-ram = 0\n");
        sb.append("ctx-checkpoints = 0\n");
        sb.append("warmup = false\n");
        sb.append("sleep-idle-seconds = 600\n");
        sb.append("temp = 0.3\n");
        sb.append("min-p = 0.15\n");
        sb.append("repeat-penalty = 1.05\n\n");

        int installed = 0;
        boolean defaultSet = false;
        // First pass: check if preferred startup default exists
        boolean preferredInstalled = false;
        for (ModelSpec s : TEXT_MODELS) {
            if (s.startupDefault && new File(root, s.relPath).isFile()) {
                preferredInstalled = true;
            }
        }
        for (ModelSpec s : TEXT_MODELS) {
            File f = new File(root, s.relPath);
            if (!f.isFile() || f.length() < 10_000_000L) continue;
            installed++;
            sb.append("[").append(s.id).append("]\n");
            sb.append("model = ").append(f.getAbsolutePath()).append("\n");
            if ((preferredInstalled && s.startupDefault) || (!preferredInstalled && !defaultSet)) {
                sb.append("load-on-startup = true\n");
                defaultSet = true;
            }
            sb.append("mmproj-auto = false\n\n");
        }
        try (OutputStreamWriter w = new OutputStreamWriter(new FileOutputStream(textIniFile(ctx)), StandardCharsets.UTF_8)) {
            w.write(sb.toString());
        }
        return installed;
    }

    public static boolean writeVisionModelsIni(Context ctx) throws IOException {
        if (!isVisionInstalled(ctx)) return false;
        File root = rootDir(ctx);
        StringBuilder sb = new StringBuilder(640);
        sb.append("; Auto-generated by Pocket AI vision router (:8081)\n");
        sb.append("[*]\n");
        sb.append("ctx-size = 2048\n");
        sb.append("parallel = 1\n");
        sb.append("threads = 4\n");
        sb.append("threads-batch = 4\n");
        sb.append("cpu-range = 4-7\n");
        sb.append("cpu-range-batch = 4-7\n");
        sb.append("cpu-strict = 0\n");
        sb.append("cpu-strict-batch = 0\n");
        sb.append("poll = 0\n");
        sb.append("batch-size = 512\n");
        sb.append("ubatch-size = 256\n");
        sb.append("gpu-layers = 0\n");
        sb.append("flash-attn = on\n");
        sb.append("cache-type-k = q8_0\n");
        sb.append("cache-type-v = q8_0\n");
        sb.append("cache-ram = 0\n");
        sb.append("ctx-checkpoints = 0\n");
        sb.append("warmup = false\n");
        sb.append("reasoning = off\n");
        sb.append("image-min-tokens = 64\n");
        sb.append("image-max-tokens = 64\n");
        sb.append("temp = 0.3\n\n");
        sb.append("[qwen3vl4b]\n");
        sb.append("model = ").append(new File(root, VISION_MODEL_REL).getAbsolutePath()).append("\n");
        sb.append("mmproj = ").append(new File(root, VISION_MMPROJ_REL).getAbsolutePath()).append("\n");
        sb.append("sleep-idle-seconds = 180\n");
        try (OutputStreamWriter w = new OutputStreamWriter(new FileOutputStream(visionIniFile(ctx)), StandardCharsets.UTF_8)) {
            w.write(sb.toString());
        }
        return true;
    }

    public static JSONObject buildDeviceSummaryJson(Context ctx) {
        JSONObject out = new JSONObject();
        try {
            File root = rootDir(ctx);
            JSONArray models = new JSONArray();
            long totalModelBytes = 0L;
            for (ModelSpec s : TEXT_MODELS) {
                File f = new File(root, s.relPath);
                boolean ok = f.isFile() && f.length() > 10_000_000L;
                long sz = ok ? f.length() : 0L;
                totalModelBytes += sz;
                models.put(new JSONObject()
                    .put("id", s.id)
                    .put("name", s.name)
                    .put("installed", ok)
                    .put("sizeMiB", Math.round(sz / 1048576.0))
                    .put("default", s.startupDefault));
            }
            File vm = new File(root, VISION_MODEL_REL);
            File vp = new File(root, VISION_MMPROJ_REL);
            boolean vOk = isVisionInstalled(ctx);
            long vSz = vOk ? (vm.length() + vp.length()) : 0L;
            totalModelBytes += vSz;
            models.put(new JSONObject()
                .put("id", "qwen3vl4b")
                .put("name", "Qwen3-VL-4B (Auto Vision)")
                .put("installed", vOk)
                .put("sizeMiB", Math.round(vSz / 1048576.0))
                .put("default", false));

            out.put("models", models);
            out.put("totalModelsGiB", Math.round((totalModelBytes / 1073741824.0) * 100.0) / 100.0);

            StatFs stat = new StatFs(root.getAbsolutePath());
            out.put("freeStorageGiB", Math.round((stat.getAvailableBytes() / 1073741824.0) * 10.0) / 10.0);

            ActivityManager am = (ActivityManager) ctx.getSystemService(Context.ACTIVITY_SERVICE);
            if (am != null) {
                ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
                am.getMemoryInfo(mi);
                out.put("availRamGiB", Math.round((mi.availMem / 1073741824.0) * 100.0) / 100.0);
                out.put("totalRamGiB", Math.round((mi.totalMem / 1073741824.0) * 100.0) / 100.0);
            }

            File asr = findAsrModel(ctx);
            out.put("asrModel", asr != null ? asr.getName() : "missing");
            out.put("asrTier", getPreferredAsrTier(ctx));
            out.put("asrSmallInstalled", isSmallAsrInstalled(ctx));
            out.put("piperInstalled", isPiperInstalled(ctx));
            File kf = tavilyKeyFile(ctx);
            out.put("tavilyConfigured", kf.isFile() && kf.length() >= 12);
            out.put("filesDir", root.getAbsolutePath());
        } catch (Exception ignored) {}
        return out;
    }
}
