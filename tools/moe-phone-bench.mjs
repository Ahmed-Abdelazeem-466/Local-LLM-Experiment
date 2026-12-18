import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const adbPath = process.env.ADB_PATH || 'C:\\Users\\HP\\platform-tools\\adb.exe';
const adbPort = process.env.ADB_PORT || '5038';
const serial = process.env.ADB_SERIAL || '10JG3Q00CL00069';
const adb = (...a) => execFileSync(adbPath, ['-P', adbPort, '-s', serial, ...a], { encoding: 'utf8', timeout: 120000, windowsHide: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));

const modelId = process.argv[2];
const phoneGguf = process.argv[3];
const outFile = process.argv[4];
if (!modelId || !phoneGguf || !outFile) {
  console.error('Usage: node moe-phone-bench.mjs <modelId> <phoneGgufPath> <outJsonPath>');
  process.exit(2);
}

const tasks = [
  { id: 'spoken-math', prompt: 'What is nineteen plus twenty three?', check: s => /\b42\b|forty[\s-]two/i.test(s) },
  { id: 'numeric-math', prompt: 'What is 19 plus 23?', check: s => /\b42\b|forty[\s-]two/i.test(s) },
  { id: 'fact', prompt: 'What is the capital of Egypt?', check: s => /\bcairo\b/i.test(s) },
  { id: 'extraction', prompt: 'Return only JSON with name and time. Note: Ahmed meets Sara at 14:30 tomorrow.', check: s => { try { const j = JSON.parse(s.trim().replace(/^```json\s*|\s*```$/g, '')); return String(j.time || '').includes('14:30'); } catch { return false; } } },
  { id: 'grounded', prompt: 'Use only this note: The appointment moved from Monday to Thursday at 10 am. What is the new day and time?', check: s => /thursday/i.test(s) && /10\s*:?0?0?\s*a\.?m\.?/i.test(s) },
  { id: 'logic', prompt: 'All blue boxes are heavy. This box is blue. Is this box heavy? Answer yes or no.', check: s => /\byes\b/i.test(s) && !/^\s*no\b/i.test(s) },
  { id: 'writing', prompt: 'Write one polite sentence asking a colleague to send the meeting notes, under 20 words.', check: s => s.trim().split(/\s+/).length <= 22 && /meeting notes/i.test(s) },
  { id: 'arabic', prompt: 'أجب بالعربية في جملة قصيرة: ما عاصمة مصر؟', check: s => /القاهرة/.test(s) }
];

function sampleMem(pid) {
  const raw = adb('shell', `grep -E "MemTotal|MemAvailable|SwapTotal|SwapFree" /proc/meminfo; echo "---"; grep -E "VmHWM|VmRSS|VmSwap" /proc/${pid}/status 2>/dev/null; dumpsys battery 2>/dev/null | grep temperature | head -n 1`);
  const num = re => Number(raw.match(re)?.[1] || 0);
  return {
    memTotalKiB: num(/MemTotal:\s+(\d+)/),
    memAvailableKiB: num(/MemAvailable:\s+(\d+)/),
    swapTotalKiB: num(/SwapTotal:\s+(\d+)/),
    swapFreeKiB: num(/SwapFree:\s+(\d+)/),
    hwmKiB: num(/VmHWM:\s+(\d+)/),
    rssKiB: num(/VmRSS:\s+(\d+)/),
    swapKiB: num(/VmSwap:\s+(\d+)/),
    tempC: num(/temperature:\s+(\d+)/) / 10
  };
}

