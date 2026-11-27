import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./install"; // listen for the browser's install event as early as possible
import "./styles.css";

// The service worker makes the app installable. Not used in `npm run dev`.
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
