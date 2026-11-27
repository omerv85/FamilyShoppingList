import { useEffect, useState } from "react";
import type { InviteInfo, InviteResponse } from "../../shared/api";
import { api } from "../api";
import { ChatIcon, CopyIcon } from "../icons";
import { ConfirmSheet } from "./ConfirmSheet";

const expiryDate = (ms: number) => new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric" });

export function inviteUrl(token: string) {
  return `${window.location.origin}/join/${token}`;
}

// Admin-only "Invite" panel: share on WhatsApp, copy the link, see when it expires, revoke it.
export function InvitePanel({ familyName }: { familyName: string }) {
  const [invite, setInvite] = useState<InviteInfo | null | undefined>(undefined); // undefined = loading
  const [copied, setCopied] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<InviteResponse>("/family/invite")
      .then((r) => setInvite(r.invite))
      .catch(() => setError("Couldn't load the invite link."));
  }, []);

  async function createLink() {
    setBusy(true);
    setError(null);
    try {
      setInvite((await api<InviteResponse>("/family/invite", { body: {} })).invite);
    } catch {
      setError("Couldn't create a link. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function revoke() {
    setBusy(true);
    setError(null);
    try {
      await api("/family/invite", { method: "DELETE", body: {} });
      setInvite(null);
      setConfirmRevoke(false);
    } catch {
      setError("Couldn't revoke the link. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setError("Couldn't copy. Long-press to copy instead: " + url);
    }
  }

  return (
    <section className="group">
      <h2 className="section-label">Invite</h2>
      {invite === undefined && !error && <div className="card-list invite-card muted small">Loading…</div>}

      {invite && (
        <div className="card-list invite-card">
          <div className="invite-buttons">
            <a
              className="btn btn-whatsapp"
              href={`https://wa.me/?text=${encodeURIComponent(
                `Join our family shopping list "${familyName}": ${inviteUrl(invite.token)}`,
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Share invite link on WhatsApp"
            >
              <ChatIcon />
              WhatsApp
            </a>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void copy(inviteUrl(invite.token))}
              aria-label="Copy invite link"
            >
              <CopyIcon />
              {copied ? "Copied" : "Copy link"}
            </button>
          </div>
          <div className="invite-footer">
            <span className="muted small">Expires {expiryDate(invite.expiresAt)}</span>
            <button type="button" className="text-button danger small" onClick={() => setConfirmRevoke(true)}>
              Revoke link
            </button>
          </div>
        </div>
      )}

      {invite === null && (
        <div className="card-list invite-card invite-empty">
          <span className="small">No active link</span>
          <button type="button" className="btn btn-secondary btn-small" onClick={() => void createLink()} disabled={busy}>
            {busy ? "Creating…" : "Create new link"}
          </button>
        </div>
      )}

      {error && (
        <p className="error small group-note" role="alert">
          {error}
        </p>
      )}

      {confirmRevoke && (
        <ConfirmSheet
          title="Revoke the invite link?"
          body="The current link stops working right away. People already in the family are not affected. You can create a new link afterwards."
          confirmLabel="Revoke link"
          busy={busy}
          onConfirm={() => void revoke()}
          onCancel={() => setConfirmRevoke(false)}
        />
      )}
    </section>
  );
}
