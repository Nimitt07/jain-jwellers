import { Router } from "express";
import { z } from "zod";
import { currentUser, requireAdmin, requireUser, route } from "../middleware/http";
import { deleteOrder, listOrders, placeCustomerOrder, saveOrder } from "../modules/orders";

const customerOrderSchema = z.object({
  customer: z.string().trim().min(1).max(100),
  phone: z.string().trim().min(1).max(30),
  productId: z.string().min(1),
  qty: z.number().int().positive(),
  paymentRef: z.string().trim().min(6, "Enter the UPI transaction ID").max(60)
});

const adminOrderSchema = z.object({
  customer: z.string().min(1),
  phone: z.string(),
  productId: z.string().min(1),
  qty: z.number().int().positive(),
  payment: z.string(),
  paymentRef: z.string().optional(),
  status: z.string().min(1),
  total: z.number().nonnegative(),
  date: z.string()
});

export const ordersRouter = Router();

ordersRouter.get("/", requireUser, route(async (_request, response) => {
  response.json({ orders: await listOrders(currentUser(response)) });
}));

ordersRouter.post("/", requireUser, route(async (request, response) => {
  const result = await placeCustomerOrder(currentUser(response), customerOrderSchema.parse(request.body));
  if ("error" in result) {
    response.status(409).json(result);
    return;
  }
  response.status(201).json(result);
}));

ordersRouter.put("/:id", requireAdmin, route(async (request, response) => {
  response.json({ order: await saveOrder({ ...adminOrderSchema.parse(request.body), id: request.params.id }) });
}));

ordersRouter.delete("/:id", requireAdmin, route(async (request, response) => {
  response.status((await deleteOrder(request.params.id)) ? 204 : 404).send();
}));
