# Zubi Dubi

![Zubi Dubi: practice the Indian stock market without risking a rupee. An AI mentor with live NSE data, real charts and a paper portfolio.](docs/hero.png)

An educational NSE research and paper-trading app. Chat with an AI mentor, track a simulated portfolio with live NSE prices, and get AI analysis of stocks and your whole portfolio.

Powered by the [Google Antigravity CLI](https://antigravity.google) (`agy`) and NSE's official MCP data servers. Zubi Dubi does not ship its own AI model or API key: it runs on your own Antigravity account and quota.

For learning only. It does not place real trades and is not investment advice. See [Disclaimer](#disclaimer).

## How it works

```
Zubi Dubi app (React, or Tauri desktop)
        |
        v
Local bridge (Node, 127.0.0.1:8787)
        |-- AI chat, stock analysis, portfolio report --> Antigravity CLI (agy) --> NSE MCP tools + web search
        |-- live prices, charts, portfolio health ------> NSE MCP servers directly (no AI quota)
```

- **Antigravity CLI** runs the AI agent. You choose the model (Gemini, Claude or GPT-OSS, whatever your account offers) and the effort level inside the app.
- **NSE MCP servers** (`nse-bhavcopy`, `nse-cm-market`) provide market data: quotes, price history, market breadth, corporate actions and more.
- **Web search** (built into Antigravity) brings in recent news, policy and geopolitical context for analyses.

## Requirements

- Node.js 20 or newer
- pnpm (`npm install -g pnpm`)
- [Google Antigravity CLI](https://antigravity.google) (`agy`), installed and signed in with your own account. Usage counts against your Antigravity quota (you can check it in the app's Usage panel).
- Rust and the Tauri prerequisites, only if you want the desktop app. The setup scripts below install them for you on macOS and Windows.

## Setup

1. Clone and install:

   ```
   git clone https://github.com/GradScalerTeam/nse-paper-studio.git
   cd nse-paper-studio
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

## Desktop app (macOS and Windows)

A setup script installs everything the desktop app needs (C++/Xcode build tools, Node.js, pnpm, Rust, WebView2 on Windows), runs `pnpm install` and adds the NSE data sources to `agy`. It skips anything already installed.

```
bash scripts/setup-mac.sh                                          # macOS
powershell -ExecutionPolicy Bypass -File scripts\setup-windows.ps1  # Windows
```

Then:

```
pnpm tauri dev      # run as a desktop window
pnpm tauri build    # build the app and installer
```

`pnpm tauri build` builds for the system you run it on:

- macOS: `Zubi Dubi.app` and a `.dmg` in `src-tauri/target/release/bundle/`
- Windows: `.msi` and `.exe` installers in `src-tauri\target\release\bundle\`

The built app starts its own bridge on a free local port and stops it when you quit, so you don't need `pnpm dev` running. It still needs Node.js 20+ and a signed-in `agy` on the computer it runs on. On Windows, if `agy` is installed as a `.cmd` script rather than an `.exe`, set `AGY_BIN` to the full path of the executable.

## Notes

- Your chats, portfolio and analyses are stored locally in the app, not on any server.
- Live prices, charts and portfolio health use the NSE data sources directly and do not use AI quota. Chat, Analyse and Portfolio report use your Antigravity quota.
- Large, mid and small cap labels come from the most accurate source that covers each stock: AMFI's official half-yearly list (SEBI rule: the top 100 companies by average market cap are large caps, the next 150 mid caps, the rest small caps), then the same list matched by ISIN for renamed symbols, then NSE index membership (NIFTY 100, Midcap 150, Smallcap 250, Microcap 250) as an estimate for newer listings, marked with *. Both sources are public files with no key; a copy ships in `server/marketcap.json` and the bridge fetches newer ones on its own. To refresh the shipped copy, run `pnpm update:marketcap 30Jun2026` (or pass a downloaded AMFI `.xlsx` with its date and period).
- Set `BRIDGE_PORT` or `AGY_BIN` environment variables if you need a different bridge port or `agy` path.

## Security

The local bridge can start an AI agent on your machine, so it only accepts requests from this app:

- It listens on `127.0.0.1` only.
- Every request needs a secret token that the bridge creates each time it starts (`server/.runtime/bridge-token`). The dev server attaches it automatically; the browser never sees it. In the built desktop app, the app creates the token, gives it only to its own window and keeps it in memory.
- Requests from other websites, other hosts and non-JSON form posts are rejected.
- Agent runs are limited to data tools, web search and reading pages. Shell commands, file writes and browser actions are denied.

Found a security issue? Please report it privately to the maintainers instead of opening a public issue.

## Disclaimer

Zubi Dubi is an educational tool for learning about markets and practising with simulated (paper) trades.

- It is not investment advice, a recommendation, or an offer to buy or sell any security.
- The project and its contributors are not registered with SEBI as investment advisers or research analysts.
- AI-generated analysis can be wrong, incomplete or out of date. Always verify information independently.
- Market data comes from public NSE sources and may be delayed or inaccurate. This project is not affiliated with or endorsed by the National Stock Exchange of India.
- Trading in securities involves risk of loss. Consult a SEBI-registered professional before making real investment decisions.

## License

[MIT](LICENSE)
