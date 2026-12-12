import { Router } from "express";
import { z } from "zod";
import { requireAdmin, route } from "../middleware/http";
import { adminDataModules, getAdminData, setAdminData } from "../modules/adminData";

const moduleSchema = z.enum(adminDataModules);
const itemsSchema = z.object({
  items: z.array(z.record(z.unknown()))
});

export const adminDataRouter = Router();

// Showroom addresses are for customers. Everything else here holds customer or business records.
adminDataRouter.get("/showrooms", route(async (_request, response) => {
  response.json({ items: await getAdminData("showrooms") });
}));

adminDataRouter.use(requireAdmin);

adminDataRouter.get("/:module", route(async (request, response) => {
  response.json({ items: await getAdminData(moduleSchema.parse(request.params.module)) });
}));

adminDataRouter.put("/:module", route(async (request, response) => {
  const module = moduleSchema.parse(request.params.module);
  const body = itemsSchema.parse(request.body);
  response.json({ items: await setAdminData(module, body.items) });
}));
