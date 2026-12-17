import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { ArrowDown, ArrowUpRight, Clock, MapPin, Phone, Plus, Search } from "lucide-react";
import { calculateProductPrice, formatINR, type GoldRate, type Product } from "@jain-jewellers/shared";
import { useCountUp } from "../lib/motion";
import { getProductImage, purityLabel, referencePhoto } from "../lib/productArt";
import { productPath } from "../lib/seo";
import type { Order, Showroom } from "../pages/App";
import { ArmourRing } from "./ArmourRing";

export function Amount({ value, suffix = "" }: { value: number; suffix?: string }) {
  const shown = useCountUp(value);
  return <>{formatINR(Math.round(shown))}{suffix}</>;
}

export function Count({ value }: { value: number }) {
  return <>{Math.round(useCountUp(value))}</>;
}

const metals = [
  { key: "rate24k", label: "24K gold", tone: "gold" },
  { key: "rate22k", label: "22K gold", tone: "gold" },
  { key: "rate20k", label: "20K gold", tone: "gold" },
  { key: "rate18k", label: "18K gold", tone: "gold" },
  { key: "silverRate", label: "Silver", tone: "silver" }
] as const;

type SortId = "popular" | "new" | "low" | "high";

export function Shop({ addToCart, loading, onOpen, onOrder, onRetry, products, rate }: {
  addToCart: (productId: string, source?: Element) => void;
  loading: boolean;
  onOpen: (product: Product) => void;
  onOrder: (product: Product) => void;
  onRetry: () => void;
  products: Product[];
  rate: GoldRate;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [sort, setSort] = useState<SortId>("popular");

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    products.forEach((product) => counts.set(product.category, (counts.get(product.category) ?? 0) + 1));
    return [["All", products.length] as const, ...counts];
  }, [products]);

  const shown = useMemo(() => {
    const words = query.trim().toLowerCase();
    return products
      .filter((product) => category === "All" || product.category === category)
      .filter((product) => `${product.name} ${product.category} ${product.subCategory} ${product.collectionName} ${product.occasion}`.toLowerCase().includes(words))
      .map((product) => ({ product, total: calculateProductPrice(product, rate).total }))
      .sort((a, b) => {
        if (sort === "low") return a.total - b.total;
        if (sort === "high") return b.total - a.total;
        if (sort === "new") return b.product.createdAt.localeCompare(a.product.createdAt);
        return b.product.popularity - a.product.popularity;
      });
  }, [category, products, query, rate, sort]);

  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <h1>Wear your armour</h1>
          <p>Gold and silver pieces for weddings, festivals and every day, priced from the shop's current rate.</p>
          <button className="button" onClick={() => document.getElementById("collection")?.scrollIntoView()} type="button">
            See the collection <ArrowDown size={18} />
          </button>
        </div>
        <ArmourRing />
      </section>

      <dl className="rate-strip" aria-label={`Rates per gram in ${rate.city}`}>
        {metals.filter((metal) => metal.key !== "rate20k").map((metal) => (
          <div className={metal.tone} key={metal.key}>
            <dt>{metal.label}</dt>
            <dd><Amount value={rate[metal.key]} suffix=" / g" /></dd>
          </div>
        ))}
      </dl>

      <section className="collection" id="collection">
        <div className="collection-head">
          <h2>The collection</h2>
          <div className="search-box">
            <Search aria-hidden="true" size={18} />
            <input aria-label="Search the collection" onChange={(event) => setQuery(event.target.value)} placeholder="Search rings, silver, wedding" type="search" value={query} />
          </div>
          <select aria-label="Sort by" onChange={(event) => setSort(event.target.value as SortId)} value={sort}>
            <option value="popular">Most popular</option>
            <option value="new">Newest first</option>
            <option value="low">Price, low to high</option>
            <option value="high">Price, high to low</option>
          </select>
        </div>
        <div className="chips" role="group" aria-label="Filter by metal">
          {categories.map(([name, count]) => (
            <button aria-pressed={category === name} className="chip" key={name} onClick={() => setCategory(name)} type="button">
              {name} <span>{count}</span>
            </button>
          ))}
        </div>

        {loading && !products.length ? (
          <div className="pieces" aria-label="Loading the collection">
            {Array.from({ length: 8 }, (_, index) => <div className="skeleton" key={index} />)}
          </div>
        ) : null}
        {!loading && !products.length ? (
          <Empty title="Nothing to show yet" action={<button className="button" onClick={onRetry} type="button">Try again</button>}>
            The shop's server may still be starting up.
          </Empty>
        ) : null}
        {products.length && !shown.length ? (
          <Empty title="No pieces match" action={<button className="button ghost" onClick={() => { setQuery(""); setCategory("All"); }} type="button">Show all pieces</button>}>
            Try another word or metal.
          </Empty>
        ) : null}

        <ul className="pieces">
          {shown.map(({ product, total }, index) => (
            <li key={product.id} style={{ "--i": Math.min(index, 8) } as CSSProperties}>
              <article className={`piece ${product.metal === "silver" || product.metal === "platinum" ? "silver" : "gold"}`} data-piece data-tilt="9">
                <a className="piece-open" href={productPath(product)} onClick={(event) => {
                  // Opening in a new tab still works, and Google can follow the link.
                  if (event.metaKey || event.ctrlKey || event.shiftKey) return;
                  event.preventDefault();
                  onOpen(product);
                }}>
                  <span className="piece-photo">
                    <img alt="" loading="lazy" src={getProductImage(product, "thumb")} />
                    {referencePhoto(product) ? <span className="ref-note">Design for reference</span> : null}
                    {product.stockQty <= 0 ? <span className="tag">Sold out</span> : product.stockQty <= 3 ? <span className="tag">Only {product.stockQty} left</span> : null}
                  </span>
                  <span className="piece-name">{product.name}</span>
                  <span className="piece-meta">{purityLabel(product)} {product.category.toLowerCase()}, {product.netWeight}{"\u00a0"}g</span>
                </a>
                <div className="piece-foot">
                  <strong>{formatINR(total)}</strong>
                  <div>
                    <button className="small-button" disabled={product.stockQty <= 0} onClick={() => onOrder(product)} type="button">Order</button>
                    <button aria-label={`Add ${product.name} to cart`} className="icon-button" disabled={product.stockQty <= 0} onClick={(event) => addToCart(product.id, event.currentTarget)} type="button"><Plus size={20} /></button>
                  </div>
                </div>
              </article>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

export function RateBoard({ rate }: { rate: GoldRate }) {
  const [metal, setMetal] = useState<(typeof metals)[number]["key"]>("rate22k");
  const [grams, setGrams] = useState(10);
  const chosen = metals.find((item) => item.key === metal)!;

  return (
    <>
      <p className="page-note">Rates per gram in {rate.city}, set by the shop for {longDate(rate.date)}.</p>
      <div className="rate-tiles" role="group" aria-label="Choose a metal">
        {metals.map((item) => (
          <button aria-pressed={item.key === metal} className={`rate-tile ${item.tone}`} data-tilt="10" key={item.key} onClick={() => setMetal(item.key)} type="button">
            <span>{item.label}</span>
            <strong><Amount value={rate[item.key]} /></strong>
          </button>
        ))}
      </div>
      <section className={`worth ${chosen.tone}`}>
        <div>
          <h2>What the metal is worth</h2>
          <label htmlFor="grams">Weight in grams</label>
          <div className="worth-input">
            <input aria-label="Weight slider" max="100" min="1" onChange={(event) => setGrams(Number(event.target.value))} step="1" style={{ "--fill": `${Math.max(0, Math.min(100, ((grams - 1) / 99) * 100))}%` } as CSSProperties} type="range" value={Math.min(100, grams)} />
            <input id="grams" max="5000" min="0" onChange={(event) => setGrams(Math.min(5000, Math.max(0, Number(event.target.value))))} step="0.1" type="number" value={grams} />
          </div>
          <p>Metal value only. Making charges, stones and GST are added to the price of a finished piece.</p>
        </div>
        <output htmlFor="grams">
          <strong>{formatINR(rate[metal] * grams)}</strong>
          <span>{grams} g of {chosen.label.replace("Silver", "silver")}</span>
        </output>
      </section>
    </>
  );
}

function longDate(date: string) {
  const day = new Date(`${date}T00:00`);
  return Number.isNaN(day.getTime()) ? date : day.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
}

const steps = ["Placed", "Confirmed", "Packed", "Shipped", "Delivered"];

export function OrderTracker({ loading, onShop, orders, products }: { loading: boolean; onShop: () => void; orders: Order[]; products: Product[] }) {
  if (!orders.length) {
    return loading ? <div className="skeleton order-skeleton" aria-label="Loading your orders" /> : (
      <Empty title="No orders yet" action={<button className="button" onClick={onShop} type="button">See the collection</button>}>
        Pieces you order will appear here with their progress.
      </Empty>
    );
  }
  return (
    <ul className="orders">
      {orders.map((order) => {
        const product = products.find((item) => item.id === order.productId);
        const reached = steps.indexOf(order.status);
        return (
          <li className="order" key={order.id}>
            {product ? <img alt="" src={getProductImage(product, "thumb")} /> : <span className="order-blank" />}
            <div className="order-main">
              <h3>{product?.name || order.productId}</h3>
              <p>{order.id}, quantity {order.qty}</p>
            </div>
            <strong className="order-total">{formatINR(order.total)}</strong>
            {reached < 0 ? <p className="order-status">{order.status}</p> : (
              <ol className="track" aria-label={`Status: ${order.status}`}>
                {steps.map((step, index) => <li className={index <= reached ? "done" : ""} aria-current={index === reached ? "step" : undefined} key={step}>{step}</li>)}
              </ol>
            )}
            {order.status === "Placed" ? <p className="order-note">We confirm the order after checking your payment.</p> : null}
          </li>
        );
      })}
    </ul>
  );
}

export function ShowroomCards({ loading, showrooms }: { loading: boolean; showrooms: Showroom[] }) {
  if (!showrooms.length) {
    return loading
      ? <div className="skeleton order-skeleton" aria-label="Loading showrooms" />
      : <Empty title="No showrooms listed">The shop has not added its showrooms yet.</Empty>;
  }
  return (
    <ul className="showrooms">
      {showrooms.map((showroom) => (
        <li key={showroom.id}>
          <article className="showroom" data-tilt="5">
            <h2>{showroom.name}</h2>
            <p><MapPin aria-hidden="true" size={18} /> {[showroom.address, showroom.city].filter(Boolean).join(", ")}</p>
            <p><Clock aria-hidden="true" size={18} /> {showroom.hours}</p>
            <p className="services">{showroom.services}</p>
            <div className="toolbar">
              {showroom.phone ? <a className="button" href={`tel:${showroom.phone.replace(/[^\d+]/g, "")}`}><Phone size={17} /> {showroom.phone}</a> : null}
              <a className="button ghost" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${showroom.name}, ${showroom.address}, ${showroom.city}`)}`} rel="noreferrer" target="_blank">Directions <ArrowUpRight size={17} /></a>
            </div>
          </article>
        </li>
      ))}
    </ul>
  );
}

export function Empty({ action, children, title }: { action?: ReactNode; children: ReactNode; title: string }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      <p>{children}</p>
      {action}
    </div>
  );
}
