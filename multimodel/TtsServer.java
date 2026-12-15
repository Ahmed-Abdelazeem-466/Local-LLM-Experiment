package com.k2fsa.sherpa.onnx;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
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
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Future;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadFactory;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

/**
 * Small loopback-only HTTP wrapper around sherpa-onnx Piper VITS.
 *
 * The server intentionally closes every connection after one bounded request.
 * POST /tts accepts a UTF-8 text/plain body; GET /tts?text=... is retained for
 * compatibility with the original local prototype.
 */
public class TtsServer {
    private static final int DEFAULT_PORT = 8082;
    private static final int DEFAULT_TTS_THREADS = 2;
    private static final int MAX_TTS_THREADS = 64;
    private static final int SOCKET_TIMEOUT_MS = 35000;
    private static final int MAX_REQUEST_LINE_BYTES = 2048;
    private static final int MAX_HEADER_LINE_BYTES = 2048;
    private static final int MAX_HEADER_BYTES = 8192;
    private static final int MAX_HEADER_COUNT = 64;
    private static final int MAX_BODY_BYTES = 2048;
    private static final int MAX_TEXT_CHARS = 2048;
    private static final int CONNECTION_THREADS = 8;
    private static final int CONNECTION_QUEUE_CAPACITY = 32;
    private static final int DEFAULT_SYNTHESIS_QUEUE_CAPACITY = 2;
    private static final int MOCK_SAMPLE_RATE = 16000;

