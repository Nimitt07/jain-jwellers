import cors from "cors";
import express from "express";
import helmet from "helmet";
import { ZodError } from "zod";
import { adminDataRouter } from "./routes/adminData";
import { authRouter } from "./routes/auth";
import { catalogueRouter } from "./routes/catalogue";
import { designsRouter } from "./routes/designs";
import { goldRatesRouter } from "./routes/goldRates";
import { healthRouter } from "./routes/health";
import { ordersRouter } from "./routes/orders";
import { photosRouter } from "./routes/photos";
import { pricingRouter } from "./routes/pricing";
import { productsRouter } from "./routes/products";

export const app = express();

// The host's proxy sits in front of the API. Use the visitor's address, not the proxy's.
app.set("trust proxy", 1);
app.use(helmet());
// Sign-in uses a token sent by our own code, not cookies, so other sites cannot act as a signed-in user.
app.use(cors());

app.use("/photos", photosRouter);
app.use(express.json({ limit: "1mb" }));
app.use("/health", healthRouter);
app.use("/auth", authRouter);
app.use("/catalogue", catalogueRouter);
app.use("/gold-rates", goldRatesRouter);
app.use("/admin-data", adminDataRouter);
app.use("/orders", ordersRouter);
app.use("/products", productsRouter);
app.use("/pricing", pricingRouter);
app.use("/designs", designsRouter);

app.use((error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
  if (error instanceof ZodError) {
    response.status(400).json({ error: error.issues[0]?.message || "Invalid request" });
    return;
  }
  // Errors from reading the request, such as broken JSON or a file that is too large.
  const status = (error as { status?: number } | null)?.status;
  if (status && status >= 400 && status < 500) {
    response.status(status).json({ error: status === 413 ? "This file is too large." : "Invalid request" });
    return;
  }
  console.error(error);
  response.status(500).json({ error: "Internal server error" });
});
