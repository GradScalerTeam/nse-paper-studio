#!/usr/bin/env bash
# Sets up a Mac to run and build Zubi Dubi. Safe to run again: it skips
# anything already installed. Run from the project folder:
#   bash scripts/setup-mac.sh
set -euo pipefail

cd "$(dirname "$0")/.."

step() { printf '\n==> %s\n' "$1"; }
have() { command -v "$1" >/dev/null 2>&1; }

step "Xcode Command Line Tools"
if xcode-select -p >/dev/null 2>&1; then
  echo "Installed."
else
  xcode-select --install || true
  echo "Finish the installer window that opened, then run this script again."
  exit 1
fi

step "Node.js 20+"
if have node && [ "$(node -p 'process.versions.node.split(".")[0]')" -ge 20 ]; then
  echo "Installed: $(node -v)"
elif have brew; then
  brew install node
else
  echo "Install Node.js 20 or newer from https://nodejs.org, then run this script again."
  exit 1
fi

step "pnpm"
if have pnpm; then echo "Installed: $(pnpm -v)"; else npm install -g pnpm; fi

step "Rust"
if [ -x "$HOME/.cargo/bin/cargo" ] || have cargo; then
  echo "Installed."
else
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
fi
export PATH="$HOME/.cargo/bin:$PATH"
# Both Mac chip types, so a build can target Apple Silicon or Intel.
rustup target add aarch64-apple-darwin x86_64-apple-darwin

step "Project dependencies"
pnpm install

step "Antigravity CLI (agy)"
if have agy || [ -x "$HOME/.local/bin/agy" ]; then
  AGY="$(command -v agy || echo "$HOME/.local/bin/agy")"
  echo "Installed: $AGY"
  for entry in "nse-bhavcopy https://mcp.nseindia.in/bhavcopy/cm/mcp" \
               "nse-cm-market https://mcp.nseindia.in/cmmkt/mcp"; do
    set -- $entry
    if "$AGY" mcp list 2>/dev/null | grep -q "^$1 "; then
      echo "NSE source $1 already added."
    else
      "$AGY" mcp add "$1" "$2"
    fi
  done
else
  echo "Not found. Install it from https://antigravity.google and sign in,"
  echo "then run this script again to add the NSE data sources."
fi

step "Done"
echo "Run in the browser:   pnpm dev"
echo "Run as a desktop app: pnpm tauri dev"
echo "Build the Mac app:    pnpm tauri build"
echo "Open a new terminal first so it picks up Rust (or run: source \"\$HOME/.cargo/env\")."
