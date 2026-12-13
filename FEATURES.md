# Voice Bot Call Tester: feature analysis

> **Update 2026-12-09: direction changed and an MVP is built.**
> - **Twilio is dropped.** Tests now run on the SquadStack platform itself, through the agent page's **Test via Chat** (text mode) and **Test via Audio** (voice mode). The page is driven with Playwright in a logged-in Chrome profile.
> - **Built:** PaaS links (agents), scenarios with steps, chat and voice runs, a per-step judge (offline fuzzy or Gemini), whole-call verdict, run history with bot audio, Conversation ID capture, and a local mock page.
> - **Where to start:** see README.md.
> - **Telephony items no longer apply.** Section 3 items 2, 7 and 8 and open questions 0, 2 and 3 described the phone-call design.

Sources: the live page https://convo-evaluator.lovable.app/ ("Squad Prompt Tester"), its published JS bundle (`assets/index-ZzsTLbdd.js`, read on 2026-12-08), and the Lovable chat you pasted.
Limit: the bundle shows everything the browser does. It does not show the Supabase edge function `twilio-call`, which runs on the server. Items marked **[assumed]** still need your confirmation.

## 1. What you want, in one paragraph
Today the Lovable app tests a prompt by running a scripted conversation between an LLM persona and the bot's prompt. You want the same scenario/step model, but pointed at the **real deployed bot over a phone call**. A test system dials the bot's Indian (+91) number. It listens to what the bot says, checks it against the question you expected at that step, then speaks your scripted caller answer back, step by step until the scenario ends. The goal is to catch flow bugs (wrong question, repeated question, skipped step, premature end) on the real voice stack, not only on the prompt text.

## 2. What the existing site already has (verified from its code)

