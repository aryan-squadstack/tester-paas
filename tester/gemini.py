"""Minimal Gemini REST client (no SDK)."""
import json, re, ssl, threading, time, urllib.error, urllib.request

try:
    import certifi
    # Python from python.org on macOS ships without root certificates; certifi provides them.
    SSL_CTX = ssl.create_default_context(cafile=certifi.where())
except ImportError:
    SSL_CTX = ssl.create_default_context()

API = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"

# Tried in order when the chosen model's quota is used up. The free tier gives "flash" about
# 20 requests a day but "flash-lite" far more, so judging keeps working on a free key.
FALLBACK_MODELS = ["gemini-3.5-flash-lite", "gemini-flash-lite-latest"]

# model -> time.time() until which its quota is known to be used up (shared by all runs in this process)
_EXHAUSTED = {}
_LOCK = threading.Lock()


class QuotaError(RuntimeError):
    pass


def _retry_seconds(msg):
    m = re.search(r"retry in ([\dhms.]+)", msg)
    if not m:
        return None
    total = 0.0
    for num, unit in re.findall(r"([\d.]+)([hms])", m.group(1)):
        total += float(num) * {"h": 3600, "m": 60, "s": 1}[unit]
    return total


def _call(api_key, model, body, retries):
    url = API.format(model=model)
    for attempt in range(retries + 1):
        req = urllib.request.Request(url, data=body, headers={
            "Content-Type": "application/json", "x-goog-api-key": api_key})
        try:
            with urllib.request.urlopen(req, timeout=60, context=SSL_CTX) as r:
                data = json.loads(r.read())
            cands = data.get("candidates") or []
            if not cands:
                raise RuntimeError(f"Gemini returned no candidates: {str(data)[:300]}")
            return "".join(p.get("text", "") for p in cands[0].get("content", {}).get("parts", []))
        except urllib.error.HTTPError as e:
            msg = e.read().decode(errors="ignore")
            if e.code == 429:
                wait = _retry_seconds(msg)
                per_day = "per day" in msg.lower() or "PerDay" in msg
                # A daily limit (or a long wait) will not clear by retrying: give up on this model at once.
                if per_day or wait is None or wait > 30 or attempt >= retries:
                    with _LOCK:
                        _EXHAUSTED[model] = time.time() + (wait or 600)
                    raise QuotaError(f"Gemini quota used up for {model}"
                                     + (f" (resets in {wait / 3600:.1f} h)" if wait and wait > 600 else ""))
                time.sleep(wait + 1)
                continue
            if e.code in (500, 503) and attempt < retries:
                time.sleep(2 * (attempt + 1))
                continue
            raise RuntimeError(f"Gemini HTTP {e.code} ({model}): {msg[:200]}")


def generate(api_key, model, parts, json_mode=False, temperature=0.0, retries=2, fallback=True):
    """Calls the model; if its quota is used up, moves on to FALLBACK_MODELS."""
    if not api_key:
        raise RuntimeError("Gemini API key missing (Settings or GEMINI_API_KEY in .env)")
    cfg = {"temperature": temperature}
    if json_mode:
        cfg["responseMimeType"] = "application/json"
    body = json.dumps({"contents": [{"role": "user", "parts": parts}], "generationConfig": cfg}).encode()
    models = [model] + ([m for m in FALLBACK_MODELS if m != model] if fallback else [])
    last = None
    for m in models:
        with _LOCK:
            if _EXHAUSTED.get(m, 0) > time.time():
                last = QuotaError(f"Gemini quota used up for {m}")
                continue
        try:
            return _call(api_key, m, body, retries)
        except QuotaError as e:
            last = e
    raise last or RuntimeError("Gemini: no model available")
