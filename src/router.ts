import { useSyncExternalStore } from "react";

// Tiny client-side router over the History API, so the phone's back button works.
// One shared store: every component using usePath() sees the same path.
// The Worker serves index.html for any unknown path, so reloading /family or /join/… works too.

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

window.addEventListener("popstate", notify);

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const getPath = () => window.location.pathname;

export function navigate(to: string, options: { replace?: boolean } = {}) {
  if (to === window.location.pathname) return;
  if (options.replace) window.history.replaceState({ inApp: true }, "", to);
  else window.history.pushState({ inApp: true }, "", to);
  notify();
}

// Back to where we came from inside the app, or to `fallback` if the page was opened directly.
export function goBack(fallback = "/") {
  if ((window.history.state as { inApp?: boolean } | null)?.inApp) window.history.back();
  else navigate(fallback, { replace: true });
}

export function usePath(): string {
  return useSyncExternalStore(subscribe, getPath);
}

// "/join/abc123" → "abc123"
export function joinTokenFrom(path: string): string | null {
  const m = /^\/join\/([A-Za-z0-9_-]+)\/?$/.exec(path);
  return m ? m[1] : null;
}
