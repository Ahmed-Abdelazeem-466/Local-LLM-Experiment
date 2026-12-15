import fs from 'node:fs';
const R = p => new URL('../' + p, import.meta.url);
const rd = p => fs.readFileSync(R(p), 'utf8');
let r = rd('PHONE_UPGRADE_RESULTS.md');
const must = (s, a, b) => { if (!s.includes(a)) throw Error('Missing: ' + a.slice(0, 60)); return s.replace(a, b); };
r = must(r, 'deployed build `a82b0d183b95d511` (superseding `66505661f52d0a10`)', 'deployed build `0d52aab243b3a031` (superseding `a82b0d183b95d511`)');
r = must(r, 'Both **SmolVLM2** (loaded at startup for low RAM) and **Qwen3-VL-4B** (lazy-switched on `:8081` with `--models-max 1`) are now selectable in the phone picker and companion app.', '**SmolVLM2** is the only vision model deployed. **Qwen3-VL-4B was removed on 15 December 2026 at Ahmed\'s request** from the picker, the vision router preset, the companion app and the phone (its weights were deleted from the phone; the host copy and the measurements above remain). Note it is a different model from Qwen3-4B: Qwen3-4B is text-only, Qwen3-VL-4B was the image reader.');
r = r.replace(/the 5-model picker \(`Qwen3\.5-2B`, `Qwen3-4B`, `Granite-3B-MoE`, `SmolVLM2`, `Qwen3-VL-4B`\)/, 'the 4-model picker (`Qwen3.5-2B`, `Qwen3-4B`, `Granite-3B-MoE`, `SmolVLM2`)');
fs.writeFileSync(R('PHONE_UPGRADE_RESULTS.md'), r);
let l = rd('MANUS_WORK_LOG.md');
const add = `
## Removal of Qwen3-VL-4B — 15 December 2026

At Ahmed's request, Qwen3-VL-4B was removed: \`chooseVision4B\` button in \`webui/index.html\`, \`qwen3vl4b\` in \`webui/app.js\`, the \`[qwen3vl4b]\` preset in \`vision-models.ini\`, and the model checkbox in \`screen-companion/Main.java\` (APK rebuilt, v3-signed, reinstalled). \`/data/local/tmp/v70ai/models/qwen3vl-4b.gguf\` and \`mmproj.gguf\` were deleted from the phone; the host copies and the earlier benchmark JSON remain. The vision router now serves only SmolVLM2. Tests and verifiers were updated (\`tools/remove-qwen3vl.mjs\` applied the source edits). New deployed build: **\`0d52aab243b3a031\`** (see \`review/deployment.json\`). Frontend regressions: **41/41**.

Note: after a long idle period the phone's old service PIDs had been reused by an unrelated app; the launcher refused to kill them (correct). Only the stale PID files were removed before restarting.
`;
l = l.replace('\n### Every file in build `a82b0d183b95d511`', add + '\n### Every file in build `a82b0d183b95d511`');
fs.writeFileSync(R('MANUS_WORK_LOG.md'), l);
console.log('docs updated');
