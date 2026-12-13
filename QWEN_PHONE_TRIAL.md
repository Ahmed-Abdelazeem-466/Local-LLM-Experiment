# Qwen phone trial results

> **Historical checkpoint:** This trial predates the current app integration. LFM2 was subsequently removed from the active host path and phone, and the single-worker Qwen router was deployed. Qwen3.5-2B is now preloaded, and Qwen3-4B is a selectable lazy option. For current roles, phone-switch results, and the Granite test, read [PHONE_UPGRADE_RESULTS.md](PHONE_UPGRADE_RESULTS.md). The timings and Qwen run outputs below remain the original trial records.

**Qwen3.5-2B is the better balanced text candidate for this phone.** It answered the same arithmetic and logic checks correctly as Qwen3-4B, with roughly half the first-text wait and much less measured process memory. LFM2 remains faster, but repeated the arithmetic and logic errors. Keep the existing default unchanged until the candidate is integrated with model loading and spoken-number handling.

*Manus AI · 13 December 2026. Actual Android ARM64 CPU trials; no cloud inference, APK installation, phone screenshots, or live microphone tests.*

## Measured speed at 2K context

Each Qwen candidate answered eight short tasks. A fresh set of the same eight prompts was sent to the existing LFM2 service during each trial. Requests were sequential and interleaved; no two models generated at once. The original four services stayed running.

| Model | Median request → first text | Median request → complete answer | Median server generation rate |
|---|---:|---:|---:|
| Existing LFM2-1.2B, comparison beside Qwen3-4B | 0.697 s | 1.220 s | 20.32 tokens/s |
| **Qwen3-4B-Instruct-2507 Q4_K_M** | **2.060 s** | **3.347 s** | **5.90 tokens/s** |
| Existing LFM2-1.2B, comparison beside Qwen3.5-2B | 0.659 s | 1.125 s | 20.63 tokens/s |
| **Qwen3.5-2B Q4_K_M, text path** | **1.081 s** | **1.648 s** | **11.17 tokens/s** |

These are medians across different short tasks, not repeated trials of one prompt. The first LFM2 request in the Qwen3-4B session took 4.880 seconds to first text; subsequent baseline requests were much faster. The raw records retain that outlier.

Both candidates loaded successfully in the existing runtime: `1.1.1-dev`, commit `0bc838c`, Android aarch64, Clang 18.0.1. Settings were one slot, four CPU threads and four batch threads, CPU range 4–7, flash attention on, and no GPU offload. Qwen3.5 used no image projector. [1] [2]

Every request used `cache_prompt:false`, a 96-token output cap, temperature 0.3, min-p 0.15, repetition penalty 1.05, and seed 42. Thinking was disabled through the chat-template request setting. These settings match the prototype comparison rather than the vendors’ preferred benchmark sampling. Token counts differ by model tokenizer.

Wi-Fi and mobile data were both **OFF during both successful trials**. Initial and final settings were Wi-Fi ON, mobile data OFF, airplane mode OFF. Inference used USB-forwarded phone loopback endpoints.

## Task results

| Check | LFM2 | Qwen3-4B | Qwen3.5-2B |
|---|---|---|---|
| “What is nineteen plus twenty three?” | Incorrect: “thirty-two”, in both sessions | Correct: `19 + 23 = 42` | Correct: `42` |
| “What is 19 plus 23?” | Correct: `42` | Correct: `42` | Correct: `42` |
| Blue boxes are heavy; this box is blue; is it heavy? | Incorrect: “No.” | Correct: “Yes” | Correct: “Yes” |
| Capital of Egypt, English | Correct, with an unnecessary “Ahmed.” prefix | Correct | Correct |
| Appointment moved to Thursday at 10 am | Correct | Correct | Correct |
| Polite request for meeting notes, under 20 words | Followed the request | Followed the request | Followed the request |
| Capital of Egypt, Arabic | Correct short Arabic answer | Correct short Arabic answer | Correct short Arabic answer |
| Return only JSON from a meeting note | Added Markdown fences | Plain JSON | Plain JSON |

