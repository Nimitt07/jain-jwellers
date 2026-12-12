import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// A Vercel test build must never use the live API, whether by default or through a setting shared with the live site.
const apiUrl = process.env.VITE_API_URL?.trim();
if (process.env.VERCEL_ENV === "preview" && (!apiUrl || /\/\/jain-jwellers\.onrender\.com/i.test(apiUrl))) {
  throw new Error("Set VITE_API_URL to the test API address for Preview in Vercel, then redeploy.");
}

export default defineConfig({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: 5174
  }
});
