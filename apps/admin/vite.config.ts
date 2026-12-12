import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { apiUrl, isPreview, siteUrl } from "./build-env";

if (isPreview) process.env.VITE_API_URL = apiUrl;
process.env.VITE_SITE_URL = siteUrl;

export default defineConfig({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: 5174
  }
});
