export interface StudyPrompt {
  label: string;
  hint: string;
  prompt: string;
}

/** Shown as quick chips under the composer on the welcome screen. */
export const QUICK_PROMPTS: StudyPrompt[] = [
  {
    label: "Market Breadth",
    hint: "NIFTY 50 snapshot & advance/decline",
    prompt:
      "What is the current NIFTY 50 snapshot and NSE market mood? Explain what the breadth numbers tell a learner.",
  },
  {
    label: "Paper Trade",
    hint: "Entry, stop-loss & position sizing",
    prompt:
      "Pick a liquid NIFTY 50 stock and walk me through an educational paper-trade plan with entry, stop-loss, and position sizing.",
  },
  {
    label: "Compare Stocks",
    hint: "30-day performance & volume",
    prompt:
      "Compare RELIANCE and TCS 30-day price performance and explain what the volume trend suggests.",
  },
];

/** Full study library shown in the side panel. */
export const STUDY_PROMPTS: StudyPrompt[] = [
  ...QUICK_PROMPTS,
  {
    label: "Gainers & Losers",
    hint: "Today's movers and sector leadership",
    prompt:
      "Show the top 5 NSE gainers and losers today and explain what sectors are leading.",
  },
  {
    label: "Risk–Reward Drill",
    hint: "1:2 setup on INFY",
    prompt:
      "Walk me through an educational paper-trade setup on INFY with entry, stop-loss, and 1:2 risk-reward.",
  },
  {
    label: "Bhavcopy Trends",
    hint: "Read historical end-of-day data",
    prompt:
      "Using NSE bhavcopy data, show me how HDFCBANK's closing price and delivery volume changed over the last 10 sessions and explain how to read it.",
  },
];
