// 15 Dec 2026: Qwen3-VL-4B becomes the only (automatic) vision model; SmolVLM2 removed; image is one-shot.
import fs from 'node:fs';
const R = p => new URL('../' + p, import.meta.url);
const must = (s, a, b) => { const ok = a instanceof RegExp ? a.test(s) : s.includes(a); if (!ok) throw Error('Missing: ' + String(a).slice(0, 90)); return s.replace(a, typeof b === 'function' ? b : () => b); };
function edit(p, fn) { const o = fs.readFileSync(R(p), 'utf8'); const n = fn(o); if (n === o) throw Error('No change: ' + p); fs.writeFileSync(R(p), n); console.log('edited', p); }

// ---------- web UI ----------
edit('webui/index.html', s => {
  s = must(s, /<button id="chooseVision"[\s\S]*?<\/button>/, '');
  s = must(s, 'accept="image/*" hidden', 'accept="image/*,video/*" hidden');
  s = must(s, '<strong>Image selected</strong>', '<strong>Photo ready</strong>');
  s = must(s, 'Ready to analyze</span>', 'Sent with your next message</span>');
  s = must(s, 'Local voice · image and screen captures are only sent when you ask', 'Local voice · a photo is sent once, with your next question');
  return s;
});
edit('webui/app.js', s => {
  s = must(s, "const BUILD_ID='qwen-local-v6';", "const BUILD_ID='qwen-local-v7';");
  s = must(s, "const VISION_MODELS={smolvlm2:{id:'smolvlm2',name:'SmolVLM2'},qwen3vl4b:{id:'qwen3vl4b',name:'Qwen3-VL-4B'}};".replace(",qwen3vl4b:{id:'qwen3vl4b',name:'Qwen3-VL-4B'}", ''), "const VISION_MODELS={qwen3vl4b:{id:'qwen3vl4b',name:'Qwen3-VL-4B'}};");
  s = must(s, "selectedVisionModel='smolvlm2'", "selectedVisionModel='qwen3vl4b'");
  s = must(s, 'VISION_MODELS[selectedVisionModel]||VISION_MODELS.smolvlm2', 'VISION_MODELS[selectedVisionModel]||VISION_MODELS.qwen3vl4b');
  // picker: text models only
  s = must(s, /function chooseLocalModel\(mode\)\{if\(mode==='vision'\)\{[\s\S]*?return;\}if\(!MODELS\[mode\]\)return;cancelCurrent\(\);visionSelected=false;visualArmed=false;\$\('chooseVision'\)\.setAttribute\('aria-pressed','false'\);/, "function chooseLocalModel(mode){if(!MODELS[mode])return;cancelCurrent();visionSelected=false;");
  // consume the photo once it is sent: later speech/typing goes to the text model
  s = must(s, "if(!text&&image)text='Describe this image briefly.';if(!text&&!image)return;", "if(!text&&image)text='Describe this image briefly.';if(!text&&!image)return;if(image){visualArmed=false;syncImageSelection();}");
  s = must(s, "if(selectedImage){$('attachThumb').src=selectedImage;}", "if(selectedImage){$('attachThumb').src=selectedImage;}$('attachInfo').dataset.armed=String(!!visualArmed);");
  s = must(s, "visualArmed?'Selected-image mode: follow-ups use this image.':'Photo selected. Tap Ask about image to send it.'", "visualArmed?'Photo ready: it is sent with your next question, once.':'Photo already sent. New messages use the text model; tap Ask about image to ask about it again.'");
  // selecting a photo arms it so the next message (typed or spoken) goes to the vision model
  s = must(s, 'function selectPhoto(r){selectedImage=attachedDataUrl=r.url;visualArmed=visionSelected;', 'function selectPhoto(r){selectedImage=attachedDataUrl=r.url;visualArmed=true;');
  s = must(s, "$('callUserCaption').textContent='Capture selected. Tap Ask about image to send it.';", "$('callUserCaption').textContent='Photo ready. Tap Speak and ask your question about it.';");
  // video files: use the middle frame
  s = must(s, 'function handleFile(e){const f=e.target.files?.[0];if(!f)return;', "function frameFromVideo(f){return new Promise((resolve,reject)=>{const url=URL.createObjectURL(f),v=document.createElement('video');v.muted=true;v.playsInline=true;v.preload='metadata';const end=(fn,x)=>{URL.revokeObjectURL(url);fn(x);};v.onerror=()=>end(reject,Error('cannot decode this video'));v.onloadedmetadata=()=>{v.currentTime=Math.max(0.1,(v.duration||0.2)/2);};v.onseeked=()=>{if(!v.videoWidth)return end(reject,Error('no video frame'));end(resolve,{...resizeImageToDataUrl(v,v.videoWidth,v.videoHeight,448),label:`Video frame (middle) · ${v.videoWidth} × ${v.videoHeight} px`});};v.src=url;});}\nfunction handleFile(e){const f=e.target.files?.[0];if(!f)return;if((f.type||'').startsWith('video/')){e.target.value='';frameFromVideo(f).then(selectPhoto).catch(err=>notice('Video error: '+err.message));return;}");
  return s;
});

// ---------- phone presets / companion ----------
edit('vision-models.ini', s => must(s, /\[smolvlm2\][\s\S]*$/, `[qwen3vl4b]
model = /data/local/tmp/v70ai/models/qwen3vl-4b.gguf
mmproj = /data/local/tmp/v70ai/models/mmproj.gguf
sleep-idle-seconds = 180
`));
edit('screen-companion/Main.java', s => must(s, '"smolvlm2"', '"qwen3vl4b"'));

// ---------- tests & verifiers ----------
edit('review/frontend-regression.mjs', s => {
  s = must(s, /await test\('explicit image selection survives follow-up'[^\n]*\n/, "await test('a selected photo is sent once; follow-up speech or text goes to the text model',async()=>{const endpoints=[],bodies=[];const c=await ctx(async(u,o)=>{endpoints.push(u);bodies.push(JSON.parse(o.body));return sse('A screen.');});vm.runInContext(\"selectedImage='data:image/jpeg;base64,AA==';visualArmed=true;\",c);await vm.runInContext(\"sendMessage('Describe this')\",c);await vm.runInContext(\"sendMessage('You are stupid.',true)\",c);assert(endpoints[0].includes(':8081/'));assert.equal(bodies[0].model,'qwen3vl4b');assert(endpoints[1].includes(':8080/'));assert.equal(typeof bodies[1].messages.at(-1).content,'string');assert.equal(vm.runInContext('selectedImage!==null',c),true);assert.equal(vm.runInContext('visualArmed',c),false);});\n");
  s = must(s, /await test\('voice photo selection shows preview and clear guidance without auto-routing'[^\n]*\n/, "await test('voice photo selection arms the next spoken question and shows guidance',async()=>{const c=await ctx(async()=>sse('Photo.'));vm.runInContext(\"inCallMode=true;selectPhoto({url:'data:image/jpeg;base64,PHOTO',w:100,h:80})\",c);assert.equal(vm.runInContext(\"$('callImageThumb').style.display\",c),'block');assert.match(vm.runInContext(\"$('callUserCaption').textContent\",c),/Photo ready/);assert.equal(vm.runInContext('visualArmed',c),true);vm.runInContext('clearAttachment()',c);assert.equal(vm.runInContext(\"$('callImageThumb').style.display\",c),'none');});\n");
  s = must(s, "assert.equal(vm.runInContext(\"$('chatModeBadge').textContent\",c),'Text mode');vm.runInContext('visualArmed=true;syncImageSelection()',c);assert.equal(vm.runInContext(\"$('chatModeBadge').textContent\",c),'Image mode');", "assert.equal(vm.runInContext(\"$('chatModeBadge').textContent\",c),'Image mode');vm.runInContext('visualArmed=false;syncImageSelection()',c);assert.equal(vm.runInContext(\"$('chatModeBadge').textContent\",c),'Text mode');");
  s = must(s, /await test\('local picker requires explicit image input and never silently uses text instead'[^\n]*\n/, "await test('picker lists only text models; photos route to Qwen3-VL-4B automatically',async()=>{const html=fs.readFileSync(path.join(root,'webui/index.html'),'utf8');assert(!/chooseVision|SmolVLM|Qwen3-VL/i.test(html.match(/<dialog id=\"modelSheet\"[\\s\\S]*?<\\/dialog>/)[0]));const urls=[];const c=await ctx(async(u)=>{urls.push(u);return sse('Local response.');});await vm.runInContext(\"sendMessage('What color is this?',false,{visual:true})\",c);assert.equal(urls.length,0);vm.runInContext(\"selectPhoto({url:'data:image/jpeg;base64,PHOTO',w:2,h:2})\",c);await vm.runInContext(\"sendMessage('What color is this?')\",c);assert.equal(urls[0],'http://127.0.0.1:8081/v1/chat/completions');vm.runInContext(\"chooseLocalModel('qwen35')\",c);await vm.runInContext(\"sendMessage('Hello')\",c);assert.equal(urls[1],'http://127.0.0.1:8080/v1/chat/completions');assert.equal(vm.runInContext(\"$('chooseQwen35').getAttribute('aria-pressed')\",c),'true');});\n");
  s = must(s, /await test\('Vision router sends SmolVLM2 model ID to the vision router'[^\n]*\n/, "await test('Vision router receives only the Qwen3-VL-4B model ID',async()=>{const seen=[];const c=await ctx(async(u,o)=>{seen.push([u,JSON.parse(o.body).model]);return sse('Headline.');});vm.runInContext(\"selectPhoto({url:'data:image/jpeg;base64,PHOTO',w:10,h:10});\",c);await vm.runInContext(\"sendMessage('Read this')\",c);assert.deepEqual(seen,[['http://127.0.0.1:8081/v1/chat/completions','qwen3vl4b']]);});\nawait test('video file: middle frame becomes the selected photo (no video upload to a model)',async()=>{const c=await ctx(async()=>sse('OK.'));assert.equal(vm.runInContext('typeof frameFromVideo',c),'function');assert(fs.readFileSync(path.join(root,'webui/index.html'),'utf8').includes('accept=\"image/*,video/*\"'));});\n");
  return s;
});
edit('tools/qwen-ui-layout.mjs', s => {
  s = must(s, "['modelTrigger','modelSheet',5]", "['modelTrigger','modelSheet',4]");
  s = must(s, /report\.pickerSwitches=await evaluate\(`[^\n]*\n/, "report.pickerSwitches=await evaluate(`(()=>{$('modelTrigger').click();$('chooseGranite').click();const granite=$('modelName').textContent==='Granite-3.1-3B'&&$('chooseGranite').getAttribute('aria-pressed')==='true';$('modelTrigger').click();$('chooseQwen4').click();const large=$('modelName').textContent==='Qwen3-4B';$('modelTrigger').click();$('chooseQwen35').click();return granite&&large&&$('modelName').textContent==='Qwen3.5-2B'&&$('chooseQwen35').getAttribute('aria-pressed')==='true'&&!$('modelSheet').open&&!document.getElementById('chooseVision')})()`);\n");
  s = must(s, "report.original.build!=='qwen-local-v6'", "report.original.build!=='qwen-local-v7'");
  return s;
});
edit('tools/upgrade-postflight.mjs', s => must(s, "report.visionModels.filter(m=>m.status==='loaded').map(m=>m.id).join()==='smolvlm2'&&report.visionModels.length===1", "report.visionModels.length===1&&report.visionModels[0].id==='qwen3vl4b'"));
edit('tools/verify-delivery.mjs', s => must(s, "post.visionModels?.filter(x=>x.status==='loaded').map(x=>x.id).join()==='smolvlm2'&&post.visionModels?.length===1", "post.visionModels?.length===1&&post.visionModels[0].id==='qwen3vl4b'"));
edit('tools/final-phone-benchmarks.mjs', s => {
  s = must(s, /  report\.visionRouterCheck = \{[\s\S]*?\n  \};\n  if \(!report\.visionRouterCheck\.smolvlm2Loaded[^\n]*\n[^\n]*\n  \}\n/, `  report.visionRouterCheck = {
    models: visStates,
    onlyQwen3vl4b: visStates.length === 1 && visStates[0].id === 'qwen3vl4b'
  };
  if (!report.visionRouterCheck.onlyQwen3vl4b) {
    throw Error(\`Vision router preset unexpected: \${JSON.stringify(visStates)}\`);
  }
`);
  s = must(s, "  // Leave Piper as the default", `  // Photo test: the only vision model (Qwen3-VL-4B) loads on demand, reads a fixture, then follow-up text goes elsewhere.
  const imgB64 = fs.readFileSync(path.join(root, 'llama.cpp', 'ui', 'apps', 'chat', 'tests', 'stories', 'fixtures', 'assets', '1.jpg')).toString('base64');
  const memBeforeVision = getMemAvailableKiB();
  const vis = await streamChat(8081, {
    model: 'qwen3vl4b',
    messages: [{role: 'user', content: [{type: 'image_url', image_url: {url: 'data:image/jpeg;base64,' + imgB64}}, {type: 'text', text: 'Describe this image in one short sentence.'}]}],
    max_tokens: 60, temperature: 0.2, chat_template_kwargs: {enable_thinking: false}
  });
  const visStates2 = ((await (await req(8081, '/models')).json()).data || []).map(m => ({id: m.id, status: m.status?.value || m.status}));
  report.visionPhoto = {
    reply: vis.reply, firstTextMs: vis.firstTextMs, totalMs: vis.totalMs,
    memAvailableKiBBefore: memBeforeVision, memAvailableKiBAfter: getMemAvailableKiB(),
    states: visStates2, loaded: visStates2.some(m => m.status === 'loaded')
  };
  if (!vis.reply || !report.visionPhoto.loaded) throw Error('Qwen3-VL-4B photo test failed');

  // Leave Piper as the default`);
  return s;
});
