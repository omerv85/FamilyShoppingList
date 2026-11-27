import { useState, type FormEvent } from "react";
import type { MeResponse } from "../../shared/api";
import { MAX_FAMILY_NAME } from "../../shared/api";
import { api } from "../api";

type Props = {
  me: MeResponse;
  onFamilyStarted: () => Promise<void>;
  onSignOut: () => void;
};

// Shown to someone who is signed in but not in any family.
export function NoFamilyScreen({ me, onFamilyStarted, onSignOut }: Props) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = name.trim().length > 0;

  async function start(e: FormEvent) {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api("/families", { body: { name: name.trim() } });
      await onFamilyStarted();
    } catch {
      setError("Couldn't start the list. Please try again.");
      setBusy(false);
    }
  }

  return (
    <main className="screen nofamily">
      <div className="topline">
        <span className="muted">
          Signed in as <strong dir="auto">{me.user.googleName ?? me.user.email}</strong>
        </span>
        <button type="button" className="link-button" onClick={onSignOut}>
          Sign out
        </button>
      </div>

      <div className="heading">
        <h1>You’re not on a family list yet</h1>
        <p>Start a new list for your family, or join one you’ve been invited to.</p>
      </div>

      <form className="card form-card" onSubmit={start}>
        <h2>Start a new family list</h2>
        <div className="field">
          <label htmlFor="family-name">Family name</label>
          <input
            id="family-name"
            type="text"
            dir="auto"
            value={name}
            maxLength={MAX_FAMILY_NAME}
            placeholder="e.g. The Levis"
            autoComplete="off"
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <p className="muted small">You’ll be the admin. You can invite family members right after.</p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="btn btn-primary" disabled={!valid || busy}>
          {busy ? "Starting…" : "Start the list"}
        </button>
      </form>

      <div className="divider" aria-hidden="true">
        <span />
        or
        <span />
      </div>

      <div className="card muted-card join-hint">
        <span className="icon-circle" aria-hidden="true">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1" />
            <path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1" />
          </svg>
        </span>
        <div>
          <h2>Joining your family?</h2>
          <p>Ask a family member to send you an invite link, then open it on this phone.</p>
        </div>
      </div>
    </main>
  );
}
