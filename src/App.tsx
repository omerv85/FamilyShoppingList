import { useCallback, useEffect, useState } from "react";
import type { MeResponse } from "../shared/api";
import { api, ApiError } from "./api";
import { FamilyApp } from "./FamilyApp";
import { loadGoogleId } from "./google";
import { joinTokenFrom, navigate, usePath } from "./router";
import { JoinScreen } from "./screens/JoinScreen";
import { NoFamilyScreen } from "./screens/NoFamilyScreen";
import { SignInScreen } from "./screens/SignInScreen";

type State =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "signedOut" }
  | { kind: "signedIn"; me: MeResponse };

// Decides which screen to show:
//   signed out                  → Sign in (an invite link stays in the address bar meanwhile)
//   signed in, on /join/<token> → Join
//   signed in, no family        → No family yet
//   signed in, in a family      → The list (and its family/profile screens)
export function App() {
  const [state, setState] = useState<State>({ kind: "loading" });
  const path = usePath();
  const joinToken = joinTokenFrom(path);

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
    navigate("/", { replace: true });
    loadGoogleId()
      .then((g) => g.disableAutoSelect())
      .catch(() => {});
    setState({ kind: "signedOut" });
  }, []);

  const goHome = useCallback(async () => {
    navigate("/", { replace: true });
    await refresh();
  }, [refresh]);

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
      return <SignInScreen onSignedIn={refresh} hasInvite={joinToken !== null} />;
    case "signedIn":
      if (joinToken) return <JoinScreen token={joinToken} onDone={goHome} />;
      return state.me.family ? (
        <FamilyApp me={state.me} family={state.me.family} onSignOut={signOut} onMeChanged={refresh} />
      ) : (
        <NoFamilyScreen me={state.me} onFamilyStarted={goHome} onSignOut={signOut} />
      );
  }
}
