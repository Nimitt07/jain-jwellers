import { Router } from "express";
import { z } from "zod";
import { requireAdmin, route } from "../middleware/http";
import { designsReady, findDesigns, hideDesign, isDesignCategory } from "../modules/designs";

export const designsRouter = Router();

// Anyone may look. Only the shop's own categories can be searched, so visitors cannot use up the free allowance.
designsRouter.get("/", route(async (request, response) => {
  const { category, page } = z.object({
    category: z.string().refine(isDesignCategory, "Choose a type of piece"),
    page: z.coerce.number().int().min(1).max(20).default(1)
  }).parse(request.query);
  if (!designsReady()) {
    response.status(503).json({ error: "Design ideas are not set up yet." });
    return;
  }
  try {
    response.json(await findDesigns(category, page));
  } catch (error) {
    // Usually the hourly allowance is used up. The page asks the visitor to try again later.
    console.error("Design ideas could not be loaded:", error);
    response.status(503).json({ error: "Design ideas could not be loaded just now. Please try again in a little while." });
  }
}));

designsRouter.post("/hide", requireAdmin, route(async (request, response) => {
  const { id } = z.object({ id: z.string().regex(/^[\w-]{4,40}$/, "Unknown design") }).parse(request.body);
  await hideDesign(id);
  response.json({ ok: true });
}));
