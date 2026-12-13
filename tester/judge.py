"""Compare what the bot said with the expected variants for a step.

fuzzy  : offline. Devanagari is transliterated to Roman so "क्या" matches "kya"; the score is how much of the
         expected line the bot said. It cannot tell a one-word intent swap (buy vs sell); use gemini for that.
gemini : LLM judge, same rules as the Lovable "Squad Prompt Tester" judge (intent match, translate to English).
hybrid : fuzzy first; only when fuzzy fails is Gemini asked (catches paraphrases such as "khush" vs "satisfied").

Two rules apply to every judge:
- A bot turn that says the expected line plus something else (an answer, a filler, the next question) passes.
- If the expected line is missing from this turn but the bot already said it at the end of its previous turn
  (it asked two things at once), the step passes with a note.
"""
import hashlib, json, os, re, threading
from rapidfuzz import fuzz
from . import gemini, store

# ---------- Devanagari -> rough Hinglish ----------
CONS = {
    "क": "k", "ख": "kh", "ग": "g", "घ": "gh", "ङ": "n", "च": "ch", "छ": "chh", "ज": "j", "झ": "jh", "ञ": "n",
    "ट": "t", "ठ": "th", "ड": "d", "ढ": "dh", "ण": "n", "त": "t", "थ": "th", "द": "d", "ध": "dh", "न": "n",
    "प": "p", "फ": "ph", "ब": "b", "भ": "bh", "म": "m", "य": "y", "र": "r", "ल": "l", "व": "v", "श": "sh",
    "ष": "sh", "स": "s", "ह": "h", "क़": "k", "ख़": "kh", "ग़": "g", "ज़": "j", "ड़": "r", "ढ़": "rh", "फ़": "f",
    "य़": "y", "ऱ": "r", "ऩ": "n", "ळ": "l",
}
VOW = {"अ": "a", "आ": "a", "इ": "i", "ई": "i", "उ": "u", "ऊ": "u", "ऋ": "ri", "ए": "e", "ऐ": "ai",
       "ओ": "o", "औ": "au", "ऑ": "o", "ॲ": "e"}
MATRA = {"ा": "a", "ि": "i", "ी": "i", "ु": "u", "ू": "u", "ृ": "ri", "े": "e", "ै": "ai", "ो": "o",
         "ौ": "au", "ॉ": "o", "ॅ": "e"}
VIRAMA, NUKTA = "्", "़"
NASAL = {"ं": "n", "ँ": "n", "ः": "h"}
DIGITS = {chr(0x966 + i): str(i) for i in range(10)}
NUKTA_MAP = {"ड": "r", "ढ": "rh", "ज": "j", "फ": "f", "क": "k", "ग": "g", "ख": "kh"}


def translit(text):
    out, chars, i = [], list(text), 0
    while i < len(chars):
        c = chars[i]
        if c in CONS:
            base = CONS[c]
            j = i + 1
            if j < len(chars) and chars[j] == NUKTA:
                base = NUKTA_MAP.get(c, base)
                j += 1
            nxt = chars[j] if j < len(chars) else ""
            if nxt in MATRA:
                out.append(base + MATRA[nxt]); j += 1
            elif nxt == VIRAMA:
                out.append(base); j += 1
            else:
                # inherent "a", dropped at the end of a word (schwa deletion)
                end_of_word = not nxt or not ("ऀ" <= nxt <= "ॿ") or nxt in "।॥"
                out.append(base if end_of_word and out and out[-1] not in (" ",) else base + "a")
            i = j
            continue
        if c in VOW: out.append(VOW[c])
        elif c in NASAL: out.append(NASAL[c])
        elif c in DIGITS: out.append(DIGITS[c])
        elif c in "।॥": out.append(" ")
        elif c in (VIRAMA, NUKTA): pass
        else: out.append(c)
        i += 1
    return "".join(out)


def normalize(text):
    t = translit(text or "").lower()
    t = re.sub(r"[^a-z0-9\s]", " ", t)
    # spelling squash so "kyaa/kya", "meri/meree", "hain/hai" line up
    t = t.replace("ee", "i").replace("oo", "u").replace("w", "v").replace("ph", "f").replace("z", "j")
    t = re.sub(r"(.)\1+", r"\1", t)
    t = re.sub(r"\bhain\b", "hai", t)
    return re.sub(r"\s+", " ", t).strip()


def skeleton(words):
    """Drop vowels after the first letter: "apani/apni", "bechana/bechna", "men/mein" become the same word."""
    out = []
    for w in words:
        w = w.replace("chch", "ch")
        out.append(w[0] + re.sub(r"[aeiouy]", "", w[1:]) if len(w) > 1 else w)
    return out


def fuzzy_score(bot, variant):
    """Share (0-100) of the expected line's words that the bot said, weighted by word length.
    Extra words from the bot (greetings, fillers, acknowledgements) do not lower the score."""
    b, v = skeleton(normalize(bot).split()), skeleton(normalize(variant).split())
    if not b or not v:
        return 0
    total = hit = 0
    for t in v:
        w = len(t) + 1
        total += w
        if max(fuzz.ratio(t, x) for x in b) >= 80:
            hit += w
    return round(100 * hit / total)


def judge_fuzzy(bot, expected, threshold):
    best, best_v = -1, ""
    for v in expected:
        sc = fuzzy_score(bot, v)
        if sc > best:
            best, best_v = sc, v
    return {"passed": best >= threshold, "score": best,
            "reason": f"closest variant: \"{best_v[:80]}\"" if best_v else "no expected variant"}


