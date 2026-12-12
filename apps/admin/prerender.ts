/**
 * Runs after `vite build`. Writes a ready-made page for the shop and for every product, plus sitemap.xml and robots.txt.
 * Google can then read them without waiting for the free API server, which sleeps when nobody is using it.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { calculateProductPrice, formatINR, type GoldRate, type Product } from "@jain-jewellers/shared";
import { apiUrl, siteUrl } from "./build-env";
import { pageHead, pagePath, productHead, productPath, type Head, type ShopData } from "./src/lib/seo";
import type { Showroom } from "./src/pages/App";

const dist = fileURLToPath(new URL("./dist", import.meta.url));
const escape = (text: unknown) => String(text).replace(/[&<>"]/g, (letter) => `&#${letter.charCodeAt(0)};`);
const script = (id: string, type: string, value: unknown) =>
  `<script id="${id}" type="${type}">${JSON.stringify(value).replace(/</g, "\\u003c")}</script>`;

async function get<T>(path: string): Promise<T> {
  // A sleeping free server needs up to a minute to start.
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await fetch(apiUrl + path, { signal: AbortSignal.timeout(60_000) });
      if (!response.ok) throw new Error(`${path} answered ${response.status}`);
      return (await response.json()) as T;
    } catch (error) {
      if (attempt === 3) throw error;
      await new Promise((done) => setTimeout(done, 5_000));
    }
  }
}

function fill(html: string, from: RegExp, to: string) {
  if (!from.test(html)) throw new Error(`index.html no longer contains ${from}`);
  return html.replace(from, () => to);
}

const template = await readFile(join(dist, "index.html"), "utf8");

async function write(head: Head, body: string, shop: ShopData | null) {
  let html = fill(template, /<title>.*?<\/title>/, `<title>${escape(head.title)}</title>
    <link rel="canonical" href="${escape(siteUrl + head.path)}" />
    <meta property="og:site_name" content="Jain Jewellers" />
    <meta property="og:title" content="${escape(head.title)}" />
    <meta property="og:description" content="${escape(head.description)}" />
    <meta property="og:url" content="${escape(siteUrl + head.path)}" />
    ${script("page-data", "application/ld+json", head.data ?? {})}`);
  html = fill(html, /<meta name="description" content=".*?" \/>/, `<meta name="description" content="${escape(head.description)}" />`);
  html = fill(html, /<div id="root"><\/div>/, `<div id="root">${body}</div>${shop ? `\n    ${script("shop-data", "application/json", shop)}` : ""}`);
  const file = join(dist, decodeURIComponent(head.path), "index.html");
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, html);
}

const links = `<nav><a href="/">Collection</a> <a href="${pagePath("rates")}">Gold rates</a> <a href="${pagePath("showrooms")}">Showrooms</a></nav>`;
const page = (inner: string) => `<main class="prerender">${links}${inner}</main>`;
const price = (product: Product, rate: GoldRate) => escape(formatINR(calculateProductPrice(product, rate).total));
const bullets = (items: string[]) => `<ul>${items.map((item) => `<li>${item}</li>`).join("")}</ul>`;

let shop: ShopData | null = null;
try {
  const [{ products }, { rate }, { items }] = await Promise.all([
    get<{ products: Product[] }>("/products"),
    get<{ rate: GoldRate }>("/gold-rates/current?city=Mumbai"),
    get<{ items: Showroom[] | null }>("/admin-data/showrooms")
  ]);
  // The previous API kept whole photos inside the list. They would add megabytes to every page.
  const light = products.map((product) => ({ ...product, images: product.images.filter((image) => !image.startsWith("data:")) }));
  shop = { products: light, rate, showrooms: items ?? [] };
} catch (error) {
  console.warn("The API did not answer, so product pages were not prepared. The website still works, but Google sees less. Build again later.", error);
}

const products = shop?.products ?? [];
const showrooms = shop?.showrooms ?? [];
const rate = shop?.rate;
const paths = ["/", pagePath("rates"), pagePath("showrooms")];

const collection = rate ? products.map((product) => `<a href="${productPath(product)}">${escape(product.name)}</a>, ${price(product, rate)}`) : [];
await write(pageHead("products", showrooms, siteUrl), page(`<h1>Jain Jewellers gold and silver jewellery</h1>${bullets(collection)}`), shop);

const metals: Array<[string, number]> = rate
  ? [["24K gold", rate.rate24k], ["22K gold", rate.rate22k], ["18K gold", rate.rate18k], ["Silver", rate.silverRate]]
  : [];
const rates = metals.map(([name, value]) => `${name}: ${escape(formatINR(value))}`);
await write(pageHead("rates", showrooms, siteUrl), page(`<h1>Gold and silver rate per gram</h1>${bullets(rates)}`), shop);

const addresses = showrooms.map((item) => [item.name, item.address, item.city, item.phone, item.hours].map(escape).join(", "));
await write(pageHead("showrooms", showrooms, siteUrl), page(`<h1>Showrooms</h1>${bullets(addresses)}`), shop);

if (rate) {
  for (const product of products) {
    const head = productHead(product, rate, siteUrl, apiUrl);
    paths.push(head.path);
    const about = escape(head.title.split(" | ")[0]);
    await write(head, page(`<h1>${escape(product.name)}</h1><p>${escape(product.description)}</p><p>${about}</p><p>${price(product, rate)}</p>`), shop);
  }
}

await writeFile(join(dist, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${paths.map((path) => `  <url><loc>${escape(siteUrl + path)}</loc></url>`).join("\n")}
</urlset>
`);
await writeFile(join(dist, "robots.txt"), `User-agent: *
Disallow: /orders
Disallow: /signin
Disallow: /set-password

Sitemap: ${siteUrl}/sitemap.xml
`);
console.log(`Prepared ${paths.length} pages for ${siteUrl} from ${apiUrl}`);
