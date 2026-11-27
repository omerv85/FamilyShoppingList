import type { ListState, MyFamily } from "../../shared/api";
import { MemberBadge } from "../components/MemberBadge";
import { ChevronLeftIcon } from "../icons";

type Props = {
  family: MyFamily;
  myId: string;
  state: ListState | null;
  onBack: () => void;
};

// Placeholder: editing your name and color arrives with invites (step 4).
export function ProfileScreen({ family, myId, state, onBack }: Props) {
  const me = state?.members.find((m) => m.userId === myId);
  return (
    <main className="screen sub-screen">
      <div className="sub-header">
        <button type="button" className="back-button" onClick={onBack}>
          <ChevronLeftIcon />
          List
        </button>
        <h1>Your profile</h1>
        <p className="muted">How you appear to everyone in {family.name}.</p>
      </div>
      <div className="card profile-preview">
        <MemberBadge member={me} size={48} />
        <strong dir="auto">{me?.displayName ?? family.me.displayName}</strong>
      </div>
      <p className="muted small group-note">Changing your name and color is coming in the next update.</p>
    </main>
  );
}
