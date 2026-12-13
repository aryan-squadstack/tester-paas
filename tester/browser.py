"""One background thread owns Playwright (its sync API is bound to the thread that started it).
The web server puts jobs on a queue; this thread runs them one at a time."""
import os, queue, threading, time, traceback
from . import store

PROFILE_DIR = os.environ.get("VBT_PROFILE_DIR") or os.path.join(store.ROOT, "browser_profile")
INJECT_JS = open(os.path.join(os.path.dirname(__file__), "inject.js"), encoding="utf-8").read()

LAUNCH_ARGS = [
    "--use-fake-ui-for-media-stream",          # auto-accept the mic prompt
    "--autoplay-policy=no-user-gesture-required",
    "--disable-background-timer-throttling",
    "--disable-renderer-backgrounding",
    "--disable-backgrounding-occluded-windows",
    "--disable-blink-features=AutomationControlled",
]


class Cancelled(Exception):
    pass


class BrowserWorker:
    def __init__(self):
        self.q = queue.Queue()
        self.status = "idle"
        self.current_run = None
        self.cancelled = set()
        self.last_error = ""
        self.queued_runs = []
        self._pw = None
        self._ctx = None
        # Live call state for the dashboard: phase (bot / caller / waiting), audio level, turn number.
        self.live = {}
        self.last_import = {}
        threading.Thread(target=self._loop, daemon=True, name="playwright").start()

    # ----- called from web threads
    def submit(self, kind, **kw):
        if kind == "run":
            self.queued_runs.append(kw["run_id"])
        self.q.put((kind, kw))

    def cancel(self, run_id):
        self.cancelled.add(run_id)

    def info(self):
        return {"status": self.status, "browser_open": self._ctx is not None,
                "current_run": self.current_run, "queued": list(self.queued_runs),
                "last_error": self.last_error, "profile_dir": PROFILE_DIR,
                "live": dict(self.live) if self.current_run else {}, "import": dict(self.last_import)}

    # ----- worker thread
    def _loop(self):
        from . import runner
        while True:
            kind, kw = self.q.get()
            try:
                if kind == "open":
                    self.status = "opening browser"
                    page = self.new_page()
                    page.goto(kw["url"], wait_until="domcontentloaded", timeout=60000)
                    page.bring_to_front()
                elif kind == "run":
                    rid = kw["run_id"]
                    if rid in self.queued_runs:
                        self.queued_runs.remove(rid)
                    if rid in self.cancelled:
                        store.patch_run(rid, status="cancelled", finished_at=store.now())
                        continue
                    self.current_run = rid
                    self.status = f"running {rid}"
                    runner.execute(self, rid)
                elif kind == "dump":
                    self.status = "dumping page"
                    runner.dump_page(self, kw["url"], kw.get("open_chat", True), kw["out"])
                elif kind == "close":
                    self._close()
                elif kind == "import_login":
                    from . import profile_import
                    self.status = "copying Chrome login"
                    self.last_import = {"state": "running", "message": "Copying…"}
                    self._close()  # the tester's profile must not be in use while files are replaced
                    rep = profile_import.import_login(kw["profile_dir"], PROFILE_DIR, store.settings().get("import_domains"))
                    store.update(lambda db: db["settings"].update(real_keychain=True))
                    self.last_import = {"state": "done", "message": f"Copied {rep['cookies']} cookies for {', '.join(rep['domains'])} from Chrome profile '{rep['profile']}'.", "report": rep}
                self.last_error = ""
            except Exception as e:
                self.last_error = f"{kind}: {e}"
                if kind == "import_login":
                    self.last_import = {"state": "error", "message": str(e)}
                traceback.print_exc()
            finally:
                self.live = {}
                self.current_run = None
                self.status = "idle"

    def check_cancel(self, run_id):
        if run_id in self.cancelled:
            raise Cancelled()

    def context(self):
        if self._ctx is None:
            from playwright.sync_api import sync_playwright
            if self._pw is None:
                self._pw = sync_playwright().start()
            s = store.settings()
            os.makedirs(PROFILE_DIR, exist_ok=True)
            ignore = ["--enable-automation", "--mute-audio"]
            if s.get("real_keychain"):
                # Cookies imported from your Chrome are encrypted with the real macOS Keychain key;
                # Playwright's default mock keychain could not read them.
                ignore += ["--use-mock-keychain", "--password-store=basic"]
            kw = dict(headless=bool(s.get("headless")), args=LAUNCH_ARGS, permissions=["microphone"],
                      ignore_default_args=ignore,
                      viewport=None if not s.get("headless") else {"width": 1440, "height": 900})
            try:
                ctx = self._pw.chromium.launch_persistent_context(PROFILE_DIR, channel="chrome", **kw)
            except Exception as e:
                print("Google Chrome channel failed, falling back to bundled Chromium:", e)
                ctx = self._pw.chromium.launch_persistent_context(PROFILE_DIR, **kw)
            ctx.add_init_script(INJECT_JS)
            ctx.on("close", lambda *_: setattr(self, "_ctx", None))
            self._ctx = ctx
        return self._ctx

    def new_page(self):
        ctx = self.context()
        # Reuse the blank first tab if there is one, else open a new tab.
        for p in ctx.pages:
            if p.url in ("about:blank", "chrome://newtab/"):
                return p
        return ctx.new_page()

    def _close(self):
        if self._ctx is not None:
            try:
                self._ctx.close()
            except Exception:
                pass
            self._ctx = None


worker = None


def get_worker():
    global worker
    if worker is None:
        worker = BrowserWorker()
    return worker