The extraction prompt named both Ahmed and Sara without defining which person `name` should mean. The harness’s stored expected value of Sara is therefore not a valid content-grading criterion. All models returned Ahmed and the correct time. The useful observation is formatting: both Qwen models returned plain JSON, while LFM2 added code fences. No aggregate accuracy score is assigned to this small set.

These checks justify testing Qwen3.5 as a stronger everyday text option. They do not establish that it matches Qwen3-4B on difficult coding, long documents, or multi-step reasoning. Qwen3-4B remains a possible quality-oriented option when extra waiting is acceptable.

## Process load and memory

| Measurement | Qwen3-4B | Qwen3.5-2B |
|---|---:|---:|
| Process start → healthy at 2K | 6.788 s | 3.412 s |
| Process start → healthy at 4K | 7.895 s | 3.401 s |
| Measured process high-water RSS at 2K, including task samples | About 4.97 GiB | About 2.72 GiB |
| Measured process high-water RSS at 4K, three-task sample | About 5.26 GiB | About 2.57 GiB |
| Lowest sampled phone `MemAvailable` across the trial | About 3.18 GiB | About 4.74 GiB |
| Largest sampled candidate `VmSwap` | About 264 MiB | 0 |

RSS is resident process memory, including mapped pages; it is not uniquely owned physical memory or a weights-plus-cache calculation. `VmHWM` records a process peak, including load-time allocations. All original services were still present, and Android memory availability changed between sessions. The smaller 4K Qwen3.5 peak came from only three tasks and does not mean increasing context reduces RAM.

Process-start timings exclude downloads, phone staging, and host/phone hash verification. The model file had just been verified on the phone and was potentially cached. These are fresh process launches, not uncached disk or reboot benchmarks. Battery-temperature samples stayed at or below 22.9°C during the successful trial records; this was not a sustained thermal or battery-drain test.

At 4K, only the two arithmetic questions and the English capital question were repeated. Qwen3-4B’s first-text median was 1.697 seconds, with 6.08 tokens/s generation. Qwen3.5-2B’s first-text median was 0.923 seconds, with 11.14 tokens/s. Both answered correctly. The smaller task set and different load state explain why these medians cannot prove a 4K speed improvement. No long-context recall test was run.

The analytical KV tables in `MODEL_TEST_PLAN.md` remain planning estimates. Measured process memory is larger than the GGUF file plus the theoretical KV payload, so use the actual figures when budgeting the current runtime.

## Voice pipeline finding

On the English capital question, request → first Piper WAV-ready was **3.442 seconds for Qwen3-4B**. It was **1.975 seconds for Qwen3.5-2B**. Corresponding LFM2 examples were 1.570 and 1.437 seconds. These are single API examples, not microphone speech-end or first-audio-heard measurements.

Both Qwen arithmetic pipeline checks exposed the existing Piper engine’s numeric-text limitation. A separate bounded diagnostic reproduced it:

| Piper input | Result |
|---|---|
| `42` | HTTP 500, `invalid audio output` |
| `19 + 23 = 42` | HTTP 500, `invalid audio output` |
| `Forty two.` | HTTP 200, valid WAV; synthesis request took about 0.120 s |
| `Nineteen plus twenty three equals forty two.` | HTTP 200, valid WAV; synthesis request took about 0.393 s |

Qwen3-4B’s streaming sentence fallback also emitted `19 + 23 =` before the last number arrived. Before voice integration, use a spoken-answer instruction and deterministic number/operator normalization. Avoid sending an incomplete mathematical expression as the first spoken chunk. Preserve the original displayed text separately.

The diagnostic did not play the generated audio. It ran after the offline trials with the original Wi-Fi ON/data OFF state recorded. The old partial human voice acceptance remains closed; this experiment adds no speech-end or physically heard-audio records.

## Exactly what was installed and preserved

