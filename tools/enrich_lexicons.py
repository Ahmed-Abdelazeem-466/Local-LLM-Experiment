#!/usr/bin/env python3
"""Cross-enriches Kokoro Misaki US/GB lexicons and Piper eSpeak lexicon so
common words ('or', 'her', derivatives, units, tech/project names) exist in both
with valid model-specific phoneme tokens.
"""
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PIPER_LEX = os.path.join(ROOT, "multimodel", "lexicon-en-us.txt")
PIPER_OUT = os.path.join(ROOT, "multimodel", "kokoro-en-v0_19", "piper-lexicon-enriched.txt")
KOKORO_DIR = os.path.join(ROOT, "multimodel", "kokoro-en-v0_19")
KOKORO_TOKENS = os.path.join(KOKORO_DIR, "tokens.txt")

# Load valid Kokoro single-char tokens
valid_kokoro = set()
with open(KOKORO_TOKENS, "r", encoding="utf-8") as f:
    for line in f:
        line = line.rstrip("\r\n")
        if not line:
            continue
        tok = line.rsplit(" ", 1)[0]
        if tok:
            valid_kokoro.add(tok)

# Load Piper lexicon: word -> phones string (e.g. "kˈ a ɪ ɹ o ʊ")
piper = {}
piper_lines = []
with open(PIPER_LEX, "r", encoding="utf-8") as f:
    for line in f:
        piper_lines.append(line.rstrip("\r\n"))
        if "||" in line and not line.startswith("#"):
            w, p = line.split("||", 1)
            piper[w.strip().lower()] = p.strip()

def load_kokoro_lex(path):
    d = {}
    lines = []
    with open(path, "r", encoding="utf-8") as f:
        for line in f:
            s = line.strip()
            if not s or s.startswith("#"):
                continue
            parts = s.split(" ", 1)
            if len(parts) == 2:
                w = parts[0].lower()
                if w not in d:
                    d[w] = parts[1].strip()
                    lines.append((w, parts[1].strip()))
    return d, lines

kus, kus_lines = load_kokoro_lex(os.path.join(KOKORO_DIR, "lexicon-us-en.txt"))
kgb, kgb_lines = load_kokoro_lex(os.path.join(KOKORO_DIR, "lexicon-gb-en.txt"))

# Misaki -> Piper eSpeak mapping (for words in Kokoro lexicon missing from Piper)
MISAKI_TO_ESPEAK = {
    "A": "e ɪ",
    "I": "a ɪ",
    "O": "o ʊ",
    "W": "a ʊ",
    "Y": "ɔ ɪ",
    "ʤ": "d ʒ",
    "ʧ": "t ʃ",
    "ɝ": "ɜː ɹ",
    "ɚ": "ɚ",
    "ᵵ": "ɾ",
}

def misaki_to_piper(mphones):
    out = []
    for tok in mphones.split():
        if tok in MISAKI_TO_ESPEAK:
            out.append(MISAKI_TO_ESPEAK[tok])
        else:
            out.append(tok)
    return " ".join(out)

# Piper eSpeak -> Misaki mapping (split glued stress/length marks into valid single-char Kokoro tokens)
def piper_to_misaki(pphones):
    # Join characters without spaces first to recognize diphthongs cleanly, preserving stress
    chars = []
    for tok in pphones.split():
        for ch in tok:
            chars.append(ch)
    s = "".join(chars)
    # Replace common eSpeak diphthongs/affricates with Misaki single tokens
    s = (s.replace("eɪ", "A")
          .replace("aɪ", "I")
          .replace("oʊ", "O")
          .replace("əʊ", "O")
          .replace("aʊ", "W")
          .replace("ɔɪ", "Y")
          .replace("tʃ", "ʧ")
          .replace("dʒ", "ʤ"))
    toks = [ch for ch in s if ch in valid_kokoro and ch != " "]
    return " ".join(toks)

