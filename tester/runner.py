"""Runs one scenario against one agent through the platform's "Test via Chat" or "Test via Audio"."""
import base64, difflib, os, re, time, traceback
from . import judge, store, stt, tts
from .browser import Cancelled

UUID_RE = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", re.I)
TIME_RE = re.compile(r"^\d{1,2}:\d{2}(:\d{2})?\s*([AaPp][Mm])?$")

LOGIN_HINT = ("Could not find '{what}' on the agent page. Are you logged in? Click 'Open browser' in the "
              "app, log in to the platform in that Chrome window, then run again. If you are logged in, "
              "the selector in Settings may need updating (use 'Debug: dump page').")


# --------------------------------------------------------------------------- helpers
def goto_agent(page, url, button_sel, what, log):
    log(f"Opening {url}")
    page.goto(url, wait_until="domcontentloaded", timeout=60000)
    btn = page.locator(button_sel).first
    try:
        btn.wait_for(state="visible", timeout=30000)
    except Exception:
        raise RuntimeError(LOGIN_HINT.format(what=what) + f" (page is now {page.url})")
    page.wait_for_timeout(800)
    btn.click()
    log(f"Clicked '{what}'")


# --------------------------------------------------------------------------- chat
PANEL_JS = """(a) => {
  const ta = document.querySelector(a.input);
  if (!ta) return null;
  let el = ta, best = null;
  for (let i = 0; i < 14 && el.parentElement; i++) {
    el = el.parentElement;
    if ((el.innerText || '').includes(a.header)) { best = el; break; }
  }
  if (!best) { el = ta; for (let i = 0; i < 6 && el.parentElement; i++) el = el.parentElement; best = el; }
  document.querySelectorAll('[data-vbt-panel]').forEach(x => x !== best && x.removeAttribute('data-vbt-panel'));
  best.setAttribute('data-vbt-panel', '1');
  return best.innerText;
}"""


# Text from the platform's chat panel itself (status badge, input hint) that is never bot speech.
PANEL_CHROME_RE = re.compile(r"^\s*ACTIVE INSTANCE\b|Enter to send\s*·?\s*Shift\s*\+\s*Enter for new line", re.I)


class ChatSession:
    def __init__(self, page, s, log, cancel):
        self.page, self.s, self.log, self.cancel = page, s, log, cancel
        self.ignore = [x.strip() for x in (s.get("chat_ignore_lines") or "").split("\n") if x.strip()]
        self.ignore.append(s.get("sel_chat_panel_text", ""))
        self.ignore_re = re.compile(s["chat_ignore_regex"], re.I) if s.get("chat_ignore_regex") else None

    def _panel_lines(self):
        txt = self.page.evaluate(PANEL_JS, {"input": self.s["sel_chat_input"], "header": self.s["sel_chat_panel_text"]})
        return [l.strip() for l in (txt or "").split("\n") if l.strip()]

    def _clean(self, lines, sent=None):
        out = []
        sent_n = re.sub(r"\s+", " ", sent or "").strip()
        for l in lines:
            ln = PANEL_CHROME_RE.sub("", re.sub(r"\s+", " ", l)).strip()
            if not ln or ln in self.ignore or TIME_RE.match(ln):
                continue
            if sent_n and ln == sent_n:
                sent_n = None  # drop our own message once
                continue
            if self.ignore_re and self.ignore_re.search(ln):
                continue
            out.append(ln)
        return out

    @staticmethod
    def _added(before, after):
        sm = difflib.SequenceMatcher(a=before, b=after, autojunk=False)
        new = []
        for op, a1, a2, b1, b2 in sm.get_opcodes():
            if op in ("insert", "replace"):
                new.extend(after[b1:b2])
        return new

    def _wait_reply(self, before, sent, allow_full_after=None):
        settle = int(self.s.get("chat_settle_ms", 2500)) / 1000
        timeout = float(self.s.get("chat_reply_timeout_s", 45))
        t0 = time.time()
        last, last_change = None, time.time()
        while True:
            self.cancel()
            lines = self._panel_lines()
            if lines != last:
                last, last_change = lines, time.time()
            new = self._clean(self._added(before, lines), sent)
            stable = time.time() - last_change >= settle
            if new and stable:
                return " ".join(new)
            if allow_full_after is not None and stable and time.time() - t0 >= allow_full_after:
                full = self._clean(lines)
                if full:  # greeting was already on screen when the panel opened
                    return " ".join(full)
            if time.time() - t0 > timeout:
                return " ".join(new)
            self.page.wait_for_timeout(300)

    def start(self, url):
        goto_agent(self.page, url, self.s["sel_chat_button"], "Test via Chat", self.log)
        ta = self.page.locator(self.s["sel_chat_input"]).first
        try:
            ta.wait_for(state="visible", timeout=20000)
        except Exception:
            raise RuntimeError("Chat panel opened but the message box was not found. Check 'Chat input selector' in Settings.")
        before = self._panel_lines()
        greeting = self._wait_reply(before, None, allow_full_after=6)
        self.log(f"Bot: {greeting or '(no greeting)'}")
        return {"text": greeting}

    def say(self, text):
        before = self._panel_lines()
        ta = self.page.locator(self.s["sel_chat_input"]).first
        ta.click()
        ta.fill(text)
        ta.press("Enter")
        self.page.wait_for_timeout(600)
        if ta.input_value().strip():
            # Enter did not send; click the last enabled button in the panel (the send arrow).
            self.page.locator("[data-vbt-panel] button:not([disabled])").last.click()
        self.log(f"Caller: {text}")
        reply = self._wait_reply(before, text)
        self.log(f"Bot: {reply or '(no reply)'}")
        return {"text": reply}

    def finish(self):
        return {}