Both candidates were downloaded to separate host files, verified with streaming SHA-256, pushed to `.part` files on the phone, reverified there, and renamed only after matching size and hash. [3] [4] The older pre-existing Qwen3-VL file was not substituted.

| Candidate | Verified bytes | Repository revision | Phone path |
|---|---:|---|---|
| Qwen3-4B-Instruct-2507 Q4_K_M | 2,497,281,120 | `a06e946bb6b655725eafa393f4a9745d460374c9` | `/data/local/tmp/v70ai/experiments/qwen3-4b/Qwen3-4B-Instruct-2507-Q4_K_M.gguf` |
| Qwen3.5-2B Q4_K_M | 1,280,835,840 | `f6d5376be1edb4d416d56da11e5397a961aca8ae` | `/data/local/tmp/v70ai/experiments/qwen35-2b/Qwen3.5-2B-Q4_K_M.gguf` |

The respective SHA-256 digests are:

```text
Qwen3-4B:   3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597
Qwen3.5-2B: aaf42c8b7c3cab2bf3d69c355048d4a0ee9973d48f16c731c0520ee914699223
```

The candidate process used port 8084 and its own PID file, then stopped in cleanup. No candidate is left running or added to the picker. The working launcher, runtime binary, original weights, UI, and saved browser transcript were not replaced or edited. No MoE or alternative TTS model was installed.

Both successful runs preserved original PIDs **7200 / 7202 / 7204 / 7205**. All four original health endpoints returned HTTP 200 afterward. Before/after phone hashes matched for the launcher and five UI assets. The working UI build remains `7c271f2bfdaab1c6`.

A first Qwen3.5 attempt was interrupted by a host ADB daemon failure after model load. It is retained separately, with no completed inference records. The successful retry is the one summarized here. The harness now retries only recognized transient ADB startup failures and retains completed replies if telemetry fails.

Frontend regressions remain **35/35 passing**. The delivery verifier still passes with the earlier **42/42 phone geometry** and **14/14 modal** evidence. Those layout audits were not rerun or relabeled as Qwen trials.

## Reproduce and inspect the evidence

Run `tools/phone-qwen-trial.mjs` for Qwen3-4B, or append `--qwen35` for Qwen3.5-2B. Run `tools/summarize-qwen.mjs` to regenerate the comparison summary. The harness requires one authorized ADB device on server port 5038 and enough available RAM; it does not stop the original services to force a candidate to fit.

Raw records: `review/qwen-phone-results.json` and `review/qwen35-phone-results.json`. Combined metrics and answers: `review/qwen-comparison-summary.json`. Pinned sources: `review/qwen-asset.json` and `review/qwen35-asset.json`. Piper diagnostic: `review/qwen-numeric-tts-check.json`. Interrupted attempt: `review/qwen35-attempt1-phone-results.json`. Runtime logs: `review/qwen-2048-phone.log`, `review/qwen-4096-phone.log`, `review/qwen35-2048-phone.log`, and `review/qwen35-4096-phone.log`.

For the next app integration, favor Qwen3.5-2B at 2K first. Offer Qwen3-4B as an optional slower text model only if harder user prompts justify it. Keep the models on disk and switch the active text engine with a visible loading state. Solve the spoken-number issue before promoting either candidate as a voice default.

## References

[1]: https://huggingface.co/Qwen/Qwen3-4B-Instruct-2507 "Official Qwen3 4B text model and usage"
[2]: https://huggingface.co/Qwen/Qwen3.5-2B "Official Qwen3.5 2B model and non-thinking text mode"
[3]: https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF/tree/a06e946bb6b655725eafa393f4a9745d460374c9 "Pinned Qwen3 4B GGUF artifact repository"
[4]: https://huggingface.co/unsloth/Qwen3.5-2B-GGUF/tree/f6d5376be1edb4d416d56da11e5397a961aca8ae "Pinned Qwen3.5 2B GGUF artifact repository"
