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
/** The most photos kept for one type of piece. */
export const COLLECTION_SIZE = 100;
/** Unsplash pages read for one search before giving up on it. */
const LAST_PAGE = 30;
/** Requests left in Unsplash's hourly allowance that collecting leaves for visitors' searches. */
const KEEP_FOR_VISITORS = 15;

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
  "Jhumke (carry)": ["gold jhumka", "jhumka", "gold jhumka earrings", "gold bell earrings", "temple earrings"],
  "Jhumke (katori)": ["gold jhumka", "jhumka earrings", "gold bell earrings", "gold chandbali", "temple earrings"],
  "Jhumke (double katori)": ["gold jhumka", "temple jhumka", "indian gold earrings", "gold bell earrings", "layered gold earrings"],
  "Jhumke (triple katori)": ["gold jhumka", "jhumka", "indian gold earrings", "gold bell earrings", "long gold earrings"],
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

/** Requests Unsplash will still answer this hour, from its last answer. Unknown until the first one. */
let allowanceLeft = Number.POSITIVE_INFINITY;
let allowanceSeenAt = 0;

function allowanceFor(spare: number): boolean {
  // Unsplash's allowance starts again each hour.
  if (Date.now() - allowanceSeenAt > 60 * 60 * 1000) allowanceLeft = Number.POSITIVE_INFINITY;
  return allowanceLeft > spare;
}

/** One page of one Unsplash search, asked now. Only the free photos are kept. */
async function askUnsplash(query: string, page: number): Promise<SavedPage & { lastPage: number }> {
  const url = new URL("https://api.unsplash.com/search/photos");
  url.search = new URLSearchParams({ query, page: String(page), per_page: String(PER_PAGE), content_filter: "high" }).toString();
  const response = await fetch(url, { headers: { Authorization: `Client-ID ${env.UNSPLASH_ACCESS_KEY}`, "Accept-Version": "v1" } });
  const left = Number(response.headers.get("x-ratelimit-remaining"));
  if (Number.isFinite(left) && response.headers.has("x-ratelimit-remaining")) {
    allowanceLeft = left;
    allowanceSeenAt = Date.now();
  }
  if (!response.ok) {
    if (response.status === 403 || response.status === 429) {
      allowanceLeft = 0;
      allowanceSeenAt = Date.now();
    }
    throw new Error(`Unsplash answered ${response.status}`);
  }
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
  return { items, more: page < Math.min(data.total_pages, MAX_PAGE), total: data.total, lastPage: data.total_pages };
}

/** One page of a visitor's search, from the database if it was asked of Unsplash in the last day. */
async function searchPage(query: string, page: number): Promise<SavedPage> {
  const key = `v2|${query}|${page}`;
  const saved = await pool.query<{ result: SavedPage }>("SELECT result FROM design_searches WHERE search = $1 AND saved_at > now() - interval '1 day'", [key]);
  if (saved.rows[0]) return saved.rows[0].result;
  const { lastPage: _lastPage, ...found } = await askUnsplash(query, page);
  await pool.query(
    `INSERT INTO design_searches (search, result, saved_at) VALUES ($1, $2::jsonb, now())
     ON CONFLICT (search) DO UPDATE SET result = EXCLUDED.result, saved_at = now()`,
    [key, JSON.stringify(found)]
  );
  return found;
}

/** The photos kept for a type of piece that still pass the checks and were not discarded, oldest first. */
async function keptDesigns(category: string): Promise<Design[]> {
  const [rows, hidden] = await Promise.all([
    pool.query<{ item: Saved }>("SELECT item FROM design_collection WHERE category = $1 ORDER BY added_at, id", [category]),
    hiddenDesigns()
  ]);
  const skip = new Set(hidden);
  return rows.rows
    .map((row) => row.item)
    .filter((item) => !skip.has(item.id) && looksLikeShopGold(item.about, category))
    .slice(0, COLLECTION_SIZE)
    .map(({ about: _about, ...design }) => design);
}

/** Whether every search for a type of piece has been read to the end. */
async function searchedOut(category: string): Promise<boolean> {
  const queries = searches[category] ?? [category];
  const done = await pool.query<{ count: string }>("SELECT count(*) FROM design_progress WHERE category = $1 AND done AND query = ANY($2)", [category, queries]);
  return Number(done.rows[0].count) >= queries.length;
}

const collecting = new Set<string>();

