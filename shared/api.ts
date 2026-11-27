// Shapes of API responses, shared by the Worker and the app.
import type { ColorKey } from "./palette";

export type MeUser = {
  id: string;
  email: string;
  googleName: string | null;
};

export type MyFamily = {
  id: string;
  name: string;
  isAdmin: boolean;
  me: { displayName: string; color: ColorKey };
};

export type MeResponse = {
  user: MeUser;
  family: MyFamily | null;
};

export type ConfigResponse = {
  googleClientId: string;
};

export type ApiErrorBody = { error: string };

// ---------- The list ----------

export type Member = {
  userId: string;
  displayName: string;
  color: ColorKey;
  joinedAt: number;
  left: boolean; // left or was removed; their items show a grey initial
  isAdmin: boolean;
};

export type Item = {
  id: string;
  name: string;
  done: boolean; // true = in the cart
  addedBy: string;
  updatedBy: string;
  createdAt: number;
  updatedAt: number;
  position: number; // manual order in "In the list": lower = higher up
};

export type ListState = {
  version: number;
  members: Member[];
  items: Item[];
};

// GET /api/list?since=<version> answers `unchanged` when nothing changed since that version.
export type ListResponse = ListState | { version: number; unchanged: true };

// POST /api/list/ops applies these in order, atomically, and answers with the new ListState.
// `addedBy`/`createdAt` are only used when the upsert creates the item (e.g. undoing "Empty cart"
// puts items back with their original adder). `move` only changes the order: it does not count
// as a change to the item (updatedBy stays).
export type ItemOp =
  | { op: "upsert"; id: string; name: string; done: boolean; addedBy?: string; createdAt?: number; position?: number }
  | { op: "move"; id: string; position: number }
  | { op: "delete"; id: string };

// ---------- Invites & profile ----------

// GET/POST /api/family/invite (admin only). Share URL is `${origin}/join/${token}`.
export type InviteInfo = { token: string; expiresAt: number };
export type InviteResponse = { invite: InviteInfo | null };

// GET /api/invites/:token – what the Join screen shows. 404 { error: "invalid_invite" } if
// the link was revoked, expired or never existed.
export type InvitePreview = {
  familyName: string;
  invitedBy: string | null;
  members: { displayName: string; color: ColorKey }[];
  itemCount: number;
  suggestedName: string;
  // can_join | already a member of this family | in a different family (must leave it first)
  status: "can_join" | "already_member" | "in_other_family";
  otherFamilyName: string | null;
};

// POST /api/invites/:token/join and PATCH /api/family/me
export type ProfileInput = { displayName: string; color: ColorKey };

export const INVITE_TTL_DAYS = 7;

// Length limits, checked on both sides.
export const MAX_FAMILY_NAME = 40;
export const MAX_DISPLAY_NAME = 24;
export const MAX_ITEM_NAME = 100;
export const MAX_OPS_PER_REQUEST = 200;
