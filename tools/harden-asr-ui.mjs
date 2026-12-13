import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),file=path.join(root,'webui','app.js');let s=fs.readFileSync(file,'utf8');
function change(a,b){if(s.includes(b))return;if(!s.includes(a))throw Error('Patch context missing: '+a.slice(0,80));s=s.replace(a,b);}
change("function syncControls(){sendBtn.textContent=activeTurn||ttsPlaying?'Stop':'Send';sendBtn.classList.toggle('stop',!!(activeTurn||ttsPlaying));", "function syncControls(){sendBtn.textContent=activeTurn||ttsPlaying||asrAbort?'Stop':'Send';sendBtn.classList.toggle('stop',!!(activeTurn||ttsPlaying||asrAbort));");
change("function onSendClick(){if(activeTurn||ttsPlaying)","function onSendClick(){if(activeTurn||ttsPlaying||asrAbort)");
change("if(activeTurn||ttsPlaying){cancelCurrent();return;}if(capture)","if(activeTurn||ttsPlaying||asrAbort){cancelCurrent();return;}if(capture)");
change("if(activeTurn||ttsPlaying)cancelCurrent();await startCapture(false)","if(activeTurn||ttsPlaying||asrAbort)cancelCurrent();await startCapture(false)");
change("asrOnline=asr;$('statusDot')", "asrOnline=asr;$('statusDot')");
change("$('asrStatus').textContent=asr?'Local Whisper ASR ready':'Local ASR unavailable; keyboard still works'", "$('asrStatus').textContent=asrAbort?'Transcribing locally…':asr?'Local Whisper ASR ready':'Local ASR unavailable; keyboard still works'");
change("asrAbort=controller;try{if(fromCall)","asrAbort=controller;syncControls();if($('asrStatus'))$('asrStatus').textContent='Transcribing locally…';try{if(fromCall)");
change("if(epoch===captureEpoch){notice('Local transcription error: '+e.message)","if(epoch===captureEpoch){metrics.error='Local ASR: '+e.message;metrics.failedAt=performance.now();metricsLog.push(metrics);if(metricsLog.length>200)metricsLog.shift();saveTimings();notice('Local transcription error: '+e.message)");
change("finally{if(asrAbort===controller)asrAbort=null;}}", "finally{if(asrAbort===controller)asrAbort=null;syncControls();void checkAllServices();}}");
const helper="function saveTimings(){try{localStorage.setItem('local-assistant-timings-v1',JSON.stringify(metricsLog));}catch(e){console.warn('Timings not saved',e.message);}}\nfunction restoreTimings(){try{const a=JSON.parse(localStorage.getItem('local-assistant-timings-v1')||'[]');if(Array.isArray(a))metricsLog.push(...a.filter(x=>x&&typeof x==='object').slice(-200));}catch(e){console.warn('Timings unavailable',e.message);}}\n";
if(!s.includes('function saveTimings()'))s=s.replace('function renderMetrics(t){',helper+'function renderMetrics(t){');
change("t.stageDurations=stages;if(t.metricsEl)","t.stageDurations=stages;saveTimings();if(t.metricsEl)");
change("restoreHistory();void checkAllServices();", "restoreHistory();restoreTimings();void checkAllServices();");
fs.writeFileSync(file,s);console.log('ASR controls, error evidence and timing persistence patched.');
