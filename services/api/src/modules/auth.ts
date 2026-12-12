import crypto from "crypto";
import { pool } from "../db/pool";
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
