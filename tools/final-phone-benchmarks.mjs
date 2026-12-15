import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {setTimeout as sleep} from 'node:timers/promises';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);
const C = createRequire(import.meta.url)('../webui/core.js');
const adbPath = process.env.ADB_PATH || 'C:\\Users\\HP\\platform-tools\\adb.exe';
const serial = '10JG3Q00CL00069';
const base = '/data/local/tmp/v70ai';
const adb = (...a) => execFileSync(adbPath, ['-P', '5038', '-s', serial, ...a], {encoding: 'utf8', timeout: 60000, windowsHide: true}).trim();
const sh = s => adb('shell', s);

const getNetwork = () => ({
  wifi: sh('settings get global wifi_on'),
  mobileData: sh('settings get global mobile_data'),
  airplane: sh('settings get global airplane_mode_on')
});

const getMemAvailableKiB = () => {
  const m = sh('grep MemAvailable /proc/meminfo');
  return Number(m.match(/(\d+)/)?.[1] || 0);
};

function parseWavInfo(buf) {
  const riff = buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WAVE';
  if (!riff || buf.length < 44) return {valid: false, bytes: buf.length};
  const channels = buf.readUInt16LE(22);
  const sampleRate = buf.readUInt32LE(24);
  const bitsPerSample = buf.readUInt16LE(34);
  // Find 'data' chunk accurately
  let offset = 12, dataBytes = buf.length - 44;
  while (offset + 8 <= buf.length) {
    const id = buf.toString('ascii', offset, offset + 4);
    const sz = buf.readUInt32LE(offset + 4);
    if (id === 'data') { dataBytes = sz; break; }
    offset += 8 + sz + (sz % 2);
  }
  const bytesPerSample = (bitsPerSample / 8) * channels;
  const durationSec = bytesPerSample > 0 && sampleRate > 0 ? +(dataBytes / (sampleRate * bytesPerSample)).toFixed(3) : 0;
  return {valid: true, bytes: buf.length, channels, sampleRate, bitsPerSample, dataBytes, durationSec};
}

function wavTo16kMonoBuffer(buf) {
  let offset = 12, sampleRate = buf.readUInt32LE(24), channels = buf.readUInt16LE(22), dataOffset = 44, dataBytes = buf.length - 44;
  while (offset + 8 <= buf.length) {
    const id = buf.toString('ascii', offset, offset + 4);
    const sz = buf.readUInt32LE(offset + 4);
    if (id === 'data') { dataOffset = offset + 8; dataBytes = Math.min(sz, buf.length - dataOffset); break; }
    offset += 8 + sz + (sz % 2);
  }
  const frames = Math.floor(dataBytes / (2 * channels));
  const floats = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    floats[i] = buf.readInt16LE(dataOffset + i * 2 * channels) / 32768;
  }
  const resampled = C.downsample(floats, sampleRate);
  return Buffer.from(C.wav(resampled));
}

const ports = {};
const initialNetwork = getNetwork();
const report = {
  at: new Date().toISOString(),
  build: sh(`cat ${base}/build-id.txt`),
  initialNetwork,
  companionApk: {},
  ttsBenchmark: [],
  textRouterSwitching: [],
  visionRouterCheck: {},
  offlineVoiceLoop: {testNetwork: null, turns: []},
  restoredNetwork: null,
  ok: false
};

const req = (p, route, opt = {}) => fetch(`http://127.0.0.1:${ports[p]}${route}`, {...opt, signal: AbortSignal.timeout(120000)});

