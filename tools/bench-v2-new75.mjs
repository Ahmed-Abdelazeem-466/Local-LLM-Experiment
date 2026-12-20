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
  granite4tiny: {
    id: 'granite4tiny',
    name: 'Granite-4.0-H-Tiny MoE (7B/1B Mamba-2)',
    gguf: '/data/local/tmp/v70ai/experiments/granite-4.0-h-tiny/granite-4.0-h-tiny-Q4_K_M.gguf'
  },
  lfm8b: {
    id: 'lfm8b',
    name: 'LFM2-8B-A1B MoE (8.3B/1.5B)',
    gguf: '/data/local/tmp/v70ai/experiments/lfm2-8b-a1b/LFM2-8B-A1B-Q4_0.gguf'
  },
  granite: {
    id: 'granite',
    name: 'Granite-3.1-3B MoE',
    gguf: '/data/local/tmp/v70ai/experiments/granite-3.1-3b-a800m/granite-3.1-3b-a800m-instruct-Q4_K_M.gguf'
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

const args = process.argv.slice(2);
const modelsIdx = args.indexOf('--models');
const requestedModels = modelsIdx >= 0 && args[modelsIdx + 1]
  ? args[modelsIdx + 1].split(',').map(s => s.trim()).filter(Boolean)
  : ['granite4tiny', 'lfm8b', 'granite', 'qwen4']; // Qwen3.5-2B excluded per user request

function parseV2NewQuestions() {
  const md = fs.readFileSync(path.join(root, 'mobile_llm_benchmark_v2_questions_120_qs.md'), 'utf8');
  const lines = md.split(/\r?\n/);

  // Collect Docs A, B, C from Section 4 blockquotes
  const docs = { A: [], B: [], C: [] };
  let activeDoc = null;
  for (const line of lines) {
    if (line.startsWith('> **[Doc A')) { activeDoc = 'A'; continue; }
    if (line.startsWith('> **[Doc B')) { activeDoc = 'B'; continue; }
    if (line.startsWith('> **[Doc C')) { activeDoc = 'C'; continue; }
    if (activeDoc) {
      if (line.startsWith('>')) docs[activeDoc].push(line.replace(/^>\s?/, ''));
      else activeDoc = null;
    }
  }
  const docText = { A: docs.A.join('\n').trim(), B: docs.B.join('\n').trim(), C: docs.C.join('\n').trim() };

  const questions = [];
  let section = '', secNum = 0, tier = '', cur = null;
  const flush = () => {
    if (!cur) return;
    let prompt = cur.lines.join('\n').trim();
    if (cur.num >= 46 && cur.num <= 50) prompt = `Document (Doc A):\n"""\n${docText.A}\n"""\n\nQuestion: ${prompt}`;
    else if (cur.num >= 51 && cur.num <= 55) prompt = `Document (Doc B):\n"""\n${docText.B}\n"""\n\nQuestion: ${prompt}`;
    else if (cur.num >= 56 && cur.num <= 60) prompt = `Document (Doc C):\n"""\n${docText.C}\n"""\n\nQuestion: ${prompt}`;
    cur.prompt = prompt;
    delete cur.lines;
    questions.push(cur);
    cur = null;
  };

  for (const line of lines) {
    const secMatch = line.match(/^##\s+Section\s+(\d+):\s+(.+?)\s*\(/);
    if (secMatch) { flush(); secNum = Number(secMatch[1]); section = secMatch[2].trim(); continue; }
    const tierMatch = line.match(/^###\s+(Tier\s+\d+)/);
    if (tierMatch) { flush(); tier = tierMatch[1].trim(); continue; }
    if (line.trim() === '---' || line.startsWith('> **[Doc')) { flush(); continue; }
    const qMatch = line.match(/^\*\*(Q\d+)\.?(?:\s+([^:*]+):)?\*\*\s*(.*)$/);
    if (qMatch) {
      flush();
      const num = Number(qMatch[1].slice(1));
      if (num < 46) continue; // Skip Q1-Q45 (already tested!)
      const firstLine = qMatch[2] ? `${qMatch[2]}: ${qMatch[3]}` : qMatch[3];
      cur = { id: qMatch[1], num, secNum, section, tier, lines: [firstLine.trim()] };
      continue;
    }
    if (cur) cur.lines.push(line);
  }
  flush();
  questions.sort((a, b) => a.num - b.num);
  if (questions.length !== 75) throw Error(`Expected 75 new questions (Q46-Q120), got ${questions.length}`);
  return questions;
}

function readTelemetry(pid) {
  try {
    const raw = adb('shell', `dumpsys battery 2>/dev/null | grep temperature | head -n 1; echo "TH:"; dumpsys thermalservice 2>/dev/null | grep -i "Thermal Status:" | head -n 1; echo "MEM:"; grep -E "MemAvailable|SwapFree" /proc/meminfo; echo "PID:"; grep -E "VmHWM|VmRSS|VmSwap" /proc/${pid}/status 2>/dev/null`);
    const num = re => Number(raw.match(re)?.[1] || 0);
    const thMatch = raw.match(/Thermal Status:\s*(\d+)/i);
    return {
      batteryTempC: num(/temperature:\s+(\d+)/) / 10,
      thermalStatus: thMatch ? Number(thMatch[1]) : -1,
      memAvailableKiB: num(/MemAvailable:\s+(\d+)/),
      swapFreeKiB: num(/SwapFree:\s+(\d+)/),
      hwmKiB: num(/VmHWM:\s+(\d+)/),
      rssKiB: num(/VmRSS:\s+(\d+)/),
      swapKiB: num(/VmSwap:\s+(\d+)/)
    };
  } catch {
    return { batteryTempC: 0, thermalStatus: -1, memAvailableKiB: 0, swapFreeKiB: 0, hwmKiB: 0, rssKiB: 0, swapKiB: 0 };
  }
}

const avg = arr => arr.length ? arr.reduce((s, x) => s + x, 0) / arr.length : 0;
const median = arr => {
  const v = arr.filter(x => Number.isFinite(x) && x > 0).sort((a, b) => a - b);
  if (!v.length) return 0;
  return (v[(v.length - 1) >> 1] + v[v.length >> 1]) / 2;
};

const questions = parseV2NewQuestions();
console.log(`Parsed ${questions.length} new v2 questions (Q46-Q120).`);
console.log(`Target models: ${requestedModels.join(', ')}`);

const fwdPort = Number(adb('forward', 'tcp:0', 'tcp:8084').trim());

try {
  adb('shell', 'if [ -f /data/local/tmp/v70ai/run/bench_llm.pid ]; then kill $(cat /data/local/tmp/v70ai/run/bench_llm.pid) 2>/dev/null; rm -f /data/local/tmp/v70ai/run/bench_llm.pid; fi');

  for (const modelKey of requestedModels) {
    const model = ALL_MODELS[modelKey];
    if (!model) throw Error(`Unknown model key: ${modelKey}`);
    const outPath = path.join(root, 'review', `bench-v2-q46-120-${model.id}.json`);
    console.log(`\n=== [${model.id}] Starting ${model.name} (Q46-Q120, mobile flags) ===`);

    const exists = adb('shell', `[ -f "${model.gguf}" ] && echo OK || echo MISSING`).trim();
    if (exists !== 'OK') throw Error(`Missing GGUF on phone: ${model.gguf}`);

    const beforeStart = readTelemetry(1);
    const tLoad = performance.now();
    adb('shell', `setsid taskset f0 /data/local/tmp/v70ai/llama-router -m "${model.gguf}" --host 127.0.0.1 --port 8084 -np 1 -t 4 -tb 4 --cpu-range 4-7 --cpu-strict 1 --cpu-range-batch 4-7 --cpu-strict-batch 1 -c 2048 --flash-attn on --poll 0 --batch-size 512 --ubatch-size 256 --cache-type-k q8_0 --cache-type-v q8_0 --cache-ram 0 --ctx-checkpoints 0 --no-warmup --seed 42 > /data/local/tmp/v70ai/bench_llm.log 2>&1 < /dev/null & echo $! > /data/local/tmp/v70ai/run/bench_llm.pid`);

    let healthy = false;
    for (let i = 0; i < 180; i++) {
      try { const h = await fetch(`http://127.0.0.1:${fwdPort}/health`); if (h.ok) { healthy = true; break; } } catch {}
      await sleep(500);
    }
    const loadMs = Math.round(performance.now() - tLoad);
    const pid = adb('shell', 'cat /data/local/tmp/v70ai/run/bench_llm.pid').trim();
    if (!healthy) throw Error(`${model.id} failed health check:\n${adb('shell', 'tail -n 25 /data/local/tmp/v70ai/bench_llm.log')}`);
    console.log(`[${model.id}] Loaded in ${(loadMs / 1000).toFixed(1)}s (PID ${pid}) | temp=${beforeStart.batteryTempC}C avail=${(beforeStart.memAvailableKiB / 1048576).toFixed(2)}G`);

    const records = [];
    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      const isCreative = q.secNum === 6 || q.secNum === 7;
      const temp = isCreative ? 0.35 : 0.0;
      const topP = isCreative ? 0.9 : 1.0;
      const maxTok = 512;

      const body = {
        model: model.id,
        messages: [
          {
            role: 'system',
            content: 'Follow every instruction and format constraint strictly. Be accurate, concise, and never invent missing facts.'
          },
          { role: 'user', content: `[req:${model.id}-${q.id}] ${q.prompt}` }
        ],
        stream: true,
        cache_prompt: false,
        max_tokens: maxTok,
        temperature: temp,
        top_p: topP,
        repeat_penalty: 1.05,
        seed: 42
      };

      const t0 = performance.now();
      let firstTextMs = null, reply = '', finishReason = '', timings = null, err = null;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 120000);
      try {
        const r = await fetch(`http://127.0.0.1:${fwdPort}/v1/chat/completions`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctrl.signal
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
      } catch (e) { err = e.message; } finally { clearTimeout(timer); }

      const totalMs = performance.now() - t0;
      const rec = {
        id: q.id, secNum: q.secNum, section: q.section, tier: q.tier,
        temperature: temp, reply: reply.trim(), finishReason, error: err,
        firstTextMs: Number((firstTextMs ?? totalMs).toFixed(1)),
        totalMs: Number(totalMs.toFixed(1)),
        promptTokens: timings?.prompt_n || 0,
        promptTokSec: Number((timings?.prompt_per_second || 0).toFixed(2)),
        predictedTokens: timings?.predicted_n || 0,
        genTokSec: Number((timings?.predicted_per_second || 0).toFixed(2))
      };
      if ((i + 1) % 10 === 0 || i === 0 || i === 14 || i === questions.length - 1) {
        rec.telemetry = readTelemetry(pid);
      }
      records.push(rec);
      const tTag = rec.telemetry ? ` | RSS=${(rec.telemetry.rssKiB / 1048576).toFixed(2)}G sw=${(rec.telemetry.swapKiB / 1024).toFixed(0)}M av=${(rec.telemetry.memAvailableKiB / 1048576).toFixed(2)}G ${rec.telemetry.batteryTempC}C th=${rec.telemetry.thermalStatus}` : '';
      process.stdout.write(`  [${model.id}] ${q.id} (${i + 1}/75): ${(totalMs / 1000).toFixed(1)}s ttft=${(rec.firstTextMs / 1000).toFixed(2)}s ${rec.predictedTokens}t @ ${rec.genTokSec}t/s${finishReason === 'length' ? ' [TRUNC]' : ''}${err ? ' [ERR:' + err + ']' : ''}${tTag}\n`);
    }

    const finalTel = readTelemetry(pid);
    adb('shell', `kill ${pid} 2>/dev/null; sleep 1; kill -9 ${pid} 2>/dev/null || true; rm -f /data/local/tmp/v70ai/run/bench_llm.pid`);
    await sleep(2000);

    const tels = [finalTel, ...records.map(r => r.telemetry).filter(Boolean)];
    const first15 = records.slice(0, 15).map(r => r.genTokSec).filter(x => x > 0);
    const last15 = records.slice(-15).map(r => r.genTokSec).filter(x => x > 0);
    const driftPct = avg(first15) > 0 ? ((avg(last15) - avg(first15)) / avg(first15)) * 100 : 0;
    const docCRecs = records.filter(r => ['Q56','Q57','Q58','Q59','Q60'].includes(r.id));
    const shortRecs = records.filter(r => r.secNum >= 5);

    const summary = {
      at: new Date().toISOString(),
      modelId: model.id, modelName: model.name,
      range: 'Q46-Q120', count: records.length,
      loadMs, beforeStart, finalTel,
      totalElapsedSec: Number((records.reduce((s, r) => s + r.totalMs, 0) / 1000).toFixed(1)),
      medianGenTokSec: Number(median(records.map(r => r.genTokSec)).toFixed(2)),
      medianPromptTokSec: Number(median(records.map(r => r.promptTokSec)).toFixed(2)),
      shortTtftMedianSec: Number((median(shortRecs.map(r => r.firstTextMs)) / 1000).toFixed(3)),
      docCLongTtftMedianSec: Number((median(docCRecs.map(r => r.firstTextMs)) / 1000).toFixed(3)),
      thermalDriftPct: Number(driftPct.toFixed(1)),
      peakHwmGiB: Number((Math.max(...tels.map(t => t.hwmKiB)) / 1048576).toFixed(2)),
      peakSwapMiB: Number((Math.max(...tels.map(t => t.swapKiB)) / 1024).toFixed(1)),
      minMemAvailGiB: Number((Math.min(...tels.map(t => t.memAvailableKiB || 9e9)) / 1048576).toFixed(2)),
      maxTempC: Math.max(...tels.map(t => t.batteryTempC || 0)),
      truncatedCount: records.filter(r => r.finishReason === 'length').length,
      errorCount: records.filter(r => r.error).length,
      records
    };
    fs.writeFileSync(outPath, JSON.stringify(summary, null, 2));
    console.log(`=== [${model.id}] SAVED ${outPath} | total=${summary.totalElapsedSec}s | gen=${summary.medianGenTokSec} t/s | shortTTFT=${summary.shortTtftMedianSec}s | docCTTFT=${summary.docCLongTtftMedianSec}s | drift=${summary.thermalDriftPct}% | HWM=${summary.peakHwmGiB}G | sw=${summary.peakSwapMiB}M ===`);
  }
} finally {
  try { adb('shell', 'if [ -f /data/local/tmp/v70ai/run/bench_llm.pid ]; then kill $(cat /data/local/tmp/v70ai/run/bench_llm.pid) 2>/dev/null; rm -f /data/local/tmp/v70ai/run/bench_llm.pid; fi'); } catch {}
  try { adb('forward', '--remove', `tcp:${fwdPort}`); } catch {}
}
