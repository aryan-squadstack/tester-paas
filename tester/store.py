"""Tiny JSON file store: agents, scenarios, suites, runs, settings."""
import json, os, threading, time, uuid

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.environ.get("VBT_DATA_DIR") or os.path.join(ROOT, "data", "tester")
DB_PATH = os.path.join(DATA_DIR, "db.json")
RUNS_DIR = os.path.join(DATA_DIR, "runs")
LOCK = threading.RLock()

DEFAULT_SETTINGS = {
    "platform_url": "https://ai-platform.squadstack.ai",
    "threshold": 70,
    "judge": "hybrid",             # fuzzy | hybrid | gemini
    "gemini_api_key": "",
    "gemini_model": "gemini-3.5-flash",
    "stt": "gemini",               # gemini | whisper | none
    "tts": "macos",                # macos | elevenlabs
    "macos_voice": "Lekha",
    "elevenlabs_api_key": "",
    "elevenlabs_voice_id": "cjVigY5qzO86Huf0OWal",
    "elevenlabs_model": "eleven_multilingual_v2",
    "chat_settle_ms": 2500,        # chat: bot reply is done when the panel stops changing this long
    "chat_reply_timeout_s": 45,
    "voice_silence_ms": 1600,      # voice: bot turn is done after this much silence
    "voice_turn_timeout_s": 30,    # voice: give up waiting for the bot to start speaking
    "voice_max_turn_s": 90,
    "voice_level_threshold": 0.015,
    "headless": False,
    # Selectors are text or CSS; change them here if the platform UI changes.
    "sel_chat_button": "button:has-text('Test via Chat')",
    "sel_audio_button": "button:has-text('Test via Audio')",
    "sel_chat_input": "textarea[placeholder^='Type a message']",
    "sel_chat_panel_text": "Chat with Voice Agent",
    "sel_end_call": "button:has-text('End Call')",
    "chat_ignore_lines": "Chat with Voice Agent\nTyping...",   # panel lines that are never bot speech
    "chat_ignore_regex": "",
    "keep_tab_open": False,
    "import_domains": "squadstack.ai, google.com",  # domains whose login is copied from your Chrome
    "real_keychain": False,        # set after importing a Chrome login, so its encrypted cookies can be read
}

SECRET_KEYS = ("gemini_api_key", "elevenlabs_api_key")


def now():
    return time.strftime("%Y-%m-%dT%H:%M:%S")


def new_id(prefix):
    return f"{prefix}_{uuid.uuid4().hex[:8]}"


def _empty():
    return {"agents": [], "scenarios": [], "suites": [], "runs": [], "settings": dict(DEFAULT_SETTINGS)}


def load():
    with LOCK:
        if not os.path.exists(DB_PATH):
            return _empty()
        with open(DB_PATH, encoding="utf-8") as f:
            db = json.load(f)
        for k, v in _empty().items():
            db.setdefault(k, v)
        s = dict(DEFAULT_SETTINGS)
        s.update(db.get("settings") or {})
        db["settings"] = s
        return db


def save(db):
    with LOCK:
        os.makedirs(DATA_DIR, exist_ok=True)
        tmp = DB_PATH + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(db, f, ensure_ascii=False, indent=2)
        os.replace(tmp, DB_PATH)


def settings():
    s = load()["settings"]
    # Environment variables win over saved values for keys.
    if os.environ.get("GEMINI_API_KEY"):
        s["gemini_api_key"] = os.environ["GEMINI_API_KEY"]
    if os.environ.get("ELEVENLABS_API_KEY"):
        s["elevenlabs_api_key"] = os.environ["ELEVENLABS_API_KEY"]
    return s


def public_settings():
    s = settings()
    for k in SECRET_KEYS:
        s[k + "_set"] = bool(s.get(k))
        s[k] = ""
    return s


def update(fn):
    """Apply fn(db) under the lock and save. Returns fn's result."""
    with LOCK:
        db = load()
        out = fn(db)
        save(db)
        return out


def upsert(collection, item, prefix):
    def fn(db):
        items = db[collection]
        if not item.get("id"):
            item["id"] = new_id(prefix)
            item["created_at"] = now()
            items.append(item)
        else:
            for i, x in enumerate(items):
                if x["id"] == item["id"]:
                    items[i] = {**x, **item}
                    break
            else:
                items.append(item)
        return item
    return update(fn)


def delete(collection, item_id):
    def fn(db):
        db[collection] = [x for x in db[collection] if x["id"] != item_id]
        if collection == "scenarios":  # a deleted scenario leaves every suite it was in
            for su in db["suites"]:
                su["scenario_ids"] = [x for x in su.get("scenario_ids") or [] if x != item_id]
    update(fn)


def get(collection, item_id):
    for x in load()[collection]:
        if x["id"] == item_id:
            return x
    return None


def patch_run(run_id, **fields):
    def fn(db):
        for r in db["runs"]:
            if r["id"] == run_id:
                r.update(fields)
                return r
    return update(fn)


def run_log(run_id, msg):
    line = f"{time.strftime('%H:%M:%S')}  {msg}"
    print(f"[{run_id}] {msg}", flush=True)

    def fn(db):
        for r in db["runs"]:
            if r["id"] == run_id:
                r.setdefault("log", []).append(line)
    update(fn)


def run_dir(run_id):
    p = os.path.join(RUNS_DIR, run_id)
    os.makedirs(p, exist_ok=True)
    return p
