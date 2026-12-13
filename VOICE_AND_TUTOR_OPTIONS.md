# Voice and tutor options beyond Piper/Kokoro

*Scope: English tutoring first, with useful Arabic support. Update (14 December 2026): Full unquantized FP32 **Kokoro-82M** (`kokoro-en-v0_19`, `330 MB` ONNX, `24 kHz`, 11 speakers) was installed and benchmarked live on the vivo V70 FE alongside Piper (`review/final-phone-benchmarks.json`), hot-swappable in `TtsServer.java` and the phone UI (`+ / Tools → Voice engine & speaker`). The PyTorch/desktop candidates below (`Qwen3-TTS` and `Chatterbox`) remain research notes for desktop or future native-port comparison.*

## Short recommendation

For a genuinely more expressive English voice, the strongest quality experiment is **Qwen3-TTS-12Hz-1.7B-CustomVoice**. It has preset English voices, natural-language style control, streaming output, and a substantially larger speech model than Piper or Kokoro. The **0.6B-CustomVoice** variant is the more plausible on-device experiment, but its official feature matrix is less clear about instruction control and its official language list does **not** include Arabic.

For one model that explicitly covers both English and Arabic, choose **Chatterbox Multilingual V3 (500M)** as the desktop/reference candidate. It provides voice cloning and intensity/prosody controls, but there is no verified Android CPU route in the official project. Its companion **Chatterbox-Turbo (350M)** is English-only and optimized for expressive low-latency English agents, so it is not an Arabic solution.

A sensible product shape is therefore:

1. Keep Piper as the fast, reliable fallback.
2. Prototype Qwen3-TTS 1.7B on a computer for the best English expressiveness comparison.
3. Prototype Chatterbox Multilingual V3 when Arabic matters.
4. Investigate Qwen3-TTS 0.6B only as a separate Android feasibility experiment; do not assume that a community Android build proves acceptable speed or quality on this phone.

Parameter count is not a quality guarantee. Piper and Kokoro use different architectures, and a larger model can still mispronounce a word, speak too slowly, or sound less suitable for a learner. Compare with the same prompts and actual audio measurements.

## Candidate comparison

| Candidate | What it actually offers | English | Arabic | License and runtime evidence | Fit for this project |
|---|---|---|---|---|---|
| **Qwen3-TTS-12Hz-0.6B-CustomVoice** | 0.6B named variant, 9 preset timbres, streaming; the official card describes natural-language style control, while the repository's model table marks instruction control for 1.7B but not 0.6B. Treat 0.6B style control as something to verify, not a promise. | Yes; Ryan and Aiden are the listed native-English voices. | **No official Arabic support.** The official list is Chinese, English, Japanese, Korean, German, French, Russian, Portuguese, Spanish, and Italian. | Apache-2.0 model/repository. Official Python package is PyTorch-oriented and examples use CUDA/BF16; that is not an Android CPU deployment. A third-party MIT Android app uses a qwen3-tts.cpp CPU path with Q4_K_M 0.6B Base/talker and targets arm64 Android 12+, but it is not the official CustomVoice checkpoint and has not been tested here. | Best low-size Qwen experiment. More expressive potential than Piper/Kokoro, but Arabic is a hard no unless a separately licensed Arabic fine-tune is evaluated. |
| **Qwen3-TTS-12Hz-1.7B-CustomVoice** | 1.7B named variant, 9 preset timbres, streaming, and explicit natural-language control of style, tone, rhythm, and emotion. Ryan and Aiden are native-English presets; the 1.7B family also has separate VoiceDesign and Base voice-cloning checkpoints. | **Yes, strongest English candidate here.** | **No official Arabic support.** Do not infer Arabic support from its general “multilingual” wording. | Apache-2.0 model/repository. Official examples assume Python 3.12, PyTorch, and commonly CUDA/BF16/FlashAttention. No verified official Android CPU package for this CustomVoice model was found. | Desktop/reference-quality candidate for an expressive English tutor. Too uncertain for the current CPU-only phone until a real quantized Android build is measured. |
| **Chatterbox Multilingual V3** | 500M model, zero-shot voice cloning from a reference clip, 23 listed languages, speaker-similarity and hallucination improvements over earlier multilingual versions, and exaggeration/intensity plus CFG controls. Outputs include the project's Perth imperceptible watermark. | Yes. | **Yes, explicitly listed.** Arabic quality, dialect behavior, and vowel/consonant accuracy still need direct testing. | MIT in the official repository/model card. Official use is Python/PyTorch and supports `device="cpu"` in the examples, but that is a desktop CPU route, not an Android APK. The repository was marked retired research/no longer maintained in August 2026, so treat it as a frozen candidate and audit dependencies. | Best compared candidate for one English+Arabic model, subject to Arabic listening tests and a practical desktop/phone runtime decision. |

