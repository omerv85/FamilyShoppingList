import type { MeResponse, MyFamily } from "../../shared/api";
import { PALETTE } from "../../shared/palette";

type Props = {
  me: MeResponse;
  family: MyFamily;
  onSignOut: () => void;
};

// Placeholder for the list screen (built in step 3). Confirms sign-in and family membership work.
export function ListScreen({ family, onSignOut }: Props) {
  const initial = Array.from(family.me.displayName.trim())[0]?.toUpperCase() ?? "?";
  return (
    <main className="screen">
      <div className="topline">
        <span className="me">
          <span className="badge" style={{ background: PALETTE[family.me.color] }} aria-hidden="true">
            {initial}
          </span>
          <span>
            <strong dir="auto">{family.me.displayName}</strong>
            {family.isAdmin && <span className="tag">Admin</span>}
          </span>
        </span>
        <button type="button" className="link-button" onClick={onSignOut}>
          Sign out
        </button>
      </div>
      <div className="heading">
        <h1 dir="auto">{family.name}</h1>
        <p>You’re signed in and on this family’s list. The shopping list itself arrives in the next step.</p>
      </div>
    </main>
  );
}
