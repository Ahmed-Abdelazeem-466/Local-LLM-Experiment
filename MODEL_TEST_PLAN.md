# Local model choices and context RAM for Ahmed's phone

Use **one local model picker**, not a provider menu. Keep a fast model for everyday conversation, a vision specialist for photos, and add a stronger text option only if it earns its extra wait on your phone. All inference stays on the device. Start text trials at **2K–4K context**.

*Prepared by Manus AI · 13 December 2026. Updated after authorized Qwen3-4B and Qwen3.5-2B phone CPU trials. Both are separately stored experimental weights; neither is integrated into the picker or left running. Other candidates remain recommendations.*

## Which local models to test

Your existing LFM2-1.2B remains the measured baseline. It is fast enough for short replies, but the earlier voice test exposed an arithmetic error. A faster runtime will not repair that reasoning weakness.

| Candidate | Suggested role | Rounded Q4_K_M weight file | Published context ceiling | My assessment |
|---|---|---:|---:|---|
| **LFM2.5-1.2B-Instruct** | Efficient everyday voice, extraction, short instructions, retrieval-backed answers | 731 MB ≈ 0.681 GiB | 32,768 tokens | Lowest-disruption comparison with your current model. Supports English and Arabic; its card discourages knowledge-heavy tasks and programming. [1] [5] |
| **LFM3-1.7B** | A newer efficient local default to compare against LFM2.5 | 1.10 GB ≈ 1.024 GiB | 262,144 tokens | My first efficiency-oriented candidate if a compatible runtime can be built separately. Its card also discourages complex multi-step and agentic coding tasks. [2] [3] [6] |
| **Qwen3.5-2B** | General local chat and a possible text-plus-image model | 1.28 GB ≈ 1.192 GiB | 262,144 tokens | Tested text-only at 2K: median first text 1.081 s, generation 11.17 tokens/s. My current balanced text candidate; arithmetic and logic checks passed. No image projector downloaded; vision remains untested. [4] [7] |
| **Qwen3-4B-Instruct-2507** | Quality-oriented instructions, reasoning, and small coding tasks when you accept extra latency | 2.50 GB ≈ 2.328 GiB | 262,144 tokens | Tested at 2K: median first text 2.060 s, generation 5.90 tokens/s. Arithmetic and logic checks passed. Optional slower text candidate, not the preferred everyday choice from this small trial. [8] [9] |

LFM2.5 and LFM3 remain untested roles. The two Qwen figures above are measured on your phone; see `QWEN_PHONE_TRIAL.md` for the task set, settings, memory, and limitations. Liquid's published mobile speed examples use other devices. Qwen's benchmark scores are not your phone's latency or task accuracy. The Qwen models use Apache 2.0; review Liquid's model-specific license before distributing your app. [1] [2] [4] [8]

The pinned CPU llama-server successfully loaded both Qwen candidates at 2K and 4K without a replacement runtime. LFM2.5/LFM3 compatibility remains untested. Retain the working binary, models, and launcher.

For a compact comparison, reuse the same short English questions and include Arabic if you want Arabic answers. Include the failed spoken arithmetic question, extraction, short writing, and a few retrieval-backed questions. Record correctness separately from first-text and first-audio latency. Keep one local text model loaded at a time so the RAM and CPU comparison stays meaningful.

## What a context window contains

A context window is the number of tokens a model can work with in one generation. It includes system instructions, the selected conversation history, the new question, tool or document text, and the generated answer. Image inputs also consume a model-specific token or embedding budget.

Tokens are pieces of text, not words. English and Arabic tokenize differently, and code or punctuation can change the count. A rough word conversion is not a reliable memory budget. If a context holds 4,096 tokens and you reserve 512 for the answer, the input must fit in the remaining 3,584, including formatting and instructions.

### Your current app is using 2,048 tokens

Both text and vision launchers currently use `-c 2048`. The frontend's `contextMessages` helper uses an approximate 1,300-token input budget, keeps complete recent question/answer pairs, and rejects an oversized prompt. The approximation is `ceil(characters / 3) + 8` per message; it is not the model's tokenizer.

The browser can save up to 200 transcript messages, but it sends only a bounded recent subset to the LLM. Saved conversation storage and active model context are different. A 32K-capable model loaded with `-c 2048` still has a 2K runtime context. Generated answers currently have separate caps of 96 tokens for voice and 160 for text.

For a secretary or document assistant, retrieval is more useful than always loading the entire archive. Keep notes in durable storage, retrieve the relevant passages, and put those passages into a short active context. Long advertised windows do not guarantee accurate recall of every fact in the middle of a document.

## How context length changes RAM

Model weights are mostly fixed for a selected model and quantization. The **key/value cache**, usually called the KV cache, stores attention information from tokens already processed. Its size grows with context for full-attention layers. Hybrid models also have recurrent or convolution state. [10] [11] [12] [13] [14]

For one sequence with FP16 keys and values, the full-attention calculation is:

```text
KV bytes = tokens × attention layers × KV heads × head dimension × (2 + 2 bytes)
```

