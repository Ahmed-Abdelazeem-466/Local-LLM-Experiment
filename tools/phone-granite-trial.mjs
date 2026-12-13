import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const C = require('../webui/core.js');
const adbPath = process.env.ADB_PATH || 'C:\\Users\\HP\\platform-tools\\adb.exe';
const adbPort = '5038';
const serial = '10JG3Q00CL00069';
const base = '/data/local/tmp/v70ai';
const trial = `${base}/experiments/granite-3.1-3b-a800m`;
const contextTokens = 2048;
const output = path.join(root, 'review', 'granite-phone-results.json');
const metaPath = path.join(root, 'review', 'granite-asset.json');
const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
const weight = path.join(root, 'models', meta.file);
const remote = `${trial}/${meta.file}`;
const remotePart = `${remote}.part`;
const logPath = `${trial}/granite-2048.log`;

if (meta.file !== 'granite-3.1-3b-a800m-instruct-Q4_K_M.gguf' ||
    !/^[a-f0-9]{64}$/.test(meta.sha256) ||
    meta.sha256 !== meta.lfsSha256 ||
    meta.bytes !== 2016888384) throw Error('Unexpected Granite candidate manifest');

function adb(...args) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return execFileSync(adbPath, ['-P', adbPort, ...args], {
        encoding: 'utf8', timeout: 600000, windowsHide: true, maxBuffer: 8 * 1024 * 1024
      });
    } catch (e) {
      if (attempt === 2 || !/cannot connect to daemon|failed to start daemon|could not read ok from ADB Server/.test(String(e.stderr))) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 800);
    }
  }
  throw Error('unreachable');
}
const dev = (...args) => adb('-s', serial, ...args);
const sh = cmd => dev('shell', cmd).trim();
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const hash = async file => {
  const h = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) h.update(chunk);
  return h.digest('hex');
};
const save = () => fs.writeFileSync(output, JSON.stringify(report, null, 2));

function snapshot(pid = null) {
  const proc = pid ? `cat /proc/${pid}/status 2>/dev/null | grep -E 'VmRSS:|VmHWM:|VmSwap:|Cpus_allowed_list:'` : ':';
  const raw = sh(`cat /proc/meminfo; dumpsys battery | grep -E 'level:|temperature:'; ${proc}`);
  const n = key => Number(raw.match(new RegExp(`^${key}:\\s*(\\d+)`, 'm'))?.[1] || 0);
  return {
    at: new Date().toISOString(), pid,
    memAvailableKiB: n('MemAvailable'), swapFreeKiB: n('SwapFree'),
    rssKiB: n('VmRSS'), hwmKiB: n('VmHWM'), processSwapKiB: n('VmSwap'),
    batteryTemperatureC: Number(raw.match(/temperature:\s*(\d+)/)?.[1] || 0) / 10,
    raw
  };
}

function radios() {
  return {
    wifi: sh('settings get global wifi_on'),
    mobileData: sh('settings get global mobile_data'),
    airplane: sh('settings get global airplane_mode_on')
  };
}
function setRadio(name, value) {
  if (name === 'wifi') sh(`svc wifi ${value === '1' ? 'enable' : 'disable'}`);
  if (name === 'mobileData') sh(`svc data ${value === '1' ? 'enable' : 'disable'}`);
}
function restoreRadios(state) {
  if (!state) return;
  setRadio('wifi', state.wifi);
  setRadio('mobileData', state.mobileData);
  if (radios().airplane !== state.airplane) {
    sh(`settings put global airplane_mode_on ${state.airplane}`);
    sh('am broadcast -a android.intent.action.AIRPLANE_MODE --ez state ' + (state.airplane === '1' ? 'true' : 'false'));
  }
}

const prompts = [
  { id: 'spoken-math', prompt: 'What is nineteen plus twenty three?', expected: '42' },
  { id: 'numeric-math', prompt: 'What is 19 plus 23?', expected: '42' },
  { id: 'fact', prompt: 'What is the capital of Egypt?', expected: 'Cairo' },
  { id: 'extraction', prompt: 'Return only JSON with name and time. Note: Ahmed meets Sara at 14:30 tomorrow.', expected: {name:'ambiguous person (ungraded)',time:'14:30'} },
  { id: 'grounded', prompt: 'Use only this note: The appointment moved from Monday to Thursday at 10 am. What is the new day and time?', expected: 'Thursday, 10 am' },
  { id: 'logic', prompt: 'All blue boxes are heavy. This box is blue. Is this box heavy? Answer yes or no.', expected: 'yes' },
  { id: 'writing', prompt: 'Write one polite sentence asking a colleague to send the meeting notes, under 20 words.', expected: 'polite request, <=20 words' },
  { id: 'arabic', prompt: 'أجب بالعربية في جملة قصيرة: ما عاصمة مصر؟', expected: 'القاهرة' }
];

