import express, { Router } from "express";
import { z } from "zod";
import { requireAdmin, route } from "../middleware/http";
import { decodeImage, getPhoto, savePhoto } from "../modules/photos";

export const photosRouter = Router();

// The browser shrinks photos before sending them, so 4 MB is plenty. Auth runs before the body is read.
photosRouter.post("/", requireAdmin, express.json({ limit: "4mb" }), route(async (request, response) => {
  const body = z.object({ image: z.string(), thumbnail: z.string() }).parse(request.body);
  const image = decodeImage(body.image);
  const thumbnail = decodeImage(body.thumbnail);
  if (!image || !thumbnail || image.contentType !== thumbnail.contentType) {
    response.status(400).json({ error: "Photos must be JPG, PNG or WebP." });
    return;
  }
  response.status(201).json({ path: await savePhoto(image.contentType, image.bytes, thumbnail.bytes) });
}));

photosRouter.get("/:id", route(async (request, response) => {
  const photo = await getPhoto(request.params.id, request.query.size === "thumb" ? "thumb" : "full");
  if (!photo) {
    response.status(404).json({ error: "Photo not found" });
    return;
  }
  response.set({
    "Content-Type": photo.content_type,
    // A changed photo always gets a new id, so this one can be cached for good.
    "Cache-Control": "public, max-age=31536000, immutable",
    // The website is on a different address from the API and has to be allowed to show the photo.
    "Cross-Origin-Resource-Policy": "cross-origin"
  });
  response.send(photo.bytes);
}));
