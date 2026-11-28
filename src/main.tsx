import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./install"; // listen for the browser's install event as early as possible
import "./styles.css";
import { startUpdateChecks } from "./update";

// The service worker makes the app installable; update checks keep an installed app current.
// Neither is used in `npm run dev`.
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
  startUpdateChecks();
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
