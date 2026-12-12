import crypto from "crypto";
import { calculateProductPrice } from "@jain-jewellers/shared";
import { pool } from "../db/pool";
import type { AuthUser } from "./auth";
import { getCurrentGoldRate } from "./goldRates";
import { getProductFromDb } from "./products";

export type Order = {
  id: string;
  customer: string;
  phone: string;
  productId: string;
  qty: number;
  payment: string;
  paymentRef?: string;
  status: string;
  total: number;
  date: string;
  userId?: string;
  userEmail?: string;
};

function rowToOrder(row: Record<string, unknown>): Order {
  return {
    id: String(row.id),
    customer: String(row.customer),
    phone: String(row.phone),
    productId: String(row.product_id),
    qty: Number(row.qty),
    payment: String(row.payment),
    paymentRef: row.payment_ref ? String(row.payment_ref) : undefined,
    status: String(row.status),
    total: Number(row.total),
    date: String(row.order_date),
    userId: row.user_id ? String(row.user_id) : undefined,
    userEmail: row.user_email ? String(row.user_email) : undefined
  };
}

export async function listOrders(user: AuthUser): Promise<Order[]> {
  const result = user.role === "admin"
    ? await pool.query("SELECT * FROM customer_orders ORDER BY created_at DESC")
    : await pool.query("SELECT * FROM customer_orders WHERE user_id = $1 ORDER BY created_at DESC", [user.id]);
  return result.rows.map(rowToOrder);
}

/** The price, status and owner come from the server. The browser only says what is being bought. */
export async function placeCustomerOrder(
  user: AuthUser,
  input: { customer: string; phone: string; productId: string; qty: number; paymentRef: string }
): Promise<{ order: Order } | { error: string }> {
  const product = await getProductFromDb(input.productId);
  if (!product) return { error: "This product is no longer available." };
  if (product.stockQty < input.qty) return { error: `Only ${product.stockQty} in stock.` };

  const date = new Date().toISOString().slice(0, 10);
  const total = calculateProductPrice(product, await getCurrentGoldRate()).total * input.qty;
  const result = await pool.query(
    `
      INSERT INTO customer_orders
        (id, user_id, user_email, customer, phone, product_id, qty, payment, payment_ref, status, total, order_date)
      VALUES ($1, $2, $3, $4, $5, $6, $7, 'PhonePe / UPI', $8, 'Placed', $9, $10)
      RETURNING *
    `,
    [
      `ORD-${date.replace(/-/g, "").slice(2)}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`,
      user.id,
      user.email,
      input.customer,
      input.phone,
      product.id,
      input.qty,
      input.paymentRef,
      total,
      date
    ]
  );
  return { order: rowToOrder(result.rows[0]) };
}

/** Admin only. Which customer an order belongs to is set when it is placed and never changes here. */
export async function saveOrder(order: Omit<Order, "userId" | "userEmail">): Promise<Order> {
  const result = await pool.query(
    `
      INSERT INTO customer_orders (id, customer, phone, product_id, qty, payment, payment_ref, status, total, order_date)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      ON CONFLICT (id) DO UPDATE SET
        customer = EXCLUDED.customer,
        phone = EXCLUDED.phone,
        product_id = EXCLUDED.product_id,
        qty = EXCLUDED.qty,
        payment = EXCLUDED.payment,
        payment_ref = EXCLUDED.payment_ref,
        status = EXCLUDED.status,
        total = EXCLUDED.total,
        order_date = EXCLUDED.order_date
      RETURNING *
    `,
    [order.id, order.customer, order.phone, order.productId, order.qty, order.payment, order.paymentRef || null, order.status, order.total, order.date]
  );
  return rowToOrder(result.rows[0]);
}

export async function deleteOrder(id: string) {
  const result = await pool.query("DELETE FROM customer_orders WHERE id = $1", [id]);
  return (result.rowCount || 0) > 0;
}
