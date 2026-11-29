import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { applySeedImport } from "./lib/seedImport";
import "./index.css";
import "./features.css";
import "./portfolio.css";

// Apply a pending local data import (if any) before state is read from storage.
applySeedImport().finally(() => {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
});
