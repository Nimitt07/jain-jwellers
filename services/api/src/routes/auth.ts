import { Router } from "express";
import { z } from "zod";
import { bearerToken, currentUser, limitAttempts, requireUser, route } from "../middleware/http";
import { endSession, loginUser, registerUser } from "../modules/auth";

export const authRouter = Router();

authRouter.post("/register", route(async (request, response) => {
  const body = z.object({
    name: z.string().trim().min(2, "Enter your name").max(100),
    phone: z.string().min(10, "Enter a 10 digit mobile number").max(20),
    email: z.string().email("Enter a valid email").max(200),
    city: z.string().max(100).optional(),
    password: z.string().min(8, "Use a password with at least 8 characters").max(200)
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

authRouter.get("/me", requireUser, (_request, response) => {
  response.json({ user: currentUser(response) });
});

authRouter.post("/logout", route(async (request, response) => {
  const token = bearerToken(request);
  if (token) await endSession(token);
  response.status(204).send();
}));
