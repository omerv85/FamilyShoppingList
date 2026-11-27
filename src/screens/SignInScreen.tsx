import { useEffect, useRef, useState } from "react";
import type { ConfigResponse } from "../../shared/api";
import { PALETTE } from "../../shared/palette";
import { api } from "../api";
import { loadGoogleId } from "../google";

export function SignInScreen({ onSignedIn, hasInvite }: { onSignedIn: () => Promise<void>; hasInvite: boolean }) {
  const buttonRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [{ googleClientId }, google] = await Promise.all([api<ConfigResponse>("/config"), loadGoogleId()]);
        if (cancelled || !buttonRef.current) return;
        google.initialize({
          client_id: googleClientId,
          ux_mode: "popup",
          use_fedcm_for_button: true,
          callback: async ({ credential }) => {
            setBusy(true);
            setError(null);
            try {
              await api("/auth/google", { body: { credential } });
              await onSignedIn();
            } catch {
              setError("Sign-in didn't work. Please try again.");
              setBusy(false);
            }
          },
        });
        const width = Math.min(buttonRef.current.offsetWidth || 334, 400);
        google.renderButton(buttonRef.current, {
          theme: "outline",
          size: "large",
          text: "continue_with",
          shape: "pill",
          logo_alignment: "center",
          locale: "en", // the app's menus stay English, whatever the phone's language
          width,
        });
      } catch {
        if (!cancelled) setError("Couldn't load Google sign-in. Check your connection and reload.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [onSignedIn]);

  return (
    <main className="screen signin">
      <div className="brand">
        <div className="brand-row">
          <span className="brand-mark" aria-hidden="true">
            <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 7l1.6 1.6L8.5 5.7" />
              <path d="M11.5 7H20" />
              <path d="M4 13l1.6 1.6 2.9-2.9" />
              <path d="M11.5 13H20" />
              <path d="M5 19h1" />
              <path d="M11.5 19H20" />
            </svg>
          </span>
          <span className="dots" aria-hidden="true">
            {[PALETTE.orange, PALETTE.blue, PALETTE.teal, PALETTE.purple].map((c) => (
              <span key={c} style={{ background: c }} />
            ))}
          </span>
        </div>
        <h1>Family Shopping List</h1>
        <p>One shopping list for the whole family. Everyone adds, anyone shops.</p>
      </div>

      <div className="preview-card" aria-hidden="true">
        <PreviewRow name="Milk 3%" color={PALETTE.blue} initial="A" />
        <PreviewRow name="Bananas" color={PALETTE.purple} initial="N" />
        <PreviewRow name="Sourdough bread" color={PALETTE.teal} initial="M" done />
      </div>

      <div className="signin-actions">
        <div ref={buttonRef} className="google-button" aria-busy={busy} />
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <p className="hint">
          {hasInvite
            ? "You’ve been invited to a family list. Sign in to join it."
            : "Got an invite link? Open it on this phone and you’ll join your family right after signing in."}
        </p>
      </div>
    </main>
  );
}

function PreviewRow({ name, color, initial, done }: { name: string; color: string; initial: string; done?: boolean }) {
  return (
    <div className={`preview-row${done ? " done" : ""}`}>
      <span className="check">
        {done && (
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        )}
      </span>
      <span className="name">{name}</span>
      <span className="badge" style={{ background: color }}>
        {initial}
      </span>
    </div>
  );
}
