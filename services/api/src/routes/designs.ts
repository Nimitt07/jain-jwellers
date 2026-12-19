import { Router } from "express";
import { z } from "zod";
import { requireAdmin, route } from "../middleware/http";
import { designsReady, findDesigns, hideDesign, isDesignCategory, restoreDesign, searchDesigns } from "../modules/designs";

export const designsRouter = Router();

/** Each visitor may run 12 searches of their own an hour, so nobody can use up the shop's free Unsplash allowance. */
const SEARCHES_PER_HOUR = 12;
const searchesBy = new Map<string, number[]>();

function allowSearch(visitor: string): boolean {
  const hourAgo = Date.now() - 60 * 60 * 1000;
  const recent = (searchesBy.get(visitor) ?? []).filter((time) => time > hourAgo);
  if (recent.length >= SEARCHES_PER_HOUR) return false;
  recent.push(Date.now());
  searchesBy.set(visitor, recent);
  if (searchesBy.size > 5000) searchesBy.clear();
  return true;
}

// Anyone may look: by one of the shop's types of piece, or by their own words about gold jewellery.
designsRouter.get("/", route(async (request, response) => {
  const { category, search, page } = z.object({
    category: z.string().refine(isDesignCategory, "Choose a type of piece").optional(),
    search: z.string().trim().min(2, "Type at least 2 letters").max(40, "Use fewer words").regex(/^[\p{L}\p{N} '-]+$/u, "Use letters and numbers only").optional(),
    page: z.coerce.number().int().min(1).max(20).default(1)
  }).refine((query) => Boolean(query.category) !== Boolean(query.search), "Choose a type of piece or type a search").parse(request.query);
  if (!designsReady()) {
    response.status(503).json({ error: "Design ideas are not set up yet." });
    return;
  }
  try {
    if (search) {
      if (!allowSearch(request.ip ?? "unknown")) {
        response.status(429).json({ error: "That is a lot of searches. Please choose a type of piece, or search again in an hour." });
        return;
      }
      response.json(await searchDesigns(search, page));
      return;
    }
    response.json(await findDesigns(category!, page));
  } catch (error) {
    // Usually the hourly allowance is used up. The page asks the visitor to try again later.
    console.error("Design ideas could not be loaded:", error);
    response.status(503).json({ error: "Design ideas could not be loaded just now. Please try again in a little while." });
  }
}));

const designId = z.object({ id: z.string().regex(/^[\w-]{4,40}$/, "Unknown design") });

// The admin discards a photo for every visitor. Collecting then finds another in its place.
designsRouter.post("/hide", requireAdmin, route(async (request, response) => {
  const { id } = designId.parse(request.body);
  await hideDesign(id);
  response.json({ ok: true });
}));

designsRouter.post("/restore", requireAdmin, route(async (request, response) => {
  const { id } = designId.parse(request.body);
  await restoreDesign(id);
  response.json({ ok: true });
}));
