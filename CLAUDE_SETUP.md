# Setting up Voice Bot Tester: instructions for Claude

This file is for Claude (Claude Code or the Claude desktop app) when someone asks it to set up, start, fix or use this project. Follow the phases in order and verify each one before moving on. When a step needs the person, stop and use the "Ask the person" text. Don't guess and don't work around it.

People can read this file too. Each "Ask the person" box is exactly what they will be asked to do.

---

## 0. Ground rules (read first, apply throughout)

1. **Never type passwords, one-time codes or API keys into a website or login form.** The person logs in to the SquadStack platform and to Google themselves, in the tester's Chrome window.
2. **Don't read the person's real Chrome profile files yourself** (`~/Library/Application Support/Google/Chrome`). The app has a "Use the login from my Chrome" button that copies only the needed cookies, and the person clicks it.
3. **Never commit or upload** `.env`, `browser_profile/` or `data/`. They hold keys, the login session and run history. `.gitignore` already excludes them. Don't remove those lines.
4. **Keys go in `.env`** (or Settings in the dashboard), never in code, README or a commit. If the person pastes a key in chat, write it into `.env` and don't repeat it back.
5. **Ask before deleting** anything in `data/`, `browser_profile/` or `scenarios/`, and before overwriting `.env`.
6. **Ask before you `sudo` or install system software** such as Homebrew, Python or Xcode tools. Say what will be installed and why.
7. Run the app in a visible terminal tab or as a background process, not as a blocking foreground command.
8. Use the word "agents" rather than "bot" when talking to the person, except when quoting UI text.

---

## 1. What this project is

A local web app (Python, stdlib HTTP server plus Playwright) that tests SquadStack voice agents. It opens the agent's page on `ai-platform.squadstack.ai` in its own Chrome window. It then plays a scripted caller through **Test via Chat** (text) or **Test via Audio** (voice) and checks each agent line against the expected lines.

- Dashboard: `http://localhost:8787` (port from `TESTER_PORT` in `.env`)
- Code: `app.py` (API and server), `tester/` (runner, judge, browser, store), `web/dashboard/` (React UI, no build step)
- Data (git-ignored): `data/tester/db.json` (agents, scenarios, suites, runs, settings), `data/tester/runs/<run_id>/` (audio), `browser_profile/` (the logged-in Chrome profile)
- Ready scenario files: `scenarios/*.json`

Platforms: macOS is the main target, and voice mode uses macOS `say`. Linux works for chat mode. On Windows use the manual steps in README section 3.

---

## 2. Phase A: check the machine

Run these and read the output:

```bash
uname -s; sw_vers 2>/dev/null | head -2
python3 --version
ls -d "/Applications/Google Chrome.app" 2>/dev/null || which google-chrome
git --version
```

| Result | What to do |
|---|---|
| `python3` is 3.10 or newer | Go to Phase B. |
| `python3` missing, or macOS opens an "install command line developer tools" dialog | **Ask the person** (box A1). |
| Python older than 3.10 | If `brew` exists, **ask the person** before running `brew install python@3.12`, then use `PYTHON=python3.12 ./setup.sh`. Without brew, box A1. |
| Chrome missing | Fine. `setup.sh` downloads Playwright's Chromium (about 150 MB). Tell the person it will download. |
| `git` missing | Only needed to clone or push. Box A1 covers it on macOS. |

> **Ask the person (A1):** "Python 3.10+ isn't installed. Please install it from https://www.python.org/downloads/ (the macOS installer), or click **Install** if macOS shows a 'command line developer tools' dialog. The installer may ask for your Mac password; that's expected. Tell me when it's done."

Wait for them, then run `python3 --version` again.

---

## 3. Phase B: get the code

If you are already inside the project folder (it contains `app.py` and `setup.sh`), skip this phase.

Otherwise, ask where to put it and clone:

```bash
git clone <repo-url> voice-bot-tester && cd voice-bot-tester
```

> **Ask the person (B1)** if the clone fails with an authentication error: "The repository is private. Please sign in to GitHub in your terminal (for example run `gh auth login` and follow the steps), or give me a URL you have access to."

---

## 4. Phase C: install

```bash
./setup.sh
```

It creates `.venv`, installs `requirements.txt` (playwright, rapidfuzz, certifi), installs Chromium only if Chrome is missing, and copies `.env.example` to `.env`. It does not need sudo.

Verify:

```bash
.venv/bin/python -c "import playwright, rapidfuzz, certifi; print('deps ok')"
test -f .env && echo ".env ok"
```