# Explicit high-accuracy custom entries (names, tech terms, units, culinary words from videos)
CUSTOM_KOKORO = {
    "or": "ɔ ɹ",
    "her": "h ɜ ɹ",
    "ahmed": "ˈ ɑ h m ɛ d",
    "abdelazeem": "ˌ æ b d ɛ l ə z ˈ i m",
    "abdelazhem": "ˌ æ b d ɛ l ə z ˈ i m",
    "dev": "d ˈ ɛ v",
    "fest": "f ˈ ɛ s t",
    "devfest": "d ˈ ɛ v f ˌ ɛ s t",
    "qwen": "k w ˈ ɛ n",
    "kokoro": "k O k ˈ ɔ ɹ O",
    "piper": "p ˈ I p ɚ",
    "lessac": "l ˈ ɛ s æ k",
    "tavily": "t ˈ æ v ə l i",
    "vivo": "v ˈ i v O",
    "dimensity": "d ə m ˈ ɛ n s ə t i",
    "originos": "ˈ ɔ ɹ ə ʤ ə n O ˈ ɛ s",
    "smolvlm": "s m ˈ ɔ l v i ˈ ɛ l ˈ ɛ m",
    "gguf": "ʤ i ʤ i j u ˈ ɛ f",
    "onnx": "ˈ ɑ n ɪ k s",
    "llm": "ˌ ɛ l ˌ ɛ l ˈ ɛ m",
    "llms": "ˌ ɛ l ˌ ɛ l ˈ ɛ m z",
    "api": "ˌ A p i ˈ I",
    "cpu": "ˌ s i p i ˈ j u",
    "gpu": "ˌ ʤ i p i ˈ j u",
    "npu": "ˌ ɛ n p i ˈ j u",
    "ram": "ɹ ˈ æ m",
    "apk": "ˌ A p i ˈ k A",
    "ocr": "ˌ O s i ˈ ɑ ɹ",
    "tts": "ˌ t i t i ˈ ɛ s",
    "asr": "ˌ A ɛ s ˈ ɑ ɹ",
    "stt": "ˌ ɛ s t i ˈ t i",
    "ui": "ˌ j u ˈ I",
    "ml": "m ˈ ɪ l ə l ˌ i t ɚ z",
    "dente": "d ˈ ɛ n t A",
    "penne": "p ˈ ɛ n A",
    "recursively": "ɹ ə k ˈ ɜ ɹ s ə v l i",
    "unsalted": "ˌ ʌ n s ˈ ɔ l t ᵻ d",
}

# 1. Enrich Piper lexicon
added_piper = 0
for w, mp in CUSTOM_KOKORO.items():
    if w not in piper:
        pp = misaki_to_piper(mp)
        piper[w] = pp
        piper_lines.append(f"{w} || {pp}")
        added_piper += 1

for w, mp in kus_lines:
    if w not in piper and all(c.isalpha() or c == "'" for c in w):
        pp = misaki_to_piper(mp)
        if pp:
            piper[w] = pp
            piper_lines.append(f"{w} || {pp}")
            added_piper += 1

with open(PIPER_OUT, "w", encoding="utf-8", newline="\n") as f:
    for line in piper_lines:
        f.write(line + "\n")

# 2. Enrich Kokoro US & GB lexicons
def enrich_kokoro(kdict, klines, out_path):
    added = 0
    for w, mp in CUSTOM_KOKORO.items():
        toks = [t for t in mp.split() if t in valid_kokoro]
        clean_mp = " ".join(toks)
        if w not in kdict and clean_mp:
            kdict[w] = clean_mp
            klines.append((w, clean_mp))
            added += 1
    for w, pp in piper.items():
        if w not in kdict and all(c.isalpha() or c == "'" for c in w):
            mp = piper_to_misaki(pp)
            if mp:
                kdict[w] = mp
                klines.append((w, mp))
                added += 1
    with open(out_path, "w", encoding="utf-8", newline="\n") as f:
        for w, mp in klines:
            f.write(f"{w} {mp}\n")
    return len(klines), added

us_total, us_added = enrich_kokoro(kus, kus_lines, os.path.join(KOKORO_DIR, "lexicon-us-en-enriched.txt"))
gb_total, gb_added = enrich_kokoro(kgb, kgb_lines, os.path.join(KOKORO_DIR, "lexicon-gb-en-enriched.txt"))

print(f"Piper enriched: total={len(piper)} (+{added_piper})")
print(f"Kokoro US enriched: total={us_total} (+{us_added})")
print(f"Kokoro GB enriched: total={gb_total} (+{gb_added})")
