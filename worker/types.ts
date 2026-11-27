import type { MeUser } from "../shared/api";

export type AppEnv = {
  Bindings: Env;
  Variables: {
    user: MeUser;
    sessionHash: string;
    familyId: string; // set by requireMember
  };
};
