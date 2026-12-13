---
name: voice-tester-scenarios
description: Write test scenarios and suite files for the SquadStack Voice Bot Tester (the local app that runs scripted calls through the platform's Test via Chat and Test via Audio). Use whenever someone shares a voice agent's prompt and wants scenarios, test cases, a test suite, a regression pack or a file to import or upload into the tester, or asks to add, fix or extend scenarios after failed runs, even if they never say "skill" or "suite". Produces one JSON suite file that the tester imports in one go.
---

# Voice Bot Tester: scenarios and suites

The Voice Bot Tester plays a scripted caller against a SquadStack voice agent and checks every agent turn against expected lines. Your job is to turn the agent's prompt into a **suite file**: one JSON file holding a suite and all its scenarios. The person uploads it on **Suites → Upload suite** (or **Scenarios → Import**), picks the agent and clicks **Run suite**.

Say "agent" rather than "bot" when you talk to the person.

## 1. Collect what you need

Ask only for what is missing:

1. **The agent's prompt** (required). The scenarios come from it, never from a generic list.
2. **Test data the agent uses**: the names, amounts, schools or products the test call fills in (for example the student is "Yash Kumar", marks are 50%). If they're unknown, write the lines without them where possible. The judge tolerates differing names and numbers, but exact values match better.
3. **Mode**: text chat (default) or voice.
4. **A suite name**, e.g. "Neha regression". If they don't give one, use the agent's name plus "regression".

## 2. Read the prompt and plan the coverage

List, from the prompt itself:

- The **happy path**: every question in order, to the close.
- Every **branch**: refusals, "busy, call later", wrong number, DND, other decision maker, language switch, out-of-scope questions, "who are you", re-asks on vague answers, hold or "one minute", silence or pause turns, early hang-up lines.
- Every **rule that changes the next line**: "ask only once", "if X skip Y", "re-ask up to N times", objection handlers.

Write one scenario per path. A good suite for one agent has 8–15 scenarios. Name them `<Agent> NN - <what happens>`, e.g. `Neha 04 - Busy, reschedule to 5 baje`. Put what the scenario checks in `notes`.

## 3. Write each step

A scenario is a list of steps. **The agent speaks first.** Each step is one agent turn and the caller's answer to it:

```json
{"expected": ["what the agent should say", "another accepted wording"], "reply": "what the caller says back"}
```

Rules:

- **expected** holds the agent's line **copied from the prompt** in the prompt's own script (Devanagari stays Devanagari, Hinglish stays Roman). Add a second or third wording when the prompt allows variation. Any one passing is enough.
- Put **only the line you are testing**. Don't add the acknowledgement or filler the agent may say before it: the judge passes "expected line plus anything extra".
- **reply** is a realistic caller answer in the caller's language: short, spoken style ("haan ji", "nahi abhi busy hoon", "paanch baje call karna"). One intent per reply, unless the scenario tests several answers at once.
- **Last step**: `"reply": ""` stops the call after the agent's last line. Use it for the closing line.
- **Pause turn**: if the prompt makes the agent stay silent or send only a filler (`,,,`), use `"expected": [",,,"]`. To test how the agent handles a silent caller, use a reply such as `"(silence)"`. The tester types replies exactly as written.
- **Re-asks**: if the prompt re-asks on a vague answer ("pata nahi"), add the re-ask as its own step. If the agent re-asks only sometimes, add `"optional": true` to that step. In chat mode the tester skips it when the agent goes straight to the next line. Without this, every later step fails as "one step behind".
- **Two questions in one turn**: if the prompt makes the agent ask the next question in the same turn as an answer, keep them as separate steps anyway. The tester passes a step whose line was already said at the end of the previous turn.
- Keep steps to what the prompt actually says. Never invent agent lines the prompt doesn't contain.

## 4. Output the suite file

Write one file named `<suite_name_snake_case>.json`:

```json
{
  "suite": {"name": "Neha regression", "mode": "chat", "notes": "Every Neha Housing buyer-support flow"},
  "scenarios": [
    {
      "name": "Neha 01 - Happy path, Q1 to Q3 one by one",
      "notes": "Normal flow: greeting, locality, BHK, budget, close",
      "steps": [
        {"expected": ["क्या मेरी बात <name> से हो रही है?"], "reply": "haan ji boliye"},
        {"expected": ["आप किस locality में घर ढूँढ रहे हैं?"], "reply": "Andheri West"},
        {"expected": ["धन्यवाद, आपका दिन शुभ हो।"], "reply": ""}
      ]
    }
  ]
}
```

- `mode` is `"chat"` or `"voice"`. Leave `agent_id` out: agent IDs are local to each computer, and the person picks the agent after uploading.
- Valid JSON only: double quotes, no comments, no trailing commas.
- **Run the validator** before you hand the file over. It catches broken JSON, missing names, an empty reply in the middle of a scenario (which stops the call early), optional last steps, and, with `--prompt`, expected lines that aren't in the prompt:
  ```bash
  python3 <this skill's folder>/scripts/validate_suite.py my_suite.json --prompt agent_prompt.txt
  ```
  Save the agent's prompt to a text file for `--prompt`. Fix every ERROR. Read each WARN and fix it unless it's intended (for example a `"(silence)"` reply).
- If the tester is running locally (`curl -s localhost:8787/api/state` answers), you may import it directly, after telling the person:
  `curl -s -X POST localhost:8787/api/import -H 'Content-Type: application/json' --data-binary @file.json`
  The answer is `{"imported": N, "suites": ["<name>"]}`. Importing the same file twice makes copies, so check `/api/state` first.

## 5. Updating a suite after failed runs

When the person shares failed steps (or you can read `localhost:8787/api/runs/<id>`):

| Step reason | Fix in the scenario |
|---|---|
| `one step behind: the agent said step N's line here` | The agent asked an extra question earlier. Add it as a step (optional if it happens only sometimes). |
| Low score, but the agent's line has the same meaning | Add the agent's wording as another `expected` variant. |
| The agent said something the prompt doesn't allow | Don't change the scenario. It's a real agent bug: report it. |
| `expected a pause turn` / `bot sent only a pause` | Fix the `,,,` step to match what the prompt says. |
| `bot said nothing` on the last step | The agent may end the chat without a closing line. Check the prompt before changing the step. |

To edit an existing suite, download it from **Suites → Download suite**, edit the file, and upload it again as a new suite (or edit the scenarios in the app and click **Update suite**).

## 6. Before you finish

- Every branch you listed in step 2 has a scenario, or you say why not.
- Every `expected` line exists in the prompt.
- `scripts/validate_suite.py` says "OK to upload", and you've looked at every warning.
- Tell the person: upload on **Suites → Upload suite**, pick the agent, click **Run suite**.
