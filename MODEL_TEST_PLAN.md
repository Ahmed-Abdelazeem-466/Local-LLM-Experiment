# Local model choices and context RAM for Ahmed's phone

A small local model should remain your default, with Gemini and Claude available through an explicit online selector for harder tasks. That fits your aim of avoiding subscriptions for everyday use while keeping access to stronger models when needed. Start local tests at **2K–4K context**, not at the model's advertised maximum.

*Prepared by Manus AI · 13 December 2026. Recommendations only: no replacement LLM was downloaded, switched, or integrated.*

## Which local models to test

Your existing LFM2-1.2B remains the measured baseline. It is fast enough for short replies, but the earlier voice test exposed an arithmetic error. A faster runtime will not repair that reasoning weakness.

| Candidate | Suggested role | Rounded Q4_K_M weight file | Published context ceiling | My assessment |
|---|---|---:|---:|---|
| **LFM2.5-1.2B-Instruct** | Efficient everyday voice, extraction, short instructions, retrieval-backed answers | 731 MB ≈ 0.681 GiB | 32,768 tokens | Lowest-disruption comparison with your current model. Supports English and Arabic; its card discourages knowledge-heavy tasks and programming. [1] [5] |
| **LFM3-1.7B** | A newer efficient local default to compare against LFM2.5 | 1.10 GB ≈ 1.024 GiB | 262,144 tokens | My first efficiency-oriented candidate if a compatible runtime can be built separately. Its card also discourages complex multi-step and agentic coding tasks. [2] [3] [6] |
| **Qwen3.5-2B** | General local chat and a possible text-plus-image model | 1.28 GB ≈ 1.192 GiB | 262,144 tokens | Worth testing in default non-thinking mode. Its card warns that thinking mode can loop. The separate image projector adds about 668 MB, and CPU image speed must be measured. [4] [7] |
| **Qwen3-4B-Instruct-2507** | Quality-oriented instructions, reasoning, and small coding tasks when you accept extra latency | 2.50 GB ≈ 2.328 GiB | 262,144 tokens | My quality-first local candidate. It is non-thinking-only. Start at 2K–4K because its attention cache is much larger than the other three. [8] [9] |

These are test roles, not measured rankings on your MediaTek phone. Liquid's published mobile speed examples use other devices. Qwen's benchmark scores are not your phone's latency or task accuracy. The Qwen models use Apache 2.0; review Liquid's model-specific license before distributing your app. [1] [2] [4] [8]

The prototype's pinned CPU llama-server has not been tested with these newer architectures. A future model trial should first check tokenizer/chat-template support and runtime compatibility. Build a candidate runtime separately and retain the current working binary, models, and launcher.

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

For long documents, use retrieval and selected chunks. If a task really needs a very large active context or stronger reasoning, send it to an explicitly selected cloud model instead.

The reproducible calculations are in `tools/context-memory.mjs`; the full eight-length results are in `review/context-memory-estimates.json`. The raw phone snapshot is in `review/context-current-phone.json`.

## Gemini and Claude as optional specialists

A manual provider selector is a good design for this prototype. Use **Local / Gemini / Claude**, with a visible provider and model name before sending. Add role presets later, once your own task tests show which provider helps.

| Option | Suggested initial preset | Connection and data behavior |
|---|---|---|
| Local | Everyday private voice, quick instructions, retrieval from local notes | On-phone inference; current Whisper/Piper pipeline can stay local |
| Gemini API | Images, document questions, and general cloud assistance | Internet required; selected inputs leave the device |
| Claude API | Coding, careful writing, and difficult instruction-following | Internet required; selected inputs leave the device |

These presets are my proposed starting choices, not exclusive capabilities or a verified winner for every task. Gemini can code and Claude can work with images. The purpose of presets is to reduce your choices, not lock a model to one function.

Full Gemini and Claude models are remote services, not GGUF weights to load into your phone's RAM. Google's open-weight **Gemma** family is separate from Gemini. Large cloud contexts use the provider's server memory; the phone holds the client data, uploads, and response, rather than the provider's model weights and KV cache. Current API documentation lists selected Gemini and Claude models with around one-million-token contexts, but limits differ by model and endpoint. [16] [17]

Do not silently fall back from local to cloud. Show what data will be sent, any attachment, the approximate token/cost budget, and whether history is included. Offer a short-history mode so a model switch does not upload the entire private transcript. An offline selection should fail visibly rather than reroute.

API access and chat subscriptions have different allowances. Claude Pro does **not** include Claude Console API usage. Eligible Google AI Pro/Ultra subscribers can currently claim bounded monthly API credits, but those credits do not create unlimited API access. Free Gemini tiers have quotas and different data-use terms; free-tier data can be used to improve products, while paid-tier terms generally differ. Check the chosen model and billing tier before sending private notes. [16] [17] [18] [19]

Store API keys in an eventual native secure store or a suitable backend/proxy. Do not place them in static browser JavaScript or commit them to Git. Cloud integration has not been implemented in this UI redesign.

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
[16]: https://ai.google.dev/gemini-api/docs/pricing "Gemini API pricing, model context limits, and data-use terms"
[17]: https://platform.claude.com/docs/en/about-claude/pricing "Claude API pricing and context terms"
[18]: https://aistudio.google.com/docs/google-ai-plans "Google AI subscription plans and bounded API credits"
[19]: https://support.claude.com/en/articles/8325606-what-is-the-pro-plan "Claude Pro plan and separately billed API usage"
