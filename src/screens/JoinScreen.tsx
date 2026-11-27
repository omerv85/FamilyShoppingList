import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import type { InvitePreview } from "../../shared/api";
import { MAX_DISPLAY_NAME } from "../../shared/api";
import { PALETTE, type ColorKey } from "../../shared/palette";
import { api, ApiError } from "../api";
import { ColorPicker, firstFreeColor, ItemPreview } from "../components/ColorPicker";
import { initialOf } from "../components/MemberBadge";

type Props = {
  token: string;
  onDone: () => void; // leave the join page (go to the list / start screen)
};

type Load = { kind: "loading" } | { kind: "invalid" } | { kind: "error" } | { kind: "ready"; preview: InvitePreview };

export function JoinScreen({ token, onDone }: Props) {
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [name, setName] = useState("");
  const [color, setColor] = useState<ColorKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchPreview = useCallback(async () => {
    try {
      const preview = await api<InvitePreview>(`/invites/${encodeURIComponent(token)}`);
      setLoad({ kind: "ready", preview });
      return preview;
    } catch (e) {
      setLoad(e instanceof ApiError && e.status === 404 ? { kind: "invalid" } : { kind: "error" });
      return null;
    }
  }, [token]);

  useEffect(() => {
    void fetchPreview().then((p) => {
      if (p) setName(p.suggestedName);
    });
  }, [fetchPreview]);

  const takenBy = useMemo(
    () => new Map(load.kind === "ready" ? load.preview.members.map((m) => [m.color, m.displayName] as const) : []),
    [load],
  );
  const chosen = color && !takenBy.has(color) ? color : firstFreeColor(takenBy);
  const valid = name.trim().length > 0 && chosen !== null;

  async function join(e: FormEvent) {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/invites/${encodeURIComponent(token)}/join`, { body: { displayName: name.trim(), color: chosen } });
      onDone();
    } catch (err) {
      setBusy(false);
      const code = err instanceof ApiError ? err.code : "";
      if (code === "color_taken") {
        setError("Someone just took that color. Please pick another.");
        await fetchPreview();
      } else if (code === "invalid_invite") {
        setLoad({ kind: "invalid" });
      } else if (code === "already_member" || code === "already_in_family") {
        await fetchPreview();
      } else {
        setError("Couldn't join. Please try again.");
      }
    }
  }

  if (load.kind === "loading") return <div className="splash" aria-busy="true" />;

  if (load.kind === "invalid" || load.kind === "error") {
    return (
      <main className="screen center join-message">
        <div className="card message-card">
          <h1>{load.kind === "invalid" ? "This invite link is no longer valid" : "Can’t open this invite"}</h1>
          <p>
            {load.kind === "invalid"
              ? "Ask a family member to send you a new one."
              : "Check your connection and try again."}
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={onDone}>
          Continue
        </button>
      </main>
    );
  }

  const { preview } = load;

  if (preview.status !== "can_join") {
    return (
      <main className="screen center join-message">
        <div className="card message-card">
          {preview.status === "already_member" ? (
            <>
              <h1 dir="auto">You’re already in {preview.familyName}</h1>
              <p>This invite is for the family you’re already in.</p>
            </>
          ) : (
            <>
              <h1>You’re already in a family</h1>
              <p dir="auto">
                You can be in one family at a time. To join {preview.familyName}, first leave {preview.otherFamilyName} from its
                Family screen.
              </p>
            </>
          )}
        </div>
        <button type="button" className="btn btn-primary" onClick={onDone}>
          Go to my list
        </button>
      </main>
    );
  }

  return (
    <main className="screen join">
      <div className="join-header">
        <div className="avatar-stack" aria-hidden="true">
          {preview.members.slice(0, 6).map((m, i) => (
            <span key={i} className="badge" style={{ background: PALETTE[m.color], width: 40, height: 40, fontSize: 15 }}>
              {initialOf(m.displayName)}
            </span>
          ))}
        </div>
        <p className="muted" dir="auto">
          {preview.invitedBy ? `${preview.invitedBy} invited you to` : "You’re invited to"}
        </p>
        <h1 dir="auto">{preview.familyName}</h1>
        <p className="muted small">
          {preview.members.length} {preview.members.length === 1 ? "member" : "members"} · {preview.itemCount}{" "}
          {preview.itemCount === 1 ? "item" : "items"} on the list
        </p>
      </div>

      <form id="join-form" className="card form-card" onSubmit={join}>
        <div className="field">
          <label htmlFor="join-name">Your name on the list</label>
          <input
            id="join-name"
            type="text"
            dir="auto"
            value={name}
            maxLength={MAX_DISPLAY_NAME}
            autoComplete="given-name"
            aria-invalid={!name.trim()}
            className={name.trim() ? "" : "invalid"}
            onChange={(e) => setName(e.target.value)}
          />
          {!name.trim() && <p className="error small">Enter a name to join.</p>}
        </div>
        <ColorPicker value={chosen} onChange={setColor} takenBy={takenBy} legend="Pick your color" />
        <div className="field">
          <p className="field-label">Your items will look like this</p>
          <ItemPreview name={name} color={chosen} sample="Avocados" />
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </form>

      <button type="submit" form="join-form" className="btn btn-primary bottom-button" disabled={!valid || busy}>
        {busy ? "Joining…" : "Join the list"}
      </button>
    </main>
  );
}
