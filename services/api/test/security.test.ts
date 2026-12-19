/**
 * Needs an EMPTY throwaway database, never the real one:
 *   TEST_DATABASE_URL=postgresql://... npm --workspace services/api test
 */
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { seedProducts } from "@jain-jewellers/shared";

const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl) throw new Error("Set TEST_DATABASE_URL to an empty throwaway database.");
process.env.DATABASE_URL = databaseUrl;
process.env.ADMIN_EMAIL = "owner@example.test";
process.env.ADMIN_PASSWORD = "test-only-owner-password";

const { pool } = await import("../src/db/pool");
const { tables } = await import("../src/db/schema");
const { migrate } = await import("../src/db/migrate");
const { app } = await import("../src/app");
const { google } = await import("../src/modules/google");

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const oldOrder = { id: "ORD-123456", customer: "Old", phone: "1", productId: "JJ-GD-001", qty: 1, payment: "UPI", status: "Placed", total: 10, date: "2026-06-01" };
const server = app.listen(0);
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

async function call(method: string, path: string, options: { token?: string; body?: unknown } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: { "Content-Type": "application/json", ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}) },
    body: options.body === undefined ? undefined : JSON.stringify(options.body)
  });
  const text = await response.text();
  return { status: response.status, headers: response.headers, data: text.startsWith("{") ? JSON.parse(text) : null };
}

const signUp = (email: string, password = "customer-password") =>
  call("POST", "/auth/register", { body: { name: "Customer", phone: "9000000000", email, password } });

let admin = "";
let customer = "";

before(async () => {
  const existing = await pool.query("SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' LIMIT 1");
  assert.equal(existing.rows.length, 0, "TEST_DATABASE_URL is not empty. Refusing to run.");

  // Recreate what the previous version of the app left in the database.
  await pool.query(tables);
  await pool.query("INSERT INTO admin_data (module, items) VALUES ('orders', $1)", [
    JSON.stringify([{ ...oldOrder, userId: "USR-OLD", customer: "Newer" }, oldOrder])
  ]);
  await pool.query(
    `INSERT INTO admin_products (id, name, category, sub_category, metal, purity_kt, gross_weight, net_weight, making_charge_pct, images, hallmark_id, collection_name, occasion)
     VALUES ('OLD-1', 'Old ring', 'Gold', 'Rings', 'gold', 22, 1, 1, 1, $1, 'H', 'C', 'Festive')`,
    [[PNG]]
  );
  // Someone signed up with the owner's email before the admin account existed.
  await pool.query("INSERT INTO app_users (id, name, phone, email, role) VALUES ('USR-SQUAT', 'X', '', 'owner@example.test', 'viewer')");
  await pool.query("INSERT INTO app_sessions VALUES ('squatter', 'USR-SQUAT', now() + interval '1 day')");

  await migrate();
  await migrate();
  admin = (await call("POST", "/auth/login", { body: { email: "Owner@example.test", password: "test-only-owner-password" } })).data.token;
  customer = (await signUp("customer@example.test")).data.token;
  assert.ok(admin && customer);
});

after(async () => {
  server.close();
  await pool.end();
});

test("migration keeps every old order, even with repeated ids", async () => {
  const { data } = await call("GET", "/orders", { token: admin });
  assert.deepEqual(data.orders.map((order: { id: string; customer: string }) => [order.id, order.customer]), [["ORD-123456-2", "Newer"], ["ORD-123456", "Old"]]);
  const backup = await pool.query("SELECT 1 FROM admin_data WHERE module LIKE 'orders_backup_%'");
  assert.equal(backup.rows.length, 1);
});