# --------------------------------------------------------------------------- voice
class VoiceSession:
    def __init__(self, page, s, log, cancel, run_dir, live=None):
        self.page, self.s, self.log, self.cancel, self.dir = page, s, log, cancel, run_dir
        self.live = live if live is not None else {}
        self.frame = page.main_frame
        self.turn_no = 0
        self.conversation_id = ""
        self.call_ended = False

    def _ev(self, js, arg=None):
        return self.frame.evaluate(js, arg) if arg is not None else self.frame.evaluate(js)

    def _pick_frame(self):
        """The voice widget may live in an iframe: use the frame whose fake mic was requested."""
        for f in self.page.frames:
            try:
                if f.evaluate("() => window.__tester ? window.__tester.micRequests : 0"):
                    self.frame = f
                    return
            except Exception:
                pass

    def _ended(self):
        try:
            return not self.page.locator(self.s["sel_end_call"]).first.is_visible()
        except Exception:
            return True

    def _read_conversation_id(self):
        js = """() => {
          const txt = document.body.innerText;
          const i = txt.search(/conversation\\s*id/i);
          const near = i >= 0 ? txt.slice(i, i + 200) : '';
          const vals = [...document.querySelectorAll('input,textarea')].map(x => x.value).join(' ');
          return near + ' ' + vals;
        }"""
        try:
            m = UUID_RE.search(self.page.evaluate(js) or "")
            return m.group(0) if m else ""
        except Exception:
            return ""

    def start(self, url):
        self.page.goto("about:blank")
        goto_agent(self.page, url, self.s["sel_audio_button"], "Test via Audio", self.log)
        # Start listening right away: the greeting usually begins as soon as the call connects.
        self._ev("(t) => { window.__tester.setThreshold(t); window.__tester.init(); return window.__tester.beginTurn(); }",
                 float(self.s.get("voice_level_threshold", 0.015)))
        try:
            self.page.locator(self.s["sel_end_call"]).first.wait_for(state="visible", timeout=30000)
        except Exception:
            raise RuntimeError("Voice call did not start (no 'End Call' button). Check calling hours "
                               "(the platform pauses calls 11 PM-9 AM) and the End Call selector in Settings.")
        self.page.wait_for_timeout(1000)
        self._pick_frame()
        if self.frame != self.page.main_frame:
            self._ev("(t) => { window.__tester.setThreshold(t); return window.__tester.beginTurn(); }",
                     float(self.s.get("voice_level_threshold", 0.015)))
        self.conversation_id = self._read_conversation_id()
        self.log(f"Call connected. Conversation ID: {self.conversation_id or '(not found)'}")
        return self._capture_turn()

    def _capture_turn(self):
        silence = int(self.s.get("voice_silence_ms", 1600))
        wait_start = float(self.s.get("voice_turn_timeout_s", 30))
        max_turn = float(self.s.get("voice_max_turn_s", 90))
        t0 = time.time()
        note = ""
        while True:
            self.cancel()
            st = self._ev("() => window.__tester.state()")
            speaking = bool(st["lastVoiceAt"]) and st["now"] - st["lastVoiceAt"] < 300
            self.live.update(phase="bot" if speaking else "waiting", level=round(st["level"], 4), turn=self.turn_no + 1)
            if st["firstVoiceAt"]:
                if st["now"] - st["lastVoiceAt"] >= silence:
                    break
                if (st["now"] - st["firstVoiceAt"]) / 1000 > max_turn:
                    note = "turn cut at max length"
                    break
            elif time.time() - t0 > wait_start:
                note = f"bot did not speak within {wait_start:.0f}s"
                break
            if self._ended():
                self.call_ended = True
                note = "call ended"
                break
            self.page.wait_for_timeout(100)
        rec = self._ev("() => window.__tester.endTurn()")
        self.turn_no += 1
        fname = ""
        wav = base64.b64decode(rec["b64"]) if rec.get("b64") else b""
        if wav and rec.get("voiceMs", 0) > 0:
            fname = f"bot_turn_{self.turn_no:02d}.wav"
            with open(os.path.join(self.dir, fname), "wb") as f:
                f.write(wav)
        if not st.get("hooked"):
            note = (note + "; " if note else "") + "no bot audio stream was found on the page"
        self.log(f"Bot turn {self.turn_no}: {rec.get('voiceMs', 0) / 1000:.1f}s of speech"
                 + (f" ({note})" if note else "") + f" [taps: {','.join(sorted(set(st.get('hooked') or []))) or 'none'}]")
        return {"text": None, "audio": fname, "voice_ms": rec.get("voiceMs", 0), "note": note, "_wav": wav}

    def say(self, text):
        if self.call_ended:
            return {"text": None, "audio": "", "voice_ms": 0, "note": "call already ended", "_wav": b""}
        audio = tts.synth(text, self.s)
        self.log(f"Caller (TTS): {text}")
        self.live.update(phase="caller", level=0, text=text)
        dur = self._ev("(b) => window.__tester.playAnswer(b)", base64.b64encode(audio).decode())
        self._ev("() => window.__tester.beginTurn()")
        self.log(f"  spoke {dur:.1f}s, waiting for bot")
        return self._capture_turn()

    def finish(self):
        if not self.conversation_id:
            self.conversation_id = self._read_conversation_id()
        if not self._ended():
            try:
                self.page.locator(self.s["sel_end_call"]).first.click()
                self.log("Clicked End Call")
                self.page.wait_for_timeout(1500)
            except Exception as e:
                self.log(f"Could not click End Call: {e}")
        return {"conversation_id": self.conversation_id}


