import type { Product } from "@jain-jewellers/shared";
import { isRealPhoto, photoUrl } from "./photos";

type Palette = { light: string; base: string; dark: string; deep: string };

const GOLD: Palette = { light: "#FFF3C4", base: "#E2B04A", dark: "#8A5A14", deep: "#3A2407" };
const SILVER: Palette = { light: "#FFFFFF", base: "#C3CCD5", dark: "#66717D", deep: "#22282F" };
const PLATINUM: Palette = { light: "#FFFFFF", base: "#AEB9C6", dark: "#566270", deep: "#1D242C" };

const drawings = new Map<string, string>();

export function getProductImage(product: Product, size: "thumb" | "full" = "full") {
  const photo = product.images.find(isRealPhoto);
  return photo ? photoUrl(photo, size) : referencePhoto(product) ?? productDrawing(product);
}

/**
 * A free-licence photo of a similar gold design (see public/reference/CREDITS.txt), used until the shop
 * adds its own photo. It is not the shop's piece, so the site labels it "Design for reference".
 */
export function referencePhoto(product: Product): string | null {
  if (product.metal !== "gold" || product.images.some(isRealPhoto)) return null;
  const name = product.subCategory.toLowerCase();
  const file =
    /guriya|panchali|putli|nose|bendi/.test(name) ? null
    : /mangal/.test(name) ? "mangalsutra"
    : /jhum/.test(name) ? "jhumke"
    : /^tops/.test(name) ? "tops"
    : /earring/.test(name) ? "earrings"
    : /ring \(men\)/.test(name) ? "ring-men"
    : /^rings?\b|ring \(women\)/.test(name) ? "ring-women"
    : /bangle/.test(name) ? "bangles"
    : /haaya/.test(name) ? "haaya"
    : /haar/.test(name) ? "haar"
    : /^necklace/.test(name) ? "necklace"
    : null;
  return file ? `/reference/${file}.jpg` : null;
}

export function purityLabel(product: Pick<Product, "purityKt">) {
  return product.purityKt >= 900 ? `${product.purityKt} fine` : `${product.purityKt}K`;
}

function drawingKind(category: string) {
  const name = category.toLowerCase();
  if (/ring/.test(name)) return name.includes("men") && !name.includes("women") ? "Men's Jewellery" : "Rings";
  if (/bangle|kada|bracelet/.test(name)) return "Bangles";
  if (/mangal|guriya/.test(name)) return "Mangalsutra";
  if (/necklace|haar|panchali|haaya|putli|chain/.test(name)) return "Necklaces";
  if (/nose|bendi/.test(name)) return "Nose Pins";
  if (/ear|jhum|tops/.test(name)) return "Earrings";
  return category;
}

