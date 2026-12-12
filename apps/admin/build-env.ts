const LIVE_API = "https://jain-jwellers.onrender.com";
const TEST_API = "https://jain-jwellers-test.onrender.com";

// Vercel test (Preview) builds always use the test API, whatever VITE_API_URL says, so they can never touch live data.
// Production builds are not affected.
export const isPreview = process.env.VERCEL_ENV === "preview";
export const apiUrl = (isPreview ? TEST_API : process.env.VITE_API_URL?.trim() || LIVE_API).replace(/\/$/, "");

// Vercel fills in the shop's own domain here once one is connected. SITE_URL is for other hosts.
const host = process.env.SITE_URL?.trim() || process.env.VERCEL_PROJECT_PRODUCTION_URL || "jain-jwellers-admin.vercel.app";
export const siteUrl = `https://${host.replace(/^https?:\/\//, "").replace(/\/$/, "")}`;
