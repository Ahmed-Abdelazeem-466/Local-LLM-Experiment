# MoE models and local voices for Ahmed’s phone

**Granite-3.1-3B-A800M-Instruct is my first practical MoE trial choice. Kokoro INT8 is my first English voice alternative to Piper.** For a smaller English speech footprint, try KittenTTS Nano 0.8 INT8. For Modern Standard Arabic speech, try Nabra-82M INT8. These are recommendations; none was downloaded or installed during the Qwen experiments.

*Manus AI · 13 December 2026. Target: vivo Android ARM64 phone with 11.18 GiB physical RAM. The existing inference stack is CPU-only.*

## MoE choices that fit the intended device

A Mixture-of-Experts model routes each token through selected expert networks inside one model. Your app’s model picker performs a separate operation: it selects which complete local model answers the next request. Expert selection does not automatically dedicate one expert to mathematics and another to secretarial work.

MoE reduces computation per token relative to activating every parameter. It does not reduce the stored model to its active parameter count. For predictable interactive latency, budget RAM for the quantized weights as well as cache and runtime buffers. Memory mapping or storage-backed expert paging can reduce resident memory, but can introduce storage stalls.

| Model | Total / active parameters | Q4_K_M weight file | Suggested role | Recommendation |
|---|---:|---:|---|---|
| **Granite-3.1-3B-A800M-Instruct** | 3.3B / 800M | About 2.02 GB | Local extraction, summarization, short retrieval-backed assistant tasks | First MoE experiment. Larger capacity than the smaller Granite while still having a practical weight footprint. [1] [2] |
| **Granite-3.1-1B-A400M-Instruct** | 1.3B / 400M | About 0.82 GB | Low-memory classification, extraction, short responses | Useful efficiency experiment, not an assumed quality upgrade over LFM2 or Qwen. [3] [4] |
| **Qwen3-30B-A3B-Instruct-2507** | 30.5B / 3.3B | Raw four-bit parameters alone: 15.25 GB | Stronger desktop-local model | Do not add as a normal phone option. Even that lower-bound payload exceeds the phone’s physical RAM before Android, cache, and quantization overhead. [5] |

IBM’s model names round the total parameter count. The architecture tables give 1.3B and 3.3B. The smaller Granite selects eight of 32 experts; the larger selects eight of 40. Both list English and Arabic among 12 supported languages and use Apache-2.0. Their advertised 128K context is not a sensible starting phone setting. [1] [3] [6]

At 2K context, the analytical FP16 attention cache is about 96 MiB for the smaller Granite and 128 MiB for the larger. At 4K it doubles. These figures use the published layer count, eight KV heads, and 64-dimensional heads. They exclude runtime overhead and are not phone measurements. [1] [3] [6]

Start a Granite trial at 2K, four big-core CPU threads, and one server slot. Compare against your actual LFM2 and Qwen prompts. Test short extraction, arithmetic, Arabic, and locally retrieved notes. A small active count alone does not establish lower latency or better answers on this MediaTek device. The pinned runtime’s compatibility with Granite still needs its own load test.

Qwen3-4B-Instruct-2507 and Qwen3.5-2B are not MoE models. The latter has hybrid recurrent and full-attention layers, but its 2B model uses dense feed-forward layers. General descriptions of the Qwen3.5 family also cover larger MoE variants. [7] [8]

## Voice alternatives to Piper

| Candidate | Verified model/package footprint | Language and voices | Why try it | License and Android route |
|---|---|---|---|---|
| **Kokoro INT8, sherpa v1.1 package** | 114 MB ONNX model; 53.8 MB voice data; about 215 MB complete package | This sherpa package documents English and Chinese, with 103 speakers | First English quality-oriented comparison. Try `af_heart` or `am_michael`; judge sound and sentence latency on the phone. | Kokoro weights and the packaged license are Apache-2.0. Concrete ARM64 Android engines exist. [9] [10] [11] [12] |
| **KittenTTS Nano 0.8 INT8** | 15M parameters; about 25 MB model | English; eight voices: Bella, Jasper, Luna, Bruno, Rosie, Hugo, Kiki, Leo | First low-footprint alternative. Compare two voices on the same short phrases. | This exact 0.8 INT8 model is Apache-2.0. A sherpa ARM64 Android engine is listed. [12] [13] |
| **Nabra-82M INT8** | 83 MB ONNX; about 512 KB voice data; text-processing resources extra | Modern Standard Arabic; one voice, `af_msa`, speaker ID 0 | First Arabic speech trial. It uses the Kokoro-compatible sherpa runtime. | Apache-2.0 package; Android APIs and an ARM64 engine are documented. [12] [14] [15] |