/** A drawing that stands in until the shop adds photos. Pieces of the same kind share one. */
export function productDrawing(product: Product) {
  const key = [product.category, product.subCategory, product.metal].join("|");
  const saved = drawings.get(key);
  if (saved) return saved;

  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 640;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  const metal = product.metal === "silver" ? SILVER : product.metal === "platinum" ? PLATINUM : GOLD;
  const stone = product.category === "Gemstone" ? "#1FA37A" : "#E9F5FF";

  const ground = ctx.createRadialGradient(250, 190, 20, 320, 320, 460);
  ground.addColorStop(0, "#4A525C");
  ground.addColorStop(0.5, "#262C33");
  ground.addColorStop(1, "#12161A");
  ctx.fillStyle = ground;
  ctx.fillRect(0, 0, 640, 640);
  // Armour plates behind the piece.
  ctx.fillStyle = "rgba(255,255,255,.035)";
  polygon(ctx, [[0, 0], [250, 0], [90, 640], [0, 640]]);
  ctx.fill();
  ctx.fillStyle = "rgba(0,0,0,.16)";
  polygon(ctx, [[470, 0], [640, 0], [640, 640], [330, 640]]);
  ctx.fill();

  ctx.shadowColor = "rgba(0,0,0,.55)";
  ctx.shadowBlur = 34;
  ctx.shadowOffsetY = 26;

  const kind = drawingKind(product.subCategory);
  if (product.category === "Coins & Bars") {
    disc(ctx, 320, 310, 170, metal);
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = metal.dark;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(320, 310, 142, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = metal.deep;
    ctx.font = "700 96px Georgia, serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("JJ", 320, 316);
  } else if (kind === "Rings" || kind === "Men's Jewellery") {
    tube(ctx, metal, 46, () => ctx.ellipse(320, 375, 140, 132, 0, 0, Math.PI * 2));
    if (kind === "Rings" && product.category !== "Platinum") {
      gem(ctx, 320, 205, 76, stone);
    } else if (kind === "Rings") {
      tube(ctx, GOLD, 12, () => ctx.ellipse(320, 375, 140, 132, 0, 0, Math.PI * 2));
    } else {
      ctx.fillStyle = sheen(ctx, 220, 170, 420, 290, metal);
      polygon(ctx, [[250, 180], [390, 180], [428, 220], [390, 290], [250, 290], [212, 220]]);
      ctx.fill();
    }
  } else if (kind === "Necklaces" || kind === "Mangalsutra") {
    tube(ctx, metal, 14, () => ctx.ellipse(320, 130, 220, 290, 0, 0.1 * Math.PI, 0.9 * Math.PI));
    for (let index = 0; index <= 12; index += 1) {
      const angle = Math.PI * (0.14 + (0.72 * index) / 12);
      const beads = kind === "Mangalsutra" && index % 3 !== 0 ? { light: "#8C96A1", base: "#22272D", dark: "#0B0D10", deep: "#000000" } : metal;
      disc(ctx, 320 + Math.cos(angle) * 220, 130 + Math.sin(angle) * 290, 18 + 12 * Math.sin(angle) ** 6, beads);
    }
    gem(ctx, 320, 490, 56, kind === "Mangalsutra" ? "#FFE08A" : stone);
  } else if (kind === "Earrings" || kind === "Nose Pins") {
    for (const x of kind === "Earrings" ? [205, 435] : [320]) {
      disc(ctx, x, 180, 40, metal);
      ctx.fillStyle = sheen(ctx, x - 80, 220, x + 80, 420, metal);
      ctx.beginPath();
      ctx.moveTo(x - 24, 235);
      ctx.bezierCurveTo(x - 34, 320, x - 92, 320, x - 92, 400);
      ctx.lineTo(x + 92, 400);
      ctx.bezierCurveTo(x + 92, 320, x + 34, 320, x + 24, 235);
      ctx.fill();
      for (let index = -2; index <= 2; index += 1) disc(ctx, x + index * 40, 424, 16, metal);
      gem(ctx, x, 340, 28, stone);
    }
  } else if (kind === "Bangles" || kind === "Bracelets") {
    for (const y of [380, 320, 260]) {
      tube(ctx, y === 320 ? SILVER : metal, 30, () => ctx.ellipse(320, y, 208, 104, -0.12, 0, Math.PI * 2));
    }
  } else {
    // Chains, anklets and pendants.
    for (let index = 0; index <= 14; index += 1) {
      const angle = Math.PI * (0.04 + (0.92 * index) / 14);
      const x = 320 + Math.cos(angle) * 225;
      const y = 150 + Math.sin(angle) * 245;
      tube(ctx, metal, 11, () => ctx.ellipse(x, y, 30, index % 2 ? 9 : 17, angle + Math.PI / 2, 0, Math.PI * 2));
    }
    if (kind === "Pendants") gem(ctx, 320, 465, 70, stone);
  }

  const result = canvas.toDataURL("image/jpeg", 0.9);
  drawings.set(key, result);
  return result;
}

function polygon(ctx: CanvasRenderingContext2D, points: Array<[number, number]>) {
  ctx.beginPath();
  points.forEach(([x, y], index) => (index ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
}

function sheen(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, metal: Palette) {
  const fill = ctx.createLinearGradient(x0, y0, x1, y1);
  fill.addColorStop(0, metal.base);
  fill.addColorStop(0.25, metal.light);
  fill.addColorStop(0.45, metal.base);
  fill.addColorStop(0.7, metal.dark);
  fill.addColorStop(0.85, metal.base);
  fill.addColorStop(1, metal.deep);
  return fill;
}

/** A rounded wire: dark edge, metal body, thin highlight. */
function tube(ctx: CanvasRenderingContext2D, metal: Palette, width: number, path: () => void) {
  ctx.save();
  const layers: Array<[number, string | CanvasGradient]> = [
    [width, metal.deep],
    [width * 0.86, sheen(ctx, 110, 120, 530, 520, metal)],
    [width * 0.16, metal.light]
  ];
  layers.forEach(([lineWidth, stroke], index) => {
    if (index) ctx.shadowColor = "transparent";
    if (index === 2) {
      ctx.globalAlpha = 0.7;
      ctx.translate(-width * 0.1, -width * 0.16);
    }
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = stroke;
    ctx.beginPath();
    path();
    ctx.stroke();
  });
  ctx.restore();
}

function disc(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, metal: Palette) {
  const fill = ctx.createRadialGradient(x - radius * 0.35, y - radius * 0.4, radius * 0.05, x, y, radius);
  fill.addColorStop(0, metal.light);
  fill.addColorStop(0.45, metal.base);
  fill.addColorStop(0.9, metal.dark);
  fill.addColorStop(1, metal.deep);
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

function gem(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string) {
  const left = x - size;
  const right = x + size;
  const top = y - size * 0.62;
  const waist = y - size * 0.15;
  const bottom = y + size;
  polygon(ctx, [[x - size * 0.55, top], [x + size * 0.55, top], [right, waist], [x, bottom], [left, waist]]);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.save();
  ctx.shadowColor = "transparent";
  const facets: Array<[string, Array<[number, number]>]> = [
    ["rgba(255,255,255,.75)", [[x - size * 0.55, top], [x + size * 0.55, top], [x + size * 0.3, waist], [x - size * 0.3, waist]]],
    ["rgba(10,30,50,.28)", [[x + size * 0.55, top], [right, waist], [x + size * 0.3, waist]]],
    ["rgba(10,30,50,.14)", [[left, waist], [x - size * 0.3, waist], [x, bottom]]],
    ["rgba(255,255,255,.35)", [[x - size * 0.3, waist], [x + size * 0.3, waist], [x, bottom]]],
    ["rgba(10,30,50,.4)", [[x + size * 0.3, waist], [right, waist], [x, bottom]]]
  ];
  for (const [fill, points] of facets) {
    polygon(ctx, points);
    ctx.fillStyle = fill;
    ctx.fill();
  }
  ctx.restore();
}
