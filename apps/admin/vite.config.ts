import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Without VITE_API_URL the website uses the live API. A Vercel test build must never do that.
if (process.env.VERCEL_ENV === "preview" && !process.env.VITE_API_URL) {
  throw new Error("Set VITE_API_URL to the test API address for Preview in Vercel, then redeploy.");
}

export default defineConfig({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: 5174
  }
});
