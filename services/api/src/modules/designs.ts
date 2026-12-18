import { shopCategories } from "@jain-jewellers/shared";
import { env } from "../config/env";
import { pool } from "../db/pool";

/** One photo from Unsplash. The site must show it from Unsplash's own address and credit the photographer. */
export type Design = {
  id: string;
  alt: string;
  thumb: string;
  full: string;
  color: string;
  photographer: string;
  photographerUrl: string;
  photoUrl: string;
};

const REFERRAL = "utm_source=jain_jewellers&utm_medium=referral";
const PER_PAGE = 30; // The most Unsplash gives in one search.
const MAX_PAGE = 20;

/**
 * What Unsplash is asked for each type of piece. Several words find more photos and give each variety its own;
 * Unsplash does not know words like "katori", so those varieties use nearby words.
 */
const searches: Record<string, string[]> = {
  "Necklace": ["gold necklace", "gold pendant necklace"],
  "Haar": ["indian gold necklace", "gold haar"],
  "Bangles": ["gold bangles", "gold kada"],
  "Mangalsutra (single)": ["mangalsutra", "black bead necklace", "gold pendant necklace"],
  "Mangalsutra (double)": ["mangalsutra", "black beads gold necklace", "layered gold necklace"],
  "Mangalsutra guriya (old design)": ["mangalsutra", "antique gold pendant", "indian wedding jewellery"],
  "Mangalsutra guriya (new design)": ["mangalsutra", "minimal gold pendant", "black bead necklace"],
  "Panchali": ["indian bridal gold necklace", "layered gold necklace"],
  "Earrings": ["gold earrings", "gold drop earrings"],
  "Jhumke (carry)": ["jhumka", "gold jhumka"],
  "Jhumke (katori)": ["jhumka earrings", "gold bell earrings"],
  "Jhumke (double katori)": ["temple jhumka", "indian gold earrings"],
  "Jhumke (triple katori)": ["indian earrings", "bridal jhumka", "kundan earrings"],
  "Tops": ["gold stud earrings", "stud earrings"],
  "Ring (men)": ["men gold ring", "signet ring"],
  "Ring (women)": ["gold ring", "gold solitaire ring"],
  "Haaya": ["gold choker necklace", "choker necklace"],
  "Putli": ["gold coin necklace", "coin necklace"],
  "Nose nath": ["nose ring gold", "nath"],
  "Nose kate": ["gold nose pin", "nose stud"],
  "Bendi": ["maang tikka", "indian bridal headpiece", "matha patti"]
};

/** Photos whose description says they are not gold jewellery a shop would show. Anything else the admin can hide. */
const offTopic = /\b(silver|platinum|turquoise|snake|skull|masonic|tattoo|face paint|paint|shirt|pants|jeans|dress|car|food|fruit|cat|dog|statue|watch|coin purse|toy|cake)s?\b/i;

type Found = { items: Design[]; more: boolean; total: number };

export const designsReady = () => Boolean(env.UNSPLASH_ACCESS_KEY);
export const isDesignCategory = (category: string) => (shopCategories as readonly string[]).includes(category);

export async function hiddenDesigns(): Promise<string[]> {
  const result = await pool.query<{ items: string[] }>("SELECT items FROM admin_data WHERE module = 'designs-hidden'");
  return result.rows[0]?.items ?? [];
}

export async function hideDesign(id: string): Promise<void> {
  const hidden = new Set(await hiddenDesigns());
  hidden.add(id);
  await pool.query(
    `INSERT INTO admin_data (module, items, updated_at) VALUES ('designs-hidden', $1::jsonb, now())
     ON CONFLICT (module) DO UPDATE SET items = EXCLUDED.items, updated_at = now()`,
    [JSON.stringify([...hidden])]
  );
}

type UnsplashPhoto = {
  id: string;
  alt_description: string | null;
  color: string | null;
  premium?: boolean;
  plus?: boolean;
  urls: { raw: string; small: string; regular: string };
  links: { html: string };
  user: { name: string; links: { html: string } };
};

/** One page of one search, from the database if it was asked of Unsplash in the last day. */
async function searchPage(query: string, page: number): Promise<Found> {
  const key = `${query}|${page}`;
  const saved = await pool.query<{ result: Found }>("SELECT result FROM design_searches WHERE search = $1 AND saved_at > now() - interval '1 day'", [key]);
  if (saved.rows[0]) return saved.rows[0].result;

  const url = new URL("https://api.unsplash.com/search/photos");
  url.search = new URLSearchParams({ query, page: String(page), per_page: String(PER_PAGE), content_filter: "high" }).toString();
  const response = await fetch(url, { headers: { Authorization: `Client-ID ${env.UNSPLASH_ACCESS_KEY}`, "Accept-Version": "v1" } });
  if (!response.ok) throw new Error(`Unsplash answered ${response.status}`);
  const data = await response.json() as { total: number; total_pages: number; results: UnsplashPhoto[] };
  const items = data.results
    // Unsplash+ photos are paid. Only the free ones may be shown.
    .filter((photo) => !photo.premium && !photo.plus && !photo.urls.raw.includes("plus.unsplash.com"))
    .filter((photo) => !offTopic.test(photo.alt_description ?? ""))
    .map((photo) => ({
      id: photo.id,
      alt: photo.alt_description ?? "Jewellery design",
      thumb: photo.urls.small,
      full: photo.urls.regular,
      color: photo.color ?? "#1a2026",
      photographer: photo.user.name,
      photographerUrl: `${photo.user.links.html}?${REFERRAL}`,
      photoUrl: `${photo.links.html}?${REFERRAL}`
    }));
  const found = { items, more: page < Math.min(data.total_pages, MAX_PAGE), total: data.total };
  await pool.query(
    `INSERT INTO design_searches (search, result, saved_at) VALUES ($1, $2::jsonb, now())
     ON CONFLICT (search) DO UPDATE SET result = EXCLUDED.result, saved_at = now()`,
    [key, JSON.stringify(found)]
  );
  return found;
}

/** One page of designs for a type of piece: the same page of each of its searches, taken in turn. */
export async function findDesigns(category: string, page: number): Promise<Found> {
  return combine(searches[category] ?? [category], page);
}

/**
 * A visitor's own words, kept to jewellery. Words that already name a piece are searched as they are;
 * other words are searched with "jewelry" and with "necklace", so "peacock" finds peacock jewellery, not birds.
 */
export function searchWords(text: string): string[] {
  const words = text.toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, " ").replace(/\s+/g, " ").trim();
  if (/jewel|necklace|ring|bangle|earring|jhum|chain|pendant|mangal|tikka|nath|choker|kada/.test(words)) return [words];
  return [`${words} jewelry`, `${words} necklace`];
}

export async function searchDesigns(text: string, page: number): Promise<Found> {
  return combine(searchWords(text), page);
}

async function combine(queries: string[], page: number): Promise<Found> {
  const answers = await Promise.allSettled(queries.map((query) => searchPage(query, page)));
  const found = answers.flatMap((answer) => (answer.status === "fulfilled" ? [answer.value] : []));
  if (!found.length) throw (answers[0] as PromiseRejectedResult).reason;

  const hidden = new Set(await hiddenDesigns());
  const seen = new Set<string>();
  const items: Design[] = [];
  for (let index = 0; found.some((result) => index < result.items.length); index += 1) {
    for (const result of found) {
      const item = result.items[index];
      if (item && !hidden.has(item.id) && !seen.has(item.id)) {
        seen.add(item.id);
        items.push(item);
      }
    }
  }
  return { items, more: found.some((result) => result.more), total: found.reduce((sum, result) => sum + result.total, 0) };
}