GEMINI_PROMPT = """You are evaluating a voice bot conversation. Compare what the bot said with the expected question variants for this step.

Rules:
- Translate everything to English first (the bot may speak Hindi, Hinglish or English).
- Match on intent and meaning, not exact wording. Ignore greetings, fillers, acknowledgements ("ji", "achha", "okay") and politeness.
- These keywords carry meaning and must not be lost if present in the expected question: pause, wait, cancel, schedule, confirm, verify, identity, name.
- If the bot says the expected line AND something else in the same turn (an answer, an acknowledgement, an extra sentence or the next question), it IS a match: score it on the expected part only. Extra content never lowers the score.
- Names, schools, classes, marks, numbers and amounts come from test data and may differ between the expected line and the bot ("Aditya" vs "Yash", 55 vs 50 percent). Do not fail a step only for that.
- If the bot asks a different question instead, skips the expected question, repeats an earlier question instead, or ends the call, it is not a match.
- Threshold: {threshold}%. Score 0-100 for how well the bot's turn matches the best expected variant.

Expected variants (any one is fine):
{variants}

Bot said:
{bot}

Reply with JSON only: {{"matched": true/false, "score": 0-100, "reason": "one short sentence in English"}}"""


# Gemini verdicts are saved so re-running a scenario does not spend quota on lines already judged.
CACHE_PATH = os.path.join(store.DATA_DIR, "judge_cache.json")
_cache, _cache_lock = None, threading.Lock()


def _cache_get(key):
    global _cache
    with _cache_lock:
        if _cache is None:
            try:
                with open(CACHE_PATH, encoding="utf-8") as f:
                    _cache = json.load(f)
            except Exception:
                _cache = {}
        return _cache.get(key)


def _cache_put(key, value):
    with _cache_lock:
        _cache[key] = value
        try:
            os.makedirs(os.path.dirname(CACHE_PATH), exist_ok=True)
            tmp = CACHE_PATH + ".tmp"
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(_cache, f, ensure_ascii=False)
            os.replace(tmp, CACHE_PATH)
        except Exception:
            pass


def judge_gemini(bot, expected, threshold, s):
    variants = "\n".join(f"- {v}" for v in expected)
    key = hashlib.sha1(f"{GEMINI_PROMPT}|{bot}|{variants}".encode()).hexdigest()
    data = _cache_get(key)
    if data is None:
        prompt = GEMINI_PROMPT.format(threshold=threshold, bot=bot, variants=variants)
        raw = gemini.generate(s.get("gemini_api_key"), s.get("gemini_model"), [{"text": prompt}], json_mode=True)
        m = re.search(r"\{.*\}", raw, re.S)
        data = json.loads(m.group(0) if m else raw)
        data = {"matched": bool(data.get("matched")), "score": int(float(data.get("score", 0))),
                "reason": str(data.get("reason", ""))[:300]}
        _cache_put(key, data)
    score = data["score"]
    return {"passed": data["matched"] and score >= threshold, "score": score, "reason": data["reason"]}


def _is_filler(text):
    """True for turns with no words at all, e.g. the bot's ",,," hold/pause turn."""
    return not normalize(text)


def _judge_once(bot, expected, s, threshold):
    # Punctuation-only variants such as ",,," mean "the bot stays silent / sends a pause".
    fillers = [v for v in expected if _is_filler(v)]
    words = [v for v in expected if not _is_filler(v)]
    if fillers and _is_filler(bot):
        return {"passed": True, "score": 100, "reason": f"pause turn \"{bot.strip()}\" as expected", "judge": "fuzzy"}
    if not words:
        return {"passed": False, "score": 0, "reason": "expected a pause turn (" + fillers[0] + "), the bot said something", "judge": "fuzzy"}
    if _is_filler(bot):
        return {"passed": False, "score": 0, "reason": "bot sent only a pause (" + bot.strip() + ")", "judge": "fuzzy"}
    mode = s.get("judge")
    if mode == "hybrid":
        r = judge_fuzzy(bot, words, threshold)
        if r["passed"] or not s.get("gemini_api_key"):
            return {**r, "judge": "fuzzy"}
        try:
            g = judge_gemini(bot, words, threshold, s)
            return {**g, "reason": f"words {r['score']}/100, Gemini: {g['reason']}", "judge": "gemini"}
        except Exception as e:
            r["reason"] = f"Gemini failed ({str(e)[:120]}); fuzzy: {r['reason']}"
            return {**r, "judge": "fuzzy"}
    if mode == "gemini":
        try:
            return {**judge_gemini(bot, words, threshold, s), "judge": "gemini"}
        except Exception as e:
            r = judge_fuzzy(bot, words, threshold)
            r["reason"] = f"Gemini failed ({str(e)[:120]}); fuzzy fallback: {r['reason']}"
            return {**r, "judge": "fuzzy"}
    return {**judge_fuzzy(bot, words, threshold), "judge": "fuzzy"}


def judge(bot, expected, s, prev_bot=None):
    """Returns {passed, score, reason, judge}. passed is None when the step has nothing to check.
    prev_bot: the bot's previous turn; if it already contained this step's line, the step passes."""
    expected = [e.strip() for e in (expected or []) if e and e.strip()]
    threshold = int(s.get("threshold", 70))
    if not expected:
        return {"passed": None, "score": None, "reason": "no expected variants, not judged", "judge": "-"}
    if not (bot or "").strip():
        return {"passed": False, "score": 0, "reason": "bot said nothing (or speech was not transcribed)", "judge": "-"}
    r = _judge_once(bot, expected, s, threshold)
    if r["passed"] or not (prev_bot or "").strip() or _is_filler(prev_bot):
        return r
    if not [v for v in expected if not _is_filler(v)]:
        return r
    p = _judge_once(prev_bot, expected, s, threshold)
    if p["passed"]:
        return {**p, "reason": "already asked at the end of the previous turn (bot asked two things at once); "
                               f"this turn alone scored {r['score']}. {p['reason']}", "carried": True}
    return r
