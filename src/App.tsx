import { useCallback, useEffect, useState } from "react";
import type { MeResponse } from "../shared/api";
import { api, ApiError } from "./api";
import { loadGoogleId } from "./google";
import { FamilyApp } from "./FamilyApp";
import { NoFamilyScreen } from "./screens/NoFamilyScreen";
import { SignInScreen } from "./screens/SignInScreen";

type State =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "signedOut" }
  | { kind: "signedIn"; me: MeResponse };

// Decides which screen to show:
//   signed out            → Sign in
//   signed in, no family  → No family yet
//   signed in, in family  → The list
export function App() {
  const [state, setState] = useState<State>({ kind: "loading" });

  const refresh = useCallback(async () => {
    try {
      const me = await api<MeResponse>("/me");
      setState({ kind: "signedIn", me });
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setState({ kind: "signedOut" });
      else setState({ kind: "error", message: "Can't reach the server. Check your connection and try again." });
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const signOut = useCallback(async () => {
    await api("/auth/logout", { method: "POST", body: {} }).catch(() => {});
    window.history.replaceState(null, "", "/");
    loadGoogleId()
      .then((g) => g.disableAutoSelect())
      .catch(() => {});
    setState({ kind: "signedOut" });
  }, []);

  switch (state.kind) {
    case "loading":
      return <div className="splash" aria-busy="true" />;
    case "error":
      return (
        <main className="screen center">
          <p className="status">{state.message}</p>
          <button type="button" className="btn btn-secondary" onClick={() => void refresh()}>
            Try again
          </button>
        </main>
      );
    case "signedOut":
      return <SignInScreen onSignedIn={refresh} />;
    case "signedIn":
      return state.me.family ? (
        <FamilyApp me={state.me} family={state.me.family} onSignOut={signOut} onLostFamily={refresh} />
      ) : (
        <NoFamilyScreen me={state.me} onFamilyStarted={refresh} onSignOut={signOut} />
      );
  }
}
