package com.ahmed.pocketai;

import android.util.Log;

import com.k2fsa.sherpa.onnx.GeneratedAudio;
import com.k2fsa.sherpa.onnx.OfflineTts;
import com.k2fsa.sherpa.onnx.OfflineTtsConfig;
import com.k2fsa.sherpa.onnx.OfflineTtsKokoroModelConfig;
import com.k2fsa.sherpa.onnx.OfflineTtsModelConfig;
import com.k2fsa.sherpa.onnx.OfflineTtsVitsModelConfig;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.CharBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Future;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadFactory;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

/**
 * In-process loopback HTTP neural TTS server (127.0.0.1:8082) running Piper VITS + Kokoro FP32
 * directly inside Pocket AI's ForegroundService via libsherpa-onnx-jni.so.
 */
public final class LocalTtsServer {
    private static final String TAG = "PocketAI-TTS";
    private static final int SOCKET_TIMEOUT_MS = 38000;
    private static final int MAX_REQUEST_LINE_BYTES = 2048;
    private static final int MAX_HEADER_LINE_BYTES = 2048;
    private static final int MAX_HEADER_BYTES = 8192;
    private static final int MAX_HEADER_COUNT = 64;
    private static final int MAX_BODY_BYTES = 2048;
    private static final int MAX_TEXT_CHARS = 2048;

    private final Object engineLock = new Object();
    private OfflineTts tts;
    private String piperDir;
    private String kokoroDir;
    private int configuredThreads = 2;
    private volatile String activeEngine = "unloaded";
    private volatile boolean running = false;
    private volatile String lastError = "";
    private Set<String> activeVocab = new HashSet<String>();
    private ServerSocket serverSocket;
    private Thread acceptThread;
    private ThreadPoolExecutor connectionExecutor;
    private ThreadPoolExecutor synthesisExecutor;

    private static final class AudioData {
        final float[] samples;
        final int sampleRate;
        AudioData(float[] samples, int sampleRate) {
            this.samples = samples;
            this.sampleRate = sampleRate;
        }
    }

    private static final class HttpException extends Exception {
        final int status;
        final String reason;
        HttpException(int status, String reason, String message) {
            super(message);
            this.status = status;
            this.reason = reason;
        }
    }

    private static final class Request {
        final String method;
        final URI uri;
        final Map<String, String> headers;
        final byte[] body;
        Request(String method, URI uri, Map<String, String> headers, byte[] body) {
            this.method = method;
            this.uri = uri;
            this.headers = headers;
            this.body = body;
        }
    }

    private static final ThreadFactory NAMED_THREADS = new ThreadFactory() {
        private int nextId;
        @Override
        public synchronized Thread newThread(Runnable runnable) {
            Thread thread = new Thread(runnable, "pocket-tts-" + (++nextId));
            thread.setDaemon(true);
            return thread;
        }
    };

    public boolean isRunning() {
        return running && serverSocket != null && !serverSocket.isClosed();
    }

    public String getActiveEngine() {
        return activeEngine;
    }

    public String getLastError() {
        return lastError;
    }

