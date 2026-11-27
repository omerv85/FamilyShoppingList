import type { ListState, MyFamily } from "../../shared/api";
import { InvitePanel } from "../components/InvitePanel";
import { MemberBadge } from "../components/MemberBadge";
import { ChevronLeftIcon, DownloadIcon, SignOutIcon } from "../icons";
import { promptInstall, useInstall } from "../install";

type Props = {
  family: MyFamily;
  myId: string;
  state: ListState | null;
  onBack: () => void;
  onOpenProfile: () => void;
  onSignOut: () => void;
};

const joinedDate = (ms: number) => new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric" });

// Family screen. Members and sign-out for now; invites, removing members and leaving come next.
export function FamilyScreen({ family, myId, state, onBack, onOpenProfile, onSignOut }: Props) {
  const members = (state?.members ?? []).filter((m) => !m.left);
  // You first, then everyone else in join order.
  const ordered = [...members.filter((m) => m.userId === myId), ...members.filter((m) => m.userId !== myId)];
  // Use the live list state (admin can change when someone leaves); fall back to /api/me.
  const amAdmin = members.find((m) => m.userId === myId)?.isAdmin ?? family.isAdmin;
  const install = useInstall();

  return (
    <main className="screen sub-screen">
      <div className="sub-header">
        <button type="button" className="back-button" onClick={onBack}>
          <ChevronLeftIcon />
          List
        </button>
        <h1 dir="auto">{family.name}</h1>
      </div>

      <section className="group">
        <h2 className="section-label">Members · {members.length}</h2>
        <ul className="card-list">
          {ordered.map((m) => (
            <li key={m.userId} className="member-row">
              <MemberBadge member={m} size={40} />
              <span className="member-text">
                <span className="member-name">
                  <span dir="auto">{m.displayName}</span>
                  {m.userId === myId && <span className="tag tag-light">You</span>}
                  {m.isAdmin && <span className="tag">Admin</span>}
                </span>
                <span className="muted small">{m.isAdmin ? "Started this list" : `Joined ${joinedDate(m.joinedAt)}`}</span>
              </span>
              {m.userId === myId && (
                <button type="button" className="text-button" onClick={onOpenProfile}>
                  Edit
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>

      {amAdmin && <InvitePanel familyName={family.name} />}

      <section className="group">
        <h2 className="section-label">This phone</h2>
        <div className="card-list">
          {install.canPrompt && (
            <button type="button" className="row-button" onClick={() => void promptInstall()}>
              <DownloadIcon />
              Install on home screen
            </button>
          )}
          {install.ios && (
            <p className="row-note">
              <DownloadIcon />
              <span>
                To install: tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>.
              </span>
            </p>
          )}
          <button type="button" className="row-button" onClick={onSignOut}>
            <SignOutIcon />
            Sign out
          </button>
        </div>
      </section>
    </main>
  );
}
