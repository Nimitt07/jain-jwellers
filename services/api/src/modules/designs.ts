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
 * What Unsplash is asked for each type of piece: words a shop would use for plain gold pieces.
 * Unsplash does not know words like "katori", so those varieties use nearby words.
 */
const searches: Record<string, string[]> = {
  "Necklace": ["gold necklace", "gold chain necklace", "gold pendant"],
  "Haar": ["indian gold necklace", "gold temple necklace", "gold haar"],
  "Bangles": ["gold bangles", "gold bangle", "gold kada"],
  "Mangalsutra (single)": ["mangalsutra", "black bead gold necklace", "gold pendant"],
  "Mangalsutra (double)": ["mangalsutra", "black beads gold necklace", "layered gold necklace"],
  "Mangalsutra guriya (old design)": ["mangalsutra", "antique gold pendant", "gold pendant"],
  "Mangalsutra guriya (new design)": ["mangalsutra", "minimal gold pendant", "gold pendant"],
  "Panchali": ["layered gold necklace", "indian gold necklace"],
  "Earrings": ["gold earrings", "gold drop earrings", "gold hoop earrings"],
  "Jhumke (carry)": ["gold jhumka", "jhumka", "gold jhumka earrings"],
  "Jhumke (katori)": ["gold jhumka", "jhumka earrings", "gold bell earrings"],
  "Jhumke (double katori)": ["gold jhumka", "temple jhumka", "indian gold earrings"],
  "Jhumke (triple katori)": ["gold jhumka", "jhumka", "indian gold earrings"],
  "Tops": ["gold stud earrings", "gold studs", "gold earrings"],
  "Ring (men)": ["men gold ring", "gold signet ring", "gold band ring"],
  "Ring (women)": ["gold ring", "plain gold ring", "gold band"],
  "Haaya": ["gold choker necklace", "gold choker"],
  "Putli": ["gold coin necklace", "gold coin pendant"],
  "Nose nath": ["gold nose ring", "nath"],
  "Nose kate": ["gold nose pin", "gold nose stud"],
  "Bendi": ["gold maang tikka", "maang tikka", "gold head jewelry"]
};

/** Photos whose description says they are not gold jewellery a shop would show. Anything else the admin can hide. */
const offTopic = /\b(silver|platinum|turquoise|snake|skull|masonic|tattoo|face paint|paint|shirt|pants|jeans|dress|car|food|fruit|cat|dog|bird|peacock|statue|watch|coin purse|toy|cake|flower|leaves)s?\b/i;

/** Anything on the piece that is not gold: pearls (moti), beads, stones, enamel and so on. */
const notOnlyGold = /\b(pearls?|beads?|beaded|stones?|gems?|gemstones?|diamonds?|crystals?|emeralds?|rub(y|ies)|sapphires?|rhinestones?|zircon|cz|kundan|polki|moti|enamel|meenakari|colou?rful|multi ?colou?red|tassels?|feathers?)\b/i;

/** A person wearing the piece, as in a fashion photo. Hands holding or wearing a piece are fine, as in a shop. */
const person = /\b(woman|women|girl|bride|model|man|men|person|people|lady|portrait|face|wearing|dancer|couple|sari|saree|henna|mehndi|smil\w*)s?\b/i;

/** The kind of piece a photo must show for each type, so a chain is not shown among bangles. */
function pieceKind(category: string): RegExp | undefined {
  if (category.startsWith("Mangalsutra")) return /\b(mangalsutra|necklaces?|chains?|pendants?)\b/;
  if (/^(Necklace|Haar|Panchali|Haaya|Putli)$/.test(category)) return /\b(necklaces?|chains?|pendants?|chokers?|haar|coins?)\b/;
  if (category === "Bangles") return /\b(bangles?|bracelets?|kadas?|cuffs?)\b/;
  if (/^(Earrings|Tops)$/.test(category) || category.startsWith("Jhumke")) return /\b(earrings?|jhumk\w*|studs?|hoops?)\b/;
  if (category.startsWith("Ring")) return /\b(rings?|bands?)\b/;
  if (category.startsWith("Nose")) return /\b(nose|nath|rings?|studs?)\b/;
  if (category === "Bendi") return /\b(tikka|maang|head\w*|forehead)\b/;
  return undefined;
}