    public synchronized void start(File piper, File kokoro, int port, int threads) throws IOException {
        stop();
        this.piperDir = piper.getAbsolutePath();
        this.kokoroDir = kokoro.getAbsolutePath();
        this.configuredThreads = Math.max(1, Math.min(4, threads));
        this.lastError = "";

        connectionExecutor = new ThreadPoolExecutor(
                4, 8, 30L, TimeUnit.SECONDS,
                new ArrayBlockingQueue<Runnable>(32), NAMED_THREADS, new ThreadPoolExecutor.AbortPolicy());
        synthesisExecutor = new ThreadPoolExecutor(
                1, 1, 0L, TimeUnit.MILLISECONDS,
                new ArrayBlockingQueue<Runnable>(4), NAMED_THREADS, new ThreadPoolExecutor.AbortPolicy());

        // Bind socket immediately so /health is instant; warm Piper asynchronously on the single synthesis thread
        serverSocket = new ServerSocket(port, 32, InetAddress.getByName("127.0.0.1"));
        running = true;
        Log.i(TAG, "Listening on 127.0.0.1:" + port);

        if (new File(piper, "model.onnx").isFile()) {
            activeEngine = "warming-piper";
            synthesisExecutor.execute(() -> {
                if (!running) return;
                try {
                    long t0 = System.currentTimeMillis();
                    synchronized (engineLock) {
                        if (!running) return;
                        tts = createPiperEngine(piperDir, configuredThreads);
                        activeEngine = "piper-vits";
                        tts.generate("Ready.", 0, 1.0f);
                    }
                    Log.i(TAG, "Piper VITS warmed in " + (System.currentTimeMillis() - t0) + "ms");
                } catch (Throwable t) {
                    lastError = "Piper init failed: " + t.getMessage();
                    activeEngine = "error";
                    Log.e(TAG, lastError, t);
                }
            });
        } else {
            activeEngine = "models-missing";
            Log.w(TAG, "Piper model missing at " + piper.getAbsolutePath());
        }

        acceptThread = new Thread(() -> {
            while (running) {
                try {
                    final Socket socket = serverSocket.accept();
                    try {
                        connectionExecutor.execute(() -> {
                            try {
                                handleClient(socket);
                            } catch (Exception ignored) {
                            } finally {
                                try { socket.close(); } catch (IOException ignored) {}
                            }
                        });
                    } catch (RejectedExecutionException rejected) {
                        try {
                            sendText(socket, 503, "Service Unavailable", "busy", null, null);
                            socket.close();
                        } catch (IOException ignored) {}
                    }
                } catch (IOException e) {
                    if (running) lastError = e.getMessage();
                    break;
                }
            }
        }, "pocket-tts-accept");
        acceptThread.setDaemon(true);
        acceptThread.start();
    }

    public synchronized void stop() {
        running = false;
        if (serverSocket != null) {
            try { serverSocket.close(); } catch (IOException ignored) {}
            serverSocket = null;
        }
        if (connectionExecutor != null) {
            connectionExecutor.shutdownNow();
            connectionExecutor = null;
        }
        if (synthesisExecutor != null) {
            synthesisExecutor.shutdownNow();
            synthesisExecutor = null;
        }
        synchronized (engineLock) {
            if (tts != null) {
                try { tts.release(); } catch (Throwable ignored) {}
                tts = null;
            }
            activeEngine = "stopped";
        }
    }

    private static Set<String> loadLexiconVocab(String lexPath) {
        Set<String> set = new HashSet<String>(160000);
        try (BufferedReader br = new BufferedReader(
                new InputStreamReader(new FileInputStream(lexPath), StandardCharsets.UTF_8), 65536)) {
            String line;
            while ((line = br.readLine()) != null) {
                if (line.isEmpty() || line.charAt(0) == '#') continue;
                int sp = line.indexOf(' ');
                if (sp > 0) set.add(line.substring(0, sp).toLowerCase(Locale.US));
            }
        } catch (IOException ignored) {}
        return set;
    }