| Failure | Fix |
|---|---|
| `Permission denied: ./setup.sh` | `chmod +x setup.sh` and run it again. |
| pip SSL or proxy errors | Ask whether they are on a VPN or proxy. Retry after they fix it. |
| `playwright install` fails | Retry once. If it still fails and Chrome is installed, it isn't needed. |
| Windows | Follow README section 3 "Windows" by hand: `py -m venv .venv`, `.venv\Scripts\pip install -r requirements.txt`, `copy .env.example .env`. |

---

## 5. Phase D: keys (optional but recommended)

| Key | Needed for | Without it |
|---|---|---|
| `GEMINI_API_KEY` | Voice mode speech-to-text; meaning-based judging (hybrid or gemini judge) | Chat mode still works with fuzzy word matching. Voice runs save audio but aren't judged. |
| `ELEVENLABS_API_KEY` | A more natural caller voice in voice mode | The macOS `say` voice (Lekha) is used. |

Check whether `.env` already has values (prints only whether each key is set):

```bash
grep -E '^(GEMINI_API_KEY|ELEVENLABS_API_KEY)=' .env | sed -E 's/=.+/=<set>/'
```

> **Ask the person (D1):** "For meaning-based judging and voice mode I need a Gemini API key. Get a free one at https://aistudio.google.com/apikey (sign in with Google, then click **Create API key**). Then either paste it into the `GEMINI_API_KEY=` line in `.env` yourself, or paste it here and I'll put it there. Say 'skip' to use free word matching only."

If they paste the key in chat, write it into `.env` without echoing it:

```bash
.venv/bin/python - <<'EOF'
import re, pathlib
p = pathlib.Path(".env"); t = p.read_text()
key = "PASTE_HERE"   # replace with the key; don't print it
t = re.sub(r"^GEMINI_API_KEY=.*$", f"GEMINI_API_KEY={key}", t, flags=re.M)
p.write_text(t); print("saved")
EOF
```

The free Gemini tier allows about 20 requests a day on `gemini-3.5-flash`. The app then moves to `gemini-3.5-flash-lite` on its own, so no action is needed. If you test the key, use one small request only.

---

## 6. Phase E: start the app

Check nothing else is on the port, then start it:

```bash
lsof -ti:8787 || echo "port free"
.venv/bin/python app.py
```

Run it in a terminal tab the person can see (Claude desktop: the Terminal panel; Claude Code: a background Bash command). It must keep running.

Verify:

```bash
curl -s localhost:8787/api/state | .venv/bin/python -c "import json,sys; d=json.load(sys.stdin); print('app ok, worker:', d['worker']['status'], '| judge:', d['settings']['judge'], '| gemini key:', d['settings']['gemini_api_key_set'])"
```

| Problem | Fix |
|---|---|
| Port 8787 busy | If it's an old copy of this app, ask before stopping it. Or set `TESTER_PORT=8788` in `.env`. |
| macOS asks "accept incoming network connections" for Python | The app listens only on 127.0.0.1. **Ask the person** to click Deny or Allow; either works. |

Tell the person to open **http://localhost:8787**.

---

## 7. Phase F: log in to the platform (always the person)

The tester uses its own Chrome profile (`browser_profile/`). It has to be logged in to `ai-platform.squadstack.ai` once.

Open the tester's browser:

```bash
curl -s -X POST localhost:8787/api/browser/open -H 'Content-Type: application/json' -d '{}'
```

> **Ask the person (F1):** "A Chrome window called the tester's browser just opened at the SquadStack platform. Please log in there yourself (Google sign-in is fine). Keep that window open, and tell me when you see the platform's home page."
>
> **Or, to copy an existing login:** "In the dashboard sidebar click **Use the login from my Chrome**, pick your Chrome profile and click **Copy login**. If macOS asks to allow access to **Chrome Safe Storage**, click **Allow** (or **Always Allow**) and enter your Mac password. That is macOS's own prompt and I can't answer it for you. If it says it can't read the Chrome folder, give your terminal app **Full Disk Access** in System Settings → Privacy & Security, then tell me so I can restart the app."

You can't see if the login worked until a run opens an agent page. If a run fails with "Could not find 'Test via Chat' on the agent page. Are you logged in?", the login didn't stick: repeat F1.

---

## 8. Phase G: add an agent, scenarios and a suite

Ask the person for the agent link if you don't have one:

> **Ask the person (G1):** "Which agent should I test? Paste its platform link, e.g. `https://ai-platform.squadstack.ai/ai-agents/XXXXXXXXXX`, and a short name for it."

Add it through the API (or the person uses **PaaS links → Add link**):

```bash
curl -s -X POST localhost:8787/api/agents -H 'Content-Type: application/json' \
  -d '{"name":"Neha housing","url":"https://ai-platform.squadstack.ai/ai-agents/XXXXXXXXXX"}'
```

Import scenarios: a file from `scenarios/`, or one you write.

