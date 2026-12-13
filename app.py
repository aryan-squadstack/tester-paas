"""Voice Bot Tester web app.  Run:  .venv/bin/python app.py   then open http://localhost:8787"""
import json, mimetypes, os, re, sys, threading, urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.abspath(__file__))


def load_env():
    path = os.path.join(ROOT, ".env")
    if os.path.exists(path):
        for line in open(path, encoding="utf-8"):
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


load_env()
from tester import store, tts  # noqa: E402
from tester.browser import get_worker  # noqa: E402

WEB = os.path.join(ROOT, "web")
MOCK = os.path.join(ROOT, "mock")
PORT = int(os.environ.get("TESTER_PORT", "8787"))


def run_summary(r):
    return {k: r.get(k) for k in ("id", "created_at", "started_at", "finished_at", "status", "mode", "accuracy",
                                  "verdict", "passed", "judged", "conversation_id", "error")} | {
        "agent": (r.get("agent") or {}).get("name"), "scenario": (r.get("scenario") or {}).get("name"),
        "scenario_id": (r.get("scenario") or {}).get("id"), "agent_id": (r.get("agent") or {}).get("id"),
        "suite": (r.get("suite") or {}).get("name"), "suite_id": (r.get("suite") or {}).get("id")}


def clean_steps(steps):
    out = []
    for st in steps or []:
        exp = st.get("expected") or []
        if isinstance(exp, str):
            exp = [x for x in exp.split("\n")]
        exp = [x.strip() for x in exp if x and x.strip()]
        item = {"expected": exp, "reply": (st.get("reply") or "").strip()}
        if st.get("optional"):
            item["optional"] = True  # chat mode skips it when the agent goes straight to the next step
        out.append(item)
    return out


