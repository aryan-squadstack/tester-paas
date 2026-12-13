"""Text-to-speech for the caller's answers. macOS `say` (free, offline) or ElevenLabs."""
import hashlib, json, os, subprocess, tempfile, urllib.request
from . import store

CACHE_DIR = os.path.join(store.DATA_DIR, "tts_cache")


def synth(text, s):
    """Return audio bytes (WAV or MP3) for text. Cached on disk."""
    engine = s.get("tts", "macos")
    voice = s.get("macos_voice") if engine == "macos" else s.get("elevenlabs_voice_id")
    key = hashlib.sha1(f"{engine}|{voice}|{s.get('elevenlabs_model')}|{text}".encode()).hexdigest()
    ext = "wav" if engine == "macos" else "mp3"
    os.makedirs(CACHE_DIR, exist_ok=True)
    path = os.path.join(CACHE_DIR, f"{key}.{ext}")
    if not os.path.exists(path):
        if engine == "elevenlabs":
            _elevenlabs(text, s, path)
        else:
            _say(text, voice or "Lekha", path)
    with open(path, "rb") as f:
        return f.read()


def _say(text, voice, path):
    with tempfile.NamedTemporaryFile("w", suffix=".txt", delete=False, encoding="utf-8") as f:
        f.write(text)
        txt = f.name
    try:
        subprocess.run(["say", "-v", voice, "-o", path, "--file-format=WAVE",
                        "--data-format=LEI16@22050", "-f", txt],
                       check=True, capture_output=True, timeout=60)
    except FileNotFoundError:
        raise RuntimeError("macOS `say` not found. On other systems set TTS to ElevenLabs in Settings.")
    except subprocess.CalledProcessError as e:
        raise RuntimeError(f"say failed: {e.stderr.decode(errors='ignore')[:200]}")
    finally:
        os.unlink(txt)


def _elevenlabs(text, s, path):
    from .gemini import SSL_CTX
    if not s.get("elevenlabs_api_key"):
        raise RuntimeError("ElevenLabs API key missing (Settings or ELEVENLABS_API_KEY in .env)")
    url = f"https://api.elevenlabs.io/v1/text-to-speech/{s['elevenlabs_voice_id']}?output_format=mp3_44100_128"
    body = json.dumps({"text": text, "model_id": s.get("elevenlabs_model") or "eleven_multilingual_v2"}).encode()
    req = urllib.request.Request(url, data=body, headers={
        "xi-api-key": s["elevenlabs_api_key"], "Content-Type": "application/json", "Accept": "audio/mpeg"})
    with urllib.request.urlopen(req, timeout=60, context=SSL_CTX) as r:
        data = r.read()
    with open(path, "wb") as f:
        f.write(data)
