# Implementation references

- llama.cpp router presets, model-specific parameters and wildcard settings: https://raw.githubusercontent.com/ggml-org/llama.cpp/master/docs/preset.md . Implementation verified against local `0bc838c` and phone `/models`, not just master documentation.
- Android MediaProjection per-session consent, one virtual display per token, foreground-service manifest types, visible sharing and stop lifecycle: https://developer.android.com/media/grow/media-projection .
- Ollama fixed HTTPS search endpoint `POST /api/web_search`, Bearer key required, query/max_results, title/url/content: https://docs.ollama.com/capabilities/web-search . A direct browser OPTIONS probe returned HTTP 405; the phone uses an origin-restricted loopback bridge instead of putting a credential in a URL.
- Matching Qwen3.5 vision projector: https://huggingface.co/api/models/unsloth/Qwen3.5-2B-GGUF/revision/f6d5376be1edb4d416d56da11e5397a961aca8ae?blobs=true . `mmproj-F16.gguf`, 668227264 bytes, SHA-256 `7035e9cb8d7c6a9681d07eef9a364783e86ea4cd73faab2eabb4f43a101830c7`.
- Granite weight provenance: `granite-asset.json`. Larger TTS sources and listening demos: `../VOICE_AND_TUTOR_OPTIONS.md`.
