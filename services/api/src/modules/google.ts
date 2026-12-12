import { OAuth2Client } from "google-auth-library";
import { env } from "../config/env";

export type GoogleProfile = { sub: string; email: string; name: string };

const client = new OAuth2Client();

export const google = {
  /** Asks Google's library to check the signature, expiry and that the sign-in was made for this website. */
  async verify(credential: string): Promise<GoogleProfile | null> {
    if (!env.GOOGLE_CLIENT_ID) return null;
    try {
      const payload = (await client.verifyIdToken({ idToken: credential, audience: env.GOOGLE_CLIENT_ID })).getPayload();
      if (!payload?.sub || !payload.email || !payload.email_verified) return null;
      return { sub: payload.sub, email: payload.email.toLowerCase(), name: payload.name || payload.email.split("@")[0] };
    } catch {
      return null;
    }
  }
};
