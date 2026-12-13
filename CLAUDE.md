# Voice Bot Tester

When asked to set up, install, start, fix or use this project, follow [CLAUDE_SETUP.md](CLAUDE_SETUP.md) step by step, including installing the `skills/voice-tester-scenarios` skill (Phase I). To write scenarios or suites, use that skill. Its ground rules apply to all work here:

- Never type passwords, codes or API keys into websites. The person logs in to the platform themselves.
- Never commit `.env`, `browser_profile/` or `data/`.
- Ask before deleting data or installing system software.
- Say "agents" rather than "bot" when talking to the person.

Code map: `app.py` (HTTP API), `tester/runner.py` (drives Test via Chat / Test via Audio), `tester/judge.py` (fuzzy, hybrid and Gemini judging), `tester/gemini.py` (REST client with model fallback), `tester/store.py` (JSON store and default settings), `web/dashboard/app.js` (React UI, no build step).

Verify UI changes in the running app at http://localhost:8787, and judge changes by re-judging stored runs from `data/tester/db.json` offline.
