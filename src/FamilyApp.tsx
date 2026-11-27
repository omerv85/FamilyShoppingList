import { useState } from "react";
import type { MeResponse, MyFamily } from "../shared/api";
import { usePath } from "./router";
import { FamilyScreen } from "./screens/FamilyScreen";
import { ListScreen } from "./screens/ListScreen";
import { ProfileScreen } from "./screens/ProfileScreen";
import { useFamilyList } from "./useFamilyList";

type Props = {
  me: MeResponse;
  family: MyFamily;
  onSignOut: () => void;
  onLostFamily: () => void; // removed from the family or signed out elsewhere: re-check /api/me
};

// Everything a family member sees. The list state (and undo history) lives here,
// so it survives moving between the list, family and profile screens.
export function FamilyApp({ me, family, onSignOut, onLostFamily }: Props) {
  const { path, navigate, goBack } = usePath();
  const list = useFamilyList(me.user.id, onLostFamily);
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
    return <ProfileScreen family={family} myId={myId} state={list.state} onBack={() => goBack("/")} />;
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
