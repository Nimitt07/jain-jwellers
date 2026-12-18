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
const DAY = 24 * 60 * 60 * 1000;

/** What Unsplash is asked for each type of piece. Plain words find more, so "gold" is added to each. */
const searches: Record<string, string> = {
  "Necklace": "gold necklace",
  "Haar": "indian gold necklace",
  "Bangles": "gold bangles",
  "Mangalsutra (single)": "mangalsutra",
  "Mangalsutra (double)": "mangalsutra",
  "Mangalsutra guriya (old design)": "mangalsutra",
  "Mangalsutra guriya (new design)": "mangalsutra",
  "Panchali": "indian bridal gold necklace",
  "Earrings": "gold earrings",
  "Jhumke (carry)": "jhumka",
  "Jhumke (katori)": "jhumka",
  "Jhumke (double katori)": "jhumka",
  "Jhumke (triple katori)": "jhumka",
  "Tops": "gold stud earrings",
  "Ring (men)": "men gold ring",
  "Ring (women)": "gold ring",
  "Haaya": "gold choker necklace",
  "Putli": "gold coin necklace",
  "Nose nath": "nose ring gold",
  "Nose kate": "gold nose pin",
  "Bendi": "maang tikka"
};

/** Photos whose description says they are not gold jewellery a shop would show. Anything else the admin can hide. */
const offTopic = /\b(silver|platinum|turquoise|snake|skull|masonic|tattoo|face paint|paint|shirt|pants|jeans|dress|car|food|fruit|cat|dog|statue|watch|coin purse|toy|cake)s?\b/i;

const cache = new Map<string, { at: number; items: Design[]; more: boolean; total: number }>();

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

/** One page of designs for a type of piece. Each page is asked of Unsplash at most once a day. */
export async function findDesigns(category: string, page: number): Promise<{ items: Design[]; more: boolean; total: number }> {
  const query = searches[category] ?? category;
  const key = `${query}|${page}`;
  const saved = cache.get(key);
  let found = saved && Date.now() - saved.at < DAY ? saved : undefined;

  if (!found) {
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
    found = { at: Date.now(), items, more: page < Math.min(data.total_pages, MAX_PAGE), total: data.total };
    cache.set(key, found);
  }

  const hidden = new Set(await hiddenDesigns());
  return { items: found.items.filter((item) => !hidden.has(item.id)), more: found.more, total: found.total };
}
