import { Router } from "express";
import { z } from "zod";
import { requireAdmin, route } from "../middleware/http";
import { getPricingRules, setPricingRules } from "../modules/pricing";

const ruleSchema = z.object({
  id: z.string().min(1).max(60),
  category: z.string().trim().min(1, "Every formula needs a category").max(60),
  purity: z.enum(["18", "20", "22", "24", "general"]),
  multiplier: z.number().min(0.5, "The multiplier looks wrong. 1.1 means 10% above the gold rate.").max(5, "The multiplier looks wrong. 1.1 means 10% above the gold rate."),
  labour: z.number().min(0).max(1_000_000),
  gstPct: z.number().min(0).max(28)
});

export const pricingRouter = Router();

// Customers need the formulas to see prices. Only the admin can change them.
pricingRouter.get("/", route(async (_request, response) => {
  response.json({ rules: await getPricingRules() });
}));

pricingRouter.put("/", requireAdmin, route(async (request, response) => {
  const { rules } = z.object({ rules: z.array(ruleSchema).max(500) }).parse(request.body);
  const seen = new Set<string>();
  for (const rule of rules) {
    const key = `${rule.category.toLowerCase()}|${rule.purity}`;
    if (seen.has(key)) {
      response.status(400).json({ error: `${rule.category} has two formulas for ${rule.purity === "general" ? "general" : `${rule.purity}K`}. Remove one.` });
      return;
    }
    seen.add(key);
  }
  response.json({ rules: await setPricingRules(rules) });
}));
