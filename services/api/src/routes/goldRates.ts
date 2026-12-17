import { Router } from "express";
import { z } from "zod";
import { requireAdmin, route } from "../middleware/http";
import { getCurrentGoldRate, overrideGoldRate } from "../modules/goldRates";

// Rates are stored per gram. These limits catch a rate per 10 g or per kg typed by mistake.
const gold = z.number().min(1000, "A gold rate per gram looks too low").max(50000, "That is more than ₹50,000 per gram of gold. Enter the rate per 10 g in the form, not per gram.");
const silver = z.number().min(10, "A silver rate per gram looks too low").max(1000, "That is more than ₹1,000 per gram of silver. Enter the rate per kg in the form, not per gram.");

export const goldRatesRouter = Router();

goldRatesRouter.get("/current", route(async (request, response) => {
  const city = typeof request.query.city === "string" ? request.query.city : "Mumbai";
  response.json({ rate: await getCurrentGoldRate(city) });
}));

goldRatesRouter.post("/override", requireAdmin, route(async (request, response) => {
  const body = z.object({
    city: z.string().min(1),
    date: z.string(),
    rate22k: gold,
    rate24k: gold,
    rate20k: gold,
    rate18k: gold,
    silverRate: silver
  }).parse(request.body);

  response.json({ rate: await overrideGoldRate(body) });
}));