### Data model (all in browser `localStorage`, key `squad-prompt-tester`)
- **Project** → many **Scenarios**.
- **Scenario**: name, `systemPrompt` (the bot prompt), `variables` (key/value, replaced into `{{key}}` in the prompt), `steps`, `runs`. One button copies a prompt to every scenario in the project.
- **Step**: `simulatedAnswer` (what the caller says) and `expectedQuestions` (a list of accepted variants of the bot's next line). Order inside a step: caller speaks first, then the bot's reply is checked.
- **Run**: timestamp, accuracy %, per-step results, full dialogue log, provider, model, threshold.
- Export / import all data as JSON, and a wipe button.

### Settings
- Provider Gemini (2.0 Flash default, 2.0 Flash Lite, 2.5 Flash, 2.5 Pro) or Groq (Llama 3.3 70B, Mixtral 8x7B, Llama 3.1 8B), or a custom model ID.
- API keys: Gemini, Groq, Pinecone (key + index host), ElevenLabs. All stored in the browser and sent straight from the browser to each API.
- Client-side rate limiter (Gemini 15 RPM / 250k TPM, Groq 25 RPM / 140k TPM) with 8 retries and backoff on 429.

### Tabs per scenario
1. **Config**: prompt, variables, steps.
2. **Run** ("Active Run"): the two-phase test (below).
3. **Reports**: accuracy trend chart, per-step Expected vs Bot, all runs.
4. **Voice**: a text playground to chat with the prompt, plus "Voice Run". Voice Run turns a finished run's dialogue into MP3 with ElevenLabs (user voice "Eric", bot voice "Sarah", model `eleven_multilingual_v2`) for listening and download. It is playback only. No call happens.
5. **Live Test** ("Phone Call Test"): see section 2b.

### What "two-phase" means
- **Phase 1, Dialogue.** The LLM plays the bot, using the scenario prompt as its system message. It is not your real bot. For each step it sends the `simulatedAnswer` as the user turn and stores the LLM's reply. The caller side is fixed text, not an LLM persona.
- **Phase 2, Evaluation.** One judge call (a batch prompt when there are several steps) compares each stored reply with that step's expected variants.
- **RAG step.** Pinecone is required before a run. The prompt is split into 150-word chunks (20-word overlap), embedded with Gemini `text-embedding-004` and re-indexed only when the prompt changes. Before the dialogue, the tool searches using step 1's expected questions and keeps chunks scoring ≥ 0.72, capped at 1,500 characters (Gemini) or 800 (Groq). **That excerpt, not the full prompt, becomes the bot's system prompt.** The full prompt is used only if RAG fails. Groq also cuts any system message to 1,200 characters. So long Hindi bot prompts are tested on a small slice of the prompt, which can make the LLM bot behave differently from the real one.

### What Strictness does
- The slider (0–100, step 5, default 70) is passed to the judge prompt as "Threshold: N%".
- The judge returns `{matched, score 0-100, reason}`. A step passes only if `matched` is true **and** `score ≥ threshold`.
- The judge is told to translate everything to English, match on intent and not wording, ignore greetings and fillers, and treat keywords like pause, wait, cancel, schedule, confirm, verify, identity and name as must-keep.
- A step with no bot reply or no expected variants fails automatically. If the judge's JSON doesn't parse, every step in that batch fails.
- Run accuracy = steps passed ÷ steps evaluated. There is no whole-call verdict.

### 2b. Live Test (phone call), already started in Lovable
- Inputs: Agent Phone Number (+91…) and "Your Twilio Number" (the From number), both saved in localStorage.
- "Start Call Test" sends the steps (expected variants + simulated answers) to the Supabase edge function `twilio-call`, with callback `…/functions/v1/twilio-call/webhook`, and gets a Twilio `callSid`.
- The page then polls `…/twilio-call/status/{callSid}` every 3 s and shows Twilio status (initiated, ringing, in-progress, completed, failed, busy, no-answer, canceled) and duration.
- **Gap in the page code:** the poll only reads status and duration. The page has transcript and step-result panels, but nothing ever fills them. Even if the server listens and judges correctly, the page cannot show it today.
- Unknown: the edge function itself (how it listens, speaks and judges, and whether it saves results). I need its source (Lovable editor → `supabase/functions/twilio-call/index.ts`, or a GitHub export) to confirm.
- "End Call" only stops polling on the page. Nothing in the page code hangs up the Twilio call.

## 3. New features for phone-call testing (from your chat)
1. **Call a real number**: input for the bot's +91 number, a "Start call test" button.
2. **Our caller line**: a Twilio number (or other telephony provider) places the call.
3. **Listen**: transcribe the bot's speech during the call (Twilio built-in speech recognition, Hindi/Hinglish language setting).
4. **Per-step check**: compare what the bot said against the expected question for that step (the strictness setting controls how loose the match is).
5. **Speak the answer**: play the scripted answer back with text-to-speech, then wait for the bot's next turn.
6. **Step-by-step progress**: advance through all steps, then hang up after the bot's closing line.
7. **Backend needed**: telephony credentials must stay server-side (you were told this, and agreed to a backend). Telephony also needs a public webhook URL.
8. **Call status tracking**: queued, ringing, in call, completed, failed, no answer, busy.

## 4. Features I think the system needs (not yet in your notes)
Please say yes or no to each.

**Scenario design**
- Per step: expected bot intent, caller answer, and whether the answer is fixed text or generated from a persona.
- Caller persona and a call goal per scenario.
- Language and TTS voice per scenario (Hindi, Hinglish, English).
- Branching: different caller answers lead to different next expected questions (for example refuse, busy, wrong number, interested).
- Reusable scenario templates and duplicate/import/export as JSON.

**Handling real-call behaviour**
- Bot silent or very late: retry, then fail the step.
- Bot speaks in long chunks with pauses (the recogniser may cut it off): a configurable speech timeout.
- Bot interrupts or talks over our answer (barge-in): decide whether to flag it.
- Voicemail, IVR or telephony "number not reachable" detection.
- Call length cap and cost cap per run.

**Evaluation**
- Per-turn pass/fail with a score and a one-line reason.
- Whole-call verdict against the scenario goal.
- Flag repeated questions, ignored caller replies, wrong order, wrong facts, forced booking without consent.
- Compare a run to the last run of the same scenario (regression).
- Mark speech-recognition errors separately from bot errors, because Twilio's Hindi recognition is imperfect.

**Results**
- Transcript view with both sides, per-turn verdicts, timestamps.
- Call recording and playback **[needs consent and legal check]**.
- History of runs, filters, pass rate per scenario.
- Export (CSV/JSON) and a shareable result link.
- Run a whole suite of scenarios in one go, with a pass/fail summary.

**Operations**
- API keys and telephony settings page. Keys are never stored in the browser.
- Allow-list of numbers the tool may dial, so it cannot be misused.
- Optional password/login if the tool is shared with the team.

## 5. Your context that shapes this (from my notes)
- You work on Hindi/Hinglish voice bots (for example the CollegeDunia MBA bot "Richa"), so Hindi recognition quality and Hinglish matching are the main risk.
- Your known failure patterns suit scenario tests: "busy" treated as consent, a slot offered right after a backchannel "haan", booking after a refusal. Good first scenarios would test exactly these.

## 6. Open questions for you
0. The Live Test tab already exists. Should we **finish that one** (fix the gaps in 2b) or build a separate tool? To decide, I need the `twilio-call` edge function source.
1. Should the final tool test **only** the real phone number, or also keep the old prompt-only chat test as a second mode?
2. Telephony: do you already have a Twilio account with an Indian-capable number? Calls to +91 from a foreign number can be blocked or flagged by the carrier. An Indian provider (Exotel, Plivo, Ozonetel) may be a better fit.
3. Is the bot's number a SIP/PSTN line you can dial repeatedly, and are test calls allowed or billable on the bot side?
4. Scripted answers only, or also a free-form caller persona?
5. Who uses it: just you, or the team (needs login and shared history)?
6. Expected volume: a few manual calls a day, or batches of many scenarios?
7. Where should it run: a hosted page again (like Lovable), or a local tool in this folder?
8. ~~What does "two-phase" mean?~~ Answered from the code (section 2). New question: should the phone test keep RAG trimming? For a real call it isn't needed, since your real bot already has its full prompt.

## 7. Suggested MVP cut (once you approve)
Scenarios with steps, a real call to one number, per-step transcript capture, per-step pass/fail with strictness, whole-call verdict, run history. Everything else in section 4 comes after.
