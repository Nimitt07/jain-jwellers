import { calculateProductPrice, type GoldRate, type Product } from "@jain-jewellers/shared";
import type { Showroom } from "../pages/App";

/** Shared by the website and by prerender.ts, so Google reads the same titles and prices that visitors see. */

export type Page = "products" | "designs" | "orders" | "rates" | "showrooms";
export type Head = { path: string; title: string; description: string; data?: object };
export type ShopData = { products: Product[]; rate: GoldRate; showrooms: Showroom[] };

const SHOP = "Jain Jewellers";
const pagePaths: Record<Page, string> = { products: "/", designs: "/designs", orders: "/orders", rates: "/rates", showrooms: "/showrooms" };

const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export const pagePath = (page: Page) => pagePaths[page];
export const productPath = (product: Product) => `/product/${encodeURIComponent(product.id)}/${slug(product.name) || "piece"}`;

export function readPath(pathname: string): { page: Page; productId: string | null; signIn: boolean } {
  const path = pathname.replace(/\/+$/, "") || "/";
  const product = /^\/product\/([^/]+)/.exec(path);
  const page = (Object.keys(pagePaths) as Page[]).find((key) => pagePaths[key] === path) ?? "products";
  let productId: string | null = null;
  try {
    productId = product ? decodeURIComponent(product[1]) : null;
  } catch {
    // A mistyped address opens the shop.
  }
  return { page, productId, signIn: path === "/signin" };
}

const purity = (product: Product) => (product.purityKt >= 900 ? `${product.purityKt} fine` : `${product.purityKt}K`);

export function pageHead(page: Page, showrooms: Showroom[], site: string): Head {
  const city = showrooms[0]?.city.trim() || "";
  const inCity = city ? ` in ${city}` : "";
  const path = pagePaths[page];
  if (page === "rates") {
    return {
      path,
      title: `Gold and silver rate today${inCity} | ${SHOP}`,
      description: `Today's 24K, 22K and 18K gold rate and silver rate per gram at ${SHOP}${inCity}. Work out what your weight of metal is worth.`
    };
  }
  if (page === "showrooms") {
    return {
      path,
      title: `${SHOP} showroom${inCity}: address, phone and hours`,
      description: `Visit ${SHOP}${inCity}. Address, phone number, opening hours and services.`,
      data: storeData(showrooms, site)
    };
  }
  if (page === "designs") {
    return { path, title: `Gold jewellery design ideas | ${SHOP}`, description: `Necklace, jhumka, bangle, ring and mangalsutra design ideas. Ask ${SHOP}${inCity} to make one for you.` };
  }
  if (page === "orders") return { path, title: `Your orders | ${SHOP}`, description: `Follow your ${SHOP} orders.` };
  return {
    path,
    title: `${SHOP}${city ? `, ${city}` : ""} | Gold and silver jewellery`,
    description: `Gold and silver necklaces, rings, bangles, earrings and chains from ${SHOP}${inCity}, priced from the shop's current rate with the full price breakup.`,
    data: storeData(showrooms, site)
  };
}

export function productHead(product: Product, rate: GoldRate, site: string, api: string): Head {
  const path = productPath(product);
  const about = `${purity(product)} ${product.category.toLowerCase()}, ${product.netWeight} g`;
  const photos = product.images
    .map((image) => (image.startsWith("/photos/") ? `${api}${image}` : image))
    .filter((image) => image.startsWith("https://"));
  return {
    path,
    title: `${product.name}, ${about} | ${SHOP}`,
    description: `${product.description || product.name} ${about}. See the price breakup and order from ${SHOP}.`.slice(0, 300),
    data: {
      "@context": "https://schema.org",
      "@type": "Product",
      name: product.name,
      description: product.description || `${product.name}, ${about}`,
      sku: product.id,
      category: product.subCategory,
      material: `${purity(product)} ${product.category}`,
      ...(photos.length ? { image: photos } : {}),
      brand: { "@type": "Brand", name: SHOP },
      offers: {
        "@type": "Offer",
        url: site + path,
        priceCurrency: "INR",
        price: Math.round(calculateProductPrice(product, rate).total),
        availability: `https://schema.org/${product.stockQty > 0 ? "InStock" : "OutOfStock"}`,
        itemCondition: "https://schema.org/NewCondition"
      }
    }
  };
}

function storeData(showrooms: Showroom[], site: string) {
  if (!showrooms.length) return undefined;
  return {
    "@context": "https://schema.org",
    "@graph": showrooms.map((showroom) => ({
      "@type": "JewelryStore",
      name: showroom.name.trim(),
      url: site,
      ...(showroom.phone ? { telephone: `+91${showroom.phone.replace(/\D/g, "").slice(-10)}` } : {}),
      address: {
        "@type": "PostalAddress",
        streetAddress: showroom.address,
        addressLocality: showroom.city.trim(),
        addressCountry: "IN"
      }
    }))
  };
}

/** Keeps the tab title and the details Google reads in step with the page on screen. */
export function applyHead(head: Head, site: string) {
  document.title = head.title;
  document.querySelector('meta[name="description"]')?.setAttribute("content", head.description);
  document.querySelector('link[rel="canonical"]')?.setAttribute("href", site + head.path);
  const data = document.getElementById("page-data");
  if (data) data.textContent = JSON.stringify(head.data ?? {});
}

/** The shop as it was when the website was last built. It shows at once while the server is still waking up. */
export function builtShopData(): ShopData | null {
  try {
    return JSON.parse(document.getElementById("shop-data")?.textContent || "null") as ShopData | null;
  } catch {
    return null;
  }
}
