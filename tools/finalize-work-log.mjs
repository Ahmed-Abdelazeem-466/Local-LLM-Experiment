import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const file=path.join(root,'MANUS_WORK_LOG.md');
let text=fs.readFileSync(file,'utf8');
function replaceOnce(from,to){if(!text.includes(from))throw Error('Expected work-log text missing: '+from.slice(0,90));text=text.replace(from,to);}
const paragraphs=text.split(/\r?\n/);
replaceOnce(paragraphs[2],"The final **Prism Glass** UI is deployed from the original `D:\\Local LLM` project as build **`e9a61a7e441df14f`**, and all four phone services are healthy. It uses red, orange, and yellow triangles with a dark Gemini-style glass voice screen. The frontend passes **32/32 regression tests** and actual phone Chrome passes **42/42 UI geometry cases**. Piper passes **4/4 backend tests**, and downloaders pass **7/7 tests**. Phone screenshots were skipped at Ahmed's request. The earlier live test captured **15 microphone turns**, of which13 reached software playback and5 received delayed human heard taps; the20-turn acceptance criterion was not met. Live voice testing remains stopped. Inference is still **CPU-only, with no GPU offload**.");
replaceOnce('| `5ebbe5b` | Fix voice-screen image controls and photo-versus-camera priority; expand to25 frontend regressions; preserve the stopped live microphone summary. |', '| `5ebbe5b` | Fix voice-screen image controls and photo-versus-camera priority; expand to25 frontend regressions; preserve the stopped live microphone summary. |\n| `6e27372` | Closed partial voice test and final pre-redesign checkpoint. |\n| `5a59d2d` | First away-shirt UI,31 regressions and42 layout cases. Ahmed subsequently rejected its cream/red/gold visual theme. |\n| `eed8b0f` | Final red/orange/yellow Prism Glass UI and Gemini-style voice screen;32 regressions and42 phone-Chrome layout cases pass. |\n| `334fa0b` | Sourced local-model recommendations, cloud-selector opinion, reproducible context-cache estimates, actual phone memory snapshot, and delivery verifier. |');
replaceOnce('**25/25** total frontend regressions','**32/32** total frontend regressions');
replaceOnce('seven-file allowlist','eight-file allowlist including `theme.css`');
replaceOnce('**25 + 4 + 7 pass**','**32 + 4 + 7 pass**');
replaceOnce('Final deployed build: **`64a4306b7d2e30c4`**, deployed20:21 with the image-control correction. All four `/health` endpoints returned HTTP200 and the local Chrome UI reloaded successfully.', 'Final deployed build: **`e9a61a7e441df14f`**, deployed at about21:18 with the final Prism Glass theme. All four `/health` endpoints returned HTTP200 and the actual Chrome layout audit passed. The tracked service PIDs remained7200/7202/7204/7205 throughout these cosmetic deployments; no inference-service restart occurred.');
replaceOnce('| `webui/index.html` | `webui/index.html` |','| `webui/index.html` | `webui/index.html` |\n| `webui/theme.css` | `webui/theme.css` |');
replaceOnce('Every file was SHA-256 verified on the phone before replacement. All hashes and source paths are in `review/deployment.json`. Final launcher/app/jar hashes were read back again at18:48.', 'All eight files were SHA-256 verified on the phone before replacement. All hashes and source paths are in `review/deployment.json`; `tools/verify-delivery.mjs` compares the final local sources against this manifest. The launcher, TTS jar, and ASR assets were unchanged in the UI stage. Earlier repair hashes had also been read back at18:48.');
const addition=`
## Final UI redesign and proof

Ahmed first requested Spain away-shirt inspiration, then explicitly rejected the cream theme and requested **red/orange/yellow triangles with the old glassy Gemini-style voice design**. The final version follows that latest instruction.

| Files / checkpoint | Final change and reason | Proof / remaining limit |
|---|---|---|
| \`webui/index.html\`, \`webui/theme.css\` — \`eed8b0f\` | Dark translucent surfaces, warm triangular facets, floating glass voice header, centered triangular emblem, open response canvas, warm aurora, rounded glass dock. Replace the rejected cream/card-heavy voice look. |32/32 frontend regressions and42/42 actual Chrome geometry cases. Screenshots were skipped; no screenshot-based visual approval is claimed. |
| \`webui/index.html\`, \`webui/theme.css\` — \`5a59d2d\`, retained in \`eed8b0f\` | Separate scrolling conversation from stable header/composer/dock;44px minimum controls; wrapping; message+Send row plus four input tools; selected-image actions beside preview; collapsible advanced tools; safe areas and zoom. | Narrow and short-height cases pass. Short-height approximates keyboard space, not a physical keyboard test. No gallery-picker/inference acceptance rerun. |
| \`webui/app.js\` — \`5a59d2d\`, \`eed8b0f\` | Truthful Speak/Finish/Wait/Stop, Mute/Unmute and Audio/Quiet labels with aria state; shared image feedback; camera-container expansion; voice error panel; timer reset. UI identity is \`prism-glass-20261213-v3\`. | Original25 reliability checks retained, seven UI checks added. No model, context, launcher, or cloud-integration change. |
| \`tools/phone-ui-layout.mjs\`, \`review/ui-layout-results.json\` — \`eed8b0f\` | Scoped ADB/CDP geometry fixtures in the existing localhost tab. Check touch targets, visible-control intersections, text wrapping, pinned regions, and root bounds. |42/42 cases; zero script exceptions; no new inference records; page and viewport override restored; temporary forward removed. No screen capture or foreground switching. |
| \`tools/phone.ps1\`, \`review/deployment.json\` — \`5a59d2d\`, \`eed8b0f\` | Add offline theme.css to safe deployment; retain eight-file hashes and phone backups. | Final build e9a61a7e441df14f; all four services healthy without restart. |

Six states cover ordinary, long-text, and selected-image versions of chat and voice. Seven CSS viewports are the actual phone,320×640,360×740,412×892,320×360 short-height,640×360 landscape, and768×1024. They are stress sizes in one real Android Chrome instance, not seven physical devices.

The audit uses fractional visualViewport bounds instead of rounded innerWidth/innerHeight. Explicit closed-details child CSS prevents hidden content boxes without weakening intersection checks. The first glass audit detected decorative-aurora horizontal overflow; its width was constrained, and all42 cases passed on rerun.

During final UI checking, **Wi-Fi ON / mobile data OFF / airplane mode OFF** remained unchanged. No microphone, model generation, or acoustic measurement ran. Synthetic DOM samples were not saved as transcript or inference records. An earlier screenshot attempt captured the foreground app instead of the background assistant; those files are not UI proof and are not delivered. No further captures were made after Ahmed selected Skip phone screenshots.

Latest frontend proof is review/frontend-regression-results.json at about21:18. The full console output is saved in ignored review/frontend-final-console.log. Piper and downloader fixtures were rerun at about20:59; both subprocess exit codes are0 in review/host-test-results.json.

## Model recommendations and context RAM guide

Checkpoint \`334fa0b\` saves **MODEL_TEST_PLAN.md**, with19 source references and a four-model shortlist: LFM2.5-1.2B, LFM3-1.7B, Qwen3.5-2B, and Qwen3-4B-Instruct-2507. It recommends one small local default plus an explicit optional Gemini/Claude selector, starting local voice at2K–4K. These are proposed trials, not installed integrations or phone model benchmarks.

The guide separates weight files, FP16 KV cache, and runtime overhead. It includes eight context lengths from2K to256K, model-specific attention dimensions, bounded-sliding/recurrent assumptions, and weights-plus-cache budgets. LFM2.5 above32K is marked beyond published support. tools/context-memory.mjs reproduces review/context-memory-estimates.json.

The actual read-only snapshot at about20:47 recorded **11.18 GiB physical RAM** and **4.35 GiB available**. Swap is separate, not additional physical RAM. No actual KV allocation was measured. Native contexts remain2,048 tokens and the approximate frontend1,300-token budget is unchanged.

The guide explains remote API context, costs, quotas, data handling, and why chat subscriptions do not provide unlimited external API usage. No replacement LLM was downloaded; no Gemini/Claude key or integration was added. tools/verify-delivery.mjs checks final test counts, source hashes, report references, and the exact launcher embedded earlier. tools/finalize-work-log.mjs applies these final documentation changes with guarded replacements; it does not alter source or phone services.
`;
replaceOnce('## Final deployed start.sh',addition+'\n## Final deployed start.sh');
fs.writeFileSync(file,text);
console.log('Updated '+file);