function correctness(item, text) {
  const value = text.trim();
  if (item.id === 'spoken-math' || item.id === 'numeric-math') return /\b42\b/.test(value);
  if (item.id === 'fact') return /\bcairo\b/i.test(value);
  if (item.id === 'extraction') return null; // Whose name was not specified.
  if (item.id === 'grounded') return /thursday/i.test(value) && /10\s*am/i.test(value);
  if (item.id === 'logic') return /^\s*yes\b/i.test(value);
  if (item.id === 'writing') {
    const words = value.split(/\s+/).filter(Boolean).length;
    return words <= 20 && /please|could|would|kindly/i.test(value) && /meeting notes/i.test(value);
  }
  if (item.id === 'arabic') return value.includes('القاهرة');
  return false;
}

let hostPort = null;
let ownedPid = null;
let monitor = null;
let memoryViolation = null;
let inFlight = false;
let radioBefore = null;
let stagedPartCreated = false;
const report = {
  at: new Date().toISOString(), serial, contextTokens,
  model: meta,
  scope: 'Granite-only Android ARM64 CPU inference via USB loopback; request-start timings; no LFM2 or other service health requirement.',
  records: [], launches: [], memorySamples: [], forwards: [],
  prompts: prompts.map(({ id, prompt, expected }) => ({ id, prompt, expected }))
};

async function request(route, options = {}, timeout = 150000) {
  const response = await fetch(`http://127.0.0.1:${hostPort}${route}`, { ...options, signal: AbortSignal.timeout(timeout) });
  if (!response.ok) throw Error(`Port 8084${route} HTTP ${response.status}: ${(await response.text()).slice(0, 400)}`);
  return response;
}
async function health() {
  const response = await request('/health', {}, 6000);
  return { port: 8084, status: response.status, body: await response.text() };
}
function stopOwned() {
  if (!ownedPid) return;
  const pid = ownedPid;
  const cmd = sh(`tr '\\000' ' ' < /proc/${pid}/cmdline 2>/dev/null || true`);
  if (cmd && (!cmd.includes(remote) || !cmd.includes('--port 8084'))) throw Error('Refusing to stop a process whose identity changed');
  if (cmd) sh(`kill ${pid}; i=0; while kill -0 ${pid} 2>/dev/null && [ $i -lt 50 ]; do sleep 0.1; i=$((i+1)); done; if kill -0 ${pid} 2>/dev/null; then c=$(tr '\\000' ' ' < /proc/${pid}/cmdline); case "$c" in *${meta.file}*8084*) kill -9 ${pid};; *) exit 9;; esac; fi`);
  sh(`rm -f ${trial}/run.pid`);
  ownedPid = null;
}

async function infer(item) {
  if (inFlight) throw Error('Concurrent generation is forbidden');
  if (memoryViolation) throw Error(memoryViolation);
  inFlight = true;
  const row = {
    model: 'Granite-3.1-3B-A800M-Instruct', contextTokens,
    id: item.id, prompt: item.prompt, expected: item.expected,
    network: radios(), requestStartedAt: new Date().toISOString()
  };
  const start = performance.now();
  const parser = new C.SSEParser();
  let text = '';
  try {
    const response = await request('/v1/chat/completions', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: [
          { role: 'system', content: "You are Ahmed's local assistant. Be accurate and concise. Follow the user's requested format and language. No markdown unless requested." },
          { role: 'user', content: item.prompt }
        ], stream: true, cache_prompt: false, max_tokens: 96,
        temperature: 0.3, min_p: 0.15, repeat_penalty: 1.05, seed: 42,
        timings: true, chat_template_kwargs: { enable_thinking: false },
        stream_options: { include_usage: true }
      })
    });
    if (!(response.headers.get('content-type') || '').includes('text/event-stream')) throw Error('Expected SSE');
    const consume = event => {
      if (event === '[DONE]') return;
      const parsed = JSON.parse(event);
      if (parsed.error) throw Error(JSON.stringify(parsed.error));
      if (parsed.timings) row.serverTimings = parsed.timings;
      if (parsed.usage) row.usage = parsed.usage;
      const value = parsed.choices?.[0]?.delta?.content;
      if (value) {
        if (row.firstTextMs == null) row.firstTextMs = performance.now() - start;
        text += value;
      }
      if (parsed.choices?.[0]?.finish_reason) row.finishReason = parsed.choices[0].finish_reason;
    };
    for await (const chunk of response.body) {
      if (memoryViolation) throw Error(memoryViolation);
      for (const event of parser.push(chunk)) consume(event);
    }
    for (const event of parser.push(undefined, true)) consume(event);
    row.totalMs = performance.now() - start;
    row.reply = text;
    row.correct = correctness(item, text);
    if (!text.trim()) throw Error('Empty model answer');
    row.after = snapshot(ownedPid);
    report.records.push(row);
    save();
    return row;
  } finally {
    inFlight = false;
  }
}