    private static OfflineTts tts;
    private static String piperDir = "/data/local/tmp/v70ai/tts/piper";
    private static String kokoroDir = "/data/local/tmp/v70ai/tts/kokoro";
    private static int configuredThreads = DEFAULT_TTS_THREADS;
    private static volatile String activeEngine = "piper-vits";
    private static Set<String> activeVocab = new HashSet<String>();
    private static boolean mockMode;
    private static long mockDelayMs;
    private static int synthQueueCapacity = DEFAULT_SYNTHESIS_QUEUE_CAPACITY;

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
            Thread thread = new Thread(runnable, "tts-server-" + (++nextId));
            thread.setDaemon(true);
            return thread;
        }
    };

    private static byte[] encodeWav(float[] samples, int sampleRate) {
        if (samples == null || sampleRate <= 0 || samples.length > (Integer.MAX_VALUE - 44) / 2) {
            throw new IllegalArgumentException("audio output is too large or has an invalid sample rate");
        }
        int numSamples = samples.length;
        int dataBytes = numSamples * 2;
        ByteBuffer buf = ByteBuffer.allocate(44 + dataBytes).order(ByteOrder.LITTLE_ENDIAN);
        buf.put((byte) 'R').put((byte) 'I').put((byte) 'F').put((byte) 'F');
        buf.putInt(36 + dataBytes);
        buf.put((byte) 'W').put((byte) 'A').put((byte) 'V').put((byte) 'E');
        buf.put((byte) 'f').put((byte) 'm').put((byte) 't').put((byte) ' ');
        buf.putInt(16);
        buf.putShort((short) 1); // PCM
        buf.putShort((short) 1); // Mono
        buf.putInt(sampleRate);
        buf.putInt(sampleRate * 2);
        buf.putShort((short) 2);
        buf.putShort((short) 16);
        buf.put((byte) 'd').put((byte) 'a').put((byte) 't').put((byte) 'a');
        buf.putInt(dataBytes);
        for (int i = 0; i < numSamples; i++) {
            float sample = samples[i];
            if (sample > 1.0f) {
                sample = 1.0f;
            } else if (sample < -1.0f) {
                sample = -1.0f;
            }
            buf.putShort((short) (sample * 32767.0f));
        }
        return buf.array();
    }

    private static String extractQueryParam(String query, String key) {
        if (query == null || query.isEmpty()) {
            return null;
        }
        for (String pair : query.split("&")) {
            int index = pair.indexOf('=');
            String name = index >= 0 ? pair.substring(0, index) : pair;
            if (name.equals(key)) {
                try {
                    return URLDecoder.decode(index >= 0 ? pair.substring(index + 1) : "", "UTF-8");
                } catch (Exception exception) {
                    return null;
                }
            }
        }
        return null;
    }

    private static int readTtsThreads() {
        String value = System.getenv("TTS_THREADS");
        if (value == null || value.trim().isEmpty()) {
            return DEFAULT_TTS_THREADS;
        }
        try {
            int parsed = Integer.parseInt(value.trim());
            if (parsed >= 1 && parsed <= MAX_TTS_THREADS) {
                return parsed;
            }
        } catch (NumberFormatException ignored) {
            // Fall through to the safe default.
        }
        System.err.println("Ignoring invalid TTS_THREADS; using " + DEFAULT_TTS_THREADS + ".");
        return DEFAULT_TTS_THREADS;
    }

    private static void parseArguments(String[] args) {
        String base = "/data/local/tmp/v70ai/tts/piper";
        int port = DEFAULT_PORT;
        int positional = 0;
        for (int i = 0; i < args.length; i++) {
            String argument = args[i];
            if ("--mock".equals(argument)) {
                mockMode = true;
            } else if (argument.startsWith("--mock-delay-ms=")) {
                mockDelayMs = parseNonNegativeLong(argument.substring("--mock-delay-ms=".length()), "mock delay");
            } else if ("--mock-delay-ms".equals(argument) && i + 1 < args.length) {
                mockDelayMs = parseNonNegativeLong(args[++i], "mock delay");
            } else if (argument.startsWith("--synth-queue=")) {
                synthQueueCapacity = parsePositiveInt(argument.substring("--synth-queue=".length()), "synthesis queue");
            } else if ("--synth-queue".equals(argument) && i + 1 < args.length) {
                synthQueueCapacity = parsePositiveInt(args[++i], "synthesis queue");
            } else if (argument.startsWith("--")) {
                throw new IllegalArgumentException("Unknown option: " + argument);
            } else if (positional++ == 0) {
                base = argument;
            } else if (positional == 2) {
                port = Integer.parseInt(argument);
            } else {
                throw new IllegalArgumentException("Unexpected argument: " + argument);
            }
        }
        if (port < 1 || port > 65535) {
            throw new IllegalArgumentException("port must be between 1 and 65535");
        }
        start(base, port, readTtsThreads());
    }

    private static int parsePositiveInt(String value, String label) {
        try {
            int parsed = Integer.parseInt(value);
            if (parsed > 0 && parsed <= 64) {
                return parsed;
            }
        } catch (NumberFormatException ignored) {
            // Use one consistent error below.
        }
        throw new IllegalArgumentException(label + " must be an integer from 1 to 64");
    }

    private static long parseNonNegativeLong(String value, String label) {
        try {
            long parsed = Long.parseLong(value);
            if (parsed >= 0 && parsed <= 300000) {
                return parsed;
            }
        } catch (NumberFormatException ignored) {
            // Use one consistent error below.
        }
        throw new IllegalArgumentException(label + " must be between 0 and 300000 ms");
    }

    private static Set<String> loadLexiconVocab(String lexPath) {
        Set<String> set = new HashSet<String>(320000);
        try (BufferedReader br = new BufferedReader(
                new InputStreamReader(new FileInputStream(lexPath), StandardCharsets.UTF_8), 65536)) {
            String line;
            while ((line = br.readLine()) != null) {
                if (line.isEmpty() || line.charAt(0) == '#') continue;
                int sp = line.indexOf(' ');
                if (sp > 0) {
                    set.add(line.substring(0, sp).toLowerCase(Locale.US));
                }
            }
        } catch (IOException ignored) {
            // If unreadable, resolver falls back to passing text directly.
        }
        return set;
    }

    private static String resolveWord(String raw, Set<String> vocab) {
        if (raw == null || raw.isEmpty()) return "";
        String low = raw.toLowerCase(Locale.US);
        if (vocab.isEmpty() || vocab.contains(low)) return raw;
        // 1. CamelCase split (e.g. DevFest -> Dev Fest)
        String camel = raw.replaceAll("([a-z])([A-Z])", "$1 $2");
        if (!camel.equals(raw)) {
            StringBuilder sb = new StringBuilder();
            for (String part : camel.split("\\s+")) {
                if (sb.length() > 0) sb.append(' ');
                sb.append(resolveWord(part, vocab));
            }
            return sb.toString();
        }
        // 2. Short uppercase acronym -> spell letters (e.g. UFS -> U F S)
        if (raw.length() <= 4 && raw.equals(raw.toUpperCase(Locale.US)) && raw.matches("[A-Z]+")) {
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < raw.length(); i++) {
                if (i > 0) sb.append(' ');
                sb.append(raw.charAt(i));
            }
            return sb.toString();
        }
        // 3. Common prefixes / suffixes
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
        // 4. Greedy known-subword syllable decomposition for proper names / loanwords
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
        // Normalize curly apostrophes and strip outer single quotes around words ('DevFest / 2026' / 'I'm)
        String s = input.replace('\u2019', '\'').replace('\u2018', '\'')
                .replace('\u201C', '"').replace('\u201D', '"');
        s = s.replaceAll("(^|[^A-Za-z])'+", "$1").replaceAll("'+([^A-Za-z]|$)", "$1");
        if (vocab == null || vocab.isEmpty()) return s;
        StringBuilder out = new StringBuilder(s.length() + 16);
        int i = 0, n = s.length();
        while (i < n) {
            char ch = s.charAt(i);
            if (Character.isLetter(ch)) {
                int start = i;
                i++;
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

    private static OfflineTts createPiperEngine(String dir, int threads) {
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

    private static OfflineTts createKokoroEngine(String kDir, String pDir, int threads, boolean british) {
        java.io.File modelFile = new java.io.File(kDir, "model.onnx");
        if (!modelFile.isFile()) {
            throw new IllegalStateException("Kokoro FP32 voice is not installed at " + modelFile.getPath());
        }
        String preferred = british ? "lexicon-gb-en.txt" : "lexicon-us-en.txt";
        String lex;
        if (new java.io.File(kDir, preferred).isFile()) {
            lex = kDir + "/" + preferred;
        } else if (new java.io.File(kDir, "lexicon-us-en.txt").isFile()) {
            lex = kDir + "/lexicon-us-en.txt";
        } else {
            lex = pDir + "/lexicon.txt";
        }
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

    private static void start(String base, int port, int ttsThreads) {
        piperDir = base;
        java.io.File parent = new java.io.File(base).getParentFile();
        kokoroDir = (parent != null) ? new java.io.File(parent, "kokoro").getPath() : (base + "/../kokoro");
        configuredThreads = ttsThreads;
        System.out.println("Initializing " + (mockMode ? "mock " : "Piper VITS ") + "TTS...");
        if (!mockMode) {
            tts = createPiperEngine(piperDir, configuredThreads);
            activeEngine = "piper-vits";
            // Warmup one word so ONNX buffers stay warm.
            tts.generate("Ready.", 0, 1.0f);
        }

        ThreadPoolExecutor connectionExecutor = new ThreadPoolExecutor(
                CONNECTION_THREADS,
                CONNECTION_THREADS,
                0L,
                TimeUnit.MILLISECONDS,
                new ArrayBlockingQueue<Runnable>(CONNECTION_QUEUE_CAPACITY),
                NAMED_THREADS,
                new ThreadPoolExecutor.AbortPolicy());
        ThreadPoolExecutor synthesisExecutor = new ThreadPoolExecutor(
                1,
                1,
                0L,
                TimeUnit.MILLISECONDS,
                new ArrayBlockingQueue<Runnable>(synthQueueCapacity),
                NAMED_THREADS,
                new ThreadPoolExecutor.AbortPolicy());

        try (ServerSocket server = new ServerSocket(port, CONNECTION_QUEUE_CAPACITY, InetAddress.getByName("127.0.0.1"))) {
            System.out.println("TTS server ready on http://127.0.0.1:" + port
                    + " (mock=" + mockMode + ", ttsThreads=" + ttsThreads
                    + ", synthQueue=" + synthQueueCapacity + ")");
            System.out.flush();
            while (true) {
                final Socket socket = server.accept();
                try {
                    connectionExecutor.execute(new Runnable() {
                        @Override
                        public void run() {
                            try {
                                handleClient(socket, synthesisExecutor);
                            } catch (Exception exception) {
                                System.err.println("Request handling failed: " + exception.getMessage());
                            } finally {
                                try {
                                    socket.close();
                                } catch (IOException ignored) {
                                    // Connection is already closed or unusable.
                                }
                            }
                        }
                    });
                } catch (RejectedExecutionException rejected) {
                    sendText(socket, 503, "Service Unavailable", "connection limit reached", null, null);
                    try {
                        socket.close();
                    } catch (IOException ignored) {
                        // Ignore close failure on an overloaded connection.
                    }
                }
            }
        } catch (IOException exception) {
            connectionExecutor.shutdownNow();
            synthesisExecutor.shutdownNow();
            throw new RuntimeException("Could not start TTS server", exception);
        }
    }

    private static void handleClient(Socket socket, ThreadPoolExecutor synthesisExecutor) throws Exception {
        socket.setSoTimeout(SOCKET_TIMEOUT_MS);
        Request request;
        try {
            request = readRequest(socket.getInputStream());
        } catch (HttpException exception) {
            sendText(socket, exception.status, exception.reason, exception.getMessage(), null, null);
            return;
        }
        if (request == null) {
            return;
        }

        String origin = request.headers.get("origin");
        if ("OPTIONS".equals(request.method)) {
            if (!isLoopbackOrigin(origin)) {
                sendText(socket, 403, "Forbidden", "origin is not allowed", origin, null);
                return;
            }
            sendText(socket, 204, "No Content", "", origin, null);
            return;
        }
        if (!"GET".equals(request.method) && !"POST".equals(request.method)) {
            sendText(socket, 405, "Method Not Allowed", "method is not allowed", origin, "GET, POST, OPTIONS");
            return;
        }

        String path = request.uri.getPath();
        if (path == null || path.isEmpty()) {
            path = "/";
        }
        if ("/health".equals(path)) {
            if (!"GET".equals(request.method)) {
                sendText(socket, 405, "Method Not Allowed", "method is not allowed", origin, "GET, POST, OPTIONS");
                return;
            }
            boolean kokoroReady = new java.io.File(kokoroDir, "model.onnx").isFile();
            String json = "{\"status\":\"ok\",\"engine\":\"" + activeEngine + "\",\"kokoroAvailable\":" + kokoroReady + "}";
            byte[] body = json.getBytes(StandardCharsets.UTF_8);
            sendBytes(socket, 200, "OK", "application/json", body, origin, null);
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
                sendText(socket, 400, "Bad Request", "text body must not be empty", origin, null);
                return;
            }
        } else {
            text = extractQueryParam(request.uri.getRawQuery(), "text");
            if (text == null || text.trim().isEmpty()) {
                text = "Hello.";
            }
        }
        if (text.length() > MAX_TEXT_CHARS) {
            sendText(socket, 413, "Payload Too Large", "text is limited to " + MAX_TEXT_CHARS + " characters", origin, null);
            return;
        }

        final String requestText = text;
        final String voiceParam = extractQueryParam(request.uri.getRawQuery(), "voice");
        Future<AudioData> future;
        try {
            future = synthesisExecutor.submit(new java.util.concurrent.Callable<AudioData>() {
                @Override
                public AudioData call() throws Exception {
                    return synthesize(requestText, voiceParam);
                }
            });
        } catch (RejectedExecutionException rejected) {
            sendText(socket, 429, "Too Many Requests", "synthesis queue is full", origin, null);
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
            sendText(socket, 503, "Service Unavailable", "synthesis interrupted", origin, null);
            return;
        } catch (ExecutionException execution) {
            Throwable cause = execution.getCause();
            System.err.println("Synthesis failed: " + (cause == null ? execution : cause));
            sendText(socket, 500, "Internal Server Error", "synthesis failed", origin, null);
            return;
        }

        byte[] wav;
        try {
            wav = encodeWav(audio.samples, audio.sampleRate);
        } catch (RuntimeException exception) {
            sendText(socket, 500, "Internal Server Error", "invalid audio output", origin, null);
            return;
        }
        sendBytes(socket, 200, "OK", "audio/wav", wav, origin, null);
        System.out.println("Synthesized " + text.length() + " chars (" + wav.length + " bytes)");
    }

    private static AudioData synthesize(String text, String voiceParam) throws InterruptedException {
        if (mockMode) {
            if (mockDelayMs > 0) {
                Thread.sleep(mockDelayMs);
            }
            int sampleCount = Math.max(800, Math.min(MOCK_SAMPLE_RATE * 2, 800 + text.length() * 80));
            float[] samples = new float[sampleCount];
            int hash = text.hashCode();
            double frequency = 220.0 + (Math.abs(hash % 400));
            for (int i = 0; i < samples.length; i++) {
                samples[i] = (float) (0.15 * Math.sin(2.0 * Math.PI * frequency * i / MOCK_SAMPLE_RATE));
            }
            return new AudioData(samples, MOCK_SAMPLE_RATE);
        }
        String spec = (voiceParam == null || voiceParam.trim().isEmpty()) ? "piper:0" : voiceParam.trim().toLowerCase(Locale.US);
        boolean wantKokoro = spec.startsWith("kokoro");
        int sid = 0;
        int colon = spec.indexOf(':');
        if (colon > 0 && colon + 1 < spec.length()) {
            try {
                sid = Math.max(0, Math.min(60, Integer.parseInt(spec.substring(colon + 1))));
            } catch (NumberFormatException ignored) {
                sid = 0;
            }
        }
        synchronized (TtsServer.class) {
            if (wantKokoro) {
                boolean british = sid >= 7;
                String targetEngine = british ? "kokoro-fp32-gb" : "kokoro-fp32";
                if (!targetEngine.equals(activeEngine) || tts == null) {
                    if (tts != null) {
                        tts.release();
                        tts = null;
                    }
                    System.out.println("Switching TTS engine to " + targetEngine + "...");
                    tts = createKokoroEngine(kokoroDir, piperDir, configuredThreads, british);
                    activeEngine = targetEngine;
                }
                String clean = prepareTextForLexicon(text, activeVocab);
                GeneratedAudio audio = tts.generate(clean, sid, 1.0f);
                return new AudioData(audio.getSamples(), audio.getSampleRate());
            } else {
                if (!"piper-vits".equals(activeEngine) || tts == null) {
                    if (tts != null) {
                        tts.release();
                        tts = null;
                    }
                    System.out.println("Switching TTS engine to Piper VITS...");
                    tts = createPiperEngine(piperDir, configuredThreads);
                    activeEngine = "piper-vits";
                }
                String clean = prepareTextForLexicon(text, activeVocab);
                GeneratedAudio audio = tts.generate(clean, 0, 1.04f);
                return new AudioData(audio.getSamples(), audio.getSampleRate());
            }
        }
    }

    private static Request readRequest(InputStream input) throws IOException, HttpException {
        byte[] requestLineBytes = readLine(input, MAX_REQUEST_LINE_BYTES);
        if (requestLineBytes == null) {
            return null;
        }
        String requestLine = new String(requestLineBytes, StandardCharsets.US_ASCII);
        String[] parts = requestLine.split(" ");
        if (parts.length != 3 || parts[0].isEmpty() || parts[1].isEmpty() || !parts[2].startsWith("HTTP/1.")) {
            throw new HttpException(400, "Bad Request", "malformed request line");
        }
        if (!parts[0].matches("[A-Za-z]+")) {
            throw new HttpException(400, "Bad Request", "invalid method token");
        }
        final URI uri;
        try {
            uri = new URI(parts[1]);
        } catch (Exception exception) {
            throw new HttpException(400, "Bad Request", "invalid request target");
        }

        Map<String, String> headers = new HashMap<String, String>();
        int headerBytes = 0;
        for (int count = 0; count < MAX_HEADER_COUNT; count++) {
            byte[] headerLineBytes = readLine(input, MAX_HEADER_LINE_BYTES);
            if (headerLineBytes == null) {
                throw new HttpException(400, "Bad Request", "unexpected end of headers");
            }
            headerBytes += headerLineBytes.length + 2;
            if (headerBytes > MAX_HEADER_BYTES) {
                throw new HttpException(431, "Request Header Fields Too Large", "headers are too large");
            }
            if (headerLineBytes.length == 0) {
                byte[] body = readBody(input, headers, "POST".equals(parts[0]));
                return new Request(parts[0].toUpperCase(Locale.US), uri, headers, body);
            }
            String headerLine = new String(headerLineBytes, StandardCharsets.US_ASCII);
            int colon = headerLine.indexOf(':');
            if (colon <= 0) {
                throw new HttpException(400, "Bad Request", "malformed header");
            }
            String name = headerLine.substring(0, colon).trim().toLowerCase(Locale.US);
            String value = headerLine.substring(colon + 1).trim();
            if (name.isEmpty() || headers.containsKey(name)) {
                throw new HttpException(400, "Bad Request", "duplicate or invalid header");
            }
            headers.put(name, value);
        }
        throw new HttpException(431, "Request Header Fields Too Large", "too many headers");
    }

    private static byte[] readBody(InputStream input, Map<String, String> headers, boolean isPost)
            throws IOException, HttpException {
        String transferEncoding = headers.get("transfer-encoding");
        if (transferEncoding != null && !transferEncoding.isEmpty()) {
            throw new HttpException(501, "Not Implemented", "chunked transfer encoding is not supported");
        }
        String lengthValue = headers.get("content-length");
        if (!isPost) {
            if (lengthValue != null && !"0".equals(lengthValue.trim())) {
                throw new HttpException(400, "Bad Request", "GET must not include a request body");
            }
            return new byte[0];
        }
        if (lengthValue == null) {
            throw new HttpException(411, "Length Required", "POST requires Content-Length");
        }
        final int length;
        try {
            long parsed = Long.parseLong(lengthValue.trim());
            if (parsed < 0 || parsed > MAX_BODY_BYTES) {
                throw new HttpException(413, "Payload Too Large", "request body is limited to " + MAX_BODY_BYTES + " bytes");
            }
            length = (int) parsed;
        } catch (NumberFormatException exception) {
            throw new HttpException(400, "Bad Request", "invalid Content-Length");
        }
        String contentType = headers.get("content-type");
        if (contentType == null || !isUtf8TextPlain(contentType)) {
            throw new HttpException(415, "Unsupported Media Type", "Content-Type must be text/plain; charset=utf-8");
        }
        byte[] body = new byte[length];
        int offset = 0;
        while (offset < body.length) {
            int read = input.read(body, offset, body.length - offset);
            if (read < 0) {
                throw new HttpException(400, "Bad Request", "request body ended early");
            }
            offset += read;
        }
        return body;
    }

    private static byte[] readLine(InputStream input, int maxBytes) throws IOException, HttpException {
        ByteArrayOutputStream line = new ByteArrayOutputStream();
        int value;
        while ((value = input.read()) != -1) {
            if (value == '\n') {
                byte[] result = line.toByteArray();
                if (result.length > 0 && result[result.length - 1] == '\r') {
                    byte[] withoutCr = new byte[result.length - 1];
                    System.arraycopy(result, 0, withoutCr, 0, withoutCr.length);
                    return withoutCr;
                }
                return result;
            }
            line.write(value);
            if (line.size() > maxBytes) {
                throw new HttpException(431, "Request Header Fields Too Large", "request line or header is too large");
            }
        }
        if (line.size() == 0) {
            return null;
        }
        throw new HttpException(400, "Bad Request", "request ended before a complete line");
    }

    private static String decodeUtf8(byte[] body) throws HttpException {
        try {
            CharBuffer chars = StandardCharsets.UTF_8.newDecoder()
                    .onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT)
                    .decode(ByteBuffer.wrap(body));
            return chars.toString();
        } catch (CharacterCodingException exception) {
            throw new HttpException(400, "Bad Request", "request body is not valid UTF-8");
        }
    }

    private static boolean isUtf8TextPlain(String value) {
        String[] parts = value.split(";");
        if (!"text/plain".equalsIgnoreCase(parts[0].trim())) {
            return false;
        }
        for (int i = 1; i < parts.length; i++) {
            String parameter = parts[i].trim();
            int equals = parameter.indexOf('=');
            if (equals > 0 && "charset".equalsIgnoreCase(parameter.substring(0, equals).trim())) {
                String charset = parameter.substring(equals + 1).trim();
                if (charset.startsWith("\"") && charset.endsWith("\"") && charset.length() >= 2) {
                    charset = charset.substring(1, charset.length() - 1);
                }
                return "utf-8".equalsIgnoreCase(charset);
            }
        }
        return true; // This endpoint decodes unlabelled text/plain as strict UTF-8.
    }

    private static boolean isLoopbackOrigin(String origin) {
        if (origin == null || origin.isEmpty()) {
            return true;
        }
        try {
            URI uri = new URI(origin);
            String host = uri.getHost();
            return "http".equalsIgnoreCase(uri.getScheme())
                    && ("127.0.0.1".equalsIgnoreCase(host)
                        || "localhost".equalsIgnoreCase(host)
                        || "[::1]".equalsIgnoreCase(host)
                        || "::1".equalsIgnoreCase(host))
                    && uri.getUserInfo() == null && uri.getRawQuery() == null
                    && uri.getRawFragment() == null && "".equals(uri.getRawPath())
                    && uri.getPort() >= -1 && uri.getPort() <= 65535;
        } catch (Exception exception) {
            return false;
        }
    }

    private static String corsHeader(String origin) {
        if (isLoopbackOrigin(origin) && origin != null && !origin.isEmpty()) {
            return "Access-Control-Allow-Origin: " + origin + "\r\n";
        }
        return "";
    }

    private static void sendText(Socket socket, int status, String reason, String text,
                                 String origin, String allow) {
        try {
            byte[] body = text == null ? new byte[0] : text.getBytes(StandardCharsets.UTF_8);
            sendBytes(socket, status, reason, "text/plain; charset=utf-8", body, origin, allow);
        } catch (IOException ignored) {
            // The peer may have closed the connection after a malformed request.
        }
    }

    private static void sendBytes(Socket socket, int status, String reason, String contentType,
                                  byte[] body, String origin, String allow) throws IOException {
        OutputStream output = socket.getOutputStream();
        StringBuilder header = new StringBuilder();
        header.append("HTTP/1.1 ").append(status).append(' ').append(reason).append("\r\n");
        header.append("Content-Type: ").append(contentType).append("\r\n");
        header.append("Content-Length: ").append(body.length).append("\r\n");
        header.append("Connection: close\r\n");
        header.append(corsHeader(origin));
        if (status == 204) {
            header.append("Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n");
            header.append("Access-Control-Allow-Headers: Content-Type\r\n");
        }
        if (allow != null) {
            header.append("Allow: ").append(allow).append("\r\n");
        }
        if (status == 429) {
            header.append("Retry-After: 1\r\n");
        }
        header.append("\r\n");
        output.write(header.toString().getBytes(StandardCharsets.US_ASCII));
        output.write(body);
        output.flush();
    }

    public static void main(String[] args) {
        try {
            parseArguments(args);
        } catch (Exception exception) {
            System.err.println("TtsServer: " + exception.getMessage());
            System.exit(2);
        }
    }
}
