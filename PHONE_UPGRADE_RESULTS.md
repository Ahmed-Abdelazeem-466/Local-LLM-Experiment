# Which models to use on your vivo

**Use Qwen3.5-2B for everyday conversation and switch to Qwen3-4B when an answer is worth a second opinion.** Both are deployed locally. Granite was faster than either on eight short prompts, but failed a deduction both Qwens got right. For photos, Qwen3-VL-4B was the best candidate tested: it read the headline exactly and was fastest on both new images. Even it took about 22 seconds, so treat it as a still-image specialist, not live camera narration.

*Manus AI · vivo V2550, Android 16 · December 2026 · deployed build `66505661f52d0a10`*

## Text: what the phone actually did

| Local model, Q4_K_M | Median first text | Median complete reply | Median generation | Process high-water RSS | Role now |
|---|---:|---:|---:|---:|---|
| Qwen3.5-2B | 1.081 s | 1.648 s | 11.17 tokens/s | 2.72 GiB | Starts loaded; everyday text and tutor |
| Qwen3-4B-Instruct-2507 | 2.060 s | 3.347 s | 5.90 tokens/s | 4.97 GiB | Selectable second text model |
| Granite-3.1-3B-A800M-Instruct | **0.799 s** | **1.275 s** | **25.89 tokens/s** | 3.86 GiB | Tested; on disk, stopped, not in the picker |

All three ran the same eight short text tasks on four big CPU cores, with a 2,048-token context, no GPU offload and Wi-Fi/mobile data both **off**. These were separate sessions, not simultaneous temperature-controlled trials. First text starts at the API request, not when you stop speaking. Throughput is the server’s generation rate with each model’s own tokenizer. RSS includes mapped pages and is not unique RAM ownership. [Earlier Qwen measurements](QWEN_PHONE_TRIAL.md) · [Raw Granite replies and timings](review/granite-phone-results.json).

**The phone did not use its GPU in these trials.** The runtime used `-ngl 0` (CPU only). I tried a separate Vulkan build for the vision encoder, but configuration stopped because the SPIRV-Headers dependency was missing. There is no GPU speed result yet.

**What Granite got right:** it answered both versions of 19 + 23 with 42, named Cairo in English and Arabic, extracted Thursday at 10 AM from the appointment note, and wrote a polite request for meeting notes under 20 words. It produced valid, unfenced JSON with `Sara` and `14:30`. The note mentioned two people without saying whose name to extract, so the name was not graded.

**What Granite got wrong:** given “All blue boxes are heavy. This box is blue,” it answered: “No, it's not necessarily heavy just because it's blue.” That makes six successes on seven unambiguous tasks, not a general accuracy score. The earlier Qwens both answered yes. Granite’s first text ranged from 0.649 to 0.933 seconds. Process start to healthy took 4.61 seconds after the phone had hashed the weights. The lowest sampled available phone memory was 2.93 GiB. The 2.02 GB weight matched its [pinned source][1] on both the computer and the phone. A sparse model can save work per token without being the smallest model in RAM.

**Use the picker:** open `http://127.0.0.1:8080` on the phone and tap the current model name. Only one Qwen text worker is loaded at a time. On a separate 2B → 4B → 2B test, the first reply after selecting 4B started in 10.52 seconds; switching back took 5.58 seconds. These include loading, not just generation. On a changed, deterministic number-only prompt, 2B twice returned `46` for 19 + 23; 4B returned `42`. Both had passed the ordinary arithmetic prompt. All three switched turns produced valid Piper WAVs after numeric normalization; successful speech synthesis did not make the wrong answer correct. [Switching and WAV evidence](review/qwen-runtime-smoke.json).

LFM2 was removed from the active project and phone; the verified [rollback copy](review/lfm-retirement.json) was kept. The router runs offline. Choosing a different local model never calls Gemini or Claude.

## Photos: what changes when the image is new?

| Model | New headline / river photo → first text | Identical repeat, same order | Peak process RSS observed | Answers |
|---|---:|---:|---:|---|
| [SmolVLM2-500M](review/vision-match-smol.json) | 27.064 / 23.848 s | 0.082 / 0.089 s | 0.94 GiB | Got headline but added a misread subheadline; identified river |
| [Qwen3-VL-4B](review/vision-match-vl4.json) | **22.462 / 22.117 s** | 0.227 / 0.211 s | 4.62 GiB | Exact `MEN WALK ON MOON`; identified river |
| [Qwen3.5-2B + matching projector](review/vision-match-vl2.json) | 33.025 / 33.073 s | 0.175 / 0.161 s | 3.14 GiB | Exact headline; identified river |

