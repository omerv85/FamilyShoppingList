import { useSyncExternalStore } from "react";

// Tracks whether the app can be installed ("Add to Home screen") and remembers a dismissed popup.
// Imported from main.tsx before rendering, so the browser's early `beforeinstallprompt` isn't missed.

type InstallPromptEvent = Event & {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const DISMISS_KEY = "install-popup-dismissed-until";
const DISMISS_DAYS = 30;

let deferred: InstallPromptEvent | null = null;
let installed = false;
let version = 0;
const listeners = new Set<() => void>();
const notify = () => {
  version++;
  listeners.forEach((l) => l());
};

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault(); // we show our own popup instead of the browser's mini bar
  deferred = e as InstallPromptEvent;
  notify();
});
window.addEventListener("appinstalled", () => {
  deferred = null;
  installed = true;
  notify();
});

export function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

// iPhone/iPad Safari can't be prompted; the person adds it from the Share menu.
export function isIos(): boolean {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export function isPopupDismissed(): boolean {
  return Number(localStorage.getItem(DISMISS_KEY) ?? 0) > Date.now();
}

export function dismissPopup() {
  localStorage.setItem(DISMISS_KEY, String(Date.now() + DISMISS_DAYS * 24 * 60 * 60 * 1000));
  notify();
}

export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  const event = deferred;
  deferred = null;
  await event.prompt();
  const { outcome } = await event.userChoice;
  notify();
  return outcome === "accepted";
}

export function useInstall() {
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => version,
  );
  const standalone = installed || isStandalone();
  return {
    standalone,
    canPrompt: !standalone && deferred !== null, // Android / desktop Chrome, Edge, Samsung Internet
    ios: !standalone && isIos(),
    dismissed: isPopupDismissed(),
  };
}