```bash
curl -s -X POST localhost:8787/api/import -H 'Content-Type: application/json' --data-binary @scenarios/neha_housing_text.json
```

Importing again adds copies, so check `/api/state` first to see what already exists.

**Writing scenarios for a new agent.** Use the `voice-tester-scenarios` skill (Phase I installs it). It turns the agent's prompt into a suite file and checks it with `skills/voice-tester-scenarios/scripts/validate_suite.py`. The basic shape is:

```json
{"agents": [], "scenarios": [
  {"name": "Agent 01 - Happy path", "notes": "what this checks", "agent_id": "",
   "steps": [
     {"expected": ["first line the agent should say", "another accepted version"], "reply": "what the caller answers"},
     {"expected": ["agent's next line"], "reply": ""}
   ]}
]}
```

- The agent speaks first. Each step is one agent turn plus the caller's answer. An empty `reply` on the last step stops the call.
- Put every acceptable wording in `expected`; any one passes. Use `",,,"` for a turn where the agent should only pause.
- If the prompt makes the agent re-ask on a vague answer such as "pata nahi", add that re-ask as its own step. Otherwise every later step fails as "one step behind". If the agent re-asks only sometimes, add `"optional": true` to that step. In chat mode it is then skipped when the agent goes straight to the next step's line.

**Suite file (scenarios plus suite in one upload).** Add a `"suite"` object to the scenario file and import it. Every scenario in the file goes into that suite, ready to run:

```json
{"suite": {"name": "Neha regression", "mode": "chat"}, "scenarios": [ ... ]}
```

```bash
curl -s -X POST localhost:8787/api/import -H 'Content-Type: application/json' --data-binary @scenarios/neha_housing_text.json
# -> {"imported": 10, "suites": ["Neha housing (text)"]}
curl -s localhost:8787/api/suites/<suite id>/export > my_suite.json   # download a suite as one file
```

In the UI: **Suites → Upload suite** / **Download suite**.

**Make a suite** (a saved set of scenarios that runs together):

```bash
curl -s -X POST localhost:8787/api/suites -H 'Content-Type: application/json' \
  -d '{"name":"Neha regression","agent_id":"<agent id>","mode":"chat","scenario_ids":["<id>","<id>"]}'
```

Get IDs from `curl -s localhost:8787/api/state`. In the UI: **Suites → New suite**, or **Run test → Save as new suite**.

---

## 9. Phase H: first test run and check results

Run one short scenario first, in chat mode (voice needs calling hours, 9 AM to 11 PM IST):

```bash
curl -s -X POST localhost:8787/api/runs -H 'Content-Type: application/json' \
  -d '{"agent_id":"<agent id>","mode":"chat","scenario_ids":["<scenario id>"]}'
# or a whole suite:
curl -s -X POST localhost:8787/api/runs -H 'Content-Type: application/json' -d '{"suite_id":"<suite id>"}'
```

Tell the person not to click in the tester's Chrome window while it runs. Poll gently, every 10-20 s, until the status is `done`, `error` or `cancelled`:

```bash
curl -s localhost:8787/api/runs/<run id> | .venv/bin/python -c "
import json,sys; r=json.load(sys.stdin); print(r['status'], r.get('verdict'), r.get('accuracy'), r.get('error',''))
for i,s in enumerate(r.get('steps',[])):
    if s.get('passed') is False: print(' step',i+1,s.get('score'),'|',s.get('reason','')[:160])"
```

The person can watch it live at `http://localhost:8787/#run/<run id>`.

### Reading failures

| Reason on a step | Meaning | What to do |
|---|---|---|
| `one step behind: the agent said step N's line here` | The agent re-asked or added a question, so the script is out of sync | Add that question as a step, or change the earlier caller reply. Not a tester bug. |
| `closest variant: ...` with a low score | The agent said something else | Real difference. Show the person both lines. |
| `Gemini quota used up for ... (resets in X h)` | Every Gemini model's free quota is used | Fuzzy result is used. Wait, or ask the person for a paid key. |
| `bot said nothing` | No reply within `chat_reply_timeout_s` | The agent may have ended the chat. Check the platform. |
| Run error: `Could not find 'Test via Chat'` | Not logged in, or the platform UI changed | Phase F again. If logged in, use **Settings → Dump page for debugging** and update the selectors. |
| Run error: `Locator.click: Timeout ... textarea` | The platform's chat closed mid-run | Re-run. If it repeats, raise `chat_reply_timeout_s` or check the platform. |
| Voice: `Voice call did not start` | Outside calling hours (11 PM-9 AM) or the End Call selector changed | Wait, or check Settings. |

---

## 10. Phase I: install the scenario-writing skill

The repo ships a skill that teaches Claude to write scenarios and suite files for this tester from an agent's prompt, and to fix them after failed runs:

