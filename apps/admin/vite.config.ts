import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Vercel test (Preview) builds always use the test API, whatever VITE_API_URL says, so they can never touch live data.
// Production builds are not affected.
if (process.env.VERCEL_ENV === "preview") {
  process.env.VITE_API_URL = "https://jain-jwellers-test.onrender.com";
}

export default defineConfig({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: 5174
  }
});
