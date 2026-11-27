import { useMemo, useState, type FormEvent } from "react";
import type { ListState, MyFamily } from "../../shared/api";
import { MAX_DISPLAY_NAME } from "../../shared/api";
import type { ColorKey } from "../../shared/palette";
import { api, ApiError } from "../api";
import { ColorPicker, ItemPreview } from "../components/ColorPicker";
import { ChevronLeftIcon } from "../icons";

type Props = {
  family: MyFamily;
  myId: string;
  state: ListState | null;
  onBack: () => void;
  onSaved: () => void;
};

// Change my name and color. Both are per family.
export function ProfileScreen({ family, myId, state, onBack, onSaved }: Props) {
  const me = state?.members.find((m) => m.userId === myId);
  const [name, setName] = useState(me?.displayName ?? family.me.displayName);
  const [color, setColor] = useState<ColorKey>(me?.color ?? family.me.color);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const takenBy = useMemo(
    () =>
      new Map(
        (state?.members ?? [])
          .filter((m) => !m.left && m.userId !== myId)
          .map((m) => [m.color, m.displayName] as const),
      ),
    [state?.members, myId],
  );
  const valid = name.trim().length > 0 && !takenBy.has(color);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api("/family/me", { method: "PATCH", body: { displayName: name.trim(), color } });
      onSaved();
    } catch (err) {
      setBusy(false);
      setError(
        err instanceof ApiError && err.code === "color_taken"
          ? "Someone else just took that color. Please pick another."
          : "Couldn't save. Please try again.",
      );
    }
  }

  return (
    <main className="screen sub-screen">
      <div className="sub-header">
        <button type="button" className="back-button" onClick={onBack}>
          <ChevronLeftIcon />
          Back
        </button>
        <h1>Your profile</h1>
        <p className="muted" dir="auto">
          How you appear to everyone in {family.name}.
        </p>
      </div>

      <form id="profile-form" className="card form-card" onSubmit={save}>
        <div className="field">
          <label htmlFor="profile-name">Your name</label>
          <input
            id="profile-name"
            type="text"
            dir="auto"
            value={name}
            maxLength={MAX_DISPLAY_NAME}
            autoComplete="given-name"
            aria-invalid={!name.trim()}
            className={name.trim() ? "" : "invalid"}
            onChange={(e) => setName(e.target.value)}
          />
          {!name.trim() && <p className="error small">Enter a name to save.</p>}
        </div>
        <ColorPicker value={color} onChange={setColor} takenBy={takenBy} legend="Your color" />
        <div className="field">
          <p className="field-label">Preview</p>
          <ItemPreview name={name} color={color} sample="ביצים" />
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </form>

      <button type="submit" form="profile-form" className="btn btn-primary bottom-button" disabled={!valid || busy}>
        {busy ? "Saving…" : "Save"}
      </button>
    </main>
  );
}
