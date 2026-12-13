import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const median=a=>{a=a.filter(Number.isFinite).sort((a,b)=>a-b);return a.length?(a[(a.length-1)>>1]+a[a.length>>1])/2:null;};
const result={at:new Date().toISOString(),scope:'Request-start phone API measurements, not live speech-end or physical heard-audio acceptance. Different short tasks, not repeated trials or broad accuracy benchmarks.',trials:[]};
for(const stem of ['qwen','qwen35']){
 const file=path.join(root,'review',stem+'-phone-results.json');if(!fs.existsSync(file))continue;
 const r=JSON.parse(fs.readFileSync(file,'utf8'));
 const t={source:file,model:r.model,success:r.success,error:r.error,candidateStopped:r.candidateStopped,originalPidsPreserved:r.originalPidsPreserved,uiHashesPreserved:r.uiHashesPreserved,initialNetwork:r.initialNetwork,testNetwork:r.testNetwork,restoredNetwork:r.restoredNetwork,finalHealth:r.finalHealth,cleanupError:r.cleanupError,restoreError:r.restoreError,groups:[],launches:r.launches};
 const keys=[...new Set(r.records.map(x=>x.model+'@'+x.contextTokens))];
 for(const key of keys){const rows=r.records.filter(x=>x.model+'@'+x.contextTokens===key);t.groups.push({key,n:rows.length,medianFirstTextMs:median(rows.map(x=>x.firstTextMs)),medianTotalMs:median(rows.map(x=>x.totalMs)),medianGenerationTokensPerSecond:median(rows.map(x=>x.serverTimings?.predicted_per_second)),medianPromptTokensPerSecond:median(rows.map(x=>x.serverTimings?.prompt_per_second)),wavReadyMeasurements:rows.filter(x=>x.firstWavReadyMs!=null).map(x=>({id:x.id,firstSentenceMs:x.firstSentenceMs,firstWavReadyMs:x.firstWavReadyMs,sentenceTtsMs:x.sentenceTtsMs})),answers:rows.map(x=>({id:x.id,reply:x.reply,expected:x.expected,firstTextMs:x.firstTextMs,totalMs:x.totalMs,finishReason:x.finishReason,usage:x.usage,serverTimings:x.serverTimings}))});}
 const samples=[...(r.memorySamples||[]),...r.records.map(x=>x.after),...r.launches.flatMap(x=>[x.before,x.after])].filter(Boolean);
 t.measuredCandidateMemory={maxHwmKiB:Math.max(0,...samples.map(x=>x.hwmKiB||0)),maxRssKiB:Math.max(0,...samples.map(x=>x.rssKiB||0)),minAvailableKiB:Math.min(...samples.map(x=>x.memAvailableKiB).filter(x=>x>0)),maxProcessSwapKiB:Math.max(0,...samples.map(x=>x.processSwapKiB||0)),maxBatteryTemperatureC:Math.max(0,...samples.map(x=>x.batteryTemperatureC||0))};result.trials.push(t);
}
fs.writeFileSync(path.join(root,'review/qwen-comparison-summary.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
