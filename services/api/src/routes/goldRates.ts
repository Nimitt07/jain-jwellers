import { Router } from "express";
import { z } from "zod";
import { requireAdmin, route } from "../middleware/http";
import { getCurrentGoldRate, overrideGoldRate } from "../modules/goldRates";

const price = z.number().positive("Rates must be more than zero");

export const goldRatesRouter = Router();

goldRatesRouter.get("/current", route(async (request, response) => {
  const city = typeof request.query.city === "string" ? request.query.city : "Mumbai";
  response.json({ rate: await getCurrentGoldRate(city) });
}));

goldRatesRouter.post("/override", requireAdmin, route(async (request, response) => {
  const body = z.object({
    city: z.string().min(1),
    date: z.string(),
    rate22k: price,
    rate24k: price,
    rate20k: price,
    rate18k: price,
    silverRate: price
  }).parse(request.body);

  response.json({ rate: await overrideGoldRate(body) });
}));
