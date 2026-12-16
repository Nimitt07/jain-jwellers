import crypto from "crypto";
import type { PoolClient } from "pg";
import { seedProducts } from "@jain-jewellers/shared";
import { env } from "../config/env";
import { hashPassword, verifyPassword } from "../modules/passwords";
import { decodeImage } from "../modules/photos";
import { upsertProduct } from "../modules/products";
import { pool } from "./pool";
import { tables } from "./schema";

/** Creates missing tables and moves older data into the current layout. Safe to run on every start. */
export async function migrate() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Two copies of the API starting together must not migrate at the same time.
    await client.query("SELECT pg_advisory_xact_lock(727001)");
    await client.query(tables);
    await seedProductsIfEmpty(client);
    await moveOrdersToOwnTable(client);
    await moveEmbeddedPhotos(client);
    await addFirstPricingRules(client);
    await ensureAdmin(client);
    await client.query("DELETE FROM app_sessions WHERE expires_at < now()");
    await client.query("DELETE FROM app_password_links WHERE expires_at < now()");
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function seedProductsIfEmpty(client: PoolClient) {
  const { rows } = await client.query("SELECT 1 FROM admin_products LIMIT 1");
  if (rows.length) return;
  for (const product of seedProducts) await upsertProduct(product, client);
}

/** Orders used to be one shared list that every save overwrote. */
async function moveOrdersToOwnTable(client: PoolClient) {
  const { rows } = await client.query<{ items: Array<Record<string, unknown>> }>(
    "SELECT items FROM admin_data WHERE module = 'orders'"
  );
  if (!rows[0]) return;

  const text = (value: unknown, fallback = "") => (value === undefined || value === null ? fallback : String(value));
  const usedIds = new Set((await client.query<{ id: string }>("SELECT id FROM customer_orders")).rows.map((row) => row.id));

  // Newest orders are first in the old list. Insert in reverse so created_at keeps that order.
  const oldOrders = [...rows[0].items].reverse();
  for (const [index, order] of oldOrders.entries()) {
    const baseId = text(order.id, "ORD-OLD");
    let id = baseId;
    for (let copy = 2; usedIds.has(id); copy += 1) id = `${baseId}-${copy}`;
    usedIds.add(id);

    await client.query(
      `INSERT INTO customer_orders
        (id, user_id, user_email, customer, phone, product_id, qty, payment, payment_ref, status, total, order_date, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, now() + $13::int * interval '1 millisecond')`,
      [
        id,
        order.userId ? String(order.userId) : null,
        order.userEmail ? String(order.userEmail) : null,
        text(order.customer),
        text(order.phone),
        text(order.productId),
        Math.max(1, Math.trunc(Number(order.qty)) || 1),
        text(order.payment),
        order.paymentRef ? String(order.paymentRef) : null,
        text(order.status, "Placed"),
        Number(order.total) || 0,
        text(order.date),
        index - oldOrders.length
      ]
    );
  }

  // Keep the original list as a backup under a name the API never serves.
  await client.query("UPDATE admin_data SET module = 'orders_backup_' || extract(epoch FROM now())::bigint WHERE module = 'orders'");
}

/** Photos used to be stored as text inside the product, which made the product list several MB. */
async function moveEmbeddedPhotos(client: PoolClient) {
  const { rows } = await client.query<{ id: string; images: string[] }>(
    "SELECT id, images FROM admin_products WHERE EXISTS (SELECT 1 FROM unnest(images) AS image WHERE image LIKE 'data:image/%')"
  );
  for (const product of rows) {
    const images: string[] = [];
    for (const image of product.images) {
      const decoded = image.startsWith("data:") ? decodeImage(image) : null;
      if (!decoded) {
        images.push(image);
        continue;
      }
      const photoId = crypto.randomUUID();
      await client.query("INSERT INTO product_photos (id, content_type, image) VALUES ($1, $2, $3)", [
        photoId,
        decoded.contentType,
        decoded.bytes
      ]);
      images.push(`/photos/${photoId}`);
    }
    await client.query("UPDATE admin_products SET images = $2 WHERE id = $1", [product.id, images]);
  }
}

async function addFirstPricingRules(client: PoolClient) {
  const rules = [
    { id: "bangles-20", category: "Bangles", purity: "20", multiplier: 1.03, labour: 2000, gstPct: 0 },
    { id: "bangles-22", category: "Bangles", purity: "22", multiplier: 1.1, labour: 2000, gstPct: 0 },
    { id: "bangles-general", category: "Bangles", purity: "general", multiplier: 1, labour: 2000, gstPct: 0 }
  ];
  await client.query(
    "INSERT INTO admin_data (module, items) VALUES ('pricing', $1::jsonb) ON CONFLICT (module) DO NOTHING",
    [JSON.stringify(rules)]
  );
}

/** ADMIN_EMAIL and ADMIN_PASSWORD define the one admin. Changing either takes effect on the next start. */
async function ensureAdmin(client: PoolClient) {
  if (!env.ADMIN_EMAIL || !env.ADMIN_PASSWORD) {
    console.warn("ADMIN_EMAIL and ADMIN_PASSWORD are not both set, so the admin account was not created or updated.");
    return;
  }
  const email = env.ADMIN_EMAIL.toLowerCase();

  await client.query(
    "DELETE FROM app_sessions WHERE user_id IN (SELECT id FROM app_users WHERE role = 'admin' AND email <> $1)",
    [email]
  );
  await client.query("UPDATE app_users SET role = 'viewer' WHERE role = 'admin' AND email <> $1", [email]);

  const { rows } = await client.query<{ id: string; role: string; password_hash: string | null }>(
    "SELECT id, role, password_hash FROM app_users WHERE email = $1",
    [email]
  );
  const existing = rows[0];
  if (existing?.role === "admin" && (await verifyPassword(env.ADMIN_PASSWORD, existing.password_hash))) return;

  const passwordHash = await hashPassword(env.ADMIN_PASSWORD);
  if (existing) {
    // Whoever held this account before must not stay signed in as admin.
    await client.query("DELETE FROM app_sessions WHERE user_id = $1", [existing.id]);
    await client.query(
      "UPDATE app_users SET role = 'admin', provider = 'password', password_hash = $2, updated_at = now() WHERE id = $1",
      [existing.id, passwordHash]
    );
    return;
  }
  await client.query(
    "INSERT INTO app_users (id, name, phone, email, password_hash, role) VALUES ($1, 'Jain Jewellers Admin', '', $2, $3, 'admin')",
    [`USR-${crypto.randomUUID()}`, email, passwordHash]
  );
}
