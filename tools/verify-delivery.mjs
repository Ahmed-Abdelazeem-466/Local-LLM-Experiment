import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=name=>fs.readFileSync(path.join(root,name),'utf8').replace(/^\uFEFF/,'');
const json=name=>JSON.parse(read(name));
const evidence=name=>json(`review/${name}.json`);
const ui=evidence('qwen-ui-layout'),rt=evidence('qwen-runtime-smoke'),ret=evidence('lfm-retirement'),g=evidence('granite-phone-results'),f=evidence('frontend-regression-results'),a=evidence('granite-asset'),d=evidence('deployment'),post=evidence('upgrade-postflight'),net=evidence('phone-lookup-smoke'),bench=evidence('final-phone-benchmarks');
const vision=['smol','vl4','vl2'].map(id=>evidence('vision-match-'+id));
const log=read('MANUS_WORK_LOG.md'),report=read('PHONE_UPGRADE_RESULTS.md');
const launcher=read('start_on_phone.sh').trim(),embedded=[...log.matchAll(/```sh\r?\n([\s\S]*?)\r?\n```/g)].at(-1)?.[1]?.trim();
const files=d.Files.map(f=>({target:f.Target,local:crypto.createHash('sha256').update(fs.readFileSync(path.join(root,f.Local))).digest('hex')===f.Hash,phone:post.files.some(x=>x.target===f.Target&&x.hash===f.Hash&&x.match)}));
const median=vs=>{let a=vs.toSorted((x,y)=>x-y);return (a[(a.length-1)>>1]+a[a.length>>1])/2;};
const offline=r=>r.wifi==='0'&&r.mobileData==='0';
const same=(a,b)=>Object.keys(a).every(k=>a[k]===b[k]);
const medianFirst=median(g.records.map(r=>r.firstTextMs))/1000,medianTotal=median(g.records.map(r=>r.totalMs))/1000,rate=median(g.records.map(r=>r.serverTimings.predicted_per_second));
const ids=['spoken-math','numeric-math','fact','extraction','grounded','logic','writing','arabic'];
const checks={
 phone:post.ok&&post.build===d.BuildId&&[8080,8081,8082,8083,8086].every(p=>post.health[p]===200)&&post.models.filter(x=>x.status==='loaded').map(x=>x.id).join()==='qwen35'&&post.models.some(x=>x.id==='granite')&&post.visionModels?.filter(x=>x.status==='loaded').map(x=>x.id).join()==='smolvlm2'&&post.visionModels?.some(x=>x.id==='qwen3vl4b')&&post.kokoroAvailable&&post.companionInstalled,
 deployment:files.length===16&&new Set(files.map(x=>x.target)).size===16&&files.every(x=>x.local&&x.phone),
 ui:ui.success&&ui.passed===42&&ui.total===42&&ui.dialogsPassed===14&&ui.pickerSwitches&&ui.storageUnchanged&&ui.noInferenceAdded&&ui.pageRestored&&ui.networkUnchanged&&ui.screenshots.startsWith('Skipped'),
 frontend:f.passed===f.total&&f.total>=38&&f.results.length===f.total&&f.results.every(x=>x.passed),
 qwen:rt.ok&&rt.cases.map(x=>x.loaded.join()).join()==='qwen35,qwen4,qwen35'&&rt.cases.every(x=>x.loaded[0]===x.model&&x.piper.wav&&x.piper.bytes>44),
 retirement:ret.hostRemoved&&ret.phoneAbsent&&post.lfmAbsent&&!fs.existsSync(ret.file),
 granite:g.success&&g.candidateStopped&&post.granitePidfileAbsent&&g.phoneWeight.sha256===a.sha256&&g.phoneWeight.bytes===a.bytes&&offline(g.testNetwork)&&same(g.initialNetwork,g.restoredNetwork)&&same(g.initialNetwork,post.radios)&&g.records.length===8&&g.records.every((r,i)=>r.id===ids[i]&&offline(r.network)&&r.reply.trim()&&r.firstTextMs>0&&r.totalMs>=r.firstTextMs&&r.after.hwmKiB>0&&r.serverTimings.predicted_per_second>0)&&g.records.filter(r=>r.correct===true).length===6&&g.records.find(r=>r.id==='extraction').correct===null&&g.records.find(r=>r.id==='logic').correct===false,
 vision:vision.every((r,i)=>r.ok&&(i===0||r.candidateStopped)&&r.rows.length===4&&r.testNetwork.wifi_on==='0'&&r.testNetwork.mobile_data==='0'&&same(r.initialNetwork,r.restored)&&r.rows.every((x,j)=>x.phase===(j%2?'identical repeat':'first image request')&&x.sha256===vision[0].rows[j].sha256&&x.prompt===vision[0].rows[j].prompt&&x.reply.trim()&&x.firstTextMs>0)),
 sharing:ui.voiceControls?.image&&ui.voiceControls?.timing&&ui.voiceControls.dock.length===4&&ui.localApk?.status===200&&ui.localApk.sha256===d.Files.find(x=>x.Target==='webui/LocalScreenTutor.apk').Hash&&ui.screenCapability.displayMedia==='undefined',
 lookup:net.ok&&net.result.status===200&&net.result.sources.some(s=>s.url==='https://en.wikipedia.org/wiki/Apollo_11')&&/July 20, 1969/.test(net.result.reply)&&rt.searchNoKey===401&&rt.searchForeignOrigin===403,
 benchmarks:bench.ok&&bench.companionApk.installed&&bench.ttsBenchmark.length===5&&bench.textRouterSwitching.map(x=>x.model).join()==='qwen35,granite,qwen4,qwen35'&&bench.offlineVoiceLoop.turns.length===3&&offline(bench.offlineVoiceLoop.testNetwork)&&same(bench.initialNetwork,bench.restoredNetwork),
 report:report.includes(medianFirst.toFixed(3)+' s')&&report.includes(medianTotal.toFixed(3)+' s')&&report.includes(rate.toFixed(2)+' tokens/s')&&report.includes(d.BuildId)&&[...report.matchAll(/\]\(([^)]+)\)/g)].every(m=>/^https?:/.test(m[1])||fs.existsSync(path.resolve(root,m[1]))),
 workLog:log.includes(d.BuildId)&&log.includes('42/42')&&log.includes('41/41')&&d.Files.every(x=>log.includes(x.Target))&&embedded===launcher
};
const output={at:new Date().toISOString(),success:Object.values(checks).every(Boolean),checks,build:d.BuildId,files,granite:{tasks:g.records.length,medianFirstSeconds:medianFirst,medianCompleteSeconds:medianTotal,medianGenerationTokensPerSecond:rate}};
if(process.argv.includes('--save'))fs.writeFileSync(path.join(root,'review','upgrade-delivery-verification.json'),JSON.stringify(output,null,2)+'\n');
console.log(JSON.stringify(output,null,2));if(!output.success)process.exitCode=1;