class H(BaseHTTPRequestHandler):
    server_version = "VoiceBotTester/1.0"

    def log_message(self, fmt, *a):
        if "/api/state" not in (a[0] if a else ""):
            sys.stderr.write("%s %s\n" % (self.address_string(), fmt % a))

    # ---------- helpers
    def _send(self, code, body, ctype="application/json; charset=utf-8", headers=None):
        if isinstance(body, (dict, list)):
            body = json.dumps(body, ensure_ascii=False).encode()
        elif isinstance(body, str):
            body = body.encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def _json(self):
        n = int(self.headers.get("Content-Length") or 0)
        return json.loads(self.rfile.read(n) or b"{}") if n else {}

    def _file(self, path):
        if not os.path.isfile(path):
            return self._send(404, {"error": "not found"})
        ctype = mimetypes.guess_type(path)[0] or "application/octet-stream"
        if path.endswith(".js"): ctype = "text/javascript; charset=utf-8"
        elif path.endswith(".css"): ctype = "text/css; charset=utf-8"
        elif path.endswith(".woff2"): ctype = "font/woff2"
        with open(path, "rb") as f:
            self._send(200, f.read(), ctype)

    # ---------- routes
    def do_GET(self):
        u = urllib.parse.urlparse(self.path)
        p, q = u.path, urllib.parse.parse_qs(u.query)
        try:
            if p in ("/", "/index.html"):
                return self._file(os.path.join(WEB, "dashboard", "index.html"))
            if p == "/classic":
                return self._file(os.path.join(WEB, "index.html"))
            if p.startswith("/static/"):
                full = os.path.realpath(os.path.join(WEB, p[len("/static/"):]))
                if not full.startswith(os.path.realpath(WEB) + os.sep):
                    return self._send(404, {"error": "not found"})
                return self._file(full)
            if p == "/api/state":
                db = store.load()
                return self._send(200, {
                    "agents": db["agents"], "scenarios": db["scenarios"], "suites": db["suites"],
                    "runs": [run_summary(r) for r in reversed(db["runs"])],
                    "settings": store.public_settings(), "worker": get_worker().info()})
            m = re.fullmatch(r"/api/suites/([\w-]+)/export", p)
            if m:
                db = store.load()
                su = next((x for x in db["suites"] if x["id"] == m.group(1)), None)
                if not su:
                    return self._send(404, {"error": "suite not found"})
                by_id = {x["id"]: x for x in db["scenarios"]}
                pack = {"suite": {k: su.get(k, "") for k in ("name", "notes", "mode")},
                        "scenarios": [{k: by_id[i][k] for k in ("id", "name", "notes", "steps") if k in by_id[i]}
                                      for i in su.get("scenario_ids") or [] if i in by_id]}
                fname = re.sub(r"[^\w-]+", "_", su["name"]).strip("_").lower() or "suite"
                return self._send(200, pack, headers={"Content-Disposition": f"attachment; filename={fname}.json"})
            m = re.fullmatch(r"/api/runs/([\w-]+)", p)
            if m:
                r = store.get("runs", m.group(1))
                return self._send(200, r) if r else self._send(404, {"error": "run not found"})
            m = re.fullmatch(r"/api/runs/([\w-]+)/files/([\w.-]+)", p)
            if m:
                return self._file(os.path.join(store.RUNS_DIR, m.group(1), m.group(2)))
            if p == "/api/chrome-profiles":
                from tester import profile_import
                return self._send(200, profile_import.list_profiles())
            if p == "/api/export":
                db = store.load()
                return self._send(200, {"agents": db["agents"], "scenarios": db["scenarios"], "suites": db["suites"]},
                                  headers={"Content-Disposition": "attachment; filename=voice-bot-tester-export.json"})
            # ----- local mock of the platform's agent page (for trying the tool without the real platform)
            if re.fullmatch(r"/mock/agent/[\w-]+", p):
                return self._file(os.path.join(MOCK, "agent.html"))
            if p == "/mock/tts":
                text = (q.get("text") or [""])[0]
                return self._send(200, tts.synth(text, {"tts": "macos", "macos_voice": (q.get("voice") or ["Lekha"])[0]}), "audio/wav")
            return self._send(404, {"error": "not found"})
        except Exception as e:
            return self._send(500, {"error": str(e)})

    def do_POST(self):
        p = urllib.parse.urlparse(self.path).path
        w = get_worker()
        try:
            b = self._json()
            if p == "/api/agents":
                if not (b.get("url") or "").startswith("http"):
                    return self._send(400, {"error": "Agent link must start with http(s)://"})
                item = {"id": b.get("id"), "name": (b.get("name") or "").strip() or b["url"].rstrip("/").split("/")[-1],
                        "url": b["url"].strip()}
                return self._send(200, store.upsert("agents", item, "ag"))
            if p == "/api/scenarios":
                if not (b.get("name") or "").strip():
                    return self._send(400, {"error": "Scenario needs a name"})
                item = {"id": b.get("id"), "name": b["name"].strip(), "notes": b.get("notes", ""),
                        "agent_id": b.get("agent_id") or "", "steps": clean_steps(b.get("steps"))}
                return self._send(200, store.upsert("scenarios", item, "sc"))
            if p == "/api/suites":
                if not (b.get("name") or "").strip():
                    return self._send(400, {"error": "Suite needs a name"})
                known = {x["id"] for x in store.load()["scenarios"]}
                item = {"id": b.get("id"), "name": b["name"].strip(), "notes": b.get("notes", ""),
                        "agent_id": b.get("agent_id") or "", "mode": b.get("mode") if b.get("mode") in ("chat", "voice") else "",
                        "scenario_ids": [x for x in dict.fromkeys(b.get("scenario_ids") or []) if x in known],
                        "updated_at": store.now()}
                return self._send(200, store.upsert("suites", item, "su"))
            if p == "/api/import":
                # Accepts {agents, scenarios, suites} (an export) and suite packs:
                #   {"suite": {"name": ...}, "scenarios": [...]}  -> one suite holding every scenario in the file
                #   {"suites": [{"name": ..., "scenarios": [...]}]} -> scenarios written inside each suite
                def fn(db):
                    n, new_ids, made = 0, {}, []
                    agents = {a["id"] for a in db["agents"]}

                    def add(kind, prefix, x):
                        nonlocal n
                        have = {y["id"] for y in db[kind]}
                        if kind == "scenarios":
                            x["steps"] = clean_steps(x.get("steps"))
                        old = x.get("id")
                        if not old or old in have:
                            x["id"] = store.new_id(prefix)
                        if old:
                            new_ids[old] = x["id"]
                        x.setdefault("created_at", store.now())
                        db[kind].append(x); n += 1
                        return x

                    def add_suite(su, inline_ids=()):
                        ids = [new_ids.get(i, i) for i in su.get("scenario_ids") or []] + list(inline_ids)
                        known = {x["id"] for x in db["scenarios"]}
                        item = {"id": su.get("id"), "name": (su.get("name") or "Imported suite").strip(),
                                "notes": su.get("notes", ""),
                                "agent_id": su.get("agent_id") if su.get("agent_id") in agents else "",
                                "mode": su.get("mode") if su.get("mode") in ("chat", "voice") else "",
                                "scenario_ids": [i for i in dict.fromkeys(ids) if i in known], "updated_at": store.now()}
                        made.append(add("suites", "su", item)["name"])

                    for x in b.get("agents") or []:
                        add("agents", "ag", x)
                        agents.add(x["id"])
                    top = [add("scenarios", "sc", x)["id"] for x in b.get("scenarios") or []]
                    for su in b.get("suites") or []:
                        inline = [add("scenarios", "sc", x)["id"] for x in su.pop("scenarios", None) or []]
                        add_suite(su, inline)
                    if isinstance(b.get("suite"), dict):
                        add_suite(b["suite"], top)
                    return {"imported": n, "suites": made}
                return self._send(200, store.update(fn))
            if p == "/api/settings":
                def fn(db):
                    for k, v in b.items():
                        if k in store.SECRET_KEYS and not v:
                            continue  # empty secret field = keep the saved one
                        if k == "real_keychain":
                            continue  # set only by the Chrome login import
                        if k in store.DEFAULT_SETTINGS:
                            dv = store.DEFAULT_SETTINGS[k]
                            if isinstance(dv, bool): v = bool(v)
                            elif isinstance(dv, int): v = int(float(v))
                            elif isinstance(dv, float): v = float(v)
                            db["settings"][k] = v
                store.update(fn)
                return self._send(200, store.public_settings())
            if p == "/api/browser/open":
                url = b.get("url") or store.settings()["platform_url"]
                w.submit("open", url=url)
                return self._send(200, {"ok": True})
            if p == "/api/browser/import":
                if w.current_run or w.queued_runs:
                    return self._send(400, {"error": "Wait until the running tests finish, then copy the login."})
                if not b.get("profile_dir"):
                    return self._send(400, {"error": "Pick a Chrome profile"})
                w.last_import = {"state": "queued", "message": "Waiting to start…"}
                w.submit("import_login", profile_dir=b["profile_dir"])
                return self._send(200, {"ok": True})
            if p == "/api/browser/close":
                w.submit("close")
                return self._send(200, {"ok": True})
            if p == "/api/debug/dump":
                agent = store.get("agents", b.get("agent_id")) or {}
                url = b.get("url") or agent.get("url")
                if not url:
                    return self._send(400, {"error": "pick an agent"})
                out = os.path.join(store.DATA_DIR, "debug", store.now().replace(":", "-"))
                w.submit("dump", url=url, open_chat=b.get("open_chat", True), out=out)
                return self._send(200, {"ok": True, "out": out})
            if p == "/api/runs":
                suite = store.get("suites", b.get("suite_id")) if b.get("suite_id") else None
                if b.get("suite_id") and not suite:
                    return self._send(400, {"error": "Suite not found"})
                agent = store.get("agents", b.get("agent_id") or (suite or {}).get("agent_id"))
                if not agent:
                    return self._send(400, {"error": "Pick an agent (PaaS link)"})
                mode = b.get("mode") or (suite or {}).get("mode")
                mode = mode if mode in ("chat", "voice") else "chat"
                ids = (suite.get("scenario_ids") if suite else b.get("scenario_ids")) or []
                created = []
                for sid in ids:
                    sc = store.get("scenarios", sid)
                    if not sc or not sc.get("steps"):
                        continue
                    for _ in range(max(1, min(20, int(b.get("repeat") or 1)))):
                        run = {"id": None, "status": "queued", "mode": mode, "agent": agent,
                               "scenario": {"id": sc["id"], "name": sc["name"], "steps": sc["steps"]},
                               "threshold": store.settings()["threshold"], "judge": store.settings()["judge"],
                               "steps": [], "transcript": [], "log": []}
                        if suite:
                            run["suite"] = {"id": suite["id"], "name": suite["name"]}
                        run = store.upsert("runs", run, "run")
                        w.submit("run", run_id=run["id"])
                        created.append(run["id"])
                if not created:
                    return self._send(400, {"error": f"Suite \"{suite['name']}\" has no scenarios with steps" if suite
                                            else "Pick at least one scenario that has steps"})
                return self._send(200, {"created": created})
            m = re.fullmatch(r"/api/runs/([\w-]+)/cancel", p)
            if m:
                w.cancel(m.group(1))
                return self._send(200, {"ok": True})
            return self._send(404, {"error": "not found"})
        except Exception as e:
            return self._send(500, {"error": str(e)})

    def do_DELETE(self):
        p = urllib.parse.urlparse(self.path).path
        m = re.fullmatch(r"/api/(agents|scenarios|suites|runs)/([\w-]+)", p)
        if not m:
            return self._send(404, {"error": "not found"})
        kind, item_id = m.groups()
        if kind == "runs":
            r = store.get("runs", item_id)
            if r and r.get("status") in ("queued", "running", "judging"):
                return self._send(400, {"error": "Cancel the run before deleting it"})
        store.delete(kind, item_id)
        return self._send(200, {"ok": True})


def main():
    # Runs left "running" by a previous crash can never finish: mark them.
    def fix(db):
        for r in db["runs"]:
            if r.get("status") in ("queued", "running", "judging"):
                r["status"] = "error"
                r["error"] = "app was restarted during this run"
    store.update(fix)
    get_worker()
    srv = ThreadingHTTPServer(("127.0.0.1", PORT), H)
    print(f"Voice Bot Tester running at http://localhost:{PORT}  (Ctrl+C to stop)")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("bye")


if __name__ == "__main__":
    main()
