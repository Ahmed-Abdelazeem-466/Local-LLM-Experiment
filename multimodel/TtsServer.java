package com.k2fsa.sherpa.onnx;

import java.io.*;
import java.net.*;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;

public class TtsServer {
    private static OfflineTts tts;

    private static byte[] encodeWav(float[] samples, int sampleRate) {
        int numSamples = samples.length;
        int dataBytes = numSamples * 2;
        ByteBuffer buf = ByteBuffer.allocate(44 + dataBytes).order(ByteOrder.LITTLE_ENDIAN);
        buf.put((byte)'R').put((byte)'I').put((byte)'F').put((byte)'F');
        buf.putInt(36 + dataBytes);
        buf.put((byte)'W').put((byte)'A').put((byte)'V').put((byte)'E');
        buf.put((byte)'f').put((byte)'m').put((byte)'t').put((byte)' ');
        buf.putInt(16);
        buf.putShort((short)1); // PCM
        buf.putShort((short)1); // Mono
        buf.putInt(sampleRate);
        buf.putInt(sampleRate * 2);
        buf.putShort((short)2);
        buf.putShort((short)16);
        buf.put((byte)'d').put((byte)'a').put((byte)'t').put((byte)'a');
        buf.putInt(dataBytes);
        for (int i = 0; i < numSamples; i++) {
            float s = samples[i];
            if (s > 1.0f) s = 1.0f;
            else if (s < -1.0f) s = -1.0f;
            buf.putShort((short)(s * 32767.0f));
        }
        return buf.array();
    }

    private static String extractQueryParam(String query, String key) {
        if (query == null) return "";
        for (String pair : query.split("&")) {
            int idx = pair.indexOf('=');
            if (idx > 0 && pair.substring(0, idx).equals(key)) {
                try {
                    return URLDecoder.decode(pair.substring(idx + 1), "UTF-8");
                } catch (Exception e) {
                    return "";
                }
            }
        }
        return "";
    }

    public static void main(String[] args) throws Exception {
        String base = "/data/local/tmp/v70ai/tts/piper";
        int port = 8082;
        if (args.length >= 1) base = args[0];
        if (args.length >= 2) port = Integer.parseInt(args[1]);

        System.out.println("Initializing Piper VITS Offline Neural TTS from " + base + "...");
        OfflineTtsVitsModelConfig vits = OfflineTtsVitsModelConfig.builder()
                .setModel(base + "/model.onnx")
                .setTokens(base + "/tokens.txt")
                .setLexicon(base + "/lexicon.txt")
                .setLengthScale(0.96f)
                .build();

        OfflineTtsModelConfig modelCfg = OfflineTtsModelConfig.builder()
                .setVits(vits)
                .setNumThreads(2)
                .setDebug(false)
                .setProvider("cpu")
                .build();

        OfflineTtsConfig cfg = OfflineTtsConfig.builder()
                .setModel(modelCfg)
                .setMaxNumSentences(2)
                .build();

        tts = new OfflineTts(cfg);
        // Warmup 1 word so ONNX buffers stay warm
        tts.generate("Ready.", 0, 1.0f);
        System.out.println("Piper Neural TTS listening on http://127.0.0.1:" + port);

        ServerSocket server = new ServerSocket(port, 32, InetAddress.getByName("127.0.0.1"));
        while (true) {
            final Socket sock = server.accept();
            try {
                handleClient(sock);
            } catch (Exception e) {
                e.printStackTrace();
            } finally {
                try { sock.close(); } catch (Exception ignored) {}
            }
        }
    }

    private static void handleClient(Socket sock) throws Exception {
        sock.setSoTimeout(15000);
        BufferedReader reader = new BufferedReader(new InputStreamReader(sock.getInputStream(), StandardCharsets.UTF_8));
        OutputStream out = sock.getOutputStream();

        String reqLine = reader.readLine();
        if (reqLine == null || reqLine.isEmpty()) return;

        // Drain headers
        String line;
        while ((line = reader.readLine()) != null && !line.isEmpty()) {}

        String[] parts = reqLine.split(" ");
        if (parts.length < 2) return;
        String method = parts[0];
        URI uri = new URI(parts[1]);
        String path = uri.getPath();

        if ("OPTIONS".equalsIgnoreCase(method)) {
            String hdr = "HTTP/1.1 204 No Content\r\n" +
                    "Access-Control-Allow-Origin: *\r\n" +
                    "Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n" +
                    "Access-Control-Allow-Headers: Content-Type\r\n" +
                    "Connection: close\r\n\r\n";
            out.write(hdr.getBytes(StandardCharsets.UTF_8));
            out.flush();
            return;
        }

        if ("/health".equals(path)) {
            byte[] body = "{\"status\":\"ok\",\"engine\":\"piper-vits\"}".getBytes(StandardCharsets.UTF_8);
            String hdr = "HTTP/1.1 200 OK\r\n" +
                    "Content-Type: application/json\r\n" +
                    "Access-Control-Allow-Origin: *\r\n" +
                    "Content-Length: " + body.length + "\r\n" +
                    "Connection: close\r\n\r\n";
            out.write(hdr.getBytes(StandardCharsets.UTF_8));
            out.write(body);
            out.flush();
            return;
        }

        if ("/tts".equals(path)) {
            String text = extractQueryParam(uri.getRawQuery(), "text").trim();
            if (text.isEmpty()) text = "Hello.";
            long t0 = System.currentTimeMillis();
            GeneratedAudio audio;
            synchronized (TtsServer.class) {
                audio = tts.generate(text, 0, 1.04f);
            }
            byte[] wav = encodeWav(audio.getSamples(), audio.getSampleRate());
            long dt = System.currentTimeMillis() - t0;
            System.out.println("Synthesized " + text.length() + " chars in " + dt + " ms (" + wav.length + " bytes)");

            String hdr = "HTTP/1.1 200 OK\r\n" +
                    "Content-Type: audio/wav\r\n" +
                    "Access-Control-Allow-Origin: *\r\n" +
                    "Content-Length: " + wav.length + "\r\n" +
                    "Connection: close\r\n\r\n";
            out.write(hdr.getBytes(StandardCharsets.UTF_8));
            out.write(wav);
            out.flush();
            return;
        }

        String notFound = "HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n";
        out.write(notFound.getBytes(StandardCharsets.UTF_8));
        out.flush();
    }
}
