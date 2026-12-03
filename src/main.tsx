import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { isTauri } from "./lib/platform";
import { initProgress } from "./state/progress";
import { startReminders } from "./lib/reminders";
import { initTheme } from "./lib/theme";
import "./index.css";

initTheme();

void initProgress().then(startReminders);

if (!isTauri && import.meta.env.PROD && "serviceWorker" in navigator) {
  import("virtual:pwa-register").then(({ registerSW }) => registerSW({ immediate: true }));
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
