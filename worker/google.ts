import { createRemoteJWKSet, jwtVerify } from "jose";

// Google's public signing keys. jose caches them between requests in the same isolate.
const GOOGLE_JWKS = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

export type GoogleIdentity = {
  sub: string;
  email: string;
  name: string;
};

// Verifies the ID token that "Sign in with Google" gives the app:
// signed by Google, issued for our client ID, not expired, email verified.
export async function verifyGoogleIdToken(idToken: string, clientId: string): Promise<GoogleIdentity> {
  const { payload } = await jwtVerify(idToken, GOOGLE_JWKS, {
    issuer: ["https://accounts.google.com", "accounts.google.com"],
    audience: clientId,
  });

  const email = typeof payload.email === "string" ? payload.email : "";
  if (!payload.sub || !email || payload.email_verified !== true) {
    throw new Error("Google account email is not verified");
  }

  const given = typeof payload.given_name === "string" ? payload.given_name : "";
  const full = typeof payload.name === "string" ? payload.name : "";
  return { sub: payload.sub, email, name: (given || full || email.split("@")[0]).trim() };
}