/**
 * Whether a photo looks like a plain gold piece shown in a shop: its description says gold, and names
 * no pearls, beads, stones or colours, and no person unless only a hand is shown. A mangalsutra may have black beads.
 */
export function looksLikeShopGold(text: string, category?: string): boolean {
  let about = text.toLowerCase();
  if (category?.startsWith("Mangalsutra")) about = about.replace(/\bblack (beads?|beaded)\b/g, "black");
  if (!/\b(gold|golden)\b/.test(about)) return false;
  const kind = category ? pieceKind(category) : undefined;
  if (kind && !kind.test(about)) return false;
  if (offTopic.test(about) || notOnlyGold.test(about)) return false;
  // "Red and gold earrings": another colour on the piece. A mangalsutra may be black and gold.
  const colours = category?.startsWith("Mangalsutra") ? "red|pink|green|blue|purple|white" : "red|pink|green|blue|purple|white|black";
  if (new RegExp(`\\b(${colours})(,| and| &)? gold\\b|\\bgold (and|&) (${colours})\\b`).test(about)) return false;
  // "A woman's hand holding gold bangles" is a hand, as in a shop; "a woman wearing gold jewelry" is not.
  about = about.replace(/\b(a |the )?(woman|man|person|lady|girl)'?s hands?\b/g, "hand");
  if (person.test(about)) return false;
  return true;
}

type Found = { items: Design[]; more: boolean; total: number };
/** A photo as saved, with the descriptions used to decide whether to show it. */
type Saved = Design & { about: string };
type SavedPage = { items: Saved[]; more: boolean; total: number };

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
  description: string | null;
  color: string | null;
  premium?: boolean;
  plus?: boolean;
  urls: { raw: string; small: string; regular: string };
  links: { html: string };
  user: { name: string; links: { html: string } };
};

/** One page of one search, from the database if it was asked of Unsplash in the last day. */
async function searchPage(query: string, page: number): Promise<SavedPage> {
  const key = `v2|${query}|${page}`;
  const saved = await pool.query<{ result: SavedPage }>("SELECT result FROM design_searches WHERE search = $1 AND saved_at > now() - interval '1 day'", [key]);
  if (saved.rows[0]) return saved.rows[0].result;

  const url = new URL("https://api.unsplash.com/search/photos");
  url.search = new URLSearchParams({ query, page: String(page), per_page: String(PER_PAGE), content_filter: "high" }).toString();
  const response = await fetch(url, { headers: { Authorization: `Client-ID ${env.UNSPLASH_ACCESS_KEY}`, "Accept-Version": "v1" } });
  if (!response.ok) throw new Error(`Unsplash answered ${response.status}`);
  const data = await response.json() as { total: number; total_pages: number; results: UnsplashPhoto[] };
  const items = data.results
    // Unsplash+ photos are paid. Only the free ones may be shown.
    .filter((photo) => !photo.premium && !photo.plus && !photo.urls.raw.includes("plus.unsplash.com"))
    .map((photo) => ({
      id: photo.id,
      about: `${photo.alt_description ?? ""} ${photo.description ?? ""}`.trim(),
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
  return combine(searches[category] ?? [category], page, category);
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

async function combine(queries: string[], page: number, category?: string): Promise<Found> {
  const answers = await Promise.allSettled(queries.map((query) => searchPage(query, page)));
  const found = answers.flatMap((answer) => (answer.status === "fulfilled" ? [answer.value] : []));
  if (!found.length) throw (answers[0] as PromiseRejectedResult).reason;

  const hidden = new Set(await hiddenDesigns());
  const seen = new Set<string>();
  const items: Design[] = [];
  for (let index = 0; found.some((result) => index < result.items.length); index += 1) {
    for (const result of found) {
      const item = result.items[index];
      if (item && !hidden.has(item.id) && !seen.has(item.id) && looksLikeShopGold(item.about, category)) {
        seen.add(item.id);
        const { about: _about, ...design } = item;
        items.push(design);
      }
    }
  }
  return { items, more: found.some((result) => result.more), total: found.reduce((sum, result) => sum + result.total, 0) };
}