test("migration moves embedded photos out of the product list", async () => {
  const { data } = await call("GET", "/products/OLD-1");
  assert.match(data.product.images[0], /^\/photos\//);
  const photo = await call("GET", `${data.product.images[0]}?size=thumb`);
  assert.equal(photo.status, 200);
  assert.equal(photo.headers.get("content-type"), "image/png");
  assert.equal(photo.headers.get("cross-origin-resource-policy"), "cross-origin");
});

test("becoming admin ends sessions that already existed on that email", async () => {
  assert.equal((await pool.query("SELECT 1 FROM app_sessions WHERE token_hash = 'squatter'")).rows.length, 0);
});

test("private data and changes need the admin", async () => {
  const rate = { city: "Mumbai", date: "2026-01-01", rate22k: 1, rate24k: 1, rate20k: 1, rate18k: 1, silverRate: 1 };
  const requests: Array<[string, string, unknown?]> = [
    ["POST", "/auth/password-link", { email: "customer@example.test" }],
    ["GET", "/admin-data/users"],
    ["GET", "/admin-data/schemes"],
    ["GET", "/admin-data/dashboard"],
    ["GET", "/admin-data/notifications"],
    ["PUT", "/admin-data/showrooms", { items: [] }],
    ["POST", "/gold-rates/override", rate],
    ["POST", "/products", seedProducts[0]],
    ["PUT", "/products/OLD-1", seedProducts[0]],
    ["DELETE", "/products/OLD-1"],
    ["POST", "/photos", { image: PNG, thumbnail: PNG }],
    ["PUT", "/orders/ORD-123456", oldOrder],
    ["DELETE", "/orders/ORD-123456"]
  ];
  for (const [method, path, body] of requests) {
    assert.equal((await call(method, path, { body })).status, 401, `${method} ${path} signed out`);
    assert.equal((await call(method, path, { body, token: "made-up" })).status, 401, `${method} ${path} fake token`);
    assert.equal((await call(method, path, { body, token: customer })).status, 403, `${method} ${path} as customer`);
  }
  assert.equal((await call("GET", "/orders")).status, 401);
  assert.equal((await call("GET", "/admin-data/showrooms")).status, 200);
  assert.equal((await call("GET", "/admin-data/users", { token: admin })).status, 200);
});

test("signing up with someone else's email gives no access", async () => {
  for (const email of ["customer@example.test", "CUSTOMER@example.test", "owner@example.test"]) {
    const attempt = await signUp(email, "attacker-password");
    assert.equal(attempt.status, 409);
    assert.equal(attempt.data.user, undefined);
  }
  assert.equal((await call("POST", "/auth/login", { body: { email: "customer@example.test", password: "attacker-password" } })).status, 401);
  assert.equal((await call("POST", "/auth/login", { body: { email: "customer@example.test", password: "customer-password" } })).status, 200);
  assert.equal((await call("POST", "/auth/google", { body: { name: "Attacker", email: "owner@example.test" } })).status, 400);
  assert.equal((await call("POST", "/auth/google", { body: { credential: "made-up" } })).status, 401);
});

test("nobody can sign up as admin", async () => {
  const { data } = await call("POST", "/auth/register", { body: { name: "Eve", phone: "9000000000", email: "eve@example.test", password: "long-enough", role: "admin" } });
  assert.equal(data.user.role, "viewer");
});

test("the server sets the price, status and owner of a customer order", async () => {
  const body = { customer: "C", phone: "9000000000", productId: "JJ-TEST", qty: 2, paymentRef: "123456789012", total: 1, status: "Delivered", userId: "USR-OLD" };
  await call("PUT", "/products/JJ-TEST", { token: admin, body: { ...seedProducts[0], stockQty: 4 } });
  const { status, data } = await call("POST", "/orders", { token: customer, body });
  assert.equal(status, 201);
  assert.equal(data.order.status, "Placed");
  assert.ok(data.order.total > 100_000);
  assert.equal(data.order.userEmail, "customer@example.test");
  assert.equal((await call("POST", "/orders", { token: customer, body: { ...body, qty: 99 } })).status, 409);

  assert.equal((await call("GET", "/orders", { token: customer })).data.orders.length, 1);
  const stranger = (await signUp("stranger@example.test")).data.token;
  assert.equal((await call("GET", "/orders", { token: stranger })).data.orders.length, 0);

  // The admin updating an order must not detach it from the customer.
  await call("PUT", `/orders/${data.order.id}`, { token: admin, body: { ...data.order, status: "Confirmed" } });
  assert.equal((await call("GET", "/orders", { token: customer })).data.orders[0].status, "Confirmed");
});

test("only the admin changes price formulas, and orders are charged with them", async () => {
  const start = (await call("GET", "/pricing")).data.rules;
  assert.deepEqual(start.map((rule: { purity: string; multiplier: number; labour: number }) => [rule.purity, rule.multiplier, rule.labour]),
    [["20", 1.03, 2000], ["22", 1.1, 2000], ["general", 1, 2000]]);

  const rules = [{ id: "kada", category: "Test kada", purity: "22", multiplier: 1.1, labour: 2000, gstPct: 0 }];
  assert.equal((await call("PUT", "/pricing", { body: { rules } })).status, 401);
  assert.equal((await call("PUT", "/pricing", { token: customer, body: { rules } })).status, 403);
  assert.equal((await call("PUT", "/pricing", { token: admin, body: { rules: [...rules, { ...rules[0], id: "copy" }] } })).status, 400);
  assert.equal((await call("PUT", "/pricing", { token: admin, body: { rules: [{ ...rules[0], multiplier: 110 }] } })).status, 400);
  assert.equal((await call("PUT", "/pricing", { token: admin, body: { rules } })).status, 200);

  await call("POST", "/gold-rates/override", { token: admin, body: { city: "Mumbai", date: "2026-12-16", rate22k: 6500, rate24k: 7000, rate20k: 6000, rate18k: 5300, silverRate: 90 } });
  await call("PUT", "/products/JJ-KADA", { token: admin, body: { ...seedProducts[0], id: "JJ-KADA", subCategory: "Test kada", purityKt: 22, netWeight: 10, stockQty: 3 } });
  const { data } = await call("POST", "/orders", { token: customer, body: { customer: "C", phone: "9000000000", productId: "JJ-KADA", qty: 1, paymentRef: "123456789012" } });
  assert.equal(Math.round(data.order.total), 79000); // 7000 x 1.1 x 10 g + 2000
  await call("PUT", "/pricing", { token: admin, body: { rules: start } });
});

test("design ideas only search the shop's categories, and only the admin hides one", async () => {
  assert.equal((await call("GET", "/designs?category=cars")).status, 400);
  // No Unsplash key in tests: the page is told it is not set up, and nothing is asked of Unsplash.
  assert.equal((await call("GET", "/designs?category=Bangles")).status, 503);
  assert.equal((await call("GET", "/designs?search=peacock")).status, 503);
  assert.equal((await call("GET", "/designs?search=<script>")).status, 400);
  assert.equal((await call("GET", "/designs?search=a")).status, 400);
  assert.equal((await call("GET", "/designs?search=peacock&category=Bangles")).status, 400);
  assert.equal((await call("GET", "/designs")).status, 400);
  const { searchWords, looksLikeShopGold } = await import("../src/modules/designs");
  assert.equal(looksLikeShopGold("a pair of gold jhumka earrings on a wooden table"), true);
  assert.equal(looksLikeShopGold("a hand holding gold bangles"), true);
  assert.equal(looksLikeShopGold("gold earrings with pearls"), false);
  assert.equal(looksLikeShopGold("a gold necklace with red stones"), false);
  assert.equal(looksLikeShopGold("a woman wearing a gold necklace"), false);
  assert.equal(looksLikeShopGold("a woman's hand holding gold bangles"), true);
  assert.equal(looksLikeShopGold("A woman in a pink sari wearing gold jewelry and henna on her hands"), false);
  assert.equal(looksLikeShopGold("a pair of earrings on a table"), false);
  assert.equal(looksLikeShopGold("gold mangalsutra with black beads", "Mangalsutra (single)"), true);
  assert.equal(looksLikeShopGold("gold necklace with black beads", "Necklace"), false);
  assert.equal(looksLikeShopGold("gold chain necklace on white surface", "Bangles"), false);
  assert.equal(looksLikeShopGold("a stack of gold bangles", "Bangles"), true);
  assert.equal(looksLikeShopGold("gold ring on white textile", "Earrings"), false);
  assert.equal(looksLikeShopGold("a pair of red and gold earrings", "Earrings"), false);
  assert.equal(looksLikeShopGold("a pair of gold earrings on a white background", "Earrings"), true);
  assert.equal(looksLikeShopGold("a gold and black mangalsutra", "Mangalsutra (double)"), true);
  assert.deepEqual(searchWords("Peacock"), ["peacock jewelry", "peacock necklace"]);
  assert.deepEqual(searchWords("gold jhumka!"), ["gold jhumka"]);
  assert.equal((await call("POST", "/designs/hide", { body: { id: "abc123" } })).status, 401);
  assert.equal((await call("POST", "/designs/hide", { token: customer, body: { id: "abc123" } })).status, 403);
  assert.equal((await call("POST", "/designs/hide", { token: admin, body: { id: "abc123" } })).status, 200);
  const { hiddenDesigns } = await import("../src/modules/designs");
  assert.ok((await hiddenDesigns()).includes("abc123"));
  assert.equal((await call("POST", "/designs/restore", { body: { id: "abc123" } })).status, 401);
  assert.equal((await call("POST", "/designs/restore", { token: customer, body: { id: "abc123" } })).status, 403);
  assert.equal((await call("POST", "/designs/restore", { token: admin, body: { id: "abc123" } })).status, 200);
  assert.ok(!(await hiddenDesigns()).includes("abc123"));
});

test("orders placed at the same moment are all kept", async () => {
  const body = { customer: "C", phone: "9000000000", productId: "JJ-TEST", qty: 1, paymentRef: "123456789012" };
  const before = (await call("GET", "/orders", { token: admin })).data.orders.length;
  await Promise.all(Array.from({ length: 10 }, () => call("POST", "/orders", { token: customer, body })));
  assert.equal((await call("GET", "/orders", { token: admin })).data.orders.length, before + 10);
});

test("photos are checked, saved, and removed when no product uses them", async () => {
  const html = `data:image/png;base64,${Buffer.from("<script>alert(1)</script>").toString("base64")}`;
  assert.equal((await call("POST", "/photos", { token: admin, body: { image: html, thumbnail: html } })).status, 400);

  const { data } = await call("POST", "/photos", { token: admin, body: { image: PNG, thumbnail: PNG } });
  const product = { ...seedProducts[0], images: [data.path] };
  assert.equal((await call("PUT", "/products/JJ-PHOTO", { token: admin, body: product })).status, 200);
  assert.equal((await call("GET", data.path)).status, 200);
  await call("PUT", "/products/JJ-PHOTO", { token: admin, body: { ...product, images: [] } });
  assert.equal((await call("GET", data.path)).status, 404);
  assert.equal((await call("PUT", "/products/JJ-PHOTO", { token: admin, body: { ...product, images: [PNG] } })).status, 400);
});

test("Google sign-in takes over an unproven account, and never the admin's", async () => {
  const realVerify = google.verify;
  google.verify = async (credential) => ({ sub: `sub-${credential}`, email: credential, name: "G" });
  const signIn = (credential: string) => call("POST", "/auth/google", { body: { credential } });
  try {
    const squatter = (await signUp("victim@example.test", "squatter-password")).data;
    const owner = await signIn("victim@example.test");
    assert.equal(owner.status, 200);
    assert.equal(owner.data.user.id, squatter.user.id);
    assert.equal((await call("GET", "/auth/me", { token: squatter.token })).status, 401);
    assert.equal((await call("POST", "/auth/login", { body: { email: "victim@example.test", password: "squatter-password" } })).status, 401);
    assert.equal((await signIn("victim@example.test")).data.user.id, owner.data.user.id);
    assert.equal((await call("GET", "/auth/me", { token: owner.data.token })).status, 200);
    assert.equal((await signIn("new@example.test")).data.user.role, "viewer");
    assert.equal((await signIn("owner@example.test")).status, 403);
    google.verify = async () => ({ sub: "someone-else", email: "victim@example.test", name: "G" });
    assert.equal((await signIn("x")).status, 403);
  } finally {
    google.verify = realVerify;
  }
});

test("a password link works once, replaces the last one, and is refused for the admin", async () => {
  // What the old pretend Google button left behind: an account with no password.
  await pool.query("INSERT INTO app_users (id, name, phone, email, provider) VALUES ('USR-OLD-G', 'Old', '9', 'old@example.test', 'google')");
  const link = (email: string) => call("POST", "/auth/password-link", { token: admin, body: { email } });
  const use = (token: string, password = "brand-new-password") => call("POST", "/auth/set-password", { body: { token, password } });
  const first = (await link("old@example.test")).data.token;
  const second = (await link("OLD@example.test")).data.token;
  assert.equal((await use(first)).status, 400);
  assert.equal((await use(second, "short")).status, 400);
  assert.equal((await use(second)).data.user.id, "USR-OLD-G");
  assert.equal((await use(second)).status, 400);
  assert.equal((await call("POST", "/auth/login", { body: { email: "old@example.test", password: "brand-new-password" } })).status, 200);
  assert.equal((await link("owner@example.test")).status, 404);
  assert.equal((await link("nobody@example.test")).status, 404);
  const late = (await link("old@example.test")).data.token;
  await pool.query("UPDATE app_password_links SET expires_at = now() - interval '1 minute'");
  assert.equal((await use(late)).status, 400);
});

test("bad requests get an error and do not stop the API", async () => {
  assert.equal((await call("POST", "/gold-rates/override", { token: admin, body: {} })).status, 400);
  const perTenGrams = { city: "Mumbai", date: "2026-12-17", rate22k: 128500, rate24k: 128500, rate20k: 128500, rate18k: 128500, silverRate: 153000 };
  const refused = await call("POST", "/gold-rates/override", { token: admin, body: perTenGrams });
  assert.equal(refused.status, 400);
  assert.match(refused.data.error, /per 10 g/);
  const broken = await fetch(`${base}/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{" });
  assert.equal(broken.status, 400);
  assert.equal((await call("GET", "/health")).status, 200);
});

test("signing out ends the session, and repeated wrong passwords are blocked", async () => {
  const { token } = (await signUp("leaver@example.test")).data;
  assert.equal((await call("GET", "/auth/me", { token })).status, 200);
  await call("POST", "/auth/logout", { token });
  assert.equal((await call("GET", "/auth/me", { token })).status, 401);

  const statuses: number[] = [];
  for (let attempt = 0; attempt < 11; attempt += 1) {
    statuses.push((await call("POST", "/auth/login", { body: { email: "leaver@example.test", password: "wrong" } })).status);
  }
  assert.deepEqual(statuses, [...Array(10).fill(401), 429]);
});
