import type { Pool, PoolClient } from "pg";
import type { Product } from "@jain-jewellers/shared";
import { pool } from "../db/pool";

function rowToProduct(row: Record<string, unknown>): Product {
  return {
    id: String(row.id),
    name: String(row.name),
    category: row.category as Product["category"],
    subCategory: row.sub_category as Product["subCategory"],
    metal: row.metal as Product["metal"],
    purityKt: Number(row.purity_kt) as Product["purityKt"],
    grossWeight: Number(row.gross_weight),
    netWeight: Number(row.net_weight),
    makingChargePct: Number(row.making_charge_pct),
    labourCharge: Number(row.labour_charge || 0),
    stoneDetails: row.stone_details ? String(row.stone_details) : undefined,
    images: Array.isArray(row.images) ? row.images.map(String) : [],
    stockQty: Number(row.stock_qty),
    hallmarkId: String(row.hallmark_id),
    collectionName: String(row.collection_name),
    occasion: row.occasion as Product["occasion"],
    rating: Number(row.rating),
    popularity: Number(row.popularity),
    description: String(row.description || ""),
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at)
  };
}

export async function listProductsFromDb(): Promise<Product[]> {
  const result = await pool.query("SELECT * FROM admin_products ORDER BY created_at DESC, name ASC");
  return result.rows.map(rowToProduct);
}

export async function getProductFromDb(id: string): Promise<Product | undefined> {
  const result = await pool.query("SELECT * FROM admin_products WHERE id = $1", [id]);
  return result.rows[0] ? rowToProduct(result.rows[0]) : undefined;
}

/** Removes photos that a product stopped using, unless another product still shows them. */
async function deleteUnusedPhotos(images: string[], db: Pool | PoolClient) {
  for (const path of images.filter((image) => image.startsWith("/photos/"))) {
    await db.query(
      "DELETE FROM product_photos WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM admin_products WHERE $2 = ANY(images))",
      [path.slice("/photos/".length), path]
    );
  }
}

export async function upsertProduct(product: Product, db: Pool | PoolClient = pool): Promise<Product> {
  const previous = await db.query<{ images: string[] }>("SELECT images FROM admin_products WHERE id = $1", [product.id]);
  const result = await db.query(
    `
      INSERT INTO admin_products (
        id, name, category, sub_category, metal, purity_kt, gross_weight, net_weight,
        making_charge_pct, labour_charge, stone_details, images, stock_qty, hallmark_id,
        collection_name, occasion, rating, popularity, description, created_at, updated_at
      )
      VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8,
        $9, $10, $11, $12, $13, $14,
        $15, $16, $17, $18, $19, $20, now()
      )
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        category = EXCLUDED.category,
        sub_category = EXCLUDED.sub_category,
        metal = EXCLUDED.metal,
        purity_kt = EXCLUDED.purity_kt,
        gross_weight = EXCLUDED.gross_weight,
        net_weight = EXCLUDED.net_weight,
        making_charge_pct = EXCLUDED.making_charge_pct,
        labour_charge = EXCLUDED.labour_charge,
        stone_details = EXCLUDED.stone_details,
        images = EXCLUDED.images,
        stock_qty = EXCLUDED.stock_qty,
        hallmark_id = EXCLUDED.hallmark_id,
        collection_name = EXCLUDED.collection_name,
        occasion = EXCLUDED.occasion,
        rating = EXCLUDED.rating,
        popularity = EXCLUDED.popularity,
        description = EXCLUDED.description,
        updated_at = now()
      RETURNING *
    `,
    [
      product.id,
      product.name,
      product.category,
      product.subCategory,
      product.metal,
      product.purityKt,
      product.grossWeight,
      product.netWeight,
      product.makingChargePct,
      product.labourCharge || 0,
      product.stoneDetails || null,
      product.images,
      product.stockQty,
      product.hallmarkId,
      product.collectionName,
      product.occasion,
      product.rating,
      product.popularity,
      product.description,
      product.createdAt
    ]
  );

  const removed = (previous.rows[0]?.images || []).filter((image) => !product.images.includes(image));
  await deleteUnusedPhotos(removed, db);
  return rowToProduct(result.rows[0]);
}

export async function deleteProductFromDb(id: string): Promise<boolean> {
  const result = await pool.query<{ images: string[] }>("DELETE FROM admin_products WHERE id = $1 RETURNING images", [id]);
  if (!result.rows[0]) return false;
  await deleteUnusedPhotos(result.rows[0].images, pool);
  return true;
}
