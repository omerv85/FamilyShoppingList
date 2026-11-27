import { useCallback, useEffect, useState } from "react";

// Tiny client-side router over the History API, so the phone's back button works.
// The Worker serves index.html for any unknown path, so reloading /family works too.

export function usePath() {
  const [path, setPath] = useState(() => window.location.pathname);

  useEffect(() => {
    const onPop = () => setPath(window.location.pathname);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const navigate = useCallback((to: string, options: { replace?: boolean } = {}) => {
    if (to === window.location.pathname) return;
    if (options.replace) window.history.replaceState({ inApp: true }, "", to);
    else window.history.pushState({ inApp: true }, "", to);
    setPath(to);
  }, []);

  // Back to where we came from inside the app, or to `fallback` if the page was opened directly.
  const goBack = useCallback(
    (fallback = "/") => {
      if ((window.history.state as { inApp?: boolean } | null)?.inApp) window.history.back();
      else navigate(fallback, { replace: true });
    },
    [navigate],
  );

  return { path, navigate, goBack };
}