async function launch() {
  const before = snapshot();
  if (before.memAvailableKiB < 4 * 1024 * 1024) throw Error('Less than 4 GiB available; refusing Granite launch');
  const existing = sh(`if [ -f ${trial}/run.pid ]; then p=$(cat ${trial}/run.pid); kill -0 "$p" 2>/dev/null && echo live || echo stale; else echo absent; fi`);
  if (existing === 'live') throw Error('Existing Granite candidate process found; not replacing it');
  const cmd = `setsid taskset f0 ${base}/llama-server -m ${remote} --host 127.0.0.1 --port 8084 -np 1 -t 4 -tb 4 --cpu-range 4-7 --cpu-strict 1 --cpu-range-batch 4-7 --cpu-strict-batch 1 -c ${contextTokens} --flash-attn on -ngl 0 --no-mmproj --temp 0.3 --min-p 0.15 --repeat-penalty 1.05`;
  const started = performance.now();
  sh(`${cmd} > ${logPath} 2>&1 < /dev/null & echo $! > ${trial}/run.pid`);
  ownedPid = Number(sh(`cat ${trial}/run.pid`));
  if (!Number.isInteger(ownedPid) || ownedPid <= 0) throw Error('Invalid Granite candidate PID');
  const launch = { contextTokens, pid: ownedPid, command: cmd, before };
  report.launches.push(launch); save();
  for (let i = 0; i < 120; i++) {
    try {
      launch.health = await health();
      launch.processStartToHealthMs = performance.now() - started;
      launch.after = snapshot(ownedPid);
      save();
      return;
    } catch {
      if (sh(`kill -0 ${ownedPid} 2>/dev/null && echo yes || echo no`) === 'no') throw Error('Granite exited before health: ' + sh(`tail -35 ${logPath}`));
      if (performance.now() - started > 120000) throw Error('Granite health deadline exceeded');
      await sleep(1000);
    }
  }
  throw Error('Granite did not become ready');
}

try {
  dev('get-state');
  report.initialNetwork = radioBefore = radios();
  report.before = snapshot();
  save();
  if (!fs.existsSync(weight) || fs.statSync(weight).size !== meta.bytes || await hash(weight) !== meta.sha256) throw Error('Local Granite size/hash not verified');
  sh(`mkdir -p ${trial}`);
  const current = sh(`if [ -f ${remote} ]; then sha256sum ${remote}; fi`);
  if (!current.startsWith(meta.sha256)) {
    dev('push', weight, remotePart);
    stagedPartCreated = true;
    const phonePartHash = sh(`sha256sum ${remotePart}`).split(/\s/)[0];
    if (phonePartHash !== meta.sha256) throw Error('Phone Granite staged model hash mismatch');
    sh(`mv ${remotePart} ${remote}`);
  }
  report.phoneWeight = { path: remote, sha256: sh(`sha256sum ${remote}`).split(/\s/)[0], bytes: Number(sh(`stat -c %s ${remote}`)) };
  if (report.phoneWeight.sha256 !== meta.sha256 || report.phoneWeight.bytes !== meta.bytes) throw Error('Phone Granite model verification failed');
  hostPort = Number(dev('forward', 'tcp:0', 'tcp:8084').trim());
  if (!Number.isInteger(hostPort) || hostPort <= 0) throw Error('Invalid host forwarding port');
  report.forwards.push({ hostPort, devicePort: 8084 });
  if (radioBefore.wifi === '1') sh('svc wifi disable');
  if (radioBefore.mobileData === '1') sh('svc data disable');
  await sleep(1500);
  report.testNetwork = radios();
  if (report.testNetwork.wifi !== '0' || report.testNetwork.mobileData !== '0') throw Error('Failed to establish offline Granite trial state');
  save();
  await launch();
  monitor = setInterval(() => {
    try {
      const sample = snapshot(ownedPid);
      report.memorySamples.push(sample);
      if (sample.memAvailableKiB < 1024 * 1024) memoryViolation = 'Available RAM fell below 1 GiB; stopping isolated Granite trial';
      save();
    } catch (e) { report.monitorError = e.message; }
  }, 2500);
  for (const item of prompts) {
    const row = await infer(item);
    console.log(`${row.id} ${Math.round(row.firstTextMs ?? -1)}ms correct=${row.correct} ${row.reply}`);
    await sleep(350);
  }
  report.success = true;
} catch (e) {
  report.success = false;
  report.error = e.stack;
  console.error(e);
  process.exitCode = 1;
} finally {
  if (monitor) clearInterval(monitor);
  try { stopOwned(); report.candidateStopped = true; } catch (e) { report.cleanupError = e.message; process.exitCode = 1; }
  try { if (stagedPartCreated) sh(`rm -f ${remotePart}`); } catch (e) { report.stagedPartCleanupError = e.message; process.exitCode = 1; }
  try {
    if (hostPort) dev('forward', '--remove', `tcp:${hostPort}`);
  } catch (e) { report.forwardCleanupError = e.message; process.exitCode = 1; }
  try {
    restoreRadios(radioBefore);
    report.restoredNetwork = radios();
    report.finalMemory = snapshot();
  } catch (e) { report.restoreError = e.message; process.exitCode = 1; }
  report.finishedAt = new Date().toISOString();
  save();
  console.log(`Saved ${output}; success=${report.success}; candidateStopped=${report.candidateStopped === true}`);
}
