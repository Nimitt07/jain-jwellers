import "dotenv/config";
import { z } from "zod";

// Hosting dashboards often save an unset variable as an empty string.
const optional = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((value) => (value === "" ? undefined : value), schema.optional());

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().min(1).default("postgresql://postgres:postgres@localhost:5432/jain_jewellers"),
  DATABASE_POOL_MAX: z.coerce.number().int().positive().default(5),
  // The same public ID the website uses. Google sign-in stays off until it is set.
  GOOGLE_CLIENT_ID: optional(z.string().endsWith(".apps.googleusercontent.com", "GOOGLE_CLIENT_ID must end with .apps.googleusercontent.com")),
  // The Unsplash "Access Key". The design ideas page stays off until it is set.
  UNSPLASH_ACCESS_KEY: optional(z.string().min(20)),
  ADMIN_EMAIL: optional(z.string().email()),
  ADMIN_PASSWORD: optional(z.string().min(12, "ADMIN_PASSWORD must be at least 12 characters"))
});

export const env = schema.parse(process.env);
