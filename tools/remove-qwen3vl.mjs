// One-off: removes the Qwen3-VL-4B option from sources/tests (per user request, 15 Dec 2026).
import fs from 'node:fs';
const R = p => new URL('../' + p, import.meta.url);
function edit(p, fn) { const o = fs.readFileSync(R(p), 'utf8'); const n = fn(o); if (n === o) throw Error('No change: ' + p); fs.writeFileSync(R(p), n); console.log('edited', p); }
const must = (s, re, to) => { if (!(re instanceof RegExp ? re.test(s) : s.includes(re))) throw Error('Missing: ' + re); return s.replace(re, to); };

edit('webui/index.html', s => must(s, /<button id="chooseVision4B"[\s\S]*?<\/button>/, ''));
edit('webui/app.js', s => {
  s = must(s, ",qwen3vl4b:{id:'qwen3vl4b',name:'Qwen3-VL-4B'}", '');
  s = must(s, "if(mode==='vision'||mode==='vision4b'){cancelCurrent();selectedVisionModel=mode==='vision4b'?'qwen3vl4b':'smolvlm2';", "if(mode==='vision'){cancelCurrent();selectedVisionModel='smolvlm2';");
  s = must(s, "$('chooseVision4B').setAttribute('aria-pressed',String(mode==='vision4b'));", '');
  s = must(s, "$('chooseVision4B').setAttribute('aria-pressed','false');", '');
  return s;
});
edit('vision-models.ini', s => must(s, /\r?\n\[qwen3vl4b\][\s\S]*$/, '\n'));
edit('screen-companion/Main.java', s => {
  s = must(s, 'CheckBox useStrongVision;', '');
  s = must(s, /useStrongVision=new CheckBox\(this\);useStrongVision\.setText\([^;]*\);l\.addView\(useStrongVision\);/, '');
  s = must(s, 'useStrongVision.isChecked()?"qwen3vl4b":"smolvlm2"', '"smolvlm2"');
  return s;
});
edit('review/frontend-regression.mjs', s => must(s, /await test\('Vision router switches cleanly between SmolVLM2 and Qwen3-VL-4B'[^\n]*\n/, "await test('Vision router sends SmolVLM2 model ID to the vision router',async()=>{const seen=[];const c=await ctx(async(u,o)=>{seen.push([u,JSON.parse(o.body).model]);return sse('Headline.');});vm.runInContext(\"selectPhoto({url:'data:image/jpeg;base64,PHOTO',w:10,h:10});chooseLocalModel('vision');\",c);await vm.runInContext(\"sendMessage('Read this')\",c);assert.deepEqual(seen,[['http://127.0.0.1:8081/v1/chat/completions','smolvlm2']]);});\n"));
edit('tools/qwen-ui-layout.mjs', s => {
  s = must(s, "['modelTrigger','modelSheet',6]", "['modelTrigger','modelSheet',5]");
  s = must(s, "$('modelTrigger').click();$('chooseVision4B').click();const vision4b=$('modelName').textContent==='Qwen3-VL-4B'&&$('chooseVision4B').getAttribute('aria-pressed')==='true';", '');
  s = must(s, 'vision&&vision4b&&granite', 'vision&&granite');
  return s;
});
edit('tools/upgrade-postflight.mjs', s => must(s, "&&report.visionModels.some(m=>m.id==='qwen3vl4b'&&m.status==='unloaded')", "&&report.visionModels.length===1"));
edit('tools/verify-delivery.mjs', s => must(s, "&&post.visionModels?.some(x=>x.id==='qwen3vl4b')", "&&post.visionModels?.length===1"));
edit('tools/final-phone-benchmarks.mjs', s => {
  s = must(s, "    qwen3vl4bAvailable: visStates.some(m => m.id === 'qwen3vl4b' && m.status === 'unloaded'),\n", '');
  s = must(s, ' || !report.visionRouterCheck.qwen3vl4bAvailable', '');
  return s;
});
