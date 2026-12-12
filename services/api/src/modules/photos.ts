import crypto from "crypto";
import { pool } from "../db/pool";

/** Checks the file's own first bytes, so only real JPEG, PNG or WebP files are stored and served. */
export function decodeImage(dataUrl: string): { contentType: string; bytes: Buffer } | null {
  const match = /^data:image\/[a-z0-9.+-]+;base64,/i.exec(dataUrl);
  if (!match) return null;
  const bytes = Buffer.from(dataUrl.slice(match[0].length), "base64");
  if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return { contentType: "image/jpeg", bytes };
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { contentType: "image/png", bytes };
  if (bytes.toString("latin1", 0, 4) === "RIFF" && bytes.toString("latin1", 8, 12) === "WEBP") return { contentType: "image/webp", bytes };
  return null;
}

export async function savePhoto(contentType: string, image: Buffer, thumbnail: Buffer) {
  const id = crypto.randomUUID();
  await pool.query("INSERT INTO product_photos (id, content_type, image, thumbnail) VALUES ($1, $2, $3, $4)", [
    id,
    contentType,
    image,
    thumbnail
  ]);
  return `/photos/${id}`;
}

export async function getPhoto(id: string, size: "full" | "thumb") {
  const column = size === "thumb" ? "COALESCE(thumbnail, image)" : "image";
  const result = await pool.query<{ content_type: string; bytes: Buffer }>(
    `SELECT content_type, ${column} AS bytes FROM product_photos WHERE id = $1`,
    [id]
  );
  return result.rows[0];
}
