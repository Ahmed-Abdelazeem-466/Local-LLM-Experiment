import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';import {execFileSync} from 'node:child_process';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),mode=process.argv[2]||'inspect',adbPath=process.env.ADB_PATH||'C:\\Users\\HP\\platform-tools\\adb.exe';
const adb=(...a)=>execFileSync(adbPath,['-P',process.env.ADB_PORT||'5038',...a],{encoding:'utf8',timeout:30000,windowsHide:true});
const devices=adb('devices').split(/\r?\n/).map(x=>x.match(/^(\S+)\s+device\s*$/)?.[1]).filter(Boolean);if(devices.length!==1)throw Error('Exactly one phone required');const dev=(...a)=>adb('-s',devices[0],...a),sh=s=>dev('shell',s).trim();
const network=()=>({wifi:sh('settings get global wifi_on'),mobileData:sh('settings get global mobile_data'),airplane:sh('settings get global airplane_mode_on')});
const report={at:new Date().toISOString(),scope:'Real phone Chrome UI; playback timing is software onset, not human heard.',mode,initialNetwork:network(),events:[]};let port,ws;const pending=new Map();let next=0;const offline=process.argv.includes('--offline');const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function rpc(method,params={}){return new Promise((resolve,reject)=>{const id=++next,t=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout '+method));},120000);pending.set(id,{resolve:x=>{clearTimeout(t);resolve(x)},reject:e=>{clearTimeout(t);reject(e)}});ws.send(JSON.stringify({id,method,params}));});}
async function evaluate(expression){const r=await rpc('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true,userGesture:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result?.value;}
try{
 port=Number(dev('forward','tcp:0','localabstract:chrome_devtools_remote').trim());const tabs=await(await fetch(`http://127.0.0.1:${port}/json`)).json(),tab=tabs.find(t=>t.type==='page'&&t.url.startsWith('http://127.0.0.1:8080'));if(!tab)throw Error('Open http://127.0.0.1:8080 in phone Chrome first');
 ws=new WebSocket(tab.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});ws.onmessage=event=>{const obj=JSON.parse(event.data);if(obj.id){const p=pending.get(obj.id);pending.delete(obj.id);if(p){if(obj.error)p.reject(Error(JSON.stringify(obj.error)));else p.resolve(obj.result);}}else if(obj.method==='Runtime.exceptionThrown')report.events.push(obj);};await rpc('Runtime.enable');
 if(mode==='reload'){await rpc('Page.reload',{ignoreCache:true});await sleep(1200);}
 if(offline){if(report.initialNetwork.wifi==='1')sh('svc wifi disable');if(report.initialNetwork.mobileData==='1')sh('svc data disable');await sleep(1200);}report.testNetwork=network();
 if(offline&&(report.testNetwork.wifi!=='0'||report.testNetwork.mobileData!=='0'))throw Error('Offline state not achieved');
 report.page=await evaluate(`({url:location.href,title:document.title,ready:document.readyState,build:window.assistantAudit?.build,bodyText:document.body.innerText.slice(0,2400),secure:window.isSecureContext,audio:!!window.AudioContext,mic:!!navigator.mediaDevices?.getUserMedia})`);
 if(mode==='text'){report.result=await evaluate(`(async()=>{await ensureAudioContext();await sendMessage('What is nineteen plus twenty three?');await window.assistantAudit.waitAudio();return{state:window.assistantAudit.getState(),metric:window.assistantAudit.metrics.at(-1),answer:messages.at(-1)?.content}})()`);}
 if(mode==='fixture'){report.result=await evaluate(`(async()=>{await ensureAudioContext();const input=await fetch('http://127.0.0.1:8082/tts',{method:'POST',headers:{'Content-Type':'text/plain'},body:'What is two plus two?'});if(!input.ok)throw Error('TTS input '+input.status);const b=await audioCtx.decodeAudioData(await input.arrayBuffer());const wav=AssistantCore.wav(AssistantCore.downsample(b.getChannelData(0),b.sampleRate));await window.assistantAudit.transcribeFixture(wav);await window.assistantAudit.waitAudio();return{state:window.assistantAudit.getState(),metric:window.assistantAudit.metrics.at(-1),answer:messages.at(-1)?.content}})()`);}
 if(mode==='metrics')report.metrics=await evaluate('window.assistantAudit.metrics');
 if(mode==='live'){
  if(!offline)throw Error('Live acceptance requires --offline');
  report.scope='Live phone microphone -> local Whisper -> LFM2 -> Piper; speech end is RMS VAD-estimated, heard time is a human button tap including reaction time.';
  report.live={required:20,completed:0,networkSamples:[],turns:[],timeoutSeconds:600};
  await rpc('Page.bringToFront');
  await evaluate(`(async()=>{cancelCurrent();useTextMode();window.__liveKnown=new WeakSet(window.assistantAudit.metrics);await startLiveCall();let e=document.getElementById('liveAuditCounter');if(!e){e=document.createElement('div');e.id='liveAuditCounter';e.style.cssText='padding:10px;color:white;font-size:16px';document.querySelector('.call-center').appendChild(e);}e.textContent='Live acceptance: 0 / 20 heard turns';return true})()`);
  const deadline=Date.now()+600000;let iteration=0,lastCount=-1;const dir=path.join(root,'review','phone');fs.mkdirSync(dir,{recursive:true});
  while(Date.now()<deadline){
   report.live.turns=await evaluate(`window.assistantAudit.metrics.filter(m=>!window.__liveKnown.has(m))`);
   report.live.completed=report.live.turns.filter(m=>m.speechEndKind==='microphone RMS VAD estimate'&&m.firstAudioHeard!=null&&m.asrDone!=null&&m.firstText!=null&&m.firstSentenceReady!=null&&m.firstAudioRendered!=null&&!m.error&&!m.audioError).length;
   if(iteration++%15===0)report.live.networkSamples.push({at:new Date().toISOString(),...network()});
   if(report.live.completed!==lastCount){lastCount=report.live.completed;console.log(`Live heard turns: ${lastCount}/20`);await evaluate(`document.getElementById('liveAuditCounter').textContent='Live acceptance: ${lastCount} / 20 heard turns'`);}
   fs.writeFileSync(path.join(dir,'browser-live-progress.json'),JSON.stringify(report,null,2));
   if(report.live.completed>=20)break;await sleep(1000);
  }
  report.live.networkSamples.push({at:new Date().toISOString(),...network()});
  report.live.offlineAtEverySample=report.live.networkSamples.every(x=>x.wifi==='0'&&x.mobileData==='0');
  report.live.complete=report.live.completed>=20&&report.live.offlineAtEverySample;
  await evaluate('endLiveCall()');
 }
 report.success=!!report.page.build&&!report.result?.metric?.error&&!report.result?.metric?.audioError&&(!['text','fixture'].includes(mode)||report.result?.metric?.firstAudioRendered!=null)&&(mode!=='live'||report.live.complete);
}catch(e){report.error=e.stack;report.success=false;process.exitCode=1;}finally{
 if(mode==='live'&&ws?.readyState===1){try{await evaluate('cancelCurrent()');}catch{}}
 if(ws)ws.close();if(port){try{dev('forward','--remove',`tcp:${port}`);}catch{}}
 if(offline){try{if(report.initialNetwork.wifi==='1')sh('svc wifi enable');if(report.initialNetwork.mobileData==='1')sh('svc data enable');report.restoredNetwork=network();}catch(e){report.networkRestoreError=e.message;}}
 const dir=path.join(root,'review','phone');fs.mkdirSync(dir,{recursive:true});const out=path.join(dir,`browser-${mode}.json`);fs.writeFileSync(out,JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));if(!report.success)process.exitCode=1;
}
