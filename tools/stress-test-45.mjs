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

const ALL_MODELS = {
  granite: {
    id: 'granite',
    name: 'Granite-3.1-3B MoE',
    gguf: '/data/local/tmp/v70ai/experiments/granite-3.1-3b-a800m/granite-3.1-3b-a800m-instruct-Q4_K_M.gguf'
  },
  granite4tiny: {
    id: 'granite4tiny',
    name: 'Granite-4.0-H-Tiny MoE (7B/1B)',
    gguf: '/data/local/tmp/v70ai/experiments/granite-4.0-h-tiny/granite-4.0-h-tiny-Q4_K_M.gguf'
  },
  lfm8b: {
    id: 'lfm8b',
    name: 'LFM2-8B-A1B MoE (8.3B/1.5B)',
    gguf: '/data/local/tmp/v70ai/experiments/lfm2-8b-a1b/LFM2-8B-A1B-Q4_0.gguf'
  },
  qwen4: {
    id: 'qwen4',
    name: 'Qwen3-4B-Instruct-2507',
    gguf: '/data/local/tmp/v70ai/experiments/qwen3-4b/Qwen3-4B-Instruct-2507-Q4_K_M.gguf'
  },
  qwen35: {
    id: 'qwen35',
    name: 'Qwen3.5-2B (Thinking)',
    gguf: '/data/local/tmp/v70ai/experiments/qwen35-2b/Qwen3.5-2B-Q4_K_M.gguf'
  }
};

// Parse CLI args
const args = process.argv.slice(2);
const modelsIdx = args.indexOf('--models');
const requestedModels = modelsIdx >= 0 && args[modelsIdx + 1]
  ? args[modelsIdx + 1].split(',').map(s => s.trim()).filter(Boolean)
  : ['granite', 'granite4tiny', 'lfm8b', 'qwen4']; // Skip qwen35 (reasoning model) by default
const cramIdx = args.indexOf('--cache-ram');
const cacheRamMiB = cramIdx >= 0 && args[cramIdx + 1] !== undefined ? Number(args[cramIdx + 1]) : null;
const perQMem = args.includes('--mem-every-q');
const outSuffixIdx = args.indexOf('--suffix');
const outSuffix = outSuffixIdx >= 0 && args[outSuffixIdx + 1] ? args[outSuffixIdx + 1] : '';

