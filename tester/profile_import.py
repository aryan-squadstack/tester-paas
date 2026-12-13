"""Copy the login (cookies + site storage) for chosen domains from the user's own Chrome profile
into the tester's profile, so the tester starts already signed in.

Copied: cookies for the chosen domains, IndexedDB for those domains, and the Local/Session Storage
databases (Chrome keeps those as one database for all sites, so they cannot be filtered per site).
Not copied: passwords, history, bookmarks, autofill, extensions, other sites' cookies.
Chrome must not be using the tester's profile while copying (the worker closes it first).
"""
import json, os, shutil, sqlite3, sys

DEFAULT_DOMAINS = "squadstack.ai, google.com"


def chrome_dir():
    if os.environ.get("VBT_CHROME_DIR"):
        return os.environ["VBT_CHROME_DIR"]
    home = os.path.expanduser("~")
    if sys.platform == "darwin":
        return os.path.join(home, "Library", "Application Support", "Google", "Chrome")
    if sys.platform.startswith("win"):
        return os.path.join(os.environ.get("LOCALAPPDATA", ""), "Google", "Chrome", "User Data")
    return os.path.join(home, ".config", "google-chrome")


def list_profiles():
    base = chrome_dir()
    try:
        with open(os.path.join(base, "Local State"), encoding="utf-8") as f:
            cache = json.load(f).get("profile", {}).get("info_cache", {})
    except FileNotFoundError:
        return {"chrome_dir": base, "profiles": [], "error": "Google Chrome profile folder not found."}
    except PermissionError:
        return {"chrome_dir": base, "profiles": [], "error": "No permission to read the Chrome folder. Give your terminal Full Disk Access in System Settings > Privacy & Security, then restart the app."}
    profiles = [{"dir": d, "name": v.get("name") or d, "email": v.get("user_name") or "",
                 "exists": os.path.isdir(os.path.join(base, d))} for d, v in cache.items()]
    profiles.sort(key=lambda p: (p["dir"] != "Default", p["dir"]))
    return {"chrome_dir": base, "profiles": [p for p in profiles if p["exists"]], "error": ""}


def _domains(text):
    return [d.strip().lstrip(".").lower() for d in (text or DEFAULT_DOMAINS).split(",") if d.strip()]


def _filter_cookies(db_path, domains):
    """Delete every cookie whose host is not one of the chosen domains (or a subdomain)."""
    con = sqlite3.connect(db_path)
    try:
        ok = con.execute("PRAGMA integrity_check").fetchone()[0]
        if ok != "ok":
            raise RuntimeError("the copied cookie database is damaged (Chrome was writing to it). Quit Chrome and try again.")
        rows = con.execute("SELECT rowid, host_key FROM cookies").fetchall()
        keep = lambda h: any(h.lstrip(".").lower() == d or h.lstrip(".").lower().endswith("." + d) for d in domains)
        drop = [(r,) for r, h in rows if not keep(h)]
        con.executemany("DELETE FROM cookies WHERE rowid = ?", drop)
        con.commit()
        con.execute("VACUUM")
        return len(rows) - len(drop)
    finally:
        con.close()


def _copy_tree(src, dst, origin_filter=None):
    """Copy a Chrome storage folder, skipping lock files. origin_filter keeps only matching subfolders."""
    if os.path.exists(dst):
        shutil.rmtree(dst)
    os.makedirs(dst, exist_ok=True)
    n = 0
    for name in os.listdir(src):
        if origin_filter and not origin_filter(name):
            continue
        s, d = os.path.join(src, name), os.path.join(dst, name)
        if os.path.isdir(s):
            shutil.copytree(s, d, ignore=shutil.ignore_patterns("LOCK"))
        elif name != "LOCK":
            shutil.copy2(s, d)
        n += 1
    return n


def import_login(profile_dir, dest_profile_root, domains_text=DEFAULT_DOMAINS):
    base = chrome_dir()
    src = os.path.join(base, profile_dir)
    if not os.path.isdir(src):
        raise RuntimeError(f"Chrome profile '{profile_dir}' not found in {base}")
    domains = _domains(domains_text)
    dst = os.path.join(dest_profile_root, "Default")
    os.makedirs(os.path.join(dst, "Network"), exist_ok=True)
    report = {"profile": profile_dir, "domains": domains, "cookies": 0, "copied": []}

    # Cookies: newer Chrome keeps them in Network/Cookies, older in Cookies.
    for rel in ("Network/Cookies", "Cookies"):
        s = os.path.join(src, rel)
        d = os.path.join(dst, rel)
        for suffix in ("", "-journal"):
            if os.path.exists(d + suffix):
                os.remove(d + suffix)
        if os.path.exists(s):
            shutil.copy2(s, d)
            if os.path.exists(s + "-journal"):
                shutil.copy2(s + "-journal", d + "-journal")
            report["cookies"] += _filter_cookies(d, domains)
            report["copied"].append(rel)
    if not report["copied"]:
        raise RuntimeError("No cookie database found in that Chrome profile.")

    match = lambda name: any(dom in name.lower() for dom in domains)  # e.g. https_ai-platform.squadstack.ai_0.indexeddb.leveldb
    # Local/Session Storage are one database for all sites; IndexedDB has one folder per site (filtered).
    for rel, flt in (("Local Storage", None), ("Session Storage", None), ("IndexedDB", match)):
        s = os.path.join(src, rel)
        if os.path.isdir(s):
            _copy_tree(s, os.path.join(dst, rel), flt)
            report["copied"].append(rel)
    return report