### Useful companion: Chatterbox-Turbo

Turbo is a **350M English-only** model. It has native paralinguistic tags such as `[laugh]`, `[chuckle]`, and `[cough]`, and a one-step speech-token-to-mel decoder intended for lower latency. It is worth a separate English expressiveness comparison, especially for short tutor encouragements, but it cannot satisfy the Arabic requirement. The official card's examples require a reference clip for its cloning path. It is MIT under the Chatterbox project, but it still has the same lack of a verified Android CPU route.

## Official listening demos

These are useful for first-pass listening only. They run in a browser-hosted demo, may sleep or change, and are **not** phone tests:

- [Qwen official Qwen3-TTS Hugging Face Space](https://huggingface.co/spaces/Qwen/Qwen3-TTS) — compare English preset voices and style instructions.
- [Chatterbox Multilingual V3 official Hugging Face Space](https://huggingface.co/spaces/ResembleAI/Chatterbox-Multilingual-TTS-V3) — try the same English and Arabic sentences where the Space is available.
- [Chatterbox official listening/demo page](https://resemble-ai.github.io/chatterbox_demopage/) — published samples and comparisons.
- [Chatterbox Turbo official listening/demo page](https://resemble-ai.github.io/chatterbox_turbo_demopage/) — English Turbo samples.

Do not select a voice from a single dramatic demo. Use identical short prompts containing a question, a correction, a number/date, a minimal pair, and an Arabic sentence. Listen for intelligibility and stable pronunciation before judging “human-like” expressiveness.

## Android and CPU reality

The existing project is CPU-only on an ARM64 Android phone, so a model card's GPU latency is not evidence of suitability.

### Qwen3-TTS

There are two interesting but different Android signals:

- The community [Qwen3 TTS Android app](https://github.com/Danmoreng/qwen3-tts-android) uses a native `qwen3-tts.cpp` submodule, downloads Q4_K_M model files into app-private storage, targets `arm64-v8a`, and advertises a CPU path. Its README names a 0.6B **Base/talker** package, not the official 0.6B CustomVoice package used in the comparison above. It is a concrete route worth auditing, not proof of speed, thermals, audio quality, or compatibility with this project.
- An [open sherpa-onnx issue on Qwen3-TTS](https://github.com/k2-fsa/sherpa-onnx/issues/3104) reports an experimental 0.6B INT8 conversion with nine ONNX submodels and desktop CPU measurements. The issue remains open; the reported Android/iOS support is a portability goal/summary, while the author's roadmap still lists Android bindings as pending. The report measured an Apple M4, not this vivo device. It also reports roughly 1.7 GB for the 0.6B INT8 ONNX package, before app/runtime buffers.

No verified native route was found for Qwen3-TTS **1.7B CustomVoice** on this phone. The 1.7B model should therefore be treated as a desktop or server-side quality reference until an actual Android build is produced and measured.

### Chatterbox

The official repository demonstrates `device="cpu"` for Python, but provides no official Android APK, NDK runtime, ONNX export, or phone benchmark for Multilingual V3 or Turbo. A desktop CPU success does not establish acceptable mobile latency or memory. Do not spend phone storage or change the deployed services until a separately prepared build, model hash, peak RSS, thermal run, and rollback plan exist.

### What has not been tested here

None of the Qwen or Chatterbox candidates was downloaded, installed, converted, invoked, or played on the phone for this document. There are no phone measurements for first audio, real-time factor, peak memory, battery, thermal throttling, Arabic pronunciation, or simultaneous LLM/STT load. Existing project measurements for Piper and Qwen text models must not be relabeled as TTS measurements for these candidates.

## Tutor design: transcript accuracy is not pronunciation accuracy

The tutor should display two distinct signals rather than one “accent score.”

**Transcript/content signal:** run the learner recording through the existing local STT path (for example, whisper.cpp), compare the transcript with the expected sentence, and show missing, added, or substituted words. This is useful for intelligibility and task completion. It is not a complete pronunciation test: an ASR model can normalize an error away, fail because of noise, or penalize a valid pronunciation it was not trained to recognize.

**Acoustic pronunciation/prosody signal:** when the target phrase is known, inspect speech features such as segment/word duration, voiced/unvoiced timing, energy contour, pauses, F0 contour, and—where a local phoneme aligner is available—phoneme-level substitutions. This can reveal that the learner said a word too quickly, collapsed a vowel length contrast, omitted a consonant, or used a flat/early-falling contour even when the transcript was correct. It should be phrased as a target-feature observation (“the long vowel was shorter than the practice range”), not as a judgment about nationality or identity.

Never infer nationality, ethnicity, “native-ness,” or a person's origin from their voice. A learner may intentionally want a regional variety, may be bilingual, or may have a speech difference. Let the learner choose a target such as “clear international English,” “American English classroom model,” “Modern Standard Arabic,” or a named dialect they explicitly want to practice. Do not silently map acoustic differences to a guessed country.

## Actionable exercise loop

1. The learner selects a language and an explicit target variety, then sees the text before recording.
2. The tutor plays one short model sentence at normal speed and, optionally, a slower version. The learner records a shadowing attempt or a prompted answer.
3. The app runs local STT and shows the transcript beside the target. It highlights content uncertainty but says “the recognizer was uncertain,” not “your accent is wrong.”
4. For a known practice item, the app shows one or two acoustic observations: pause placement, speech rate, final intonation, or a target segment's duration/energy. It then offers one concrete retry, such as “hold the vowel slightly longer” or “release the final consonant,” followed by the same sentence.
5. The learner self-rates ease and clarity, listens to the comparison, and can skip or dismiss feedback. A human teacher or trusted listener can review occasional samples when the learner wants more reliable feedback.

Choose exercises that make a model's expressiveness useful without making it authoritative: encouragement with varied emotion, question-versus-statement intonation, short role-play turns, and contrastive minimal pairs. For English, examples can include **ship/sheep** and **thin/tin**, with a teacher-approved set for the learner's target variety. For Arabic, use a language-coach-approved set involving vowel length, emphatic/plain contrasts, and pharyngeal sounds; do not assume that a model's Arabic output represents Egyptian, Levantine, Gulf, or any other dialect unless it was specifically evaluated for that target.

## A viable local acoustic-assessment plan

A first version can be built without pretending to diagnose accent:

- Keep the expected prompt and word/phrase boundaries locally.
- Use local STT for a transcript and rough word timestamps.
- Compute locally from the WAV: RMS energy, voiced fraction, pauses, duration, zero-crossing or spectral measures, and an F0 contour where voicing permits it.
- Compare each learner attempt with a small, consented reference set for the **chosen exercise and target**, normalized for that learner's own baseline pitch and speaking rate.
- Report a small number of explainable features, plus transcript confidence, rather than one opaque pronunciation score.
- Add phoneme-level feedback only after integrating a tested local phoneme recognizer or forced aligner. Whisper transcript comparison alone cannot reliably locate a /θ/ versus /t/, an Arabic emphatic contrast, or a vowel-quality error.

Use a held-out set of prompts and, where possible, a few human intelligibility judgments to validate that feedback helps. Store derived measurements separately from raw audio, allow deletion, and keep the whole path offline by default. Generated tutor audio is a teaching aid, not a pronunciation ground truth; synthetic voices can contain alignment errors, nonstandard prosody, and language/dialect artifacts.

## Consent, safety, and licensing limits

Voice cloning requires explicit permission from the speaker whose reference audio is used, a clear indication that the output is synthetic, and a delete/revoke path. Do not clone a teacher, celebrity, family member, or classmate merely because a clip is available. Prefer fixed licensed voices for ordinary tutoring. If a user records a personal voice profile, keep it local, do not upload it implicitly, and explain that model outputs can still leak speaker-like characteristics. Chatterbox's watermark is useful provenance, not a substitute for consent or disclosure.

Review the exact checkpoint and bundled assets before redistribution. Apache-2.0 for Qwen and MIT for Chatterbox code/model repositories do not automatically grant rights to arbitrary community quantizations, reference clips, datasets, or third-party Android wrappers. Keep the current Piper path as a rollback, add any experimental engine behind a visible selection, and measure it independently before changing the default.

## Sources

Primary sources checked on 2026-12-13:

1. [Qwen3-TTS official repository](https://github.com/QwenLM/Qwen3-TTS) — model family, official language list, CustomVoice feature matrix, streaming claims, Python/vLLM usage, Apache-2.0 repository.
2. [Qwen3-TTS 0.6B CustomVoice model card](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-0.6B-CustomVoice) — checkpoint description, speakers, language list, Apache-2.0 metadata, official demo link.
3. [Qwen3-TTS 1.7B CustomVoice model card](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice) — checkpoint description, speakers, language list, instruction-control examples, Apache-2.0 metadata, official demo link.
4. [Qwen3-TTS technical report](https://arxiv.org/abs/2601.15621) — architecture, tokenizer/prosody claims, model scales, evaluation caveats, and reported first-packet measurements on the authors' hardware.
5. [Qwen official listening Space](https://huggingface.co/spaces/Qwen/Qwen3-TTS) — browser demo.
6. [Chatterbox official repository](https://github.com/resemble-ai/chatterbox) — Multilingual V3/Turbo model zoo, languages, CPU/Python examples, watermarking, MIT license, and retirement notice.
7. [Chatterbox official model card](https://huggingface.co/ResembleAI/chatterbox) — 23-language list including Arabic and English, V3 description, MIT metadata, demos, and watermarking.
8. [Chatterbox-Turbo model card](https://huggingface.co/ResembleAI/chatterbox-turbo) — 350M English-only scope, paralinguistic tags, one-step decoder, Python usage, and watermarking.
9. [Chatterbox Multilingual V3 Space](https://huggingface.co/spaces/ResembleAI/Chatterbox-Multilingual-TTS-V3) — official browser demo.
10. [Chatterbox listening page](https://resemble-ai.github.io/chatterbox_demopage/) and [Turbo listening page](https://resemble-ai.github.io/chatterbox_turbo_demopage/) — official playable sample pages.
11. [Qwen3 TTS Android community app](https://github.com/Danmoreng/qwen3-tts-android) — concrete arm64 CPU route, its Q4_K_M 0.6B Base/talker scope, and its non-official MIT wrapper license.
12. [sherpa-onnx Qwen3-TTS issue #3104](https://github.com/k2-fsa/sherpa-onnx/issues/3104) — experimental 0.6B INT8 ONNX report, desktop CPU measurements, open-issue status, and pending Android-binding roadmap.
13. [sherpa-onnx Android TTS engine documentation](https://k2-fsa.github.io/sherpa/onnx/tts/apk-engine.html) — evidence that concrete ARM64 Android APK routes exist for some ONNX TTS models, not evidence that Qwen3-TTS or Chatterbox is supported by those APKs.