# --------------------------------------------------------------------------- run
def execute(worker, run_id):
    run = store.get("runs", run_id)
    s = store.settings()
    s.update(run.get("settings_override") or {})
    log = lambda m: store.run_log(run_id, m)
    cancel = lambda: worker.check_cancel(run_id)
    rdir = store.run_dir(run_id)
    steps = run["scenario"]["steps"]
    results = []
    transcript = []
    store.patch_run(run_id, status="running", started_at=store.now(), steps=[], transcript=[])
    page = None
    sess = None
    try:
        page = worker.new_page()
        page.bring_to_front()
        if run["mode"] == "voice":
            sess = VoiceSession(page, s, log, cancel, rdir, worker.live)
        else:
            sess = ChatSession(page, s, log, cancel)
        bot = sess.start(run["agent"]["url"])
        turns = []  # (step_index, bot_turn, reply)
        for i, st in enumerate(steps):
            cancel()
            if run["mode"] == "chat" and _skip_optional(st, steps[i + 1] if i + 1 < len(steps) else None, bot.get("text")):
                # The agent went straight to the next step's line: skip this optional step, send nothing.
                results.append({"index": i, "expected": st.get("expected") or [], "reply": "", "bot": bot.get("text"),
                                "audio": "", "note": "", "passed": None, "score": None, "judge": "-", "skipped": True,
                                "reason": "optional step skipped: the agent went straight to the next step"})
                log(f"Step {i + 1} is optional and the agent skipped it")
                continue
            reply = (st.get("reply") or "").strip()
            res = {"index": i, "expected": st.get("expected") or [], "reply": reply,
                   "bot": bot.get("text"), "audio": bot.get("audio", ""), "note": bot.get("note", "")}
            transcript.append({"role": "bot", "text": bot.get("text"), "audio": bot.get("audio", "")})
            if run["mode"] == "chat":
                # Quick offline score for the live view. The real judge runs after the chat ends, so a slow
                # or rate-limited Gemini call can never keep the platform's chat waiting until it times out.
                res.update(judge.judge(bot["text"], res["expected"], {**s, "judge": "fuzzy"}, _prev_bot(results, res)))
            results.append(res)
            turns.append((i, bot))
            store.patch_run(run_id, steps=_public(results), transcript=_public(transcript),
                            conversation_id=getattr(sess, "conversation_id", ""))
            if not reply:
                break
            transcript.append({"role": "caller", "text": reply})
            bot = sess.say(reply)
            if i == len(steps) - 1:
                # Reply to the last step: keep the bot's closing line in the transcript (not judged).
                transcript.append({"role": "bot", "text": bot.get("text"), "audio": bot.get("audio", ""), "closing": True})
                turns.append((None, bot))
            if getattr(sess, "call_ended", False) and i < len(steps) - 1:
                log("Call ended by the bot before the scenario finished")
                for j in range(i + 1, len(steps)):
                    results.append({"index": j, "expected": steps[j].get("expected") or [], "reply": steps[j].get("reply", ""),
                                    "bot": "", "audio": "", "note": "call ended before this step",
                                    "passed": False, "score": 0, "reason": "call ended before this step", "judge": "-"})
                break
        extra = sess.finish()
        worker.live.clear()
        store.patch_run(run_id, status="judging" if run["mode"] == "voice" else "running", **extra,
                        steps=_public(results), transcript=_public(transcript))

        if run["mode"] == "voice":
            _transcribe_and_judge(run_id, s, log, results, transcript, turns)
        else:
            _rejudge_chat(run_id, s, log, results)
        _mark_out_of_sync(s, results)
        _finalise(run_id, results, transcript, "done")
    except Cancelled:
        log("Cancelled")
        if sess is not None:
            try: sess.finish()
            except Exception: pass
        _finalise(run_id, results, transcript, "cancelled")
    except Exception as e:
        traceback.print_exc()
        log(f"ERROR: {e}")
        if sess is not None and run["mode"] == "voice":
            try: sess.finish()
            except Exception: pass
        _finalise(run_id, results, transcript, "error", error=str(e))
    finally:
        if page is not None:
            try:
                if s.get("keep_tab_open"):
                    pass
                else:
                    page.close()
            except Exception:
                pass


