#!/usr/bin/env python3
"""Check a Voice Bot Tester suite file before it is uploaded.

Usage:  python3 validate_suite.py my_suite.json [--prompt agent_prompt.txt]

Errors (exit code 1) are things the tester would reject or mis-run.
Warnings are things that usually make runs fail for the wrong reason.
With --prompt, every expected line is checked against the agent's prompt: a line whose words
mostly don't appear in the prompt was probably invented.
"""
import json, re, sys


def words(text):
    return re.findall(r"[\wऀ-ॿ]+", (text or "").lower())


def only_punct(text):
    return bool(text.strip()) and not words(text)


def main():
    args = sys.argv[1:]
    if not args:
        print(__doc__)
        return 2
    path = args[0]
    prompt = None
    if "--prompt" in args:
        with open(args[args.index("--prompt") + 1], encoding="utf-8") as f:
            prompt = set(words(f.read()))

    errors, warns = [], []
    try:
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
    except json.JSONDecodeError as e:
        print(f"ERROR: not valid JSON: {e}")
        return 1

    if not isinstance(data, dict):
        print("ERROR: the file must be a JSON object with \"suite\" and \"scenarios\"")
        return 1

    suite = data.get("suite")
    scenarios = data.get("scenarios")
    if suite is None and not data.get("suites"):
        warns.append('no "suite" object: the tester will ask for a suite name on upload')
    if isinstance(suite, dict):
        if not str(suite.get("name", "")).strip():
            errors.append('"suite" needs a "name"')
        if suite.get("mode") not in (None, "", "chat", "voice"):
            errors.append('"suite.mode" must be "chat" or "voice"')
        if suite.get("agent_id"):
            warns.append('"suite.agent_id" is set: agent IDs are local to one computer; leave it out')
    if not isinstance(scenarios, list) or not scenarios:
        errors.append('"scenarios" must be a non-empty list')
        scenarios = []

    names = set()
    total_steps = 0
    for si, sc in enumerate(scenarios, 1):
        label = f"scenario {si}"
        if not isinstance(sc, dict):
            errors.append(f"{label}: must be an object")
            continue
        name = str(sc.get("name", "")).strip()
        label = f"scenario {si} ({name or 'no name'})"
        if not name:
            errors.append(f"{label}: needs a \"name\"")
        elif name in names:
            warns.append(f"{label}: duplicate name")
        names.add(name)
        steps = sc.get("steps")
        if not isinstance(steps, list) or not steps:
            errors.append(f"{label}: \"steps\" must be a non-empty list")
            continue
        total_steps += len(steps)
        for k, st in enumerate(steps, 1):
            where = f"{label} step {k}"
            if not isinstance(st, dict):
                errors.append(f"{where}: must be an object")
                continue
            exp = st.get("expected")
            if isinstance(exp, str):
                exp = [exp]
            if not isinstance(exp, list) or not [e for e in exp if str(e).strip()]:
                errors.append(f"{where}: \"expected\" needs at least one line")
                exp = []
            reply = st.get("reply", "")
            if not isinstance(reply, str):
                errors.append(f"{where}: \"reply\" must be text")
                reply = ""
            if not reply.strip() and k < len(steps):
                warns.append(f"{where}: empty reply before the last step stops the call here; "
                             f"steps {k + 1}-{len(steps)} will never run")
            if st.get("optional") and k == len(steps):
                warns.append(f"{where}: optional on the last step has no effect (no next step to skip to)")
            for e in exp:
                e = str(e)
                if only_punct(e):
                    continue
                if len(words(e)) > 40:
                    warns.append(f"{where}: expected line is very long ({len(words(e))} words); "
                                 "test only the line that matters")
                if prompt is not None:
                    ws = [w for w in words(e) if len(w) > 2]
                    if ws:
                        found = sum(1 for w in ws if w in prompt) / len(ws)
                        if found < 0.5:
                            warns.append(f"{where}: only {found:.0%} of this line's words are in the prompt; "
                                         f"is it really an agent line? \"{e[:70]}\"")

    for w in warns:
        print("WARN: ", w)
    for e in errors:
        print("ERROR:", e)
    print(f"\n{len(scenarios)} scenarios, {total_steps} steps: "
          + ("NOT OK, fix the errors above" if errors else "OK to upload"))
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
