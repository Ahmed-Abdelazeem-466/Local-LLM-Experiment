import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const adbPath = process.env.ADB_PATH || 'C:\\Users\\HP\\platform-tools\\adb.exe';
const adbPort = process.env.ADB_PORT || '5038';
const serial = process.env.ADB_SERIAL || '10JG3Q00CL00069';
const adb = (...a) => execFileSync(adbPath, ['-P', adbPort, '-s', serial, ...a], { encoding: 'utf8', timeout: 60000, windowsHide: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));

const phrases = [
  { id: 'doomsday', text: 'Could you search on the internet for the release date of Avengers Doomsday movie?' },
  { id: 'ram24', text: 'Tell me about mobile phones with twenty four gigabytes of RAM like Nubia Red Magic.' },
  { id: 'spiderverse', text: 'What is nineteen plus twenty three, and when does Spider-Man Beyond the Spider-Verse release?' }
];

function downsampleWavTo16k(buf) {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const srcRate = view.getUint32(24, true);
  let off = 12;
  while (off + 8 <= buf.byteLength) {
    const tag = buf.toString('ascii', off, off + 4);
    const sz = view.getUint32(off + 4, true);
    if (tag === 'data') {
      const count = sz / 2;
      const samples = new Float32Array(count);
      for (let i = 0; i < count; i++) samples[i] = view.getInt16(off + 8 + i * 2, true) / 32768;
      const ratio = srcRate / 16000;
      const outLen = Math.max(1, Math.round(count / ratio));
      const out = Buffer.alloc(44 + outLen * 2);
      out.write('RIFF', 0); out.writeUInt32LE(36 + outLen * 2, 4); out.write('WAVEfmt ', 8);
      out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22);
      out.writeUInt32LE(16000, 24); out.writeUInt32LE(32000, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34);
      out.write('data', 36); out.writeUInt32LE(outLen * 2, 40);
      for (let i = 0; i < outLen; i++) {
        const s = Math.max(-1, Math.min(1, samples[Math.min(count - 1, Math.floor(i * ratio))]));
        out.writeInt16LE(Math.round(s * 32767), 44 + i * 2);
      }
      return { wav: out, durationSec: Number((outLen / 16000).toFixed(2)) };
    }
    off += 8 + sz;
  }
  throw Error('No WAV data chunk');
}

const ttsPort = Number(adb('forward', 'tcp:0', 'tcp:8082').trim());
const asrPort = Number(adb('forward', 'tcp:0', 'tcp:8085').trim());
const clips = [];
try {
  for (const p of phrases) {
    const r = await fetch(`http://127.0.0.1:${ttsPort}/tts?voice=piper:0`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: p.text });
    if (!r.ok) throw Error('TTS failed ' + r.status);
    const wavBuf = Buffer.from(await r.arrayBuffer());
    const ds = downsampleWavTo16k(wavBuf);
    clips.push({ ...p, ...ds });
  }

  const models = [
    { id: 'tiny.en', file: '/data/local/tmp/v70ai/asr/ggml-tiny.en.bin' },
    { id: 'base.en-q5_1', file: '/data/local/tmp/v70ai/asr/ggml-base.en-q5_1.bin' },
    { id: 'small.en-q5_1', file: '/data/local/tmp/v70ai/asr/ggml-small.en-q5_1.bin' }
  ];

  const results = [];
  for (const m of models) {
    adb('shell', 'if [ -f /data/local/tmp/v70ai/run/bench_asr.pid ]; then kill $(cat /data/local/tmp/v70ai/run/bench_asr.pid) 2>/dev/null; rm -f /data/local/tmp/v70ai/run/bench_asr.pid; fi');
    const tStart = performance.now();
    adb('shell', `setsid taskset f0 /data/local/tmp/v70ai/whisper-server -m ${m.file} --host 127.0.0.1 --port 8085 -t 4 -l en -ng -nt -bo 1 -bs 1 > /data/local/tmp/v70ai/bench_asr.log 2>&1 < /dev/null & echo $! > /data/local/tmp/v70ai/run/bench_asr.pid`);
    let healthy = false;
    for (let i = 0; i < 60; i++) {
      try { const h = await fetch(`http://127.0.0.1:${asrPort}/health`); if (h.ok) { healthy = true; break; } } catch {}
      await sleep(250);
    }
    if (!healthy) throw Error(`Model ${m.id} failed to start`);
    const loadMs = Math.round(performance.now() - tStart);
    const turns = [];
    for (const c of clips) {
      const form = new FormData();
      form.append('file', new Blob([c.wav], { type: 'audio/wav' }), 'speech.wav');
      form.append('response_format', 'json');
      form.append('language', 'en');
      form.append('temperature', '0.0');
      const t0 = performance.now();
      const r = await fetch(`http://127.0.0.1:${asrPort}/inference`, { method: 'POST', body: form });
      const data = await r.json();
      const ms = Math.round(performance.now() - t0);
      turns.push({ id: c.id, durationSec: c.durationSec, ms, rtf: Number((ms / 1000 / c.durationSec).toFixed(3)), expected: c.text, got: (data.text || '').trim() });
    }
    const memRaw = adb('shell', 'pid=$(cat /data/local/tmp/v70ai/run/bench_asr.pid); grep -E "VmHWM|VmRSS|VmSwap" /proc/$pid/status 2>/dev/null; kill $pid 2>/dev/null; rm -f /data/local/tmp/v70ai/run/bench_asr.pid');
    const hwm = Number(memRaw.match(/VmHWM:\s+(\d+)/)?.[1] || 0);
    const rss = Number(memRaw.match(/VmRSS:\s+(\d+)/)?.[1] || 0);
    results.push({ id: m.id, loadMs, hwmMiB: Number((hwm / 1024).toFixed(1)), rssMiB: Number((rss / 1024).toFixed(1)), medianMs: [...turns.map(t => t.ms)].sort((a, b) => a - b)[1], turns });
  }
  const out = { at: new Date().toISOString(), androidSdk: adb('shell', 'getprop ro.build.version.sdk').trim(), results };
  fs.writeFileSync(path.join(root, 'review', 'whisper-android17-bench.json'), JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
} finally {
  try { adb('shell', 'if [ -f /data/local/tmp/v70ai/run/bench_asr.pid ]; then kill $(cat /data/local/tmp/v70ai/run/bench_asr.pid) 2>/dev/null; rm -f /data/local/tmp/v70ai/run/bench_asr.pid; fi'); } catch {}
  try { adb('forward', '--remove', `tcp:${ttsPort}`); } catch {}
  try { adb('forward', '--remove', `tcp:${asrPort}`); } catch {}
}
