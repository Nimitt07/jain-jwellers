import { Router } from "express";
import { z } from "zod";
import { bearerToken, currentUser, limitAttempts, requireAdmin, requireUser, route } from "../middleware/http";
import { createPasswordLink, endSession, loginUser, registerUser, setPasswordFromLink, signInWithGoogle } from "../modules/auth";
import { env } from "../config/env";
import { google } from "../modules/google";

const newPassword = z.string().min(8, "Use a password with at least 8 characters").max(200);

export const authRouter = Router();

authRouter.post("/register", route(async (request, response) => {
  const body = z.object({
    name: z.string().trim().min(2, "Enter your name").max(100),
    phone: z.string().min(10, "Enter a 10 digit mobile number").max(20),
    email: z.string().email("Enter a valid email").max(200),
    city: z.string().max(100).optional(),
    password: newPassword
  }).parse(request.body);

  const session = await registerUser(body);
  if (!session) {
    response.status(409).json({ error: "This email already has an account. Please sign in instead." });
    return;
  }
  response.status(201).json(session);
}));

authRouter.post("/login", limitAttempts(10, 15 * 60_000), route(async (request, response) => {
  const body = z.object({
    email: z.string().email("Enter a valid email"),
    password: z.string().min(1, "Enter your password").max(200)
  }).parse(request.body);

  const session = await loginUser(body);
  if (!session) {
    response.status(401).json({ error: "Invalid email or password" });
    return;
  }
  response.json(session);
}));

authRouter.get("/options", (_request, response) => {
  response.json({ googleClientId: env.GOOGLE_CLIENT_ID ?? null });
});

authRouter.post("/google", route(async (request, response) => {
  const { credential } = z.object({ credential: z.string().min(1).max(5000) }).parse(request.body);
  const profile = await google.verify(credential);
  if (!profile) {
    response.status(401).json({ error: "Google sign-in did not work. Please try again or use your email." });
    return;
  }
  const session = await signInWithGoogle(profile);
  if (!session) {
    response.status(403).json({ error: "This account signs in with its email and password." });
    return;
  }
  response.json(session);
}));

authRouter.post("/password-link", requireAdmin, route(async (request, response) => {
  const { email } = z.object({ email: z.string().trim().email("Enter a valid email") }).parse(request.body);
  const link = await createPasswordLink(email);
  if (!link) {
    response.status(404).json({ error: "No customer account uses this email." });
    return;
  }
  response.status(201).json(link);
}));

authRouter.post("/set-password", route(async (request, response) => {
  const body = z.object({ token: z.string().min(1).max(200), password: newPassword }).parse(request.body);
  const session = await setPasswordFromLink(body.token, body.password);
  if (!session) {
    response.status(400).json({ error: "This link has expired or was already used. Ask the shop for a new one." });
    return;
  }
  response.json(session);
}));

authRouter.get("/me", requireUser, (_request, response) => {
  response.json({ user: currentUser(response) });
});

authRouter.post("/logout", route(async (request, response) => {
  const token = bearerToken(request);
  if (token) await endSession(token);
  response.status(204).send();
}));