async function streamChat(port, body) {
  const start = performance.now();
  const res = await req(port, '/v1/chat/completions', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({...body, stream: true})
  });
  if (!res.ok) throw Error(`HTTP ${res.status} on :${port}: ${await res.text()}`);
  const parser = new C.SSEParser();
  const chunker = new C.SentenceChunker();
  let reply = '', firstTextMs = null, firstSentence = null, firstSentenceMs = null;
  const take = e => {
    if (e === '[DONE]') return;
    const j = JSON.parse(e);
    if (j.error) throw Error(JSON.stringify(j.error));
    const delta = j.choices?.[0]?.delta?.content;
    if (delta) {
      const now = performance.now() - start;
      if (firstTextMs === null) firstTextMs = +now.toFixed(1);
      reply += delta;
      if (!firstSentence) {
        const ready = chunker.push(delta, now, false);
        if (ready.length) {
          firstSentence = ready[0];
          firstSentenceMs = +now.toFixed(1);
        }
      }
    }
  };
  for await (const chunk of res.body) parser.push(chunk).forEach(take);
  parser.push(undefined, true).forEach(take);
  const totalMs = +(performance.now() - start).toFixed(1);
  if (!firstSentence) {
    const tail = chunker.push('', totalMs, true);
    firstSentence = tail[0] || reply.trim();
    firstSentenceMs = totalMs;
  }
  return {reply: reply.trim(), firstTextMs, firstSentence, firstSentenceMs, totalMs};
}

async function synthTts(text, voice) {
  const normalized = C.normalizeSpeechText(text);
  const q = voice && voice !== 'piper:0' ? `?voice=${encodeURIComponent(voice)}` : '';
  const start = performance.now();
  const res = await req(8082, `/tts${q}`, {
    method: 'POST',
    headers: {'Content-Type': 'text/plain; charset=utf-8'},
    body: normalized
  });
  const latencyMs = +(performance.now() - start).toFixed(1);
  if (!res.ok) throw Error(`TTS ${voice} failed (${res.status}): ${await res.text()}`);
  const buf = Buffer.from(await res.arrayBuffer());
  return {latencyMs, normalized, wav: parseWavInfo(buf), buf};
}

