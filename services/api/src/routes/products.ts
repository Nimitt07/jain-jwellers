import { Router } from "express";
import { z } from "zod";
import { requireAdmin, route } from "../middleware/http";
import { deleteProductFromDb, getProductFromDb, listProductsFromDb, upsertProduct } from "../modules/products";

const productSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  category: z.enum(["Gold", "Diamond", "Silver", "Platinum", "Gemstone", "Coins & Bars"]),
  subCategory: z.enum(["Necklaces", "Rings", "Earrings", "Bangles", "Pendants", "Chains", "Nose Pins", "Anklets", "Bracelets", "Mangalsutra", "Men's Jewellery", "Kids' Collection"]),
  metal: z.enum(["gold", "diamond", "silver", "platinum", "gemstone"]),
  purityKt: z.union([z.literal(18), z.literal(20), z.literal(22), z.literal(24), z.literal(925), z.literal(950)]),
  grossWeight: z.number().positive(),
  netWeight: z.number().positive(),
  makingChargePct: z.number().nonnegative(),
  labourCharge: z.number().nonnegative().optional(),
  stoneDetails: z.string().optional(),
  images: z.array(z.string().max(500).regex(/^(\/photos\/|\/images\/|https:\/\/)/, "Please add this photo again")).max(10),
  stockQty: z.number().int().nonnegative(),
  hallmarkId: z.string().min(1),
  collectionName: z.string().min(1),
  occasion: z.enum(["Wedding", "Daily wear", "Festive", "Office", "Gifting"]),
  rating: z.number(),
  popularity: z.number(),
  description: z.string(),
  createdAt: z.string()
});

export const productsRouter = Router();

productsRouter.get("/", route(async (_request, response) => {
  response.json({ products: await listProductsFromDb() });
}));

productsRouter.get("/:id", route(async (request, response) => {
  const product = await getProductFromDb(request.params.id);
  if (!product) {
    response.status(404).json({ error: "Product not found" });
    return;
  }
  response.json({ product });
}));

productsRouter.post("/", requireAdmin, route(async (request, response) => {
  response.status(201).json({ product: await upsertProduct(productSchema.parse(request.body)) });
}));

productsRouter.put("/:id", requireAdmin, route(async (request, response) => {
  const product = productSchema.parse({ ...request.body, id: request.params.id });
  response.json({ product: await upsertProduct(product) });
}));

productsRouter.delete("/:id", requireAdmin, route(async (request, response) => {
  response.status((await deleteProductFromDb(request.params.id)) ? 204 : 404).send();
}));
