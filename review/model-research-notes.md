# Model recommendation source notes — 13 December 2026

These are source facts for a recommendation, not phone benchmarks. No models have been downloaded or switched.

- https://huggingface.co/LiquidAI/LFM2.5-1.2B-Instruct — 1.17B text-only hybrid; official GGUF available; 32,768 context; supports English and Arabic among eight languages; recommended for extraction, agents, RAG, not knowledge-heavy tasks or programming. LFM1.0 license. Mobile speed examples are Snapdragon devices, not Ahmed's MediaTek phone.
- https://www.liquid.ai/blog/lfm3 — published 27 October 2026, updated 5 November; LFM3-1.7B text, around 1 GB at 4-bit per vendor, 256K maximum context, new tri-hybrid architecture; vendor says native llama.cpp support. Runtime compatibility with the prototype's pinned build has not been tested. Vendor agentic benchmark claims are not independent or measured here.
- https://huggingface.co/Qwen/Qwen3.5-2B — Apache 2.0; 2B language model plus vision encoder; 262,144 advertised context; non-thinking default; vendor notes potential thinking loops in thinking mode. Modern runtime required; no inference on this phone yet.

Recommendation dimensions: fast local everyday voice; instruction/coding quality when extra latency is acceptable; optional cloud specialist with visible network/cost/data-send controls. Start with a short 2K–4K context, 4-bit quantization, and one active text model. Keep existing Whisper/Piper services and CPU-only runtime as the measured baseline.

## Context and file-size facts

- LFM2.5 config: https://huggingface.co/LiquidAI/LFM2.5-1.2B-Instruct/raw/main/config.json — six full-attention layers, eight KV heads, 2048 hidden / 32 query heads = 64 head dimension. The model card's supported context is 32,768; config positional maximum is larger and is not used as the recommendation limit.
- LFM3 config: https://huggingface.co/LiquidAI/LFM3-1.7B/raw/main/config.json — six full-attention + five sliding layers, four KV heads, 128 head dimension, 256 sliding window. Optimized FP16 global cache costs 12 KiB/token plus 2.5 MiB sliding cache; full-length sliding allocation would instead cost 22 KiB/token.
- Qwen3.5-2B config: https://huggingface.co/Qwen/Qwen3.5-2B/raw/main/config.json — six full-attention layers, two KV heads, 256 head dimension; 18 recurrent layers add state separate from the linear-in-context cache. FP16 full-attention KV = 12 KiB/token.
- Qwen3-4B-Instruct-2507 config: https://huggingface.co/Qwen/Qwen3-4B-Instruct-2507/raw/main/config.json — 36 full-attention layers, eight KV heads, 128 head dimension. FP16 KV = 144 KiB/token.
- Rounded Q4_K_M file sizes: LFM2.5 731 MB (official GGUF tree); LFM3 1.10 GB (official GGUF tree); Qwen3.5-2B 1.28 GB plus separate 668 MB F16 vision projector (Unsloth GGUF tree); Qwen3-4B 2.50 GB (Unsloth GGUF tree). File size is not peak process RAM.
- Cloud pricing: https://ai.google.dev/gemini-api/docs/pricing and https://platform.claude.com/docs/en/about-claude/pricing — optional remote inference, token/tool charges; free tiers and models have quotas and differing data-use policies.
- Google AI subscription/API credits: https://aistudio.google.com/docs/google-ai-plans — eligible Pro/Ultra can claim bounded monthly credits for paid API keys; app/AI Studio allowances are not unlimited external API usage.
- Claude Pro: https://support.claude.com/en/articles/8325606-what-is-the-pro-plan — Claude Console API usage is billed separately from Pro.

Actual phone read-only snapshot at about20:47: MemTotal11,727,264 KiB =11.18 GiB; MemAvailable4,560,776 KiB =4.35 GiB. Installed LFM2 GGUF730,893,248 bytes. Tracked launcher config remains2,048 tokens. Startup-cache grep returned no figures, so no actual KV allocation measurement is claimed.