def _transcribe_and_judge(run_id, s, log, results, transcript, turns):
    if s.get("stt") == "none":
        log("Speech-to-text is off: bot turns are saved as audio only, steps are not judged")
    by_audio = {}
    for idx, bot in turns:
        if not bot.get("_wav") or s.get("stt") == "none":
            continue
        try:
            text = stt.transcribe(bot["_wav"], s)
        except Exception as e:
            text = None
            log(f"Transcription failed for {bot.get('audio')}: {e}")
        by_audio[bot.get("audio")] = text
        if text is not None:
            log(f"Heard ({bot.get('audio')}): {text}")
    for t in transcript:
        if t["role"] == "bot" and t.get("audio") in by_audio:
            t["text"] = by_audio[t["audio"]]
    for r in results:
        if "passed" in r:
            continue
        if r.get("audio") in by_audio and by_audio[r["audio"]] is not None:
            r["bot"] = by_audio[r["audio"]]
            r.update(judge.judge(r["bot"], r["expected"], s, _prev_bot(results[:results.index(r)], r)))
        elif s.get("stt") == "none" and r.get("audio"):
            r.update({"passed": None, "score": None, "reason": "audio only (speech-to-text off)", "judge": "-"})
        else:
            r.update(judge.judge(r.get("bot") or "", r["expected"], s))
            if not r.get("audio"):
                r["reason"] = r.get("note") or "no bot speech captured"


