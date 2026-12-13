# Qwen, MoE and local TTS source notes

13 December 2026. This is supporting research, not phone benchmark evidence.

- https://huggingface.co/Qwen/Qwen3-4B-Instruct-2507 — official text-only 4.0B dense model, 36 layers, 8 KV heads, 262,144 native context, non-thinking-only, Apache-2.0. Its suggested sampling differs from the prototype; comparison will use matching prototype settings and state this explicitly.
- https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF/blob/main/Qwen3-4B-Instruct-2507-Q4_K_M.gguf — exact candidate GGUF. HF API metadata saved in qwen-asset.json: revision a06e946bb6b655725eafa393f4a9745d460374c9; 2,497,281,120 bytes; SHA-256 3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597. The pre-existing Qwen3VL file is not this model.
- https://huggingface.co/ibm-granite/granite-3.1-1b-a400m-instruct and https://huggingface.co/ibm-granite/granite-3.1-3b-a800m-instruct — architecture table identifies 1.3B/400M active and 3.3B/800M active, respectively; 32/40 experts, top-8; English and Arabic among 12 languages; Apache-2.0. Generic prose incorrectly calls architecture dense: use table/config confirmation. No phone test performed.
- https://huggingface.co/Qwen/Qwen3-30B-A3B-Instruct-2507 — 30.5B total, 3.3B active, 128 experts, 8 selected, Apache-2.0; full 4-bit raw parameter payload alone is 15.25GB before metadata/cache. Not a sensible all-resident phone model on 11.18GiB physical RAM.
- https://huggingface.co/hexgrad/Kokoro-82M — 82M, Apache-2.0 weights, v1.0 has 8 languages/54 voices; use exact voice/language list before recommending Arabic. Local runtime choice is sherpa-onnx, not hosted API.
- https://github.com/KittenML/KittenTTS — current repository retains lightweight 0.8 ONNX: nano 15M, int8 25MB; micro 40M/41MB; mini 80M/80MB. New KittenTTS2 has separate model licensing; do not conflate its license or language coverage with 0.8.
- https://k2-fsa.github.io/sherpa/onnx/tts/apk-engine.html — concrete arm64-v8a Android engines exist for Kokoro, Kitten nano0.8-int8/micro/mini, and Nabra82M Arabic int8. Model licenses separate from Apache-2.0 sherpa runtime.

Read-only phone preflight at approximately22:16: MemTotal11,727,264KiB; MemAvailable5,204,544KiB; available data storage165,373,248KiB. Four original PIDs7200/7202/7204/7205 running. Build7c271f2bfdaab1c6. Wi-Fi1/mobile data0. Battery72%,24.1C. Candidate runtime1.1.1-dev, commit0bc838c, Android aarch64 Clang18.0.1. No original service interruption.

Further verified source details:

https://huggingface.co/bartowski/granite-3.1-1b-a400m-instruct-GGUF lists Q4_K_M 0.82GB, Q8_0 1.42GB, F16 2.67GB. https://huggingface.co/bartowski/granite-3.1-3b-a800m-instruct-GGUF lists Q4_K_M 2.02GB, Q8_0 3.51GB, F16 6.60GB. These are weights, not full RAM. https://huggingface.co/ibm-granite/granite-3.1-3b-a800m-instruct/raw/main/config.json confirms GraniteMoeForCausalLM/model_type granitemoe, 40 local experts and8 per token,32layers/8KVheads/64head dimension. Its FP16 KV estimate is64KiB/token,128MiB at2K/256MiB at4K. The1.3B variant has24layers, same KVheads/dim,48KiB/token,96MiB2K/192MiB4K.

https://huggingface.co/KittenML/kitten-tts-nano-0.8-int8 explicitly licenses weights Apache-2.0,15M/~25MB,8 named voices Bella/Jasper/Luna/Bruno/Rosie/Hugo/Kiki/Leo,24kHz. Android engine listing labels this English; don't transfer current KittenTTS2 multilingual claims to this0.8 model.

https://k2-fsa.github.io/sherpa/onnx/tts/pretrained_models/kokoro.html documents Android-compatible Kokoro packages. v1.0 sherpa package explicitly adds only English/Chinese despite broader original model languages; v1.1 has103speakers. Original82M card licenses weights Apache-2.0. English starting voices af_heart/am_michael; no Arabic recommendation for standard Kokoro.

https://huggingface.co/marwanelamami/nabra-82m-sherpa-onnx: Nabra MSA single voice af_msa/sid0,24kHz,510token cap; INT8 ONNX83MB,INT4 57MB,FP16 163MB; voices512KB. Apache-2.0 package/base. Author notes faint INT4 noise floor: prefer INT8 for trial. https://huggingface.co/csukuangfj/nabra-82m-arabic-int8 and the official arm64-v8a Android APK catalog confirm Kokoro runtime compatibility. These are recommendation-only, not installed/tested here.

At22:25 Ahmed additionally authorized testing Qwen3.5-2B. Official https://huggingface.co/Qwen/Qwen3.5-2B verifies 2B language model with vision encoder,24layers,hybrid18GatedDeltaNet/6fullattention,2KVheads/256head dim,non-thinking by default,Apache-2.0. Text-only GGUF trial will omit mmproj; no vision benchmark implied. Exact GGUF https://huggingface.co/unsloth/Qwen3.5-2B-GGUF/blob/main/Qwen3.5-2B-Q4_K_M.gguf is1.28GB; metadata pinned separately. General family MoE language does not make this2B dense FFN model an MoE.

https://huggingface.co/csukuangfj/kokoro-int8-multi-lang-v1_1/tree/main lists114MB model.int8.onnx and53.8MB voices.bin; whole package215MB including dictionaries/espeak resources. Use these current exact package figures rather than older92MB claims.
