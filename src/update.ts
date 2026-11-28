// An installed app is rarely reloaded: the phone just brings the same page back from the
// background, so it would keep running the version it was opened with. When the app comes back
// to the foreground, check /version.json and reload if a newer build has been deployed.
// The reload only happens on return, never while someone is using the app.

const CHECK_EVERY_MS = 60_000; // at most once a minute

let lastCheck = 0;

async function checkForUpdate() {
  if (Date.now() - lastCheck < CHECK_EVERY_MS) return;
  lastCheck = Date.now();
  try {
    const res = await fetch("/version.json", { cache: "no-store" });
    if (!res.ok) return;
    const { build } = (await res.json()) as { build?: string };
    if (!build || build === __BUILD_ID__) return;
    // Don't throw away something being typed.
    const el = document.activeElement;
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return;
    window.location.reload();
  } catch {
    // Offline or a bad answer: try again next time.
  }
}

export function startUpdateChecks() {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    void checkForUpdate();
    // Also let the browser fetch a newer service worker.
    void navigator.serviceWorker?.getRegistration().then((r) => r?.update()).catch(() => {});
  });
}
