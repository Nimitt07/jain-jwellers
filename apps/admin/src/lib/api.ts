export const API_BASE_URL = (import.meta.env.VITE_API_URL || "https://jain-jwellers.onrender.com").replace(/\/$/, "");

const SESSION_KEY = "jj-session";

export type Role = "admin" | "viewer";
export type SessionUser = { id: string; name: string; phone: string; email: string; city: string; role: Role };
export type Session = { token: string; user: SessionUser };

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

// The role here only decides which screens to show. The API checks the token on every request.
export function loadSession(): Session | null {
  try {
    const session = JSON.parse(localStorage.getItem(SESSION_KEY) || "null") as Session | null;
    return session?.token && session.user ? session : null;
  } catch {
    return null;
  }
}

export function saveSession(session: Session | null) {
  if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  else localStorage.removeItem(SESSION_KEY);
}

export async function api<T = void>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const token = loadSession()?.token;
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: options.method || "GET",
      headers: {
        ...(options.body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body)
    });
  } catch {
    throw new ApiError("Could not reach the server. It may be starting up, so please try again in a minute.", 0);
  }
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null) as (T & { error?: string }) | null;
  if (!response.ok || !data) throw new ApiError(data?.error || "Something went wrong. Please try again.", response.status);
  return data;
}

export const errorMessage = (error: unknown) => (error instanceof Error ? error.message : "Something went wrong. Please try again.");
