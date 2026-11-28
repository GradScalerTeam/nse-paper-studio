# Zubi Dubi

An educational NSE research and paper-trading app. Chat with an AI mentor, track a simulated portfolio with live NSE prices, and get AI analysis of stocks and your whole portfolio.

For learning only. It does not place real trades and is not financial advice.

## Requirements

- Node.js 20 or newer
- pnpm (`npm install -g pnpm`)
- Antigravity CLI (`agy`), installed and signed in
- Rust and the Tauri prerequisites, only if you want the desktop app: https://tauri.app/start/prerequisites/

## Setup

1. Clone and install:

   ```
   git clone https://github.com/dhairyaaa15/zubi-dubi.git
   cd zubi-dubi
   pnpm install
   ```

2. Add the NSE data sources to Antigravity (one time):

   ```
   agy mcp add nse-bhavcopy https://mcp.nseindia.in/bhavcopy/cm/mcp
   agy mcp add nse-cm-market https://mcp.nseindia.in/cmmkt/mcp
   ```

   Check they are listed with `agy mcp list`.

3. Run the app:

   ```
   pnpm dev
   ```

   Open http://localhost:1420. This starts the web app and the local bridge (port 8787) that talks to `agy`.

## Desktop app (optional)

```
pnpm tauri dev      # run as a desktop window
pnpm tauri build    # build an installer
```

## Notes

- Your chats, portfolio and analyses are stored locally in the app, not on any server.
- Live prices, charts and portfolio health use the NSE data sources directly and do not use AI quota. Chat, Analyse and Portfolio report do.
- Set `BRIDGE_PORT` or `AGY_BIN` environment variables if you need a different bridge port or `agy` path.
