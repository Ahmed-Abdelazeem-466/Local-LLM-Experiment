import fs from 'node:fs';
const R = p => new URL('../' + p, import.meta.url);
const must = (s, a, b) => { const ok = a instanceof RegExp ? a.test(s) : s.includes(a); if (!ok) throw Error('Missing: ' + String(a).slice(0, 70)); return s.replace(a, () => b); };
let r = fs.readFileSync(R('PHONE_UPGRADE_RESULTS.md'), 'utf8');
r = must(r, 'deployed build `0d52aab243b3a031` (superseding `a82b0d183b95d511`)', 'deployed build `4a68f8eab3baa360` (superseding `0d52aab243b3a031`)');
r = must(r, /\*\*SmolVLM2\*\* is the only vision model deployed\.[^\n]*?image reader\.(?= For reading)/, '**Qwen3-VL-4B is now the only vision model and is automatic**: it is not in the model picker. Any photo, camera frame, screen capture or video-file frame you send goes to it (loaded on first use, unloaded after 3 idle minutes to give the RAM back). **SmolVLM2 was removed** from the phone and the project. Videos: choosing a video file uses its middle frame; there is no continuous video analysis.');
r = r.replace(/the 4-model picker \(`Qwen3\.5-2B`, `Qwen3-4B`, `Granite-3B-MoE`, `SmolVLM2`\)/, 'the 3-model text picker (`Qwen3.5-2B`, `Qwen3-4B`, `Granite-3B-MoE`)');
fs.writeFileSync(R('PHONE_UPGRADE_RESULTS.md'), r);
let l = fs.readFileSync(R('MANUS_WORK_LOG.md'), 'utf8');
l = l.replace('\n### Every file in build `a82b0d183b95d511`', `
## Qwen3-VL-4B as the automatic vision model â€” 15 December 2026

Ahmed reversed the previous removal: **SmolVLM2 removed, Qwen3-VL-4B is the only vision model and is not shown in the picker.** Changes: \`vision-models.ini\` (single \`[qwen3vl4b]\`, lazy, \`sleep-idle-seconds = 180\`), \`webui/index.html\` (no vision picker button; file input accepts video), \`webui/app.js\` (build \`qwen-local-v7\`; a selected photo is armed for the next question and consumed once sent; video file â†’ middle frame), \`screen-companion/Main.java\` (always \`qwen3vl4b\`). Weights re-pushed and SHA-256 verified (\`66358cb1â€¦0a0a\`, \`30ba2c7dâ€¦d06d\`); SmolVLM2 weights deleted from the phone. Deployed build **\`4a68f8eab3baa360\`**; frontend regressions **42/42**.

Bug fixed: after a photo was sent, the image stayed armed, so every later typed or spoken message was re-sent with the same photo (the DevFest answer repeated for "You are stupid"). The photo is now sent once; later messages go to the text model, and "Ask about image" re-asks about it.
${'\n'}### Every file in build \`a82b0d183b95d511\``);
fs.writeFileSync(R('MANUS_WORK_LOG.md'), l);
console.log('ok');