Each model saw the same two public fixture photos and questions, offline, at 64 image tokens. Each immediate repeat reused the identical image **and** prompt. It is not a speed estimate for changing frames or a different follow-up question. The two Qwens tied on answer quality here; 4B wins on fresh-image latency, not on every possible vision task. SmolVLM2 remains the deployed camera and screen reader to preserve RAM. The two stronger trials were stopped, not added to the picker. For reading small English text, dedicated on-device OCR followed by a text model is a better next experiment than relying on the headline result alone.

## Screen, tutor and search controls

**Voice layout.** The liquid-glass styling stays. Camera, Screen, Speak and End now share a bottom dock. The image controls open on demand, and timing/playback lives in the overflow menu. Opening Camera does not send anything to the model: choose a frame and use **Ask about this image**.

**Screen.** Tap **Screen**. This phone’s Chrome does not expose browser screen sharing, even on the secure local origin. Without an installation, select a screenshot yourself for a one-time question. The alternative is **Download companion APK from this phone** → install it yourself → **Open installed Android screen companion**. In the companion, select **Choose app or screen…**, allow notifications and approve Android’s sharing prompt. Prefer one app. Use **Keep frame** in the notification, return to preview it, then tap **Ask local vision model**. **Stop** discards the frame; the session times out after five minutes. Protected screens may be blank. This is selected-frame analysis, not continuous narration. The [optional APK](screen-companion/LocalScreenTutor.apk) was built, signature-checked and downloaded byte-for-byte from the phone UI; it was **not installed or capture-tested**. No private screenshots were taken. [Android’s consent model][2].

**English tutor.** Turn on **Tutor mode** in the chat or voice overflow menu. The local Whisper recognizer passes **words**, not your voice, to Qwen. If you say “Yesterday I go to school,” the tutor can suggest “Yesterday I went to school.” If you pronounce *ship* like *sheep* and Whisper writes *ship*, Qwen has no way to hear the difference. It cannot assess your accent, vowels, stress or intonation from that text. That needs a separate, consented audio-analysis path. For a more expressive **output** voice, my first English choice to audition is **Qwen3-TTS 1.7B CustomVoice**; for English **and** Arabic, try **Chatterbox Multilingual V3 500M**. Neither was installed or timed on the phone. The [voice guide and official listening demos](VOICE_AND_TUTOR_OPTIONS.md) distinguish desktop quality candidates from the smaller 0.6B Android feasibility option. Piper remains the working voice.

**Online search.** Open **+ / Tools**, choose **Auto** or **On**, and leave the source on **English Wikipedia** for a no-key reference lookup. **Off** is the default. Auto looks for search or recency requests and can retry once if the local reply explicitly expresses uncertainty; it cannot detect a confidently wrong answer. Only the current lookup question goes to the provider, not photos, audio, or chat history. The local model uses the returned extracts; open a linked source to check it. In Android Chrome with Wi-Fi on and mobile data off, a public lookup for `Apollo 11` returned three links. The local 2B then answered “Apollo 11 landed on the Moon on July 20, 1969.” This verified retrieval → local answer using an isolated test, not a full tap-through of Auto. [Phone lookup record](review/phone-lookup-smoke.json).

For **general web** rather than Wikipedia, choose **Search provider → Ollama general web**, enter your Ollama key, and apply the source. The key stays in tab memory; the phone’s loopback bridge calls the fixed Ollama HTTPS endpoint. Ollama search requires an account/key [3]. Bridge health, rejection of missing keys and rejection of foreign origins were verified. An authenticated general-web request was **not** tested. You can keep search off and use both text models offline.

## What was verified, and what still needs a person

The final checks passed: **38/38** host frontend regressions, **7/7** lookup tests, **42/42** Android Chrome layout cases and **14/14** dialog checks. The [layout record](review/qwen-ui-layout.json) also shows the four dock controls, the openable sheets and the served APK hash. [Post-trial checks](review/upgrade-postflight.json) found all five services healthy, only the 2B text worker loaded and all 15 deployed files matching their hashes. Wi-Fi was restored to on; mobile data and airplane mode were off. The original vision, Piper and Whisper processes were still running.

There was **no new microphone-to-speaker test** on the new models. In the [earlier offline human trial](review/live-voice-summary.json), median detected speech end to first text was 2.633 seconds (14 turns), and to first software audio rendering was 4.795 seconds (13 turns). Five heard-confirmation taps came 6.99–13.37 seconds after rendering; they cannot establish physical speaker onset. The earlier 20-turn acceptance closed at 15 microphone turns at your request. For reproducibility and rollback, see the [work log and exact deployed launcher](MANUS_WORK_LOG.md).

## References

[1]: https://huggingface.co/bartowski/granite-3.1-3b-a800m-instruct-GGUF/tree/be9a36f042806cb586bc65556c527079782b78e0 "Pinned Granite GGUF revision"
[2]: https://developer.android.com/media/grow/media-projection "Android MediaProjection and per-session screen capture consent"
[3]: https://docs.ollama.com/capabilities/web-search "Ollama web search and authentication"