    private static String resolveWord(String raw, Set<String> vocab) {
        if (raw == null || raw.isEmpty()) return "";
        String low = raw.toLowerCase(Locale.US);
        if (vocab.isEmpty() || vocab.contains(low)) return raw;
        String camel = raw.replaceAll("([a-z])([A-Z])", "$1 $2");
        if (!camel.equals(raw)) {
            StringBuilder sb = new StringBuilder();
            for (String part : camel.split("\\s+")) {
                if (sb.length() > 0) sb.append(' ');
                sb.append(resolveWord(part, vocab));
            }
            return sb.toString();
        }
        if (raw.length() <= 4 && raw.equals(raw.toUpperCase(Locale.US)) && raw.matches("[A-Z]+")) {
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < raw.length(); i++) {
                if (i > 0) sb.append(' ');
                sb.append(raw.charAt(i));
            }
            return sb.toString();
        }
        for (String pre : new String[]{"un", "re", "pre", "non", "mis", "over", "under", "sub", "multi", "auto"}) {
            if (low.startsWith(pre) && low.length() > pre.length() + 2) {
                String rest = low.substring(pre.length());
                if (vocab.contains(rest)) return pre + " " + rest;
            }
        }
        if (low.endsWith("ly") && low.length() > 4) {
            String stem = low.substring(0, low.length() - 2);
            if (vocab.contains(stem)) return stem + " lee";
            if (vocab.contains(stem + "e")) return stem + "e lee";
        }
        String letters = low.replace("'", "");
        if (letters.length() >= 4) {
            StringBuilder out = new StringBuilder();
            int idx = 0;
            while (idx < letters.length()) {
                int best = -1;
                for (int end = Math.min(letters.length(), idx + 7); end >= idx + 2; end--) {
                    String sub = letters.substring(idx, end);
                    if (vocab.contains(sub) && (sub.length() >= 3 || sub.matches(".*[aeiouy].*"))) {
                        best = end;
                        break;
                    }
                }
                if (best > idx) {
                    if (out.length() > 0) out.append(' ');
                    out.append(letters.substring(idx, best));
                    idx = best;
                } else {
                    if (out.length() > 0) out.append(' ');
                    out.append(letters.charAt(idx));
                    idx++;
                }
            }
            if (out.length() > 0) return out.toString();
        }
        return raw;
    }

    private static String prepareTextForLexicon(String input, Set<String> vocab) {
        if (input == null || input.isEmpty()) return "";
        String s = input.replace('\u2019', '\'').replace('\u2018', '\'')
                .replace('\u201C', '"').replace('\u201D', '"');
        s = s.replaceAll("(^|[^A-Za-z])'+", "$1").replaceAll("'+([^A-Za-z]|$)", "$1");
        if (vocab == null || vocab.isEmpty()) return s;
        StringBuilder out = new StringBuilder(s.length() + 16);
        int i = 0, n = s.length();
        while (i < n) {
            char ch = s.charAt(i);
            if (Character.isLetter(ch)) {
                int start = i++;
                while (i < n && (Character.isLetter(s.charAt(i))
                        || (s.charAt(i) == '\'' && i + 1 < n && Character.isLetter(s.charAt(i + 1))))) {
                    i++;
                }
                out.append(resolveWord(s.substring(start, i), vocab));
            } else {
                out.append(ch);
                i++;
            }
        }
        return out.toString();
    }

    private OfflineTts createPiperEngine(String dir, int threads) {
        String lex = dir + "/lexicon.txt";
        OfflineTtsVitsModelConfig vits = OfflineTtsVitsModelConfig.builder()
                .setModel(dir + "/model.onnx")
                .setTokens(dir + "/tokens.txt")
                .setLexicon(lex)
                .setLengthScale(0.96f)
                .build();
        OfflineTtsModelConfig modelCfg = OfflineTtsModelConfig.builder()
                .setVits(vits)
                .setNumThreads(threads)
                .setDebug(false)
                .setProvider("cpu")
                .build();
        OfflineTtsConfig cfg = OfflineTtsConfig.builder()
                .setModel(modelCfg)
                .setMaxNumSentences(2)
                .build();
        activeVocab = loadLexiconVocab(lex);
        return new OfflineTts(cfg);
    }

    private OfflineTts createKokoroEngine(String kDir, String pDir, int threads, boolean british) {
        File modelFile = new File(kDir, "model.onnx");
        if (!modelFile.isFile()) {
            throw new IllegalStateException("Kokoro FP32 voice not installed at " + modelFile.getPath());
        }
        String preferred = british ? "lexicon-gb-en.txt" : "lexicon-us-en.txt";
        String lex;
        if (new File(kDir, preferred).isFile()) lex = kDir + "/" + preferred;
        else if (new File(kDir, "lexicon-us-en.txt").isFile()) lex = kDir + "/lexicon-us-en.txt";
        else lex = pDir + "/lexicon.txt";

        OfflineTtsKokoroModelConfig kokoro = OfflineTtsKokoroModelConfig.builder()
                .setModel(kDir + "/model.onnx")
                .setVoices(kDir + "/voices.bin")
                .setTokens(kDir + "/tokens.txt")
                .setLexicon(lex)
                .setLengthScale(1.0f)
                .build();
        OfflineTtsModelConfig modelCfg = OfflineTtsModelConfig.builder()
                .setKokoro(kokoro)
                .setNumThreads(Math.max(threads, 4))
                .setDebug(false)
                .setProvider("cpu")
                .build();
        OfflineTtsConfig cfg = OfflineTtsConfig.builder()
                .setModel(modelCfg)
                .setMaxNumSentences(1)
                .build();
        activeVocab = loadLexiconVocab(lex);
        return new OfflineTts(cfg);
    }

    private AudioData synthesize(String text, String voiceParam) {
        String spec = (voiceParam == null || voiceParam.trim().isEmpty()) ? "piper:0" : voiceParam.trim().toLowerCase(Locale.US);
        boolean wantKokoro = spec.startsWith("kokoro");
        int sid = 0;
        int colon = spec.indexOf(':');
        if (colon > 0 && colon + 1 < spec.length()) {
            try { sid = Math.max(0, Math.min(60, Integer.parseInt(spec.substring(colon + 1)))); }
            catch (NumberFormatException ignored) {}
        }
        synchronized (engineLock) {
            if (wantKokoro) {
                boolean british = sid >= 7;
                String target = british ? "kokoro-fp32-gb" : "kokoro-fp32";
                if (!target.equals(activeEngine) || tts == null) {
                    if (tts != null) { tts.release(); tts = null; }
                    tts = createKokoroEngine(kokoroDir, piperDir, configuredThreads, british);
                    activeEngine = target;
                }
                String clean = prepareTextForLexicon(text, activeVocab);
                GeneratedAudio audio = tts.generate(clean, sid, 1.0f);
                return new AudioData(audio.getSamples(), audio.getSampleRate());
            } else {
                if (!"piper-vits".equals(activeEngine) || tts == null) {
                    if (!new File(piperDir, "model.onnx").isFile()) {
                        throw new IllegalStateException("Piper model missing");
                    }
                    if (tts != null) { tts.release(); tts = null; }
                    tts = createPiperEngine(piperDir, configuredThreads);
                    activeEngine = "piper-vits";
                }
                String clean = prepareTextForLexicon(text, activeVocab);
                GeneratedAudio audio = tts.generate(clean, 0, 1.04f);
                return new AudioData(audio.getSamples(), audio.getSampleRate());
            }
        }
    }

    private void handleClient(Socket socket) throws Exception {
        socket.setSoTimeout(SOCKET_TIMEOUT_MS);
        Request request;
        try {
            request = readRequest(socket.getInputStream());
        } catch (HttpException ex) {
            sendText(socket, ex.status, ex.reason, ex.getMessage(), null, null);
            return;
        }
        if (request == null) return;

        String origin = request.headers.get("origin");
        if ("OPTIONS".equals(request.method)) {
            if (!isLoopbackOrigin(origin)) {
                sendText(socket, 403, "Forbidden", "origin denied", origin, null);
                return;
            }
            sendText(socket, 204, "No Content", "", origin, null);
            return;
        }
        if (!"GET".equals(request.method) && !"POST".equals(request.method)) {
            sendText(socket, 405, "Method Not Allowed", "method not allowed", origin, "GET, POST, OPTIONS");
            return;
        }

        String path = request.uri.getPath();
        if (path == null || path.isEmpty()) path = "/";
        if ("/health".equals(path)) {
            boolean piperReady = new File(piperDir, "model.onnx").isFile();
            boolean kokoroReady = new File(kokoroDir, "model.onnx").isFile();
            String json = "{\"status\":\"" + (piperReady ? "ok" : "no-models")
                    + "\",\"engine\":\"" + activeEngine
                    + "\",\"piperAvailable\":" + piperReady
                    + ",\"kokoroAvailable\":" + kokoroReady + "}";
            sendBytes(socket, 200, "OK", "application/json", json.getBytes(StandardCharsets.UTF_8), origin, null);
            return;
        }
        if (!"/tts".equals(path)) {
            sendText(socket, 404, "Not Found", "not found", origin, null);
            return;
        }

        String text;
        if ("POST".equals(request.method)) {
            text = decodeUtf8(request.body);
            if (text.trim().isEmpty()) {
                sendText(socket, 400, "Bad Request", "empty body", origin, null);
                return;
            }
        } else {
            text = extractQueryParam(request.uri.getRawQuery(), "text");
            if (text == null || text.trim().isEmpty()) text = "Hello.";
        }
        if (text.length() > MAX_TEXT_CHARS) {
            sendText(socket, 413, "Payload Too Large", "text too long", origin, null);
            return;
        }

        final String reqText = text;
        final String voiceParam = extractQueryParam(request.uri.getRawQuery(), "voice");
        Future<AudioData> future;
        try {
            future = synthesisExecutor.submit(() -> synthesize(reqText, voiceParam));
        } catch (RejectedExecutionException rejected) {
            sendText(socket, 429, "Too Many Requests", "synthesis queue full", origin, null);
            return;
        }

        AudioData audio;
        try {
            audio = future.get(SOCKET_TIMEOUT_MS - 500L, TimeUnit.MILLISECONDS);
        } catch (TimeoutException timeout) {
            future.cancel(true);
            sendText(socket, 504, "Gateway Timeout", "synthesis timed out", origin, null);
            return;
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            future.cancel(true);
            sendText(socket, 503, "Service Unavailable", "interrupted", origin, null);
            return;
        } catch (ExecutionException execution) {
            Throwable cause = execution.getCause();
            lastError = cause == null ? execution.getMessage() : cause.getMessage();
            sendText(socket, 500, "Internal Server Error", "synthesis failed", origin, null);
            return;
        }

        byte[] wav = encodeWav(audio.samples, audio.sampleRate);
        sendBytes(socket, 200, "OK", "audio/wav", wav, origin, null);
    }

    private static byte[] encodeWav(float[] samples, int sampleRate) {
        int numSamples = samples.length;
        int dataBytes = numSamples * 2;
        ByteBuffer buf = ByteBuffer.allocate(44 + dataBytes).order(ByteOrder.LITTLE_ENDIAN);
        buf.put((byte) 'R').put((byte) 'I').put((byte) 'F').put((byte) 'F');
        buf.putInt(36 + dataBytes);
        buf.put((byte) 'W').put((byte) 'A').put((byte) 'V').put((byte) 'E');
        buf.put((byte) 'f').put((byte) 'm').put((byte) 't').put((byte) ' ');
        buf.putInt(16);
        buf.putShort((short) 1);
        buf.putShort((short) 1);
        buf.putInt(sampleRate);
        buf.putInt(sampleRate * 2);
        buf.putShort((short) 2);
        buf.putShort((short) 16);
        buf.put((byte) 'd').put((byte) 'a').put((byte) 't').put((byte) 'a');
        buf.putInt(dataBytes);
        for (int i = 0; i < numSamples; i++) {
            float sample = Math.max(-1.0f, Math.min(1.0f, samples[i]));
            buf.putShort((short) (sample * 32767.0f));
        }
        return buf.array();
    }

    private static String extractQueryParam(String query, String key) {
        if (query == null || query.isEmpty()) return null;
        for (String pair : query.split("&")) {
            int index = pair.indexOf('=');
            String name = index >= 0 ? pair.substring(0, index) : pair;
            if (name.equals(key)) {
                try { return URLDecoder.decode(index >= 0 ? pair.substring(index + 1) : "", "UTF-8"); }
                catch (Exception e) { return null; }
            }
        }
        return null;
    }

    private static Request readRequest(InputStream input) throws IOException, HttpException {
        byte[] rl = readLine(input, MAX_REQUEST_LINE_BYTES);
        if (rl == null) return null;
        String[] parts = new String(rl, StandardCharsets.US_ASCII).split(" ");
        if (parts.length != 3 || !parts[2].startsWith("HTTP/1.")) {
            throw new HttpException(400, "Bad Request", "malformed request line");
        }
        final URI uri;
        try { uri = new URI(parts[1]); }
        catch (Exception e) { throw new HttpException(400, "Bad Request", "invalid target"); }

        Map<String, String> headers = new HashMap<String, String>();
        int headerBytes = 0;
        for (int count = 0; count < MAX_HEADER_COUNT; count++) {
            byte[] hl = readLine(input, MAX_HEADER_LINE_BYTES);
            if (hl == null) throw new HttpException(400, "Bad Request", "eof in headers");
            headerBytes += hl.length + 2;
            if (headerBytes > MAX_HEADER_BYTES) throw new HttpException(431, "Header Too Large", "headers too large");
            if (hl.length == 0) {
                byte[] body = readBody(input, headers, "POST".equals(parts[0]));
                return new Request(parts[0].toUpperCase(Locale.US), uri, headers, body);
            }
            String line = new String(hl, StandardCharsets.US_ASCII);
            int colon = line.indexOf(':');
            if (colon <= 0) throw new HttpException(400, "Bad Request", "bad header");
            headers.put(line.substring(0, colon).trim().toLowerCase(Locale.US), line.substring(colon + 1).trim());
        }
        throw new HttpException(431, "Header Too Large", "too many headers");
    }

    private static byte[] readBody(InputStream input, Map<String, String> headers, boolean isPost)
            throws IOException, HttpException {
        String lenVal = headers.get("content-length");
        if (!isPost) return new byte[0];
        if (lenVal == null) throw new HttpException(411, "Length Required", "missing content-length");
        int len;
        try {
            long parsed = Long.parseLong(lenVal.trim());
            if (parsed < 0 || parsed > MAX_BODY_BYTES) throw new HttpException(413, "Payload Too Large", "body too large");
            len = (int) parsed;
        } catch (NumberFormatException e) {
            throw new HttpException(400, "Bad Request", "invalid content-length");
        }
        byte[] body = new byte[len];
        int off = 0;
        while (off < len) {
            int n = input.read(body, off, len - off);
            if (n < 0) throw new HttpException(400, "Bad Request", "body truncated");
            off += n;
        }
        return body;
    }

    private static byte[] readLine(InputStream input, int maxBytes) throws IOException, HttpException {
        ByteArrayOutputStream line = new ByteArrayOutputStream();
        int value;
        while ((value = input.read()) != -1) {
            if (value == '\n') {
                byte[] res = line.toByteArray();
                if (res.length > 0 && res[res.length - 1] == '\r') {
                    byte[] trimmed = new byte[res.length - 1];
                    System.arraycopy(res, 0, trimmed, 0, trimmed.length);
                    return trimmed;
                }
                return res;
            }
            line.write(value);
            if (line.size() > maxBytes) throw new HttpException(431, "Header Too Large", "line too long");
        }
        if (line.size() == 0) return null;
        throw new HttpException(400, "Bad Request", "incomplete line");
    }

    private static String decodeUtf8(byte[] body) throws HttpException {
        try {
            CharBuffer chars = StandardCharsets.UTF_8.newDecoder()
                    .onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT)
                    .decode(ByteBuffer.wrap(body));
            return chars.toString();
        } catch (CharacterCodingException e) {
            throw new HttpException(400, "Bad Request", "invalid utf-8");
        }
    }

    private static boolean isLoopbackOrigin(String origin) {
        if (origin == null || origin.isEmpty()) return true;
        try {
            URI uri = new URI(origin);
            String host = uri.getHost();
            return "http".equalsIgnoreCase(uri.getScheme())
                    && ("127.0.0.1".equalsIgnoreCase(host) || "localhost".equalsIgnoreCase(host));
        } catch (Exception e) {
            return false;
        }
    }

    private static void sendText(Socket socket, int status, String reason, String body, String origin, String allow)
            throws IOException {
        sendBytes(socket, status, reason, "text/plain; charset=utf-8", body.getBytes(StandardCharsets.UTF_8), origin, allow);
    }

    private static void sendBytes(Socket socket, int status, String reason, String contentType, byte[] body, String origin, String allow)
            throws IOException {
        StringBuilder h = new StringBuilder(256);
        h.append("HTTP/1.1 ").append(status).append(' ').append(reason).append("\r\n");
        h.append("Content-Type: ").append(contentType).append("\r\n");
        h.append("Content-Length: ").append(body.length).append("\r\n");
        h.append("Cache-Control: no-store\r\nConnection: close\r\n");
        if (allow != null) h.append("Allow: ").append(allow).append("\r\n");
        if (origin != null && isLoopbackOrigin(origin)) {
            h.append("Access-Control-Allow-Origin: ").append(origin).append("\r\n");
            h.append("Vary: Origin\r\n");
            h.append("Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n");
            h.append("Access-Control-Allow-Headers: Content-Type\r\n");
        }
        h.append("\r\n");
        OutputStream out = socket.getOutputStream();
        out.write(h.toString().getBytes(StandardCharsets.US_ASCII));
        if (body.length > 0) out.write(body);
        out.flush();
    }
}
