import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const adbPath=process.env.ADB_PATH||'C:\\Users\\HP\\platform-tools\\adb.exe';
const adb=(...a)=>execFileSync(adbPath,['-P',process.env.ADB_PORT||'5038',...a],{encoding:'utf8',timeout:30000,windowsHide:true});
const devices=adb('devices').split(/\r?\n/).map(x=>x.match(/^(\S+)\s+device\s*$/)?.[1]).filter(Boolean);
if(devices.length!==1)throw Error('Exactly one connected phone required');
const dev=(...a)=>adb('-s',devices[0],...a);
const network=()=>Object.fromEntries([['wifi','wifi_on'],['mobileData','mobile_data'],['airplane','airplane_mode_on']].map(([k,v])=>[k,dev('shell',`settings get global ${v}`).trim()]));
const report={at:new Date().toISOString(),scope:'UI-only DOM geometry fixtures in actual Android Chrome via ADB/CDP. Emulated CSS viewport sizes are stress tests, not additional physical devices. No model requests, microphone capture, or timing measurements are performed.',screenshots:'Skipped at the user\'s request; no screen capture or foreground-app switching.',initialNetwork:network(),cases:[],events:[]};
let port,ws,next=0;const pending=new Map();
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function rpc(method,params={}){return new Promise((resolve,reject)=>{const id=++next,t=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout: '+method));},30000);pending.set(id,{resolve:r=>{clearTimeout(t);resolve(r)},reject:e=>{clearTimeout(t);reject(e)}});ws.send(JSON.stringify({id,method,params}));});}
async function evaluate(expression){const r=await rpc('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result?.value;}
const shortAnswer='I can help with quick questions, short drafts, and selected photos. My text, speech, and image models run on this phone.';
const longAnswer=('A long reply should stay readable without moving the controls. This UI uses normal text flow, generous spacing, and a separate scrolling conversation area.\n\n').repeat(18)+'Unbroken-token test: '+('longword').repeat(45);
const timing='Qwen example layout fixture | first text: 1234 ms | first playback: 3456 ms from speech end | heard: not measured | software playback is not a human-heard measurement | '+('long-timing-token').repeat(20);
let reference,mayReload=false;
try{
  port=Number(dev('forward','tcp:0','localabstract:chrome_devtools_remote').trim());
  const tabs=await(await fetch(`http://127.0.0.1:${port}/json`)).json(),tab=tabs.find(t=>t.type==='page'&&t.url.startsWith('http://127.0.0.1:8080'));
  if(!tab)throw Error('Existing phone Chrome localhost:8080 tab required');
  ws=new WebSocket(tab.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
  ws.onmessage=e=>{const x=JSON.parse(e.data);if(x.id){const p=pending.get(x.id);pending.delete(x.id);if(p){if(x.error)p.reject(Error(JSON.stringify(x.error)));else p.resolve(x.result);}}else if(x.method==='Runtime.exceptionThrown')report.events.push(x);};
  await rpc('Runtime.enable');await rpc('Page.enable');const active=await evaluate("typeof assistantAudit==='undefined'?null:assistantAudit.getState()");if(active&&(active.activeId||active.ttsPlaying||active.isRecording))throw Error('Active user turn; not reloading');mayReload=true;await rpc('Page.reload',{ignoreCache:true});await sleep(700);
  report.original=await evaluate(`({width:innerWidth,height:innerHeight,dpr:devicePixelRatio,build:assistantAudit.build,state:assistantAudit.getState(),css:getComputedStyle(document.body).backgroundColor})`);
  if(report.original.build!=='qwen-local-v15')throw Error('Unexpected UI build');
  if(report.original.state.isRecording||report.original.state.activeId||report.original.state.ttsPlaying)throw Error('User activity in progress; UI audit will not interrupt it');
  const refPath=path.join(root,'llama.cpp','ui','apps','chat','tests','stories','fixtures','assets','1.jpg');
  reference='data:image/jpeg;base64,'+fs.readFileSync(refPath).toString('base64');
  report.screenCapability=await evaluate("({displayMedia:typeof navigator.mediaDevices?.getDisplayMedia,secureContext:isSecureContext,screenHelper:typeof ScreenTools?.open})");report.inferenceRecordsBefore=await evaluate('assistantAudit.metrics.length');
  const viewports=[{name:'actual',width:report.original.width,height:report.original.height},{name:'small',width:320,height:640},{name:'narrow',width:360,height:740},{name:'tall',width:412,height:892},{name:'short-keyboard-like',width:320,height:360},{name:'landscape',width:640,height:360},{name:'tablet',width:768,height:1024}];
  report.dialogChecks=[];await evaluate("window.__beforeLiquid=[localStorage.getItem('local-assistant-transcript-v1'),localStorage.getItem('local-assistant-timings-v1')]");
  const states=['chat','chat-long','chat-image','voice','voice-long','voice-image'];
  for(const v of viewports){
    if(v.name==='actual')await rpc('Emulation.clearDeviceMetricsOverride');else await rpc('Emulation.setDeviceMetricsOverride',{width:v.width,height:v.height,deviceScaleFactor:1,mobile:true});
    for(const state of states){
      await evaluate(`(()=>{const voice=${JSON.stringify(state.startsWith('voice'))};inCallMode=voice;callView.classList.toggle('open',voice);chatView.classList.toggle('hidden',voice);$('cameraDrawer').classList.remove('open');$('callCamWrap').classList.remove('open');document.querySelectorAll('dialog[open]').forEach(x=>x.close());document.querySelectorAll('.menu').forEach(x=>x.open=false);$('attachBar').classList.remove('show');attachedDataUrl=selectedImage=null;visualArmed=false;syncImageSelection();$('promptInput').value='';autoGrow($('promptInput'));$('callMainText').textContent=${JSON.stringify(state==='voice-long'?longAnswer:shortAnswer)};$('callUserCaption').textContent=${JSON.stringify(state==='voice-long'?'A deliberately long user caption: '+longAnswer.slice(0,400):'How can you help me offline?')};$('callPerfLine').textContent=${JSON.stringify(timing)};setCallState(${JSON.stringify(state==='voice-long'?'thinking':'listening')},${JSON.stringify(state==='voice-long'?'Transcribing locally. This deliberately long state label must wrap instead of crossing the model badge.':'Tap Speak to begin')});syncControls();$('chat').querySelectorAll('.msg,.welcome-card').forEach(x=>x.remove());const user=document.createElement('div');user.className='msg user';user.textContent='How can you help me offline?';const bot=document.createElement('div');bot.className='msg bot';const text=document.createElement('div');text.textContent=${JSON.stringify(state==='chat-long'?longAnswer:shortAnswer)};bot.appendChild(text);const m=document.createElement('div');m.className='metrics';m.style.display='block';m.textContent=${JSON.stringify(state==='chat-long'?timing:'UI preview fixture Â· not a measured model response')};bot.appendChild(m);attachMessageActions(bot,{content:text.textContent,model:'Qwen3.5-2B',thinking:'Sample step.',sources:[],totalMs:3400});$('chat').append(user,bot);if(${JSON.stringify(state.endsWith('image'))})selectPhoto({url:${JSON.stringify(reference)},w:594,h:336});document.querySelectorAll('dialog[open]').forEach(x=>x.close());if(${JSON.stringify(state==='chat-image')}){$('promptInput').value='What do you notice in this image?';autoGrow($('promptInput'));}document.querySelector('.call-center').scrollTop=0;$('chat').scrollTop=0;return true;})()`);
      await sleep(80);
      const result=await evaluate(`(()=>{
        const failures=[];const view=document.getElementById(${JSON.stringify(state.startsWith('voice')?'callView':'chatView')});const W=visualViewport?.width||innerWidth,H=visualViewport?.height||innerHeight;
        const rect=e=>{const r=e.getBoundingClientRect();return{left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height};};
        function clipped(e){let r=rect(e);for(let p=e.parentElement;p;p=p.parentElement){const s=getComputedStyle(p),b=rect(p);if(/auto|scroll|hidden|clip/.test(s.overflowX)){r.left=Math.max(r.left,b.left);r.right=Math.min(r.right,b.right);}if(/auto|scroll|hidden|clip/.test(s.overflowY)){r.top=Math.max(r.top,b.top);r.bottom=Math.min(r.bottom,b.bottom);}}r.left=Math.max(0,r.left);r.top=Math.max(0,r.top);r.right=Math.min(W,r.right);r.bottom=Math.min(H,r.bottom);return r;}
        const label=e=>e.id||e.textContent.trim().slice(0,35)||e.getAttribute('aria-label');
        const visible=[...view.querySelectorAll('button,summary')].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden');
        for(const e of visible){const r=rect(e);if(r.width<43.5||r.height<43.5)failures.push('Small touch target: '+label(e)+' '+r.width.toFixed(1)+'x'+r.height.toFixed(1));if(e.scrollWidth>e.clientWidth+2)failures.push('Control text overflow: '+label(e));}
        const controls=visible.map(e=>({e,r:clipped(e)})).filter(x=>x.r.right>x.r.left+1&&x.r.bottom>x.r.top+1);
        const scrollArea=view.querySelector(${JSON.stringify(state.startsWith('voice')?'.call-center':'#chat')});
        for(let i=0;i<controls.length;i++)for(let j=i+1;j<controls.length;j++){const a=controls[i],b=controls[j];if(a.e.contains(b.e)||b.e.contains(a.e))continue;if(scrollArea&&(scrollArea.contains(a.e)!==scrollArea.contains(b.e)))continue;if(Math.min(a.r.right,b.r.right)-Math.max(a.r.left,b.r.left)>1&&Math.min(a.r.bottom,b.r.bottom)-Math.max(a.r.top,b.r.top)>1)failures.push('Control intersection: '+label(a.e)+' / '+label(b.e));}
        const sections=${JSON.stringify(state.startsWith('voice')?['.voice-header','.call-center','.voice-footer']:['.chat-header','#chat','.composer'])}.map(s=>view.querySelector(s));
        for(let i=0;i<sections.length;i++){const r=rect(sections[i]);if(r.left<-.5||r.right>W+.5||r.top<-.5||r.bottom>H+.5)failures.push('Main region outside viewport: '+sections[i].className);}
        if(rect(sections[2]).top<rect(sections[0]).bottom-.5)failures.push('Header and footer overlap');
        const pinned=[...view.querySelectorAll('.header-actions > button,.header-actions summary,#toolsTrigger,#modelTrigger,#sendBtn,.call-dock button,.voice-heading > button,.voice-heading > .menu > summary')];
        for(const e of pinned){const r=rect(e);if(r.left<-.5||r.right>W+.5||r.top<-.5||r.bottom>H+.5)failures.push('Pinned control outside viewport: '+label(e));}
        for(const e of view.querySelectorAll('.msg,#callMainText,#callUserCaption,#callPerfLine,#callImageStatus,#asrStatus,#attachInfo,#callSubState,.model-pill')){if(e.getClientRects().length&&e.scrollWidth>e.clientWidth+2)failures.push('Text overflows horizontally: '+label(e));}
        if(view.scrollWidth>view.clientWidth+2)failures.push('Root horizontal overflow');
        const scroll=stateVoice=>stateVoice?view.querySelector('.call-center'):view.querySelector('#chat');const area=scroll(${JSON.stringify(state.startsWith('voice'))});
        return{viewport:{width:W,height:H},failures,visibleControls:visible.length,minTarget:{width:Math.min(...visible.map(e=>rect(e).width)),height:Math.min(...visible.map(e=>rect(e).height))},conversation:{clientHeight:area.clientHeight,scrollHeight:area.scrollHeight,scrollable:area.scrollHeight>area.clientHeight},footer:rect(view.querySelector(${JSON.stringify(state.startsWith('voice')?'.voice-footer':'.composer')}))};
      })()`);
      report.cases.push({sizeName:v.name,state,...result});
    }
    // Native modal sits in the top layer. Exercise both actual triggers and dismissals without opening device tools.
    const dialogProof=await evaluate(`(()=>{inCallMode=false;callView.classList.remove('open');chatView.classList.remove('hidden');const records=[];for(const [trigger,id,count] of [['toolsTrigger','toolSheet',6],['modelTrigger','modelSheet',6]]){const opener=$(trigger),d=$(id);opener.focus();opener.click();const buttons=[...d.querySelectorAll('button')].filter(x=>x.getClientRects().length),r=d.getBoundingClientRect(),W=visualViewport.width,H=visualViewport.height;const onTop=e=>{e.scrollIntoView({block:'nearest'});const q=e.getBoundingClientRect(),hit=document.elementFromPoint(q.left+q.width/2,q.top+q.height/2);return q.width>=43.5&&q.height>=43.5&&q.left>=-0.5&&q.right<=W+.5&&q.top>=-.5&&q.bottom<=H+.5&&e.contains(hit)};const fits=d.open&&r.left>=-.5&&r.top>=-.5&&r.right<=W+.5&&r.bottom<=H+.5&&buttons.length===count&&buttons.every(onTop);d.querySelector('header button').click();records.push({id,fits,closed:!d.open,focusReturned:document.activeElement===opener});}return records;})()`);
    report.dialogChecks.push({viewport:v.name,results:dialogProof});
  }
  // Native-details menus may intentionally overlay content; inspect their controls separately.
  await rpc('Emulation.setDeviceMetricsOverride',{width:320,height:640,deviceScaleFactor:1,mobile:true});
  await evaluate(`inCallMode=false;callView.classList.remove('open');chatView.classList.remove('hidden');document.querySelector('.header-actions .menu').open=true`);
  report.menu=await evaluate(`(()=>{const p=document.querySelector('.header-actions .menu-panel'),r=p.getBoundingClientRect();return{left:r.left,right:r.right,viewport:innerWidth,buttons:[...p.querySelectorAll('button')].map(e=>({width:e.getBoundingClientRect().width,height:e.getBoundingClientRect().height}))};})()`);
  if(report.menu.left<0||report.menu.right>320||report.menu.buttons.some(b=>b.width<44||b.height<44))throw Error('Menu viewport/touch target check failed');
  await evaluate(`document.querySelector('.header-actions .menu').open=false;$('modelTrigger').click();$('modelSheet').close()`);
  report.pickerSwitches=await evaluate(`(()=>{$('modelTrigger').click();$('chooseGranite').click();const granite=$('modelName').textContent==='Granite-3.1-3B'&&$('chooseGranite').getAttribute('aria-pressed')==='true'&&$('reasoningCard').hidden===true;$('modelTrigger').click();$('chooseGranite4Tiny').click();const g4=$('modelName').textContent==='Granite-4.0-H-Tiny'&&$('chooseGranite4Tiny').getAttribute('aria-pressed')==='true'&&$('reasoningCard').hidden===true;$('modelTrigger').click();$('chooseLfm8b').click();const lfm=$('modelName').textContent==='LFM2-8B-A1B'&&$('chooseLfm8b').getAttribute('aria-pressed')==='true'&&$('reasoningCard').hidden===true;$('modelTrigger').click();$('chooseQwen4').click();const large=$('modelName').textContent==='Qwen3-4B'&&$('reasoningCard').hidden===true;$('modelTrigger').click();$('chooseQwen35').click();clearTimeout(warmTimer);warmTimer=null;return granite&&g4&&lfm&&large&&$('modelName').textContent==='Qwen3.5-2B'&&$('chooseQwen35').getAttribute('aria-pressed')==='true'&&$('reasoningCard').hidden===false&&!$('modelSheet').open&&!document.getElementById('chooseVision')})()`);
  report.voiceControls=await evaluate(`(()=>{inCallMode=true;callView.classList.add('open');chatView.classList.add('hidden');const dock=[...document.querySelectorAll('.call-dock button')].map(b=>b.id);$('voiceTrigger').click();const voicePicker=$('voiceSheet').open&&!!$('voice_kokoro_1');closeSheet('voiceSheet');$('voiceCameraBtn').click();const image=$('voiceImageSheet').open&&!!$('callAskImageBtn');closeSheet('voiceImageSheet');showSheet('voiceTimingSheet');const timing=$('voiceTimingSheet').open;closeSheet('voiceTimingSheet');return {dock,image,timing,voicePicker};})()`);
  report.localApk=await evaluate(`(async()=>{const r=await fetch('LocalScreenTutor.apk',{cache:'no-store'});const b=await r.arrayBuffer();const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');return {status:r.status,bytes:b.byteLength,sha256:hash};})()`);
    report.inferenceRecordsAfter=await evaluate('assistantAudit.metrics.length');
  report.noInferenceAdded=report.inferenceRecordsAfter===report.inferenceRecordsBefore;
  report.passed=report.cases.filter(c=>!c.failures.length).length;report.total=report.cases.length;
  const expectedApkHash=JSON.parse(fs.readFileSync(path.join(root,'review','deployment.json'),'utf8').replace(/^\uFEFF/,'')).Files.find(x=>x.Target==='webui/LocalScreenTutor.apk').Hash;
  report.dialogsPassed=report.dialogChecks.flatMap(x=>x.results).filter(x=>x.fits&&x.closed&&x.focusReturned).length;report.storageUnchanged=await evaluate("JSON.stringify(window.__beforeLiquid)===JSON.stringify([localStorage.getItem('local-assistant-transcript-v1'),localStorage.getItem('local-assistant-timings-v1')])");report.success=report.localApk.sha256===expectedApkHash&&report.voiceControls.image&&report.voiceControls.timing&&report.voiceControls.dock.length===4&&report.passed===report.total&&report.noInferenceAdded&&!report.events.length&&report.dialogsPassed===14&&report.pickerSwitches&&report.storageUnchanged;
}catch(e){report.error=e.stack;report.success=false;}finally{
  if(mayReload&&ws?.readyState===1){try{await rpc('Emulation.clearDeviceMetricsOverride');await rpc('Page.reload',{ignoreCache:true});report.pageRestored=true;}catch(e){report.restoreError=e.message;report.success=false;}}
  if(ws)ws.close();if(port){try{dev('forward','--remove',`tcp:${port}`);}catch{}}
  report.finalNetwork=network();report.networkUnchanged=JSON.stringify(report.initialNetwork)===JSON.stringify(report.finalNetwork);
  report.success=!!report.success&&report.networkUnchanged;
  fs.writeFileSync(path.join(root,'review','qwen-ui-layout.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify({success:report.success,passed:report.passed,total:report.total,dialogsPassed:report.dialogsPassed,storageUnchanged:report.storageUnchanged,original:report.original,failures:report.cases.filter(c=>c.failures.length).map(c=>({viewport:c.viewport,state:c.state,failures:c.failures})),error:report.error,networkUnchanged:report.networkUnchanged,pageRestored:report.pageRestored},null,2));
  if(!report.success)process.exitCode=1;
}

