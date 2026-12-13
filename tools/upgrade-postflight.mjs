import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const dir=new URL('../review/',import.meta.url), read=name=>JSON.parse(fs.readFileSync(new URL(name,dir),'utf8').replace(/^\uFEFF/,''));
const manifest=read('deployment.json'),trial=read('granite-phone-results.json');
if(!trial.finishedAt || !trial.candidateStopped || !trial.restoredNetwork) throw Error('Wait for Granite cleanup before the postflight');
const serial='10JG3Q00CL00069', base='/data/local/tmp/v70ai';
const adb=(...a)=>execFileSync(process.env.ADB_PATH||'C:\\Users\\HP\\platform-tools\\adb.exe',['-P','5038','-s',serial,...a],{encoding:'utf8',timeout:90000,windowsHide:true}).trim();
const sh=s=>adb('shell',s);
const report={at:new Date().toISOString(),build:manifest.BuildId,health:{},pids:{},files:[]};
async function portQuery(port,routes){const f=adb('forward','tcp:0','tcp:'+port);if(!/^\d+$/.test(f))throw Error('Unexpected forwarding port');try{const out={};for(const route of routes){const r=await fetch('http://127.0.0.1:'+f+route,{signal:AbortSignal.timeout(6000)});out[route]={status:r.status,body:await r.json()};}return out;}finally{adb('forward','--remove','tcp:'+f);}}
for(const n of [8080,8081,8082,8083,8086]){const q=await portQuery(n,(n===8080||n===8081)?['/health','/models']:['/health']);report.health[n]=q['/health'].status;if(n===8080&&q['/models'])report.models=q['/models'].body.data.map(m=>({id:m.id,status:m.status.value}));if(n===8081&&q['/models'])report.visionModels=q['/models'].body.data.map(m=>({id:m.id,status:m.status.value}));if(n===8082)report.kokoroAvailable=q['/health'].body?.kokoroAvailable===true;}
report.launcherStatus=sh(`sh ${base}/start.sh status`);
for(const m of report.launcherStatus.matchAll(/(voice|vision|tts|asr|lookup) PID (\d+) running/g))report.pids[m[1]]=Number(m[2]);
report.lfmAbsent=sh(`test ! -e ${base}/models/lfm2-1.2b.gguf && echo yes`) === 'yes';
report.granitePidfileAbsent=sh(`test ! -f ${base}/experiments/granite-3.1-3b-a800m/run.pid && echo yes`) === 'yes';
report.graniteListenerAbsent=!sh('cat /proc/net/tcp /proc/net/tcp6 | grep -i ":1F94 " | grep " 0A " || true').trim();
report.companionInstalled=sh('pm list packages local.ahmed.screen').includes('package:local.ahmed.screen');
report.radios={wifi:sh('settings get global wifi_on'),mobileData:sh('settings get global mobile_data'),airplane:sh('settings get global airplane_mode_on')};
for(const f of manifest.Files){if(!/^[\w./-]+$/.test(f.Target)||f.Target.includes('..'))throw Error('Unexpected manifest path');const hash=sh(`sha256sum ${base}/${f.Target}`).split(/\s+/)[0];report.files.push({target:f.Target,hash,match:hash===f.Hash});}
report.ok=Object.values(report.health).every(n=>n===200)&&report.models.filter(m=>m.status==='loaded').map(m=>m.id).join()==='qwen35'&&report.models.some(m=>m.id==='qwen4'&&m.status==='unloaded')&&report.models.some(m=>m.id==='granite'&&m.status==='unloaded')&&report.visionModels.filter(m=>m.status==='loaded').map(m=>m.id).join()==='smolvlm2'&&report.visionModels.some(m=>m.id==='qwen3vl4b'&&m.status==='unloaded')&&report.kokoroAvailable&&report.companionInstalled&&report.launcherStatus.includes(manifest.BuildId)&&['voice','vision','tts','asr','lookup'].every(k=>report.pids[k]>0)&&report.lfmAbsent&&report.granitePidfileAbsent&&report.graniteListenerAbsent&&Object.keys(report.radios).every(k=>report.radios[k]===trial.initialNetwork[k])&&report.files.every(f=>f.match);
fs.writeFileSync(new URL('upgrade-postflight.json',dir),JSON.stringify(report,null,2)+'\n');console.log(report);if(!report.ok)process.exitCode=1;