def _rejudge_chat(run_id, s, log, results):
    if s.get("judge") == "fuzzy":
        return
    store.patch_run(run_id, status="judging", steps=_public(results))
    log(f"Judging {len(results)} steps ({s.get('judge')})")
    for k, r in enumerate(results):
        if r.get("skipped") or r.get("note") == "call ended before this step" or r.get("passed") is None and not r.get("expected"):
            continue
        if s.get("judge") == "hybrid" and r.get("passed"):
            continue  # fuzzy already passed it; hybrid would not ask Gemini
        r.update(judge.judge(r.get("bot") or "", r["expected"], s, _prev_bot(results[:k], r)))


def _mark_out_of_sync(s, results):
    """A failed step whose bot turn is the previous step's line means the agent re-asked a question or
    asked an extra one, so the scripted replies are now one step behind. Say so, to explain the cascade."""
    for k in range(1, len(results)):
        r, prev = results[k], results[k - 1]
        if r.get("passed") is not False or r.get("note") or not (r.get("bot") or "").strip():
            continue
        pexp = [e for e in prev.get("expected") or [] if e.strip()]
        if not pexp or {judge.normalize(x) for x in pexp} & {judge.normalize(x) for x in r.get("expected") or []}:
            continue
        try:
            m = judge.judge(r["bot"], pexp, s)
        except Exception:
            continue
        if m.get("passed"):
            r["out_of_sync"] = True
            r["reason"] = (f"one step behind: the agent said step {k}'s line here (it re-asked a question or added "
                           f"one earlier), so the scripted replies no longer line up. {r.get('reason', '')}")


def _skip_optional(step, nxt, bot_text):
    """An optional step (e.g. a re-ask the agent makes only sometimes) is skipped when the agent's turn
    matches the next step's line better than this step's line."""
    if not step.get("optional") or not nxt or not (bot_text or "").strip():
        return False
    here = max((judge.fuzzy_score(bot_text, v) for v in step.get("expected") or [] if v.strip()), default=0)
    there = max((judge.fuzzy_score(bot_text, v) for v in nxt.get("expected") or [] if v.strip()), default=0)
    return there > here


def _prev_bot(earlier, res):
    """The bot's previous turn, used when it asked this step's line one turn early.
    Not used when the previous step expected the same line (then a repeat is what is being tested)."""
    if not earlier:
        return None
    prev = earlier[-1]
    same = {judge.normalize(x) for x in prev.get("expected") or []} & {judge.normalize(x) for x in res.get("expected") or []}
    return None if same else prev.get("bot")


def _public(items):
    return [{k: v for k, v in x.items() if not k.startswith("_")} for x in items]


def _finalise(run_id, results, transcript, status, error=None):
    judged = [r for r in results if r.get("passed") is not None]
    passed = sum(1 for r in judged if r["passed"])
    run = store.get("runs", run_id) or {}
    total_steps = len(run.get("scenario", {}).get("steps", []))
    complete = len(results) >= total_steps
    fields = dict(status=status, finished_at=store.now(), steps=_public(results), transcript=_public(transcript),
                  passed=passed, judged=len(judged),
                  accuracy=round(100 * passed / len(judged)) if judged else None,
                  verdict=("pass" if judged and passed == len(judged) and complete else "fail") if judged else "n/a")
    if error:
        fields["error"] = error
    store.patch_run(run_id, **fields)


# --------------------------------------------------------------------------- debug
def dump_page(worker, url, open_chat, out_dir):
    os.makedirs(out_dir, exist_ok=True)
    s = store.settings()
    page = worker.new_page()
    page.goto(url, wait_until="domcontentloaded", timeout=60000)
    page.wait_for_timeout(4000)
    if open_chat:
        try:
            page.locator(s["sel_chat_button"]).first.click(timeout=10000)
            page.wait_for_timeout(5000)
        except Exception as e:
            print("dump: chat button not clicked:", e)
    with open(os.path.join(out_dir, "page.html"), "w", encoding="utf-8") as f:
        f.write(page.content())
    with open(os.path.join(out_dir, "text.txt"), "w", encoding="utf-8") as f:
        f.write(page.evaluate("() => document.body.innerText"))
    page.screenshot(path=os.path.join(out_dir, "screenshot.png"), full_page=True)
    print("Debug dump written to", out_dir)