/**
 * Reads one more Unsplash page for a type of piece and keeps its good photos, up to 100.
 * Each search is read in turn, from where it stopped. Returns false when there was nothing to do.
 */
export async function collectMore(category: string, spare = KEEP_FOR_VISITORS): Promise<boolean> {
  if (!designsReady() || collecting.has(category) || !allowanceFor(spare)) return false;
  collecting.add(category);
  try {
    const queries = searches[category] ?? [category];
    const progress = await pool.query<{ query: string; next_page: number; done: boolean }>(
      "SELECT query, next_page, done FROM design_progress WHERE category = $1", [category]
    );
    const state = new Map(progress.rows.map((row) => [row.query, row]));
    const next = queries
      .map((query) => ({ query, page: state.get(query)?.next_page ?? 1, done: state.get(query)?.done ?? false }))
      .filter((item) => !item.done)
      .sort((a, b) => a.page - b.page)[0];
    if (!next) return false;
    if ((await keptDesigns(category)).length >= COLLECTION_SIZE) return false;

    const found = await askUnsplash(next.query, next.page);
    const hidden = new Set(await hiddenDesigns());
    for (const item of found.items) {
      if (hidden.has(item.id) || !looksLikeShopGold(item.about, category)) continue;
      await pool.query(
        "INSERT INTO design_collection (category, id, item) VALUES ($1, $2, $3::jsonb) ON CONFLICT DO NOTHING",
        [category, item.id, JSON.stringify(item)]
      );
    }
    const done = next.page >= Math.min(found.lastPage, LAST_PAGE);
    await pool.query(
      `INSERT INTO design_progress (category, query, next_page, done) VALUES ($1, $2, $3, $4)
       ON CONFLICT (category, query) DO UPDATE SET next_page = EXCLUDED.next_page, done = EXCLUDED.done`,
      [category, next.query, next.page + 1, done]
    );
    return true;
  } finally {
    collecting.delete(category);
  }
}

/** The type of piece with the fewest photos that can still get more, if any. */
async function neediest(): Promise<string | undefined> {
  const counts = await pool.query<{ category: string; count: string }>("SELECT category, count(*) FROM design_collection GROUP BY category");
  const have = new Map(counts.rows.map((row) => [row.category, Number(row.count)]));
  const order = [...shopCategories].sort((a, b) => (have.get(a) ?? 0) - (have.get(b) ?? 0));
  for (const category of order) {
    if ((have.get(category) ?? 0) >= COLLECTION_SIZE) continue;
    if (!(await searchedOut(category))) return category;
  }
  return undefined;
}

/**
 * While the server is awake, collects one Unsplash page about every 80 seconds for the type of piece
 * with the fewest photos, and stops for the hour when the allowance runs low, leaving some for visitors.
 */
export function startCollecting(): void {
  if (!designsReady()) return;
  const step = async () => {
    try {
      const category = await neediest();
      if (category) await collectMore(category);
    } catch (error) {
      console.error("Collecting design ideas:", error);
    }
  };
  setTimeout(() => void step(), 20_000);
  setInterval(() => void step(), 80_000).unref();
}

const SHOWN_PER_PAGE = 30;

/**
 * One page of the photos kept for a type of piece. When the page has fewer than it could and more can
 * be collected, one more Unsplash page is read first, so a new type of piece does not start empty.
 */
export async function findDesigns(category: string, page: number): Promise<Found & { kept: number; collecting: boolean }> {
  let kept = await keptDesigns(category);
  if (kept.length < Math.min(page * SHOWN_PER_PAGE, COLLECTION_SIZE) && !(await searchedOut(category))) {
    // A visitor is waiting, so this may use more of the allowance than collecting in the background does.
    if (await collectMore(category, 3).catch(() => false)) kept = await keptDesigns(category);
  }
  const collecting = kept.length < COLLECTION_SIZE && !(await searchedOut(category));
  const items = kept.slice((page - 1) * SHOWN_PER_PAGE, page * SHOWN_PER_PAGE);
  return { items, more: page * SHOWN_PER_PAGE < kept.length, total: kept.length, kept: kept.length, collecting };
}

/** Takes back a discarded photo. */
export async function restoreDesign(id: string): Promise<void> {
  const hidden = (await hiddenDesigns()).filter((item) => item !== id);
  await pool.query("UPDATE admin_data SET items = $1::jsonb, updated_at = now() WHERE module = 'designs-hidden'", [JSON.stringify(hidden)]);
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