try {
  for (const p of [8080, 8081, 8082, 8083, 8086]) {
    ports[p] = Number(adb('forward', 'tcp:0', `tcp:${p}`));
  }

  // 1. Companion APK check
  const pkgPath = sh('pm path local.ahmed.screen || true');
  const pkgPerms = sh('dumpsys package local.ahmed.screen | grep MEDIA_PROJECTION || true');
  report.companionApk = {
    installed: pkgPath.includes('package:'),
    apkPathOnDevice: pkgPath,
    mediaProjectionDeclared: pkgPerms.includes('FOREGROUND_SERVICE_MEDIA_PROJECTION')
  };
  if (!report.companionApk.installed || !report.companionApk.mediaProjectionDeclared) {
    throw Error('Companion APK installation/permission verification failed');
  }

  // 2. TTS Benchmark: Piper vs Full Unquantized FP32 Kokoro-82M (330 MB)
  const ttsSentence = '1st test: Qwen 2B and 4B run 100 percent offline on 4 big CPU cores.';
  const ttsHealthBefore = await (await req(8082, '/health')).json();
  if (!ttsHealthBefore.kokoroAvailable) throw Error('Kokoro FP32 not detected on :8082');

  for (const step of [
    {label: 'Piper Lessac (warm)', voice: 'piper:0'},
    {label: 'Kokoro-82M FP32 Bella US-F (cold model swap + synth)', voice: 'kokoro:1'},
    {label: 'Kokoro-82M FP32 Bella US-F (warm synth)', voice: 'kokoro:1'},
    {label: 'Kokoro-82M FP32 Michael US-M (warm speaker switch)', voice: 'kokoro:6'},
    {label: 'Piper Lessac (swap back & free Kokoro RAM)', voice: 'piper:0'}
  ]) {
    const out = await synthTts(ttsSentence, step.voice);
    const health = await (await req(8082, '/health')).json();
    const rtf = out.wav.durationSec > 0 ? +(out.latencyMs / 1000 / out.wav.durationSec).toFixed(3) : null;
    report.ttsBenchmark.push({
      label: step.label,
      voice: step.voice,
      activeEngine: health.engine,
      latencyMs: out.latencyMs,
      audioDurationSec: out.wav.durationSec,
      rtf,
      fasterThanRealtimeX: rtf ? +(1 / rtf).toFixed(2) : null,
      sampleRate: out.wav.sampleRate,
      wavBytes: out.wav.bytes,
      normalizedText: out.normalized,
      memAvailableKiB: getMemAvailableKiB()
    });
  }

  // 3. Text Router 3-Way Live Switching (:8080: qwen35 -> granite -> qwen4 -> qwen35)
  for (const model of ['qwen35', 'granite', 'qwen4', 'qwen35']) {
    const out = await streamChat(8080, {
      model,
      messages: [{role: 'user', content: 'Name the three primary colors of light in one short sentence.'}],
      max_tokens: 40,
      temperature: 0,
      chat_template_kwargs: {enable_thinking: false}
    });
    const modelsJson = await (await req(8080, '/models')).json();
    const states = (modelsJson.data || []).map(m => ({id: m.id, status: m.status?.value || m.status}));
    const loaded = states.filter(m => m.status === 'loaded').map(m => m.id);
    if (loaded.length !== 1 || loaded[0] !== model) {
      throw Error(`Text router expected only ${model} loaded, got ${JSON.stringify(states)}`);
    }
    report.textRouterSwitching.push({
      model,
      loaded,
      reply: out.reply,
      firstTextMs: out.firstTextMs,
      totalMs: out.totalMs,
      memAvailableKiB: getMemAvailableKiB()
    });
  }

  // 4. Vision Router Check (:8081: smolvlm2 loaded, qwen3vl4b registered & lazy-ready)
  const visModelsJson = await (await req(8081, '/models')).json();
  const visStates = (visModelsJson.data || []).map(m => ({id: m.id, status: m.status?.value || m.status}));
  report.visionRouterCheck = {
    models: visStates,
    onlyQwen3vl4b: visStates.length === 1 && visStates[0].id === 'qwen3vl4b'
  };
  if (!report.visionRouterCheck.onlyQwen3vl4b) {
    throw Error(`Vision router preset unexpected: ${JSON.stringify(visStates)}`);
  }

  // 5. Prepare spoken WAV fixture for 100% Offline E2E Voice Loop (Whisper :8083 -> Qwen3.5-2B :8080 -> Piper & Kokoro :8082)
  const fixtureSpeech = await synthTts('What is the capital of France? Answer in one short sentence.', 'kokoro:1');
  const pcm16kWav = wavTo16kMonoBuffer(fixtureSpeech.buf);
  // Swap back to Piper before starting Turn 1
  await synthTts('Ready.', 'piper:0');

  // Turn radios OFF for verified 100% offline test
  sh('svc wifi disable; svc data disable');
  for (let i = 0; i < 15; i++) {
    const n = getNetwork();
    if (n.wifi === '0' && n.mobileData === '0') break;
    await sleep(400);
  }
  report.offlineVoiceLoop.testNetwork = getNetwork();
  if (report.offlineVoiceLoop.testNetwork.wifi !== '0' || report.offlineVoiceLoop.testNetwork.mobileData !== '0') {
    throw Error(`Phone did not enter offline radio state: ${JSON.stringify(report.offlineVoiceLoop.testNetwork)}`);
  }

  const runOfflineTurn = async (turnName, voice) => {
    const e2eStart = performance.now();
    const fd = new FormData();
    fd.append('file', new Blob([pcm16kWav], {type: 'audio/wav'}), 'speech.wav');
    fd.append('response_format', 'json');
    fd.append('temperature', '0.0');

    const asrStart = performance.now();
    const asrRes = await req(8083, '/inference', {method: 'POST', body: fd});
    if (!asrRes.ok) throw Error(`Whisper ASR failed (${asrRes.status})`);
    const asrJson = await asrRes.json();
    const asrMs = +(performance.now() - asrStart).toFixed(1);
    const transcript = (asrJson.text || '').trim();
    if (!/capital|france/i.test(transcript)) throw Error(`Unexpected Whisper transcript: ${transcript}`);

    const llm = await streamChat(8080, {
      model: 'qwen35',
      messages: [
        {role: 'system', content: 'You are a concise voice assistant. Reply in one short spoken sentence.'},
        {role: 'user', content: transcript}
      ],
      max_tokens: 48,
      temperature: 0,
      chat_template_kwargs: {enable_thinking: false}
    });

    const tts = await synthTts(llm.firstSentence, voice);
    const totalToFirstAudioWavMs = +(performance.now() - e2eStart).toFixed(1);
    return {
      turnName,
      voice,
      networkDuringTurn: getNetwork(),
      transcript,
      asrMs,
      llmFirstTextMs: llm.firstTextMs,
      llmFirstSentenceMs: llm.firstSentenceMs,
      llmTotalMs: llm.totalMs,
      reply: llm.reply,
      firstAudioSynthMs: tts.latencyMs,
      firstAudioDurationSec: tts.wav.durationSec,
      firstAudioSampleRate: tts.wav.sampleRate,
      e2eSpeechEndToFirstWavReadyMs: totalToFirstAudioWavMs
    };
  };

  report.offlineVoiceLoop.turns.push(await runOfflineTurn('Offline Turn 1 (Piper Lessac warm)', 'piper:0'));
  report.offlineVoiceLoop.turns.push(await runOfflineTurn('Offline Turn 2 (Piper Lessac warm repeat)', 'piper:0'));
  // Pre-warm Kokoro so we measure realistic warm voice-call turn with Kokoro FP32, plus we already recorded cold swap above
  await synthTts('Warming Kokoro.', 'kokoro:1');
  report.offlineVoiceLoop.turns.push(await runOfflineTurn('Offline Turn 3 (Kokoro-82M FP32 Bella warm)', 'kokoro:1'));

  // Photo test: the only vision model (Qwen3-VL-4B) loads on demand, reads a fixture, then follow-up text goes elsewhere.
  const imgB64 = fs.readFileSync(path.join(root, 'llama.cpp', 'ui', 'apps', 'chat', 'tests', 'stories', 'fixtures', 'assets', '1.jpg')).toString('base64');
  const memBeforeVision = getMemAvailableKiB();
  const vis = await streamChat(8081, {
    model: 'qwen3vl4b',
    messages: [{role: 'user', content: [{type: 'image_url', image_url: {url: 'data:image/jpeg;base64,' + imgB64}}, {type: 'text', text: 'Describe this image in one short sentence.'}]}],
    max_tokens: 60, temperature: 0.2, chat_template_kwargs: {enable_thinking: false}
  });
  const visStates2 = ((await (await req(8081, '/models')).json()).data || []).map(m => ({id: m.id, status: m.status?.value || m.status}));
  report.visionPhoto = {
    reply: vis.reply, firstTextMs: vis.firstTextMs, totalMs: vis.totalMs,
    memAvailableKiBBefore: memBeforeVision, memAvailableKiBAfter: getMemAvailableKiB(),
    states: visStates2, loaded: visStates2.some(m => m.status === 'loaded')
  };
  if (!vis.reply || !report.visionPhoto.loaded) throw Error('Qwen3-VL-4B photo test failed');

  // Leave Piper as the default low-RAM startup engine ready for immediate use (user can pick Kokoro anytime in UI)
  await synthTts('Ready.', 'piper:0');
  report.ok = true;
} finally {
  // Always restore original network state!
  if (initialNetwork.wifi === '1') sh('svc wifi enable');
  if (initialNetwork.mobileData === '1') sh('svc data enable');
  for (let i = 0; i < 20; i++) {
    const n = getNetwork();
    if (n.wifi === initialNetwork.wifi && n.mobileData === initialNetwork.mobileData) break;
    await sleep(500);
  }
  report.restoredNetwork = getNetwork();
  for (const p of Object.values(ports)) {
    try { adb('forward', '--remove', `tcp:${p}`); } catch {}
  }
  fs.writeFileSync(path.join(root, 'review', 'final-phone-benchmarks.json'), JSON.stringify(report, null, 2) + '\n');
}

console.log(JSON.stringify(report, null, 2));
if (!report.ok || JSON.stringify(report.restoredNetwork) !== JSON.stringify(report.initialNetwork)) {
  process.exitCode = 1;
}
