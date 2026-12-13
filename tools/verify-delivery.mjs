import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=name=>fs.readFileSync(path.join(root,name),'utf8').replace(/^\uFEFF/,'');
const json=name=>JSON.parse(read(name));
const ui=json('review/ui-layout-results.json');
const front=json('review/frontend-regression-results.json');
const deploy=json('review/deployment.json');
const files=deploy.Files.map(x=>({file:x.Local,matches:crypto.createHash('sha256').update(fs.readFileSync(path.join(root,x.Local))).digest('hex')===x.Hash}));
const report=read('MODEL_TEST_PLAN.md');
const definitions=new Set([...report.matchAll(/^\[(\d+)\]:/gm)].map(x=>x[1]));
const missing=[...report.matchAll(/\[(\d+)\](?!:)/g)].map(x=>x[1]).filter(x=>!definitions.has(x));
const log=read('MANUS_WORK_LOG.md');
const launcher=read('start_on_phone.sh').trim();
const embedded=log.match(/```sh\r?\n([\s\S]*?)\r?\n```/)?.[1]?.trim();
const checks={
  ui:ui.success&&ui.passed===42&&ui.total===42&&ui.dialogsPassed===14&&ui.pickerSwitches&&ui.storageUnchanged&&ui.noInferenceAdded&&ui.pageRestored&&ui.networkUnchanged,
  noScreenshots:ui.screenshots.startsWith('Skipped'),
  frontend:front.passed===35&&front.total===35&&front.results.every(x=>x.passed),
  deployment:files.length===9&&files.every(x=>x.matches),
  report:report.length>1000&&definitions.size===15&&!missing.length,
  workLog:log.includes(deploy.BuildId)&&log.includes('42/42')&&log.includes('35/35'),
  launcher:embedded===launcher
};
console.log(JSON.stringify({checks,success:Object.values(checks).every(Boolean),frontend:{passed:front.passed,total:front.total},ui:{passed:ui.passed,total:ui.total,dialogsPassed:ui.dialogsPassed,pickerSwitches:ui.pickerSwitches,storageUnchanged:ui.storageUnchanged,noInferenceAdded:ui.noInferenceAdded,pageRestored:ui.pageRestored,network:ui.finalNetwork,screenshots:ui.screenshots},deployment:{build:deploy.BuildId,files},report:{bytes:Buffer.byteLength(report),references:definitions.size,missingCitations:missing}},null,2));
if(!Object.values(checks).every(Boolean))process.exitCode=1;