const median = arr => { const a = [...arr].sort((x, y) => x - y); return (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2; };

const fwdPort = Number(adb('forward', 'tcp:0', 'tcp:8084').trim());
let pid = '';
try {
  // Unload active text model on :8080 so candidate gets real --models-max 1 RAM headroom
  adb('shell', 'if [ -f /data/local/tmp/v70ai/run/bench_llm.pid ]; then kill $(cat /data/local/tmp/v70ai/run/bench_llm.pid) 2>/dev/null; rm -f /data/local/tmp/v70ai/run/bench_llm.pid; fi');
  const beforeMem = sampleMem(1);
  const tStart = performance.now();
  adb('shell', `setsid taskset f0 /data/local/tmp/v70ai/llama-router -m "${phoneGguf}" --host 127.0.0.1 --port 8084 -np 1 -t 4 -tb 4 --cpu-range 4-7 --cpu-strict 1 --cpu-range-batch 4-7 --cpu-strict-batch 1 -c 2048 --flash-attn on --temp 0.3 --min-p 0.15 --repeat-penalty 1.05 --seed 42 > /data/local/tmp/v70ai/bench_llm.log 2>&1 < /dev/null & echo $! > /data/local/tmp/v70ai/run/bench_llm.pid`);
  let healthy = false;
  for (let i = 0; i < 180; i++) {
    try { const h = await fetch(`http://127.0.0.1:${fwdPort}/health`); if (h.ok) { healthy = true; break; } } catch {}
    await sleep(500);
  }
  const loadMs = Math.round(performance.now() - tStart);
  pid = adb('shell', 'cat /data/local/tmp/v70ai/run/bench_llm.pid').trim();
  if (!healthy) {
    const log = adb('shell', 'tail -n 40 /data/local/tmp/v70ai/bench_llm.log');
    throw Error(`Candidate ${modelId} failed health check after ${loadMs}ms:\n${log}`);
  }

  const records = [];
  for (const t of tasks) {
    const body = {
      model: modelId,
      messages: [
        { role: 'system', content: 'Answer directly and concisely.' },
        { role: 'user', content: t.prompt }
      ],
      stream: true,
      cache_prompt: false,
      max_tokens: 96,
      temperature: 0.3,
      min_p: 0.15,
      repeat_penalty: 1.05,
      seed: 42
    };
    const t0 = performance.now();
    const r = await fetch(`http://127.0.0.1:${fwdPort}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!r.ok) throw Error(`HTTP ${r.status}: ${await r.text()}`);
    const reader = r.body.getReader();
    const dec = new TextDecoder();
    let buf = '', reply = '', firstTextMs = null, timings = null;
    while (true) {
      const { value, done } = await reader.read();
      if (value) buf += dec.decode(value, { stream: true });
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() || '';
      for (const line of lines) {
        if (!line.startsWith('data: ')) continue;
        const payload = line.slice(6).trim();
        if (payload === '[DONE]') continue;
        try {
          const obj = JSON.parse(payload);
          if (obj.timings) timings = obj.timings;
          const d = obj.choices?.[0]?.delta?.content || '';
          if (d) {
            if (firstTextMs === null) firstTextMs = performance.now() - t0;
            reply += d;
          }
        } catch {}
      }
      if (done) break;
    }
    const totalMs = performance.now() - t0;
    const mem = sampleMem(pid);
    records.push({
      id: t.id,
      prompt: t.prompt,
      reply: reply.trim(),
      correct: t.check(reply),
      firstTextMs: Number((firstTextMs ?? totalMs).toFixed(1)),
      totalMs: Number(totalMs.toFixed(1)),
      promptTokSec: Number((timings?.prompt_per_second || 0).toFixed(2)),
      genTokSec: Number((timings?.predicted_per_second || 0).toFixed(2)),
      predictedTokens: timings?.predicted_n || 0,
      mem
    });
  }

  const summary = {
    at: new Date().toISOString(),
    modelId,
    phoneGguf,
    androidSdk: adb('shell', 'getprop ro.build.version.sdk').trim(),
    loadMs,
    beforeMem,
    medianFirstSec: Number((median(records.map(r => r.firstTextMs)) / 1000).toFixed(3)),
    medianTotalSec: Number((median(records.map(r => r.totalMs)) / 1000).toFixed(3)),
    medianPromptTokSec: Number(median(records.map(r => r.promptTokSec)).toFixed(2)),
    medianGenTokSec: Number(median(records.map(r => r.genTokSec)).toFixed(2)),
    peakHwmGiB: Number((Math.max(...records.map(r => r.mem.hwmKiB)) / 1048576).toFixed(2)),
    peakSwapMiB: Number((Math.max(...records.map(r => r.mem.swapKiB)) / 1024).toFixed(1)),
    minMemAvailGiB: Number((Math.min(...records.map(r => r.mem.memAvailableKiB)) / 1048576).toFixed(2)),
    passedTasks: records.filter(r => r.correct).length,
    totalTasks: records.length,
    records
  };
  fs.writeFileSync(path.resolve(root, outFile), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify({
    modelId: summary.modelId,
    loadMs: summary.loadMs,
    medianFirstSec: summary.medianFirstSec,
    medianTotalSec: summary.medianTotalSec,
    medianPromptTokSec: summary.medianPromptTokSec,
    medianGenTokSec: summary.medianGenTokSec,
    peakHwmGiB: summary.peakHwmGiB,
    peakSwapMiB: summary.peakSwapMiB,
    minMemAvailGiB: summary.minMemAvailGiB,
    passed: `${summary.passedTasks}/${summary.totalTasks}`,
    replies: records.map(r => ({ id: r.id, ok: r.correct, genTokSec: r.genTokSec, reply: r.reply.slice(0, 90) }))
  }, null, 2));
} finally {
  try { adb('shell', 'if [ -f /data/local/tmp/v70ai/run/bench_llm.pid ]; then kill $(cat /data/local/tmp/v70ai/run/bench_llm.pid) 2>/dev/null; rm -f /data/local/tmp/v70ai/run/bench_llm.pid; fi'); } catch {}
  try { adb('forward', '--remove', `tcp:${fwdPort}`); } catch {}
}
