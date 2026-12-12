import { api, API_BASE_URL } from "./api";

export type PreparedPhoto = { image: string; thumbnail: string };

const FULL_SIZE = 1600;
const THUMBNAIL_SIZE = 320;

/** Shrinks a phone or camera photo in the browser. Redrawing it also drops hidden details such as GPS location. */
export async function preparePhoto(file: File): Promise<PreparedPhoto> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error(`"${file.name}" could not be opened. Save it as JPG or PNG and try again (iPhone HEIC photos need this).`);
  }
  const photo = { image: draw(bitmap, FULL_SIZE), thumbnail: draw(bitmap, THUMBNAIL_SIZE) };
  bitmap.close();
  return photo;
}

function draw(bitmap: ImageBitmap, maxSide: number) {
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d")!;
  // JPG has no transparency, and cut-out photos would otherwise get a black background.
  context.fillStyle = "#FFFFFF";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.85);
}

export async function uploadPhoto(photo: PreparedPhoto) {
  return (await api<{ path: string }>("/photos", { method: "POST", body: photo })).path;
}

/** Sample products point at /images/products/ files that were never added, so those do not count as photos. */
export const isRealPhoto = (image: string) => /^(\/photos\/|https:\/\/|data:image\/)/.test(image);

export function photoUrl(image: string, size: "thumb" | "full") {
  return image.startsWith("/photos/") ? `${API_BASE_URL}${image}${size === "thumb" ? "?size=thumb" : ""}` : image;
}
