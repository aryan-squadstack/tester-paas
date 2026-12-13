#!/usr/bin/env bash
# One-time setup for Voice Bot Tester (macOS / Linux).  Run:  ./setup.sh
set -e
cd "$(dirname "$0")"

PY=${PYTHON:-python3}
if ! command -v "$PY" >/dev/null 2>&1; then
  echo "Python 3.10+ is needed. Install it from https://www.python.org/downloads/ and run this again."; exit 1
fi
"$PY" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 10) else 1)' || {
  echo "Python 3.10 or newer is needed (found $("$PY" --version))."; exit 1; }

echo "1/3  Creating .venv"
[ -d .venv ] || "$PY" -m venv .venv
.venv/bin/pip install --quiet --upgrade pip
.venv/bin/pip install --quiet -r requirements.txt

echo "2/3  Checking for Google Chrome"
if [ -d "/Applications/Google Chrome.app" ] || command -v google-chrome >/dev/null 2>&1; then
  echo "     Google Chrome found."
else
  echo "     Chrome not found, downloading Playwright's Chromium instead."
  .venv/bin/playwright install chromium
fi

echo "3/3  Creating .env"
if [ -f .env ]; then echo "     .env already exists, left as is."; else cp .env.example .env; echo "     Created .env (add your Gemini key there for voice mode)."; fi

echo
echo "Done. Start the app with:   .venv/bin/python app.py"
echo "Then open http://localhost:8787"
