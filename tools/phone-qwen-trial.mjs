import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url), C = require('../webui/core.js');
const adbPath = process.env.ADB_PATH || 'C:\\Users\\HP\\platform-tools\\adb.exe';
const adbPort = process.env.ADB_PORT || '5038';
const adb = (...args) => {for(let attempt=0;attempt<3;attempt++){try{return execFileSync(adbPath, ['-P', adbPort, ...args], {encoding:'utf8', timeout:600000, windowsHide:true, maxBuffer:8*1024*1024});}catch(e){if(attempt===2||!/cannot connect to daemon|failed to start daemon|could not read ok from ADB Server/.test(String(e.stderr)))throw e;Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,800);}}};
const devices = adb('devices').split(/\r?\n/).map(x=>x.match(/^(\S+)\s*device\s*$/)?.[1]).filter(Boolean);
if(devices.length !== 1) throw Error('Trial requires exactly one connected, authorized device');
const serial=devices[0], dev=(...args)=>adb('-s',serial,...args), sh=cmd=>dev('shell',cmd).trim();
const variant=process.argv.includes('--qwen35'), stem=variant?'qwen35':'qwen';
const modelName=variant?'Qwen3.5-2B':'Qwen3-4B-Instruct-2507';
const base='/data/local/tmp/v70ai', trial=base+'/experiments/'+(variant?'qwen35-2b':'qwen3-4b');
const meta=JSON.parse(fs.readFileSync(path.join(root,'review/'+stem+'-asset.json'),'utf8'));
if(meta.file !== modelName+'-Q4_K_M.gguf' || !/^[a-f0-9]{64}$/.test(meta.sha256)) throw Error('Unexpected candidate manifest');
const weight=path.join(root,'models',meta.file), remote=trial+'/'+meta.file, output=path.join(root,'review/'+stem+'-phone-results.json');
const report={at:new Date().toISOString(), serial, model:meta, scope:'Actual Android ARM64 CPU inference via USB loopback. Request-start timings, not microphone/speech-end or physical heard audio. No UI/model-picker changes.', records:[], launches:[], memorySamples:[], forwards:[]};
const save=()=>fs.writeFileSync(output,JSON.stringify(report,null,2));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const network=()=>({wifi:sh('settings get global wifi_on'),mobileData:sh('settings get global mobile_data'),airplane:sh('settings get global airplane_mode_on')});
function snapshot(pid=null){
 const raw=sh(`cat /proc/meminfo; dumpsys battery | grep -E 'level:|temperature:'; ${pid?`cat /proc/${pid}/status | grep -E 'VmRSS:|VmHWM:|VmSwap:|Cpus_allowed_list:'`:': '}`);
 const n=k=>Number(raw.match(new RegExp('^'+k+':\\s*(\\d+)','m'))?.[1]||0);
 return {at:new Date().toISOString(),pid,memAvailableKiB:n('MemAvailable'),swapFreeKiB:n('SwapFree'),rssKiB:n('VmRSS'),hwmKiB:n('VmHWM'),processSwapKiB:n('VmSwap'),batteryTemperatureC:Number(raw.match(/temperature:\s*(\d+)/)?.[1]||0)/10,raw};
}
async function hash(file){const h=crypto.createHash('sha256');for await(const b of fs.createReadStream(file))h.update(b);return h.digest('hex');}
const ports={};let ownedPid=null, ctx=null, monitor=null, memoryViolation=null;
async function request(port,route,opts={},timeout=150000){
 const r=await fetch(`http://127.0.0.1:${ports[port]}${route}`,{...opts,signal:AbortSignal.timeout(timeout)});
 if(!r.ok)throw Error(`Port ${port}${route} HTTP ${r.status}: ${(await r.text()).slice(0,400)}`);return r;
}
async function health(port){const r=await request(port,'/health',{},6000);return {port,status:r.status,body:await r.text()};}
function stopOwned(){
 if(!ownedPid)return;
 const pid=ownedPid, cmd=sh(`tr '\\000' ' ' < /proc/${pid}/cmdline 2>/dev/null || true`);
 if(cmd && (!cmd.includes(remote)||!cmd.includes('--port 8084')))throw Error('Refusing to stop a process whose identity changed');
 if(cmd)sh(`kill ${pid}; i=0; while kill -0 ${pid} 2>/dev/null && [ $i -lt 50 ]; do sleep 0.1; i=$((i+1)); done; if kill -0 ${pid} 2>/dev/null; then c=$(tr '\\000' ' ' < /proc/${pid}/cmdline); case "$c" in *${meta.file}*8084*) kill -9 ${pid};; *) exit 9;; esac; fi`);
 sh(`rm -f ${trial}/run.pid`);ownedPid=null;
}
const prompts=[
 {id:'spoken-math',prompt:'What is nineteen plus twenty three?',expected:'42'},
 {id:'numeric-math',prompt:'What is 19 plus 23?',expected:'42'},
 {id:'fact',prompt:'What is the capital of Egypt?',expected:'Cairo'},
 {id:'extraction',prompt:'Return only JSON with name and time. Note: Ahmed meets Sara at 14:30 tomorrow.',expected:{name:'Sara',time:'14:30'}},
 {id:'grounded',prompt:'Use only this note: The appointment moved from Monday to Thursday at 10 am. What is the new day and time?',expected:'Thursday, 10 am'},
 {id:'logic',prompt:'All blue boxes are heavy. This box is blue. Is this box heavy? Answer yes or no.',expected:'yes'},
 {id:'writing',prompt:'Write one polite sentence asking a colleague to send the meeting notes, under 20 words.',expected:'polite request, <=20 words'},
 {id:'arabic',prompt:'أجب بالعربية في جملة قصيرة: ما عاصمة مصر؟',expected:'القاهرة'}
];
async function infer(port,item,withTts=false){
 if(memoryViolation)throw Error(memoryViolation);
 const row={model:port===8084?modelName:'LFM2-1.2B',contextTokens:port===8084?ctx:2048,id:item.id,prompt:item.prompt,expected:item.expected,network:network()};
 const start=performance.now(), chunker=new C.SentenceChunker(), parser=new C.SSEParser();let text='', ttsPromise=null;
 const emit=parts=>{if(parts.length&&row.firstSentenceMs==null){row.firstSentenceMs=performance.now()-start;row.firstSentence=parts[0];if(withTts){ttsPromise=(async()=>{const s=performance.now(),r=await request(8082,'/tts',{method:'POST',headers:{'Content-Type':'text/plain; charset=utf-8'},body:parts[0]},30000),wav=Buffer.from(await r.arrayBuffer());if(wav.toString('ascii',0,4)!=='RIFF'||wav.toString('ascii',8,12)!=='WAVE')throw Error('Invalid Piper WAV');row.firstWavReadyMs=performance.now()-start;row.sentenceTtsMs=performance.now()-s;row.firstAudioHeardMs=null;})().catch(e=>{row.ttsError=e.message;});}}};
 const r=await request(port,'/v1/chat/completions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({messages:[{role:'system',content:"You are Ahmed's local assistant. Be accurate and concise. Follow the user's requested format and language. No markdown unless requested."},{role:'user',content:item.prompt}],stream:true,cache_prompt:false,max_tokens:96,temperature:0.3,min_p:0.15,repeat_penalty:1.05,seed:42,timings:true,chat_template_kwargs:{enable_thinking:false},stream_options:{include_usage:true}})});
 if(!(r.headers.get('content-type')||'').includes('text/event-stream'))throw Error('Expected SSE');
 const timer=setInterval(()=>emit(chunker.push('',Date.now())),200);
 const consume=e=>{if(e==='[DONE]')return;const x=JSON.parse(e);if(x.error)throw Error(JSON.stringify(x.error));if(x.timings)row.serverTimings=x.timings;if(x.usage)row.usage=x.usage;const v=x.choices?.[0]?.delta?.content;if(v){if(row.firstTextMs==null)row.firstTextMs=performance.now()-start;text+=v;emit(chunker.push(v,Date.now()));}if(x.choices?.[0]?.finish_reason)row.finishReason=x.choices[0].finish_reason;};
 try{for await(const b of r.body){if(memoryViolation)throw Error(memoryViolation);for(const e of parser.push(b))consume(e);}for(const e of parser.push(undefined,true))consume(e);emit(chunker.push('',Date.now(),true));row.totalMs=performance.now()-start;row.reply=text;await ttsPromise;if(!text.trim())throw Error('Empty model answer');try{row.after=snapshot(ownedPid);}catch(e){row.memorySnapshotError=e.message;}return row;}finally{clearInterval(timer);}
}
async function launch(context){
 ctx=context;const before=snapshot();if(before.memAvailableKiB<4*1024*1024)throw Error('Less than 4GiB available; leaving original services untouched rather than forcing another engine');
 const existing=sh(`if [ -f ${trial}/run.pid ]; then p=$(cat ${trial}/run.pid); kill -0 "$p" 2>/dev/null && echo live || echo stale; else echo absent; fi`);if(existing==='live')throw Error('Existing candidate process found; not replacing it');
 const cmd=`setsid taskset f0 ${base}/llama-server -m ${remote} --host 127.0.0.1 --port 8084 -np 1 -t 4 -tb 4 --cpu-range 4-7 --cpu-strict 1 --cpu-range-batch 4-7 --cpu-strict-batch 1 -c ${context} --flash-attn on -ngl 0 --no-mmproj --temp 0.3 --min-p 0.15 --repeat-penalty 1.05`;
 const start=performance.now();sh(`${cmd} > ${trial}/qwen-${context}.log 2>&1 < /dev/null & echo $! > ${trial}/run.pid`);ownedPid=Number(sh(`cat ${trial}/run.pid`));if(!Number.isInteger(ownedPid)||ownedPid<=0)throw Error('Invalid candidate PID');
 const launched={contextTokens:context,pid:ownedPid,command:cmd,before};report.launches.push(launched);save();
 for(let k=0;k<120;k++){try{const h=await health(8084);launched.processStartToHealthMs=performance.now()-start;launched.health=h;launched.after=snapshot(ownedPid);console.log('Qwen ready',context,Math.round(launched.processStartToHealthMs),'ms');return;}catch(e){const alive=sh(`kill -0 ${ownedPid} 2>/dev/null && echo yes || echo no`);if(alive==='no')throw Error('Candidate exited before health: '+sh(`tail -35 ${trial}/qwen-${context}.log`));if(performance.now()-start>120000)throw Error('Candidate health deadline exceeded');await sleep(1000);}}
 throw Error('Candidate did not become ready');
}
try{
 report.initialNetwork=network();report.before=snapshot();report.initialServiceState=sh(`sh ${base}/start.sh status`);report.build=sh(`cat ${base}/build-id.txt`);report.originalPids=Object.fromEntries(['voice','vision','tts','asr'].map(n=>[n,sh(`cat ${base}/run/${n}.pid`)]));report.runtime=sh(`${base}/llama-server --version; sha256sum ${base}/llama-server`);report.initialUiHashes=sh(`sha256sum ${base}/webui/index.html ${base}/webui/theme.css ${base}/webui/app.js ${base}/webui/core.js ${base}/webui/glass-art.webp ${base}/start.sh`);save();
 if(!fs.existsSync(weight)||fs.statSync(weight).size!==meta.bytes||await hash(weight)!==meta.sha256)throw Error('Candidate local size/hash not verified');
 sh(`mkdir -p ${trial}`);const current=sh(`if [ -f ${remote} ]; then sha256sum ${remote}; fi`);
 if(!current.startsWith(meta.sha256)){console.log('Staging verified Qwen to the phone');dev('push',weight,remote+'.part');const actual=sh(`sha256sum ${remote}.part`);if(!actual.startsWith(meta.sha256))throw Error('Phone staged model hash mismatch');sh(`mv ${remote}.part ${remote}`);}
 report.phoneWeight={path:remote,sha256:sh(`sha256sum ${remote}`).split(/\s/)[0],bytes:Number(sh(`stat -c %s ${remote}`))};if(report.phoneWeight.sha256!==meta.sha256||report.phoneWeight.bytes!==meta.bytes)throw Error('Phone model verification failed');
 for(const p of [8080,8081,8082,8083,8084]){ports[p]=Number(dev('forward','tcp:0',`tcp:${p}`));report.forwards.push(ports[p]);}
 report.initialHealth=[];for(const p of [8080,8081,8082,8083])report.initialHealth.push(await health(p));
 if(report.initialNetwork.wifi==='1')sh('svc wifi disable');if(report.initialNetwork.mobileData==='1')sh('svc data disable');await sleep(1500);report.testNetwork=network();if(report.testNetwork.wifi!=='0'||report.testNetwork.mobileData!=='0')throw Error('Failed to establish offline phone state');save();
 await launch(2048);
 monitor=setInterval(()=>{try{const s=snapshot(ownedPid);report.memorySamples.push(s);if(s.memAvailableKiB<1024*1024)memoryViolation='Available RAM fell below 1GiB: stopping the isolated trial';}catch(e){report.monitorError=e.message;}},2500);
 for(let i=0;i<prompts.length;i++){for(const p of (i%2?[8084,8080]:[8080,8084])){const row=await infer(p,prompts[i],i===0||i===2);report.records.push(row);console.log(row.model,row.id,Math.round(row.firstTextMs)+'ms',row.reply);save();await sleep(350);}}
 clearInterval(monitor);monitor=null;stopOwned();await sleep(2500);
 if(!memoryViolation){await launch(4096);for(const item of prompts.slice(0,3)){report.records.push(await infer(8084,item,false));save();}stopOwned();}
 report.success=true;
}catch(e){report.success=false;report.error=e.stack;console.error(e);process.exitCode=1;}finally{
 if(monitor)clearInterval(monitor);
 try{stopOwned();report.candidateStopped=true;}catch(e){report.cleanupError=e.message;process.exitCode=1;}
 for(const c of report.launches){try{const text=sh(`cat ${trial}/qwen-${c.contextTokens}.log`);fs.writeFileSync(path.join(root,`review/${stem}-${c.contextTokens}-phone.log`),text);c.log=path.join(root,`review/${stem}-${c.contextTokens}-phone.log`);}catch(e){c.logError=e.message;}}
 try{if(report.initialNetwork?.wifi==='1')sh('svc wifi enable');if(report.initialNetwork?.mobileData==='1')sh('svc data enable');await sleep(1200);report.restoredNetwork=network();report.finalServiceState=sh(`sh ${base}/start.sh status`);report.finalPids=Object.fromEntries(['voice','vision','tts','asr'].map(n=>[n,sh(`cat ${base}/run/${n}.pid`)]));report.originalPidsPreserved=JSON.stringify(report.originalPids)===JSON.stringify(report.finalPids);report.finalUiHashes=sh(`sha256sum ${base}/webui/index.html ${base}/webui/theme.css ${base}/webui/app.js ${base}/webui/core.js ${base}/webui/glass-art.webp ${base}/start.sh`);report.uiHashesPreserved=report.initialUiHashes===report.finalUiHashes;report.finalHealth=[];for(const p of [8080,8081,8082,8083])report.finalHealth.push(await health(p));report.finalMemory=snapshot();}catch(e){report.restoreError=e.message;process.exitCode=1;}
 for(const p of Object.values(ports)){try{dev('forward','--remove',`tcp:${p}`);}catch{}}
 report.finishedAt=new Date().toISOString();save();console.log(`Saved ${output}; success=${report.success}; original services preserved=${report.originalPidsPreserved}`);
}
