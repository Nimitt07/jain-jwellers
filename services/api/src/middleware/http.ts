import type { NextFunction, Request, RequestHandler, Response } from "express";
import { getSessionUser, type AuthUser } from "../modules/auth";

/** Express 4 ignores rejected promises, and an unhandled one stops the whole API. */
export const route =
  (handler: (request: Request, response: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (request, response, next) => {
    handler(request, response, next).catch(next);
  };

export function bearerToken(request: Request) {
  const [scheme, token] = (request.headers.authorization || "").split(" ");
  return scheme === "Bearer" && token ? token : null;
}

export const currentUser = (response: Response) => response.locals.user as AuthUser;

export const requireUser = route(async (request, response, next) => {
  const token = bearerToken(request);
  const user = token ? await getSessionUser(token) : null;
  if (!user) {
    response.status(401).json({ error: "Please sign in again." });
    return;
  }
  response.locals.user = user;
  next();
});

const adminOnly: RequestHandler = (_request, response, next) => {
  if (currentUser(response).role !== "admin") {
    response.status(403).json({ error: "Only the admin can do this." });
    return;
  }
  next();
};

export const requireAdmin: RequestHandler[] = [requireUser, adminOnly];

/** Slows password guessing. Counts are per running copy of the API and reset when it restarts. */
export function limitAttempts(max: number, windowMs: number): RequestHandler {
  const attempts = new Map<string, { count: number; resetAt: number }>();
  return (request, response, next) => {
    const now = Date.now();
    if (attempts.size > 5_000) {
      for (const [key, entry] of attempts) if (entry.resetAt <= now) attempts.delete(key);
    }
    const key = `${request.ip}|${String(request.body?.email).toLowerCase().slice(0, 200)}`;
    const entry = attempts.get(key);
    if (!entry || entry.resetAt <= now) {
      attempts.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    entry.count += 1;
    if (entry.count > max) {
      response.status(429).json({ error: "Too many sign-in attempts. Try again in 15 minutes." });
      return;
    }
    next();
  };
}
