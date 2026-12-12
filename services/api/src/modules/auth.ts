import crypto from "crypto";
import { pool } from "../db/pool";
import type { GoogleProfile } from "./google";
import { hashPassword, verifyPassword } from "./passwords";

export type AuthUser = {
  id: string;
  name: string;
  phone: string;
  email: string;
  city: string;
  role: "admin" | "viewer";
};

export type Session = { token: string; user: AuthUser };

const SESSION_DAYS = { admin: 1, viewer: 30 };

function rowToUser(row: Record<string, unknown>): AuthUser {
  return {
    id: String(row.id),
    name: String(row.name),
    phone: String(row.phone),
    email: String(row.email),
    city: String(row.city || ""),
    role: row.role === "admin" ? "admin" : "viewer"
  };
}

const hashToken = (token: string) => crypto.createHash("sha256").update(token).digest("hex");

async function createSession(user: AuthUser): Promise<Session> {
  const token = crypto.randomBytes(32).toString("base64url");
  await pool.query(
    "INSERT INTO app_sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + $3::int * interval '1 day')",
    [hashToken(token), user.id, SESSION_DAYS[user.role]]
  );
  return { token, user };
}

/** Returns null when the email already has an account. An existing account is never changed or returned. */
export async function registerUser(input: { name: string; phone: string; email: string; city?: string; password: string }) {
  const result = await pool.query(
    `
      INSERT INTO app_users (id, name, phone, email, city, provider, password_hash, role)
      VALUES ($1, $2, $3, lower($4), $5, 'password', $6, 'viewer')
      ON CONFLICT (email) DO NOTHING
      RETURNING *
    `,
    [`USR-${crypto.randomUUID()}`, input.name, input.phone, input.email, input.city || "", await hashPassword(input.password)]
  );
  return result.rows[0] ? createSession(rowToUser(result.rows[0])) : null;
}

export async function loginUser(input: { email: string; password: string }) {
  const result = await pool.query("SELECT * FROM app_users WHERE email = lower($1)", [input.email]);
  const row = result.rows[0];
  if (!row || !(await verifyPassword(input.password, row.password_hash))) return null;
  return createSession(rowToUser(row));
}

/** Returns null for the admin account, which only signs in with its password. */
export async function signInWithGoogle(profile: GoogleProfile): Promise<Session | null> {
  const client = await pool.connect();
  let user: AuthUser;
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO app_users (id, name, phone, email, provider, role, google_sub)
       VALUES ($1, $2, '', $3, 'google', 'viewer', $4)
       ON CONFLICT DO NOTHING`,
      [`USR-${crypto.randomUUID()}`, profile.name, profile.email, profile.sub]
    );
    const { rows } = await client.query(
      "SELECT * FROM app_users WHERE google_sub = $1 OR email = $2 ORDER BY (google_sub = $1) DESC NULLS LAST LIMIT 1 FOR UPDATE",
      [profile.sub, profile.email]
    );
    const row = rows[0];
    if (row.role === "admin" || (row.google_sub && row.google_sub !== profile.sub)) {
      await client.query("ROLLBACK");
      return null;
    }
    if (!row.google_sub) {
      // Nobody ever proved they owned this email. Google just did, so anyone who got in before loses access.
      await client.query("DELETE FROM app_sessions WHERE user_id = $1", [row.id]);
      await client.query("DELETE FROM app_password_links WHERE user_id = $1", [row.id]);
      await client.query(
        "UPDATE app_users SET google_sub = $2, provider = 'google', password_hash = NULL, updated_at = now() WHERE id = $1",
        [row.id, profile.sub]
      );
    }
    await client.query("COMMIT");
    user = rowToUser(row);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  return createSession(user);
}

/** A one-time link the shop sends to a customer who cannot sign in. Making a new one cancels the last. */
export async function createPasswordLink(email: string) {
  const { rows } = await pool.query("SELECT id, name, phone FROM app_users WHERE email = lower($1) AND role <> 'admin'", [email]);
  if (!rows[0]) return null;
  const token = crypto.randomBytes(32).toString("base64url");
  await pool.query(
    `INSERT INTO app_password_links (token_hash, user_id, expires_at) VALUES ($1, $2, now() + interval '1 day')
     ON CONFLICT (user_id) DO UPDATE SET token_hash = EXCLUDED.token_hash, expires_at = EXCLUDED.expires_at`,
    [hashToken(token), rows[0].id]
  );
  return { token, name: String(rows[0].name), phone: String(rows[0].phone) };
}

export async function setPasswordFromLink(token: string, password: string): Promise<Session | null> {
  const passwordHash = await hashPassword(password);
  const { rows } = await pool.query(
    `WITH used AS (
       DELETE FROM app_password_links WHERE token_hash = $1 AND expires_at > now() RETURNING user_id
     )
     UPDATE app_users SET password_hash = $2, updated_at = now()
     FROM used WHERE app_users.id = used.user_id AND app_users.role <> 'admin'
     RETURNING app_users.*`,
    [hashToken(token), passwordHash]
  );
  if (!rows[0]) return null;
  await pool.query("DELETE FROM app_sessions WHERE user_id = $1", [rows[0].id]);
  return createSession(rowToUser(rows[0]));
}

export async function getSessionUser(token: string): Promise<AuthUser | null> {
  const result = await pool.query(
    `
      SELECT app_users.* FROM app_sessions
      JOIN app_users ON app_users.id = app_sessions.user_id
      WHERE token_hash = $1 AND expires_at > now()
    `,
    [hashToken(token)]
  );
  return result.rows[0] ? rowToUser(result.rows[0]) : null;
}

export async function endSession(token: string) {
  await pool.query("DELETE FROM app_sessions WHERE token_hash = $1", [hashToken(token)]);
}
