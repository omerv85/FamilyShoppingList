import { useState } from "react";
import type { MeResponse, MyFamily } from "../shared/api";
import { goBack, navigate, usePath } from "./router";
import { FamilyScreen } from "./screens/FamilyScreen";
import { ListScreen } from "./screens/ListScreen";
import { ProfileScreen } from "./screens/ProfileScreen";
import { useFamilyList } from "./useFamilyList";

type Props = {
  me: MeResponse;
  family: MyFamily;
  onSignOut: () => void;
  onMeChanged: () => void; // re-check /api/me (removed from the family, profile changed, …)
};

// Everything a family member sees. The list state, undo history and filter live here,
// so they survive moving between the list, family and profile screens.
export function FamilyApp({ me, family, onSignOut, onMeChanged }: Props) {
  const path = usePath();
  const list = useFamilyList(me.user.id, onMeChanged);
  const [filter, setFilter] = useState("all");
  const myId = me.user.id;

  if (path === "/family") {
    return (
      <FamilyScreen
        family={family}
        myId={myId}
        state={list.state}
        onBack={() => goBack("/")}
        onOpenProfile={() => navigate("/profile")}
        onSignOut={onSignOut}
      />
    );
  }
  if (path === "/profile") {
    return (
      <ProfileScreen
        family={family}
        myId={myId}
        state={list.state}
        onBack={() => goBack("/")}
        onSaved={() => {
          void list.refresh(true);
          onMeChanged();
          goBack("/");
        }}
      />
    );
  }
  return (
    <ListScreen
      family={family}
      myId={myId}
      list={list}
      onOpenFamily={() => navigate("/family")}
      onOpenProfile={() => navigate("/profile")}
      filter={filter}
      setFilter={setFilter}
    />
  );
}
