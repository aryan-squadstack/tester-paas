"""Speech-to-text for the bot's recorded turns (16 kHz mono WAV)."""
import base64
from . import gemini

PROMPT = ("Transcribe this phone-call audio exactly as spoken. The speaker is a voice bot talking Hindi, "
          "Hinglish or English. Write Hindi words in Devanagari and English words in Latin script, as spoken. "
          "Return only the transcript text, nothing else. If there is no speech, return an empty string.")

_whisper = None


def transcribe(wav_bytes, s):
    engine = s.get("stt", "gemini")
    if not wav_bytes or engine == "none":
        return ""
    if engine == "whisper":
        return _whisper_stt(wav_bytes)
    text = gemini.generate(s.get("gemini_api_key"), s.get("gemini_model"), [
        {"inline_data": {"mime_type": "audio/wav", "data": base64.b64encode(wav_bytes).decode()}},
        {"text": PROMPT},
    ])
    return text.strip().strip('"')


def _whisper_stt(wav_bytes):
    global _whisper
    try:
        from faster_whisper import WhisperModel
    except ImportError:
        raise RuntimeError("faster-whisper not installed: .venv/bin/pip install faster-whisper")
    import io
    if _whisper is None:
        _whisper = WhisperModel("small", device="cpu", compute_type="int8")
    segs, _ = _whisper.transcribe(io.BytesIO(wav_bytes), language="hi", vad_filter=True)
    return " ".join(x.text.strip() for x in segs).strip()
