# Voice Bot Tester (SquadStack platform)

A local web app that tests SquadStack voice agents with scripted scenarios. It opens an agent page on `ai-platform.squadstack.ai` in its own Chrome window and uses the page's own buttons:

- **Text mode** uses **Test via Chat**. It types each caller answer and reads the bot's reply from the chat panel.
- **Voice mode** uses **Test via Audio**. It speaks each caller answer into the call through a virtual microphone, records each bot turn, turns it into text, and saves the Conversation ID.

Each bot turn is checked against the line you expected at that step. You get pass/fail per step, accuracy, a whole-call verdict and run history, in a dashboard built in the SquadStack.ai brand style.

No Twilio, phone number or cloud server is needed. Everything runs on your laptop.

---

## Contents

1. [What you need](#1-what-you-need)
2. [Get the code](#2-get-the-code)
3. [Set up](#3-set-up)
4. [Add your keys (optional)](#4-add-your-keys-optional)
5. [Start the app](#5-start-the-app)
6. [First use](#6-first-use)
7. [Writing scenarios](#7-writing-scenarios)
8. [How steps are judged](#8-how-steps-are-judged)
9. [Voice mode details](#9-voice-mode-details)
10. [Troubleshooting](#10-troubleshooting)
11. [Try it without the platform](#11-try-it-without-the-platform)
12. [Project layout](#12-project-layout)
13. [What is kept out of git](#13-what-is-kept-out-of-git)

---

## 1. What you need

| | Needed for | Notes |
|---|---|---|
| **Python 3.10 or newer** | everything | Check with `python3 --version`. Get it from python.org if missing. |
| **Google Chrome** | everything | If you don't have it, setup downloads Playwright's Chromium instead. |
| **A SquadStack platform login** | testing real agents | You log in yourself in the tester's Chrome window. The app never types passwords. |
| **macOS** | free Hindi caller voice in voice mode | Uses the built-in `say` voice *Lekha*. On Windows or Linux use ElevenLabs instead. Text mode works on any OS. |
| **Gemini API key** | voice mode transcription, Gemini judge | Free key from https://aistudio.google.com/apikey. Text mode with the fuzzy judge needs no key. |
| **ElevenLabs API key** | optional | Only if you want an ElevenLabs caller voice. |

## 2. Get the code

```bash
git clone <your-repo-url> voice-bot-tester
cd voice-bot-tester
```

## 3. Set up

**macOS or Linux, one command:**

```bash
./setup.sh
```

It creates a Python virtual environment in `.venv/`, installs the packages, downloads Chromium if Chrome isn't installed, and creates your `.env` from `.env.example`.

<details>
<summary><b>Manual setup, or Windows</b></summary>

macOS / Linux:

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
cp .env.example .env
# only if Google Chrome is not installed:
.venv/bin/playwright install chromium
```

Windows (PowerShell):

```powershell
py -m venv .venv
.venv\Scripts\pip install -r requirements.txt
copy .env.example .env
# only if Google Chrome is not installed:
.venv\Scripts\playwright install chromium
```

On Windows, run the app with `.venv\Scripts\python app.py`, and in **Settings** set the caller voice to ElevenLabs if you want voice mode.
</details>

## 4. Add your keys (optional)

Open `.env` and fill in what you need:

```
GEMINI_API_KEY=your-gemini-key
ELEVENLABS_API_KEY=
TESTER_PORT=8787
```

Keep comments on their own lines; text after a value is read as part of the value. You can also paste keys in the app under **Settings**. `.env` is git-ignored, so your keys stay on your machine.

## 5. Start the app

```bash
.venv/bin/python app.py
```

Open **http://localhost:8787**. Stop the app with `Ctrl+C`.

- **Port already in use?** Another copy is running. Stop it, or run on another port: `TESTER_PORT=9000 .venv/bin/python app.py`.
- **The older plain page** is at http://localhost:8787/classic.

The dashboard has:
- **Overview:** run totals, pass rate, an accuracy chart and a live card that animates while a call is in progress.
- **Run test:** pick an agent, Text or Voice mode, and scenarios.
- **Run detail:** a step-by-step timeline, the conversation with agent audio, and the log.
- **Scenarios, PaaS links, History and Settings.**

## 6. First use

1. **Log in to the platform (once).** Click **Open browser / log in** (top right). A Chrome window opens. Log in to the SquadStack platform there yourself. The login is saved in `browser_profile/`, so you do this once. Keep that window open while tests run.

   **Or copy the login you already have in Chrome:** click **Use the login from my Chrome** in the sidebar, pick your Chrome profile and click **Copy login**.
   - It copies cookies and saved site data for `squadstack.ai` and `google.com` only (you can change this list in Settings). No passwords, history, bookmarks or other sites.
   - If the platform still asks you to sign in, sign in once in the tester's window. Google sometimes signs out a copied session.
   - If macOS asks whether Chrome can use "Chrome Safe Storage", allow it.
   - If it says it can't read the Chrome folder, give your terminal app Full Disk Access (System Settings → Privacy & Security), then restart the app.

2. **Add a PaaS link.** Go to **PaaS links**, paste the agent link, e.g. `https://ai-platform.squadstack.ai/ai-agents/P5GJJXY4VH`, give it a name and click **Add link**.

3. **Add scenarios.** Write your own (see [section 7](#7-writing-scenarios)), or import a ready set: **Scenarios → Import** → pick a file from `scenarios/`, e.g. `scenarios/neha_housing_text.json` (10 scenarios for the Neha Housing bot).

4. **Run.** Go to **Run test**, pick the agent, **Text** or **Voice**, tick the scenarios and click **Start 1 run** (the number follows how many scenarios you tick). Runs are queued and go one at a time. Open a run from **History** to see each step, the conversation, the bot audio (voice mode) and a live log.

Don't use the tester's Chrome window while a run is going.

5. **Make a suite (optional).** A suite is a saved set of scenarios, for example every scenario of one agent. Go to **Suites → New suite**, name it, pick the agent and mode, tick its scenarios and click **Save suite**, then **Run suite**. On **Run test** you can also pick a suite from the **Suite** list: change the ticks and click **Update suite** to save them into it, or **Save as new suite**. Suites are included in **Export** and **Import**, and **History** can be filtered by suite.

   **Upload a whole suite from one file.** On **Suites**, click **Upload suite** and pick a JSON file that holds many scenarios. They are all added and grouped into one suite, ready for **Run suite**. **Download suite** saves a suite the same way, so you can share it.

   ```json
   {
     "suite": {"name": "Neha regression", "mode": "chat", "notes": "every Neha flow"},
     "scenarios": [
       {"name": "Neha 01 - Happy path", "steps": [{"expected": ["..."], "reply": "..."}]},
       {"name": "Neha 02 - Wrong number", "steps": [{"expected": ["..."], "reply": ""}]}
     ]
   }
   ```

   A file without `"suite"` works too: you are asked for a suite name. `scenarios/neha_housing_text.json` is a ready suite file.

**Setting up with Claude Code:** open this folder in Claude Code and ask it to "set up this project". It follows [CLAUDE_SETUP.md](CLAUDE_SETUP.md) and tells you each time it needs you (a password prompt, the platform login, an API key).

**Writing scenarios with Claude:** the repo includes a skill, `skills/voice-tester-scenarios`. Give Claude an agent's prompt and it writes a suite file you can upload on **Suites → Upload suite**. It also checks the file with `scripts/validate_suite.py` and fixes scenarios after failed runs.
- **Claude Code:** `mkdir -p ~/.claude/skills && cp -R skills/voice-tester-scenarios ~/.claude/skills/`, then start a new session.
- **Claude app (chat):** Settings → Capabilities → Skills → **Upload skill**, and pick `skills/voice-tester-scenarios.skill`.

Claude does this for you in Phase I of [CLAUDE_SETUP.md](CLAUDE_SETUP.md) and asks before changing your Claude setup.

## 7. Writing scenarios

The bot speaks first, so each step is:

- **Bot should say:** the line you expect, in Hinglish or Devanagari. Put each accepted variant on its own line; the best match counts.
- **Caller answers:** what the test caller replies.

Leave the last answer empty to stop after the bot's last line. If you fill it in, the bot's closing line is saved too, but it is not judged.

Example, for the Neha Housing bot:

| # | Bot should say | Caller answers |
|---|---|---|
| 1 | क्या मेरी बात से हो रही है | haan ji, boliye |
| 2 | मैं नेहा बात कर रही हूँ Housing dot com से … तो आप property के लिए देख रहे हैं | haan ji, kharidni hai |
| 3 | अच्छा तो आप property कौन कौन से area में देख रहे हैं | Noida mein |
| 4 | ji तो आप कितने BHK की property explore कर रहे हैं | 3 BHK |

Tips:
- Leave out words that change per lead, such as the customer's name, so the line matches every test lead.
- Stop a scenario before data-dependent parts (like the property pitch) unless your test lead's data is fixed.

**Sharing scenarios:** **Scenarios → Export** downloads all agents and scenarios as JSON. Put team scenarios in `scenarios/` and commit them; teammates load them with **Import**. The file format is:

```json
{
  "agents": [],
  "scenarios": [
    {
      "name": "My scenario",
      "agent_id": "",
      "notes": "what it checks",
      "steps": [
        {"expected": ["line the bot should say", "an accepted variant"], "reply": "caller answer"},
        {"expected": ["last bot line"], "reply": ""}
      ]
    }
  ]
}
```

## 8. How steps are judged

Pick the judge in **Settings → Judging**.

**Fuzzy, then Gemini if unsure (default, recommended).** Word matching runs first and is free. Gemini is asked only for steps that word matching fails, so a reworded line such as "satisfied" vs "khush" still passes.

**Fuzzy only (offline, free).**
- Devanagari is transliterated to Roman, so `क्या मेरी बात` matches `kya meri baat`.
- Spelling differences are evened out: `apni/apani`, `mein/men`, `shehar/shahar`.
- The score is the share of the expected line's words that the agent said. Extra greetings and fillers do not lower it.
- It cannot see meaning, so a one-word swap such as *bechna* vs *kharidna* can still pass.

**Gemini for every step.** Matches meaning: translate to English, match intent not wording, ignore fillers, keep keywords such as pause, wait, cancel, schedule, confirm, verify, identity and name. Names, marks and numbers from test data (Aditya vs Yash) do not fail a step.

Rules for every judge:
- **Expected line plus something extra passes.** The extra part may answer another question.
- **Asked one turn early passes.** If the agent asked this step's line at the end of its previous turn, the step passes with a note.
- **Pause steps.** An expected line of only punctuation, such as `,,,`, passes when the agent sends only a pause.
- **Optional steps.** Tick **Optional** on a step (or add `"optional": true` in JSON) for a line the agent says only sometimes, such as a re-ask. In chat mode, when the agent goes straight to the next step's line, the step shows **Skipped** and is not counted. In voice mode it is judged like any other step.
- **One step behind.** If a failed step's agent turn is the previous step's line, the agent re-asked a question or added one. The step says "one step behind", because the scripted replies no longer line up and the following steps usually fail too. Add the extra question as its own step in the scenario if it is expected.

A step passes when its score is at or above **Strictness** (default 70). The run verdict is PASS only if every judged step passed and the scenario reached its last step.

**Gemini limits.** A free Gemini key allows about 20 requests a day on `gemini-3.5-flash`. When that runs out, the tester moves to `gemini-3.5-flash-lite`, then `gemini-flash-lite-latest`, with no waiting. Verdicts are saved in `data/tester/judge_cache.json`, so re-running a scenario does not ask Gemini about lines it has already judged. In chat mode, judging happens after the chat ends, so a slow Gemini reply never makes the platform's chat time out.

## 9. Voice mode details

- **Caller voice.** macOS `say` with the Hindi voice *Lekha* (free), or ElevenLabs. Audio is cached, so repeated answers cost nothing.
- **When a bot turn ends.** After **1.6 s of silence**; change it in Settings. If the bot pauses mid-sentence for longer, raise it.
- **When the bot is silent.** If the bot does not start speaking within 30 s, the step fails with a note.
- **Transcription.** Bot audio is turned into text after the call, so it doesn't slow the conversation. Use Gemini, local faster-whisper (`.venv/bin/pip install faster-whisper`), or Off. With Off, audio is saved and steps are shown as "not judged".
- **Conversation ID.** Read from the call window and shown with a link to the agent's Call History, so you can compare with the platform's own transcript.
- **Calling hours.** The platform pauses calling every day from **11 PM to 9 AM**, so voice tests in that window won't connect. Chat tests are not affected.

## 10. Troubleshooting

| Problem | Fix |
|---|---|
| `Address already in use` | The app is already running. Stop it (`Ctrl+C` in its terminal, or `kill $(lsof -ti tcp:8787)` on macOS) or use `TESTER_PORT=9000`. |
| *"Could not find 'Test via Chat'… Are you logged in?"* | Log in in the tester's window. If you are logged in, the page layout may differ: use **Settings → Dump page for debugging**, which saves the page HTML, text and a screenshot to `data/tester/debug/`, then adjust the selectors in Settings. |
| Chat replies include non-bot text (headers, "Typing…", timestamps) | Add those lines to **Settings → Panel lines that are never agent text**. |
| Voice run log says *"no bot audio stream was found"* | Make a debug dump of the call screen and share it with the maintainer. |
| `macOS say not found` | You're not on macOS. Set the caller voice to ElevenLabs in Settings. |
| Chrome won't start, or "profile in use" | Only one copy of the app can use `browser_profile/` at a time. Close the other copy, or close the tester's Chrome window and try again. |
| Gemini errors | Check `GEMINI_API_KEY` in `.env` or Settings, then restart the app. |

## 11. Try it without the platform

The app serves a mock agent page with the same buttons, chat panel and voice-call window.

1. Add a PaaS link `http://localhost:8787/mock/agent/TEST`.
2. Run the example scenario above in Text or Voice mode.
3. If the caller says "busy", the mock bot answers with a callback line, so a step expecting the next question fails. This shows what failures look like.

## 12. Project layout

```
app.py                    web server + API (Python standard library only)
setup.sh                  one-time setup (macOS / Linux)
requirements.txt          Python packages
.env.example              template for your keys (copy to .env)
scenarios/                shareable scenario files to import
tester/
  store.py                JSON storage in data/tester/db.json (+ data/tester/runs/<id>/ audio)
  browser.py              Playwright thread, persistent Chrome profile
  runner.py               chat and voice runners, Conversation ID, debug dump
  inject.js               in-page virtual mic + bot audio capture
  judge.py                fuzzy and Gemini judges
  profile_import.py       copies the login from your Chrome profile
  stt.py, tts.py, gemini.py
web/
  dashboard/              React dashboard (React 18 + htm, no build step)
  vendor/                 React, ReactDOM and htm, vendored so it works offline
  fonts/, brand/          Albert Sans and the SquadStack.ai logos
  index.html              classic plain UI (/classic)
mock/agent.html           local stand-in for the platform agent page
FEATURES.md               original design notes
```

No Node.js or build step is needed. Edit the files in `web/dashboard/` and reload the page.

## 13. What is kept out of git

`.gitignore` keeps these on your machine only:

| Path | Why |
|---|---|
| `.env` | your API keys |
| `browser_profile/` | your platform login (cookies) |
| `data/` | your agents, scenarios, run history, recordings and debug dumps |
| `.venv/` | installed packages; each person creates their own with setup |

To share scenarios, export them into `scenarios/` and commit that file.