- `skills/voice-tester-scenarios/` is the skill folder (`SKILL.md` plus `scripts/validate_suite.py`).
- `skills/voice-tester-scenarios.skill` is the same skill packed as one file, for uploading in the Claude apps.

Install it once per computer, so the person's Claude can use it in any folder, not only this repo.

**Claude Code (CLI, desktop Code tab, IDE).** Copy the folder into the person's personal skills folder. Writing to `~/.claude` changes their Claude setup, so ask first:

> **Ask the person (I1):** "I'd like to install the `voice-tester-scenarios` skill into your Claude Code skills folder (`~/.claude/skills/`), so your Claude can write test scenarios and suites for this tester from any folder. OK?"

On yes:

```bash
mkdir -p ~/.claude/skills
test -e ~/.claude/skills/voice-tester-scenarios && echo "already installed: ask before replacing it"
cp -R skills/voice-tester-scenarios ~/.claude/skills/
test -f ~/.claude/skills/voice-tester-scenarios/SKILL.md && echo "skill installed"
```

If a copy is already there, ask before replacing it (`rm -rf ~/.claude/skills/voice-tester-scenarios`, then copy again). The skill loads in **new** sessions, so tell the person to start a new Claude Code session. They can check it's there by asking "what skills do you have?".

**Claude desktop / claude.ai chat.** Claude can't install skills there. The person uploads the file themselves:

> **Ask the person (I2):** "To use the skill in the Claude app's chat too, open **Settings → Capabilities**, turn on **Code execution and file creation** if it's off, then under **Skills** click **Upload skill** and pick `skills/voice-tester-scenarios.skill` from this project folder. Tell me when it's done, or say 'skip'."

**After a `git pull`** that changes `skills/voice-tester-scenarios/`, copy the folder again (Claude Code) and re-upload the `.skill` file (Claude app).

**Packing the `.skill` file again** after editing the skill:

```bash
cd skills && rm -f voice-tester-scenarios.skill && zip -rq -X voice-tester-scenarios.skill voice-tester-scenarios -x '*/__pycache__/*' '*.DS_Store' && cd ..
```

## 11. Everyday operations

| Task | Command |
|---|---|
| Restart the app | Stop it (Ctrl-C in its tab) when the worker is idle (`/api/state` → `worker.current_run` is null), then `.venv/bin/python app.py`. A restart marks unfinished runs as errors. |
| Update the code | `git pull`, then `.venv/bin/pip install -r requirements.txt`, then restart. |
| Back up tests | `curl -s localhost:8787/api/export > backup.json` (agents, scenarios, suites; no keys). |
| Reset the login | Ask first, then stop the app and move `browser_profile/` aside. Phase F again. |
| Change judge or strictness | Dashboard **Settings → Judging**, or `POST /api/settings {"judge":"hybrid","threshold":70}` |

## 12. API summary

| Method | Path | Body or notes |
|---|---|---|
| GET | `/api/state` | Agents, scenarios, suites, run summaries, public settings, worker status |
| GET | `/api/runs/<id>` | Full run: steps, transcript, log |
| POST | `/api/agents` | `{name, url}` |
| POST | `/api/scenarios` | `{id?, name, notes, agent_id, steps:[{expected:[...], reply}]}` |
| POST | `/api/suites` | `{id?, name, notes, agent_id, mode, scenario_ids:[...]}` |
| POST | `/api/import` | `{agents, scenarios, suites}`, or a suite file `{suite:{name}, scenarios:[...]}`; IDs that clash get new ones, and suites follow them |
| GET | `/api/suites/<id>/export` | One suite as a suite file |
| GET | `/api/export` | Same shape |
| POST | `/api/runs` | `{agent_id, mode, scenario_ids, repeat}` or `{suite_id, agent_id?, mode?}` |
| POST | `/api/runs/<id>/cancel` | |
| POST | `/api/settings` | Any keys from `tester/store.py` `DEFAULT_SETTINGS`; empty key fields keep the saved key |
| POST | `/api/browser/open` | `{url?}`; opens the tester's Chrome |
| DELETE | `/api/agents|scenarios|suites|runs/<id>` | Ask the person before deleting |

## 13. When to stop and hand over to the person

- Any password, Mac admin prompt, Keychain prompt or 2-factor code.
- Logging in to the platform or Google.
- Getting or pasting API keys (they paste, or they give one to you in chat).
- macOS privacy dialogs: Full Disk Access, network access, automation.
- Before deleting data, the login profile or scenarios, and before pushing to git.
- Before installing or replacing the skill in `~/.claude/skills/`, and for uploading the `.skill` file in the Claude app.
- When the platform itself looks broken (agent page doesn't load, chat never answers): describe what you saw and ask.