The two byte terms represent keys and values. Use KV heads, not query heads: grouped-query attention can make these counts very different. The estimates below come from the official configurations, not from parameter count alone. [10] [11] [12] [13]

| Model | Full-attention layers | KV heads | Head dimension | Full-attention FP16 cache per token |
|---|---:|---:|---:|---:|
| LFM2.5-1.2B | 6 | 8 | 64 | 12 KiB |
| LFM3-1.7B | 6 | 4 | 128 | 12 KiB, plus bounded sliding cache |
| Qwen3.5-2B | 6 | 2 | 256 | 12 KiB, plus recurrent state |
| Qwen3-4B | 36 | 8 | 128 | 144 KiB |

### Cache-only RAM at each context length

**These are analytical FP16 KV estimates, not measured peak RAM.** They assume one sequence and no cache quantization. MiB and GiB are binary units: 1 GiB = 1,024 MiB. The model-file MB/GB figures above use decimal units.

| Configured tokens | LFM2.5 KV, MiB | LFM3 KV, MiB* | Qwen3.5-2B KV, MiB† | Qwen3-4B KV, MiB |
|---:|---:|---:|---:|---:|
| 2,048 — 2K | 24 | 26.5 | 24 | 288 |
| 4,096 — 4K | 48 | 50.5 | 48 | 576 |
| 8,192 — 8K | 96 | 98.5 | 96 | 1,152 |
| 16,384 — 16K | 192 | 194.5 | 192 | 2,304 |
| 32,768 — 32K | 384 | 386.5 | 384 | 4,608 |
| 65,536 — 64K | Beyond published support | 770.5 | 768 | 9,216 |
| 131,072 — 128K | Beyond published support | 1,538.5 | 1,536 | 18,432 |
| 262,144 — 256K | Beyond published support | 3,074.5 | 3,072 | 36,864 |

\* LFM3 has five sliding-attention layers with a 256-token window. An optimized bounded allocation adds 2.5 MiB to the full-attention cache. A backend that allocates those layers for the full context instead uses **22 KiB/token** overall. At 32K that alternative is 704 MiB; at 256K it is 5,632 MiB. Recurrent/convolution state and runtime overhead are extra. [11] [14]

† Qwen3.5-2B has 18 linear/recurrent layers. A theoretical FP32 recurrent matrix state from its configuration adds about **18 MiB**, separately from the KV table. Runtime state snapshots, convolution state, and implementation-specific buffers can add more. The weights-plus-cache table below includes that 18 MiB estimate. [12]

LFM2.5's positional configuration contains a larger number than its model card's 32,768 supported window. This plan uses the model card limit rather than treating the positional number as supported long-context performance. [1] [10]

Your installed original LFM2-1.2B has the same relevant full-attention dimensions as LFM2.5. Its theoretical FP16 attention cache is also 24 MiB at the current 2K setting, before other state and runtime overhead. No actual KV allocation was captured from its startup log. [15]

### Weights plus cache, before runtime overhead

| Model | Core budget at 4K, GiB | At 8K, GiB | At 32K, GiB |
|---|---:|---:|---:|
| LFM2.5-1.2B | 0.73 | 0.77 | 1.06 |
| LFM3-1.7B | 1.07 | 1.12 | 1.40 |
| Qwen3.5-2B, text path | 1.26 | 1.30 | 1.58 |
| Qwen3-4B | 2.89 | 3.45 | 6.83 |

This table adds rounded Q4_K_M file bytes to the estimated attention cache. It is a core planning budget, not total process RAM. Add compute graphs, scratch/batch buffers, allocator overhead, cache padding, and additional model state. Image mode adds Qwen's roughly **0.622 GiB projector weights** plus image-processing activations. [5] [6] [7] [9]

The phone also needs RAM for Android, Chrome, Whisper, Piper, and the existing vision service. Memory-mapped model pages and shared file caching make a simple sum of process RSS imperfect. Measure the complete active configuration after loading a model and processing representative prompts.

### Why the advertised maximum is often impractical

At 256K, Qwen3-4B's estimated KV cache alone is **36 GiB**. At 32K, its weights-plus-cache core budget is about 6.83 GiB. Your phone cannot treat its published 256K ceiling as a usable local setting.

Hybrid models use much less attention-cache RAM, but a long prompt still takes time to process. Large contexts can make first-text latency unacceptable for voice. Flash attention can reduce some working memory and improve attention execution; it does not remove the stored KV cache.

A static cache can reserve the configured maximum when the service starts. A dynamic cache grows as tokens are processed. Sliding attention can bound the cache in sliding layers, while full-attention layers still grow. The exact allocation depends on the runtime. [14]

Four-bit **weights** do not automatically give you a four-bit **KV cache**. An 8-bit cache roughly halves the FP16 payload, and a 4-bit cache roughly quarters it. Quantization metadata adds overhead, and support, quality, and latency vary. Quantized-cache latency can be worse at short context lengths. No cache-quantization change was made in this prototype. [14]

Independent simultaneous sequences need their own context state. In server runtimes, context capacity may be divided among slots or configured per slot; check those semantics before assuming a concurrency multiplier. Your text service currently uses `-np 1`.