The original Kokoro v1.0 model card lists eight languages and 54 voices. The selected sherpa v1.1 package has a different voice inventory and explicitly documents English/Chinese support. Standard Kokoro is not my Arabic choice. Nabra is an Arabic fine-tune with its own model and phoneme vocabulary. [9] [10] [14]

Nabra’s author reports a faint noise floor for the smaller INT4 package, so I would test INT8 first. It produces 24 kHz audio and has a 510-token sequence cap. It is Modern Standard Arabic, not a validated Egyptian-dialect voice. [14]

Keep the Kitten version explicit. The newer KittenTTS 2 family has different language coverage, runtime requirements, and model licenses. Those claims do not transfer to Nano 0.8 INT8. [13] [16]

These alternatives have local Android deployment paths, but none has been timed or acoustically compared on your phone here. Model-file size is not peak synthesis RAM. Sound preference also cannot be established from a model card.

## Adding voices without losing the existing reliability fixes

A different Piper voice is a lower-disruption change within the existing VITS/Piper engine. Replacing it with Kokoro or Kitten changes the model configuration, token/phoneme resources, and possibly the bundled sherpa native libraries. Do not drop an arbitrary ONNX file into the Piper directory and expect it to work.

Preserve bounded POST requests, input limits, sentence chunking, owned cancellation, and a responsive health endpoint. Add the replacement engine as a separate candidate before changing the default. Keep the current Piper voice available for rollback.

Use the same ten short phrases for each engine, including numbers, dates, names, and questions. Measure process load separately, sentence submission to WAV-ready, synthesis real-time factor, and peak process memory. Then listen on the phone and measure first audio heard separately. Finally repeat synthesis while an LLM generates, because the engines compete for the same CPU cores.

For the eventual app, keep **Model** and **Voice** as separate choices. Retain a fast everyday model, a stronger text model only when its measured trade-off is worthwhile, and a vision specialist. Load inactive large text models on demand rather than keeping every candidate running.

## References

[1]: https://huggingface.co/ibm-granite/granite-3.1-3b-a800m-instruct "IBM Granite 3.1 3B A800M official model card"
[2]: https://huggingface.co/bartowski/granite-3.1-3b-a800m-instruct-GGUF "Granite 3.1 3B GGUF quantization sizes"
[3]: https://huggingface.co/ibm-granite/granite-3.1-1b-a400m-instruct "IBM Granite 3.1 1B A400M official model card"
[4]: https://huggingface.co/bartowski/granite-3.1-1b-a400m-instruct-GGUF "Granite 3.1 1B GGUF quantization sizes"
[5]: https://huggingface.co/Qwen/Qwen3-30B-A3B-Instruct-2507 "Qwen 30B MoE total and active parameter counts"
[6]: https://huggingface.co/ibm-granite/granite-3.1-3b-a800m-instruct/raw/main/config.json "Granite 3B expert and attention configuration"
[7]: https://huggingface.co/Qwen/Qwen3-4B-Instruct-2507 "Qwen3 4B dense text model"
[8]: https://huggingface.co/Qwen/Qwen3.5-2B "Qwen3.5 2B hybrid dense model architecture"
[9]: https://huggingface.co/hexgrad/Kokoro-82M "Kokoro official model card and Apache license"
[10]: https://k2-fsa.github.io/sherpa/onnx/tts/pretrained_models/kokoro.html "Kokoro sherpa packages and language support"
[11]: https://huggingface.co/csukuangfj/kokoro-int8-multi-lang-v1_1/tree/main "Current Kokoro INT8 ONNX and complete package sizes"
[12]: https://k2-fsa.github.io/sherpa/onnx/tts/apk-engine.html "Concrete ARM64 Android offline TTS engines"
[13]: https://huggingface.co/KittenML/kitten-tts-nano-0.8-int8 "Kitten Nano 0.8 INT8 model size, voices and license"
[14]: https://huggingface.co/marwanelamami/nabra-82m-sherpa-onnx "Nabra Arabic ONNX sizes, voice, limitations and license"
[15]: https://huggingface.co/csukuangfj/nabra-82m-arabic-int8 "Nabra compatibility with the sherpa Kokoro runtime"
[16]: https://github.com/KittenML/KittenTTS "Kitten version families and separate model licensing"