function parseQuestions() {
  const md = fs.readFileSync(path.join(root, 'mobile_llm_stress_test_questions.md'), 'utf8');
  const lines = md.split(/\r?\n/);
  const questions = [];
  let section = '', tier = '', cur = null;

  const flush = () => {
    if (!cur) return;
    cur.prompt = cur.lines.join('\n').trim();
    delete cur.lines;
    questions.push(cur);
    cur = null;
  };

  for (const line of lines) {
    const secMatch = line.match(/^##\s+Section\s+\d+:\s+(.+?)\s*\(/);
    if (secMatch) { flush(); section = secMatch[1].trim(); continue; }
    const tierMatch = line.match(/^###\s+(Tier\s+\d+)/);
    if (tierMatch) { flush(); tier = tierMatch[1].trim(); continue; }
    if (line.trim() === '---') { flush(); continue; }
    const qMatch = line.match(/^\*\*(Q\d+)\.?(?:\s+([^:*]+):)?\*\*\s*(.*)$/);
    if (qMatch) {
      flush();
      const firstLine = qMatch[2] ? `${qMatch[2]}: ${qMatch[3]}` : qMatch[3];
      cur = {
        id: qMatch[1],
        num: Number(qMatch[1].slice(1)),
        section,
        tier,
        lines: [firstLine.trim()]
      };
      continue;
    }
    if (cur) cur.lines.push(line);
  }
  flush();
  questions.sort((a, b) => a.num - b.num);
  if (questions.length !== 45) {
    throw Error(`Expected 45 parsed questions, got ${questions.length}`);
  }
  return questions;
}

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

const median = arr => {
  const v = arr.filter(x => Number.isFinite(x) && x > 0).sort((a, b) => a - b);
  if (!v.length) return 0;
  return (v[(v.length - 1) >> 1] + v[v.length >> 1]) / 2;
};

const questions = parseQuestions();
console.log(`Parsed ${questions.length} questions successfully.`);
console.log(`Target models: ${requestedModels.join(', ')}`);

const fwdPort = Number(adb('forward', 'tcp:0', 'tcp:8084').trim());

try {
  // Ensure no leftover bench process
  adb('shell', 'if [ -f /data/local/tmp/v70ai/run/bench_llm.pid ]; then kill $(cat /data/local/tmp/v70ai/run/bench_llm.pid) 2>/dev/null; rm -f /data/local/tmp/v70ai/run/bench_llm.pid; fi');

  for (const modelKey of requestedModels) {
    const model = ALL_MODELS[modelKey];
    if (!model) throw Error(`Unknown model key: ${modelKey}`);
    const outPath = path.join(root, 'review', `stress-45-${model.id}${outSuffix}.json`);
    console.log(`\n=== [${model.id}] Starting ${model.name}${cacheRamMiB !== null ? ` (--cache-ram ${cacheRamMiB})` : ''} ===`);

    // Check GGUF exists
    const exists = adb('shell', `[ -f "${model.gguf}" ] && echo OK || echo MISSING`).trim();
    if (exists !== 'OK') throw Error(`Missing GGUF on phone: ${model.gguf}`);

    const beforeMem = sampleMem(1);
    const tLoad = performance.now();
    const cramFlag = cacheRamMiB !== null ? ` --cache-ram ${cacheRamMiB}` : '';
    adb('shell', `setsid taskset f0 /data/local/tmp/v70ai/llama-router -m "${model.gguf}" --host 127.0.0.1 --port 8084 -np 1 -t 4 -tb 4 --cpu-range 4-7 --cpu-strict 1 --cpu-range-batch 4-7 --cpu-strict-batch 1 -c 2048 --flash-attn on${cramFlag} --temp 0.1 --min-p 0.15 --repeat-penalty 1.05 --seed 42 > /data/local/tmp/v70ai/bench_llm.log 2>&1 < /dev/null & echo $! > /data/local/tmp/v70ai/run/bench_llm.pid`);

    let healthy = false;
    for (let i = 0; i < 180; i++) {
      try {
        const h = await fetch(`http://127.0.0.1:${fwdPort}/health`);
        if (h.ok) { healthy = true; break; }
      } catch {}
      await sleep(500);
    }
    const loadMs = Math.round(performance.now() - tLoad);
    const pid = adb('shell', 'cat /data/local/tmp/v70ai/run/bench_llm.pid').trim();
    if (!healthy) {
      const log = adb('shell', 'tail -n 30 /data/local/tmp/v70ai/bench_llm.log');
      throw Error(`${model.id} failed health check after ${loadMs}ms:\n${log}`);
    }
    console.log(`[${model.id}] Loaded in ${(loadMs / 1000).toFixed(1)}s (PID ${pid})`);

    const records = [];
    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      const maxTok = q.section.startsWith('Software') ? 512 : 384;
      const body = {
        model: model.id,
        messages: [
          {
            role: 'system',
            content: 'You are taking a technical benchmark. Think carefully, be concise and precise, show key steps briefly, and state the final answer clearly.'
          },
          { role: 'user', content: q.prompt }
        ],
        stream: true,
        cache_prompt: false,
        max_tokens: maxTok,
        temperature: 0.1,
        min_p: 0.15,
        repeat_penalty: 1.05,
        seed: 42
      };

      const t0 = performance.now();
      let firstTextMs = null, reply = '', finishReason = '', timings = null, err = null;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 120000);
      try {
        const r = await fetch(`http://127.0.0.1:${fwdPort}/v1/chat/completions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: ctrl.signal
        });
        if (!r.ok) throw Error(`HTTP ${r.status}`);
        const reader = r.body.getReader();
        const dec = new TextDecoder();
        let buf = '';
        while (true) {
          const { value, done } = await reader.read();
          if (value) buf += dec.decode(value, { stream: true });
          const parts = buf.split(/\r?\n/);
          buf = parts.pop() || '';
          for (const line of parts) {
            if (!line.startsWith('data: ')) continue;
            const payload = line.slice(6).trim();
            if (payload === '[DONE]') continue;
            try {
              const obj = JSON.parse(payload);
              if (obj.timings) timings = obj.timings;
              const ch = obj.choices?.[0];
              if (ch?.finish_reason) finishReason = ch.finish_reason;
              const d = ch?.delta?.content || '';
              if (d) {
                if (firstTextMs === null) firstTextMs = performance.now() - t0;
                reply += d;
              }
            } catch {}
          }
          if (done) break;
        }
      } catch (e) {
        err = e.message;
      } finally {
        clearTimeout(timer);
      }

      const totalMs = performance.now() - t0;
      const rec = {
        id: q.id,
        section: q.section,
        tier: q.tier,
        reply: reply.trim(),
        finishReason,
        error: err,
        firstTextMs: Number((firstTextMs ?? totalMs).toFixed(1)),
        totalMs: Number(totalMs.toFixed(1)),
        promptTokens: timings?.prompt_n || 0,
        promptTokSec: Number((timings?.prompt_per_second || 0).toFixed(2)),
        predictedTokens: timings?.predicted_n || 0,
        genTokSec: Number((timings?.predicted_per_second || 0).toFixed(2))
      };
      if (perQMem || (i + 1) % 15 === 0 || i === questions.length - 1) {
        rec.mem = sampleMem(pid);
      }
      records.push(rec);
      const memTag = perQMem && rec.mem ? ` | RSS=${(rec.mem.rssKiB / 1048576).toFixed(2)}G swap=${(rec.mem.swapKiB / 1024).toFixed(0)}M avail=${(rec.mem.memAvailableKiB / 1048576).toFixed(2)}G ${rec.mem.tempC.toFixed(1)}C` : '';
      process.stdout.write(`  [${model.id}] ${q.id} (${i + 1}/45): ${(totalMs / 1000).toFixed(1)}s, ${rec.predictedTokens} tok @ ${rec.genTokSec} tok/s${finishReason === 'length' ? ' [TRUNC]' : ''}${err ? ' [ERR: ' + err + ']' : ''}${memTag}\n`);
    }

    const finalMem = sampleMem(pid);
    adb('shell', `kill ${pid} 2>/dev/null; sleep 1; kill -9 ${pid} 2>/dev/null || true; rm -f /data/local/tmp/v70ai/run/bench_llm.pid`);
    await sleep(1500);

    const memSamples = [finalMem, ...records.map(r => r.mem).filter(Boolean)];
    const summary = {
      at: new Date().toISOString(),
      modelId: model.id,
      modelName: model.name,
      cacheRamMiB: cacheRamMiB ?? 8192,
      androidSdk: adb('shell', 'getprop ro.build.version.sdk').trim(),
      loadMs,
      beforeMem,
      finalMem,
      medianFirstSec: Number((median(records.map(r => r.firstTextMs)) / 1000).toFixed(3)),
      medianTotalSec: Number((median(records.map(r => r.totalMs)) / 1000).toFixed(3)),
      totalElapsedSec: Number((records.reduce((s, r) => s + r.totalMs, 0) / 1000).toFixed(1)),
      medianPromptTokSec: Number(median(records.map(r => r.promptTokSec)).toFixed(2)),
      medianGenTokSec: Number(median(records.map(r => r.genTokSec)).toFixed(2)),
      peakHwmGiB: Number((Math.max(...memSamples.map(m => m.hwmKiB)) / 1048576).toFixed(2)),
      peakSwapMiB: Number((Math.max(...memSamples.map(m => m.swapKiB)) / 1024).toFixed(1)),
      minMemAvailGiB: Number((Math.min(...memSamples.map(m => m.memAvailableKiB)) / 1048576).toFixed(2)),
      maxTempC: Math.max(...memSamples.map(m => m.tempC || 0)),
      truncatedCount: records.filter(r => r.finishReason === 'length').length,
      errorCount: records.filter(r => r.error).length,
      records
    };
    fs.writeFileSync(outPath, JSON.stringify(summary, null, 2));
    console.log(`=== [${model.id}] SAVED ${outPath} | total=${summary.totalElapsedSec}s | gen=${summary.medianGenTokSec} tok/s | HWM=${summary.peakHwmGiB} GiB | swap=${summary.peakSwapMiB} MiB | trunc=${summary.truncatedCount} ===`);
  }
} finally {
  try { adb('shell', 'if [ -f /data/local/tmp/v70ai/run/bench_llm.pid ]; then kill $(cat /data/local/tmp/v70ai/run/bench_llm.pid) 2>/dev/null; rm -f /data/local/tmp/v70ai/run/bench_llm.pid; fi'); } catch {}
  try { adb('forward', '--remove', `tcp:${fwdPort}`); } catch {}
}