## What fits your phone

The read-only phone snapshot taken at about **20:47 on 13 December 2026** recorded:

| Item | Snapshot |
|---|---:|
| Physical `MemTotal` | 11,727,264 KiB ≈ **11.18 GiB** |
| `MemAvailable` at that moment | 4,560,776 KiB ≈ **4.35 GiB** |
| `SwapTotal` | 12,582,908 KiB ≈ **12.00 GiB** |
| Installed original LFM2 GGUF | 730,893,248 bytes ≈ **0.681 GiB** |

Swap is not additional physical RAM. Its backing was not inspected. `MemAvailable` changes with apps, caches, and services; it is not a fixed allowance. The installed baseline model was already part of the active system, so this snapshot is not an empty-phone model capacity test.

My starting settings for a later comparison are **2K–4K for voice**, with 8K tried only when extra conversation or document context is useful. Keep a separate short voice profile rather than forcing every task through the largest context. For Qwen3-4B, prefer 2K–4K initially and unload the previous text model first. Measure peak memory and sustained latency before raising it.

For long documents, retrieve selected passages locally rather than pushing the whole archive through every model.

The reproducible calculations are in `tools/context-memory.mjs`; the full eight-length results are in `review/context-memory-estimates.json`. The raw phone snapshot is in `review/context-current-phone.json`.

## One picker for local models

Use Claude’s model menu as the **interaction pattern**: choose the engine for the next message without leaving the conversation. The choices are your own installed models, not Anthropic or Google services.

| Role | Model | Availability |
|---|---|---|
| Everyday | LFM2-1.2B | Installed. Good baseline for short text and voice turns. |
| Vision | SmolVLM2-500M | Installed. Choose a photo or explicitly capture a frame. A camera preview alone should never reroute a text prompt. |
| Balanced stronger text | Qwen3.5-2B | Separately downloaded and phone-tested, text-only. Not yet integrated or running. Favor this as the next text integration. |
| Slower text option | Qwen3-4B-Instruct-2507 | Separately downloaded and phone-tested. Not yet integrated or running; add only if harder prompts justify the wait. |

My recommendation is to keep Everyday and Vision in the picker now. Qwen3.5-2B is the next text-integration candidate from the current measured comparison; Qwen3-4B is optional. Both require spoken-number handling before voice integration. Test LFM2.5 or LFM3 as **challengers for Everyday**, not as more nearly identical choices. Promote a stronger model when it answers your actual difficult prompts more accurately and still fits alongside Whisper and Piper. Keep the real model name visible rather than promising a “smart” tier without measurements.

Today, switching between the two already-running services changes the route for subsequent requests; it does not load another copy of a model. For a future larger text option, keep its weights on disk, unload the inactive text engine, and show a loading state before enabling Send. Retain the transcript in the app and rebuild a bounded prompt for the new engine; its KV cache cannot be transferred. The current vision route takes the chosen image and question rather than replaying the full text conversation. No API keys, subscriptions, or silent online fallback are needed.

## References

[1]: https://huggingface.co/LiquidAI/LFM2.5-1.2B-Instruct "LFM2.5-1.2B-Instruct official model card"
[2]: https://huggingface.co/LiquidAI/LFM3-1.7B "LFM3-1.7B official model card"
[3]: https://www.liquid.ai/blog/lfm3 "Liquid AI LFM3 announcement and runtime support"
[4]: https://huggingface.co/Qwen/Qwen3.5-2B "Qwen3.5-2B official model card"
[5]: https://huggingface.co/LiquidAI/LFM2.5-1.2B-Instruct-GGUF/tree/main "Official LFM2.5 GGUF weight files"
[6]: https://huggingface.co/LiquidAI/LFM3-1.7B-GGUF/tree/main "Official LFM3 GGUF weight files"
[7]: https://huggingface.co/unsloth/Qwen3.5-2B-GGUF/tree/main "Qwen3.5-2B GGUF and vision projector files"
[8]: https://huggingface.co/Qwen/Qwen3-4B-Instruct-2507 "Qwen3-4B-Instruct-2507 official model card"
[9]: https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF/tree/main "Qwen3-4B-Instruct-2507 GGUF weight files"
[10]: https://huggingface.co/LiquidAI/LFM2.5-1.2B-Instruct/raw/main/config.json "Official LFM2.5 attention configuration"
[11]: https://huggingface.co/LiquidAI/LFM3-1.7B/raw/main/config.json "Official LFM3 global and sliding attention configuration"
[12]: https://huggingface.co/Qwen/Qwen3.5-2B/raw/main/config.json "Official Qwen3.5-2B attention and recurrent configuration"
[13]: https://huggingface.co/Qwen/Qwen3-4B-Instruct-2507/raw/main/config.json "Official Qwen3-4B attention configuration"
[14]: https://huggingface.co/docs/transformers/en/kv_cache "Hugging Face dynamic, static, sliding, and quantized cache guide"
[15]: https://huggingface.co/LiquidAI/LFM2-1.2B/raw/main/config.json "Official original LFM2-1.2B configuration"
