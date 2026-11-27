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

// Length limits, checked on both sides.
export const MAX_FAMILY_NAME = 40;
export const MAX_DISPLAY_NAME = 24;
