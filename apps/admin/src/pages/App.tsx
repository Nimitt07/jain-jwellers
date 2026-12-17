import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import {
  Bell,
  Sparkles,
  Calculator,
  ChartNoAxesCombined,
  Download,
  Gem,
  LogIn,
  LogOut,
  MapPin,
  PackageCheck,
  ReceiptText,
  ShoppingBag,
  Trash2,
  Users,
  WalletCards,
  X
} from "lucide-react";
import {
  calculateProductPrice,
  currentDemoRate,
  formatINR,
  seedProducts,
  shopCategories,
  type GoldRate,
  type Product
} from "@jain-jewellers/shared";
import { api, API_BASE_URL, ApiError, errorMessage, loadSession, saveSession, type Session, type SessionUser } from "../lib/api";
import { flyToCart, usePanel, usePointerEffects } from "../lib/motion";
import { getProductImage, productDrawing, purityLabel, referencePhoto } from "../lib/productArt";
import { ArmourRing } from "../components/ArmourRing";
import { GoogleButton } from "../components/GoogleButton";
import { PricingRules } from "../components/PricingRules";
import { Designs } from "../components/Designs";
import { Amount, Count, OrderTracker, RateBoard, Shop, ShowroomCards } from "../components/Storefront";
import { applyHead, builtShopData, pageHead, pagePath, productHead, productPath, readPath, type Page } from "../lib/seo";
import { isRealPhoto, photoUrl, preparePhoto, uploadPhoto, type PreparedPhoto } from "../lib/photos";

const modules = [
  { id: "dashboard", label: "Analytics", icon: ChartNoAxesCombined },
  { id: "products", label: "Products", icon: Gem },
  { id: "designs", label: "Designs", icon: Sparkles },
  { id: "orders", label: "Orders", icon: PackageCheck },
  { id: "schemes", label: "Schemes", icon: WalletCards },
  { id: "rates", label: "Gold Rates", icon: ReceiptText },
  { id: "pricing", label: "Pricing", icon: Calculator },
  { id: "showrooms", label: "Showrooms", icon: MapPin },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "users", label: "Users & Loyalty", icon: Users }
] as const;

const customerModules: ModuleId[] = ["products", "designs", "orders", "rates", "showrooms"];

type ModuleId = (typeof modules)[number]["id"];
type Notice = { id: number; text: string; problem: boolean };
type CartLine = { productId: string; qty: number };
export type Order = { id: string; customer: string; phone: string; productId: string; qty: number; payment: string; status: string; total: number; date: string; paymentRef?: string; userId?: string; userEmail?: string };
type Scheme = { id: string; customer: string; plan: string; monthlyAmount: number; paid: number; maturityDate: string; status: string };
export type Showroom = { id: string; name: string; city: string; address: string; phone: string; hours: string; services: string };
type NotificationItem = { id: string; title: string; audience: string; channel: string; schedule: string; status: string };
type UserRecord = { id: string; name: string; phone: string; city: string; tier: string; points: number };
type AnalyticsNote = { id: string; title: string; metric: string; value: string; owner: string };

type GenericItem = Scheme | Showroom | NotificationItem | UserRecord | AnalyticsNote;
type GenericModule = "dashboard" | "schemes" | "showrooms" | "notifications" | "users";

const PAYMENT_QR_URL = "/images/payments/phonepe-qr.png";
const MAX_PHOTOS = 10;

const productTemplate: Product = {
  id: "",
  name: "",
  category: "Gold",
  subCategory: "Ring (women)",
  metal: "gold",
  purityKt: 22,
  grossWeight: 1,
  netWeight: 1,
  makingChargePct: 10,
  labourCharge: 0,
  stoneDetails: "No stones",
  images: [],
  stockQty: 1,
  hallmarkId: "",
  collectionName: "Jain Signature",
  occasion: "Daily wear",
  rating: 4.5,
  popularity: 50,
  description: "",
  createdAt: new Date().toISOString()
};

const defaultSchemes: Scheme[] = [
  { id: "SCH-001", customer: "Aarav Sharma", plan: "Golden Bloom", monthlyAmount: 15000, paid: 5, maturityDate: "2026-12-25", status: "Active" },
  { id: "SCH-002", customer: "Meera Jain", plan: "Golden Glow", monthlyAmount: 10000, paid: 8, maturityDate: "2026-09-15", status: "Active" }
];
const defaultShowrooms: Showroom[] = [
  { id: "SHR-001", name: "Jain Jewellers Flagship", city: "Mumbai", address: "MG Road, Borivali West", phone: "9876543210", hours: "10:30 AM - 8:30 PM", services: "Sales, Repair, Cleaning, Exchange" },
  { id: "SHR-002", name: "Jain Jewellers Bridal Studio", city: "Pune", address: "Laxmi Road", phone: "9876501234", hours: "11:00 AM - 8:00 PM", services: "Bridal, Appointment, Scheme Desk" }
];
const defaultNotifications: NotificationItem[] = [
  { id: "NTF-001", title: "Akshaya Tritiya offer", audience: "All customers", channel: "Push + SMS", schedule: "Today 6 PM", status: "Draft" }
];
const defaultUsers: UserRecord[] = [
  { id: "USR-001", name: "Aarav Sharma", phone: "9876543210", city: "Mumbai", tier: "Gold", points: 12450 },
  { id: "USR-002", name: "Meera Jain", phone: "9820012345", city: "Pune", tier: "Platinum", points: 36200 }
];
const defaultAnalytics: AnalyticsNote[] = [
  { id: "ANL-001", title: "Wedding conversion", metric: "Bridal sales", value: "₹18.4L", owner: "Store manager" },
  { id: "ANL-002", title: "Fast moving products", metric: "Top collection", value: "Rajwada Bridal", owner: "Merchandising" }
];

const SITE_URL = import.meta.env.VITE_SITE_URL as string;
const builtShop = builtShopData();
const firstView = readPath(location.pathname);

/** The secret part of a password link, removed from the address bar so it is not left in the browser history. */
const firstLinkToken = location.pathname === "/set-password" ? location.hash.slice(1) : "";
if (firstLinkToken) history.replaceState(null, "", "/set-password");

export function App() {
  const [session, setSession] = useState<Session | null>(loadSession);
  const sessionUser = session?.user ?? null;
  const isAdmin = sessionUser?.role === "admin";
  const [active, setActive] = useState<ModuleId>(isAdmin ? "dashboard" : firstView.page);
  const [products, setProducts] = useState<Product[]>(() => readJson("jj-products", builtShop?.products ?? []));
  const [rate, setRate] = useState<GoldRate>(() => ({ ...currentDemoRate, ...readJson("jj-rate", builtShop?.rate ?? currentDemoRate) }));
  const [cart, setCart] = useState<CartLine[]>(() => readJson("jj-cart", []));
  const [orders, setOrders] = useState<Order[]>([]);
  const [schemes, setSchemes] = useState<Scheme[]>([]);
  const [showrooms, setShowrooms] = useState<Showroom[]>(builtShop?.showrooms ?? []);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsNote[]>([]);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [detailId, setDetailId] = useState(firstView.productId);
  const detailProduct = detailId ? products.find((product) => product.id === detailId) ?? null : null;
  const setDetailProduct = (product: Product | null) => setDetailId(product?.id ?? null);
  const [editingGeneric, setEditingGeneric] = useState<{ module: GenericModule; item: GenericItem } | null>(null);
  const [placingOrder, setPlacingOrder] = useState<Order | null>(null);
  const [notice, showNotice] = useState<Notice>({ id: 0, text: "", problem: false });
  const [loading, setLoading] = useState(true);
  const [reloads, setReloads] = useState(0);
  const [cartOpen, setCartOpen] = useState(false);
  const [loginMessage, setLoginMessage] = useState("");
  const [signingIn, setSigningIn] = useState(!session && (firstView.signIn || firstView.page === "orders"));
  const [linkToken, setLinkToken] = useState(firstLinkToken);
  const [wantedOrder, setWantedOrder] = useState<{ productId: string; qty: number } | null>(null);

  usePointerEffects();

  function setNotice(text: string, problem = false) {
    showNotice((current) => ({ id: current.id + 1, text, problem }));
  }

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [active, session, signingIn]);

  // The address always matches what is on screen, so pages can be shared, bookmarked and found on Google.
  useEffect(() => {
    if (detailId && !detailProduct) {
      if (loading) return;
      setDetailId(null);
      if (products.length) setNotice("That piece is no longer in the shop.");
      return;
    }
    const page = customerModules.includes(active) ? active as Page : "products";
    let path = pagePath(page);
    if (linkToken) path = "/set-password";
    else if (isAdmin) path = "/";
    else if (signingIn) path = page === "orders" ? "/orders" : "/signin";
    else if (detailProduct) path = productPath(detailProduct);
    if ((location.pathname.replace(/\/+$/, "") || "/") !== path) history.pushState(null, "", path);
    applyHead(detailProduct && !isAdmin ? productHead(detailProduct, rate, SITE_URL, API_BASE_URL) : pageHead(page, showrooms, SITE_URL), SITE_URL);
  }, [active, detailId, detailProduct, isAdmin, linkToken, loading, products.length, rate, showrooms, signingIn]);

  useEffect(() => {
    function goBack() {
      if (isAdmin) return;
      const view = readPath(location.pathname);
      setDetailId(view.productId);
      setActive(view.page);
      setPlacingOrder(null);
      setCartOpen(false);
      setSigningIn(!session && (view.signIn || view.page === "orders"));
    }
    window.addEventListener("popstate", goBack);
    return () => window.removeEventListener("popstate", goBack);
  }, [isAdmin, session]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    async function loadSharedData() {
      try {
        const [productsData, rateData, showroomsData, ordersData] = await Promise.all([
          api<{ products: Product[] }>("/products"),
          api<{ rate: GoldRate }>(`/gold-rates/current?city=${encodeURIComponent(rate.city)}`),
          fetchAdminData<Showroom>("showrooms"),
          session ? api<{ orders: Order[] }>("/orders") : { orders: [] }
        ]);
        if (cancelled) return;
        setProducts(productsData.products);
        saveJson("jj-products", productsData.products);
        setRate(rateData.rate);
        saveJson("jj-rate", rateData.rate);
        setShowrooms(showroomsData);
        setOrders(ordersData.orders);

        if (isAdmin) {
          const [analyticsData, schemesData, notificationsData, usersData] = await Promise.all([
            fetchAdminData<AnalyticsNote>("dashboard"),
            fetchAdminData<Scheme>("schemes"),
            fetchAdminData<NotificationItem>("notifications"),
            fetchAdminData<UserRecord>("users")
          ]);
          if (cancelled) return;
          setAnalytics(analyticsData);
          setSchemes(schemesData);
          setNotifications(notificationsData);
          setUsers(usersData);
        } else {
          removeOldSharedRecords();
        }
        if (session) setNotice(isAdmin ? "Shop data loaded." : `Welcome, ${session.user.name}.`);
      } catch (error) {
        if (cancelled) return;
        if (error instanceof ApiError && error.status === 401 && !isAdmin && active !== "orders") {
          // An old sign-in ran out. The shop is open to everyone, so stay on this page and load it as a visitor.
          saveSession(null);
          setSession(null);
          return;
        }
        reportError(error);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadSharedData();
    return () => {
      cancelled = true;
    };
  }, [isAdmin, rate.city, reloads, session]);

  function signOut(message?: string) {
    void api("/auth/logout", { method: "POST" }).catch(() => undefined);
    saveSession(null);
    setSession(null);
    setOrders([]);
    setSchemes([]);
    setNotifications([]);
    setUsers([]);
    setAnalytics([]);
    setEditingProduct(null);
    setDetailProduct(null);
    setEditingGeneric(null);
    setPlacingOrder(null);
    setWantedOrder(null);
    setActive("products");
    if (message) askToSignIn(message);
  }

  function askToSignIn(message = "") {
    setLoginMessage(message);
    setSigningIn(true);
    setCartOpen(false);
    setDetailProduct(null);
  }

  function leaveSignIn() {
    setSigningIn(false);
    setLinkToken("");
    setWantedOrder(null);
    if (!session) setActive("products");
  }

  function reportError(error: unknown, prefix = "") {
    if (error instanceof ApiError && error.status === 401) {
      signOut("Your session has ended. Please sign in again.");
      return;
    }
    setNotice(prefix + errorMessage(error), true);
  }

  const totals = useMemo(() => {
    const inventoryValue = products.reduce(
      (sum, product) => sum + calculateProductPrice(product, rate).total * product.stockQty,
      0
    );
    const cartTotal = cart.reduce((sum, line) => {
      const product = products.find((item) => item.id === line.productId);
      return product ? sum + calculateProductPrice(product, rate).total * line.qty : sum;
    }, 0);

    return {
      products: products.length,
      activeOrders: orders.filter((order) => order.status !== "Delivered").length,
      schemes: schemes.length,
      inventoryValue,
      cartTotal,
      cartCount: cart.reduce((sum, line) => sum + line.qty, 0)
    };
  }, [cart, orders, products, rate, schemes]);

  /** Saves one product and only updates the screen once the server has accepted it. */
  async function saveProduct(product: Product) {
    const { product: saved } = await api<{ product: Product }>(`/products/${encodeURIComponent(product.id)}`, { method: "PUT", body: product });
    const next = products.some((item) => item.id === saved.id)
      ? products.map((item) => item.id === saved.id ? saved : item)
      : [saved, ...products];
    setProducts(next);
    saveJson("jj-products", next);
    setNotice(`${saved.name} saved. It is now on the website.`);
  }

  function persistProducts(next: Product[]) {
    if (!isAdmin) return;
    const previous = products;
    setProducts(next);
    saveJson("jj-products", next);
    void syncProductsToApi(previous, next).catch((error) => reportError(error, "The product change was not saved. "));
  }

  function persistRate(changed: GoldRate) {
    if (!isAdmin) return;
    const previous = rate;
    const next = { ...changed, rules: changed.rules ?? rate.rules };
    setRate(next);
    api("/gold-rates/override", { method: "POST", body: next })
      .then(() => {
        saveJson("jj-rate", next);
        setNotice("Today's gold and silver rates are saved. All prices are updated.");
      })
      .catch((error) => {
        setRate(previous);
        reportError(error, "The rates were not saved. ");
      });
  }

  function persistCart(next: CartLine[]) {
    setCart(next);
    saveJson("jj-cart", next);
  }

  async function deleteOrder(orderId: string) {
    try {
      await api(`/orders/${encodeURIComponent(orderId)}`, { method: "DELETE" });
      setOrders((current) => current.filter((order) => order.id !== orderId));
      setNotice(`Order ${orderId} deleted.`);
    } catch (error) {
      reportError(error, "The order was not deleted. ");
    }
  }

  function persistGeneric(module: GenericModule, items: GenericItem[]) {
    if (!isAdmin) return;
    if (module === "dashboard") setAnalytics(items as AnalyticsNote[]);
    if (module === "schemes") setSchemes(items as Scheme[]);
    if (module === "showrooms") setShowrooms(items as Showroom[]);
    if (module === "notifications") setNotifications(items as NotificationItem[]);
    if (module === "users") setUsers(items as UserRecord[]);
    api(`/admin-data/${module}`, { method: "PUT", body: { items } })
      .catch((error) => reportError(error, `${genericTitle(module)} was not saved. `));
  }

  function addToCart(productId: string, source?: Element) {
    const product = products.find((item) => item.id === productId);
    if (!product || product.stockQty <= 0) return;
    const existing = cart.find((line) => line.productId === productId);
    if (existing && existing.qty >= product.stockQty) {
      setNotice(`Your cart already has all ${product.stockQty} of ${product.name} in stock.`);
      return;
    }
    persistCart(existing
      ? cart.map((line) => line.productId === productId ? { ...line, qty: line.qty + 1 } : line)
      : [...cart, { productId, qty: 1 }]);
    flyToCart(source);
    setNotice(`${product.name} added to cart.`);
  }

  function updateCart(productId: string, qty: number) {
    const stock = products.find((item) => item.id === productId)?.stockQty ?? qty;
    persistCart(cart.map((line) => line.productId === productId ? { ...line, qty: Math.min(qty, stock) } : line).filter((line) => line.qty > 0));
  }

  function startOrder(product: Product, qty = 1, user = sessionUser) {
    if (!user) {
      setWantedOrder({ productId: product.id, qty });
      askToSignIn(`Sign in or create an account to order ${product.name}.`);
      return;
    }
    setPlacingOrder({ ...createOrderDraft(product, rate, user.role === "admin", user), qty, total: calculateProductPrice(product, rate).total * qty });
    setDetailProduct(null);
    setCartOpen(false);
    setActive("orders");
  }

  function openModule(id: ModuleId) {
    if (id === "orders" && !session) askToSignIn();
    setActive(id);
    setEditingGeneric(null);
    setEditingProduct(null);
    setPlacingOrder(null);
  }

  function handleCreateNew() {
    if (active === "orders") {
      setPlacingOrder(createOrderDraft(products[0], rate, isAdmin, sessionUser));
      setNotice("Fill order details and place the order.");
      return;
    }
    if (!isAdmin) {
      setNotice("Only admin can create records in this section.");
      return;
    }
    if (active === "products") {
      setEditingProduct({ ...productTemplate, id: newId("JJ"), createdAt: new Date().toISOString(), hallmarkId: `HUID-JJ${Date.now().toString().slice(-6)}` });
      setNotice("Fill product details, add photos of the piece, and save.");
      return;
    }
    if (active === "rates") {
      setNotice("Edit the rate fields and press Save rates.");
      return;
    }
    if (isGenericModule(active)) {
      setEditingGeneric({ module: active, item: createGenericDraft(active) });
      setNotice(`Create a new ${modules.find((module) => module.id === active)?.label} record.`);
    }
  }

  function saveGeneric(module: GenericModule, item: GenericItem) {
    if (!isAdmin) {
      setNotice("Only admin can edit records.");
      return;
    }
    const list = getGenericItems(module, { analytics, schemes, showrooms, notifications, users });
    const exists = list.some((entry) => entry.id === item.id);
    persistGeneric(module, exists ? list.map((entry) => entry.id === item.id ? item : entry) : [item, ...list]);
    setEditingGeneric(null);
    setNotice("Record saved successfully.");
  }

  function deleteGeneric(module: GenericModule, id: string) {
    if (!isAdmin) {
      setNotice("Only admin can delete records.");
      return;
    }
    const list = getGenericItems(module, { analytics, schemes, showrooms, notifications, users });
    persistGeneric(module, list.filter((entry) => entry.id !== id));
    setNotice("Record deleted.");
  }

  async function placeOrder(order: Order) {
    const existingOrder = orders.some((item) => item.id === order.id);
    try {
      const { order: saved } = isAdmin
        ? await api<{ order: Order }>(`/orders/${encodeURIComponent(order.id)}`, { method: "PUT", body: order })
        : await api<{ order: Order }>("/orders", {
          method: "POST",
          body: { customer: order.customer, phone: order.phone, productId: order.productId, qty: order.qty, paymentRef: order.paymentRef }
        });
      setOrders((current) => existingOrder ? current.map((item) => item.id === saved.id ? saved : item) : [saved, ...current]);
      if (isAdmin && !existingOrder) {
        persistProducts(products.map((product) => (
          product.id === saved.productId ? { ...product, stockQty: Math.max(0, product.stockQty - saved.qty) } : product
        )));
      }
      if (!isAdmin) persistCart(cart.filter((line) => line.productId !== saved.productId));
      setPlacingOrder(null);
      setActive("orders");
      setNotice(isAdmin
        ? `Order ${saved.id} saved.`
        : `Order ${saved.id} received, total ${formatINR(saved.total)}. We will confirm it after checking your payment.`);
    } catch (error) {
      // The form stays open, so the customer does not lose the payment number they typed.
      reportError(error, "The order was not saved. ");
    }
  }

  /** Admin only. Customers order and pay for each piece on its own. */
  async function placeCartOrder() {
    const customer = "Walk-in Customer";
    const phone = "9999999999";
    if (!cart.length) {
      setNotice("Cart is empty.");
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    const newOrders = cart.flatMap((line) => {
      const product = products.find((item) => item.id === line.productId);
      if (!product) return [];
      return [{
        id: newId("ORD"),
        customer,
        phone,
        productId: product.id,
        qty: line.qty,
        payment: "UPI",
        status: "Placed",
        total: calculateProductPrice(product, rate).total * line.qty,
        date: today
      }];
    });
    if (!newOrders.length) {
      setNotice("No valid cart products found.");
      return;
    }
    try {
      await Promise.all(newOrders.map((order) => api(`/orders/${order.id}`, { method: "PUT", body: order })));
    } catch (error) {
      reportError(error, "Some orders may not be saved. Refresh and check the order list. ");
      return;
    }
    setOrders((current) => [...newOrders, ...current]);
    persistProducts(products.map((product) => {
      const orderedQty = cart
        .filter((line) => line.productId === product.id)
        .reduce((sum, line) => sum + line.qty, 0);
      return orderedQty ? { ...product, stockQty: Math.max(0, product.stockQty - orderedQty) } : product;
    }));
    persistCart([]);
    setCartOpen(false);
    setActive("orders");
    setNotice(`${newOrders.length} order${newOrders.length > 1 ? "s" : ""} saved.`);
  }

  function downloadCsv() {
    const rows = [
      ["id", "name", "category", "subCategory", "purityKt", "netWeight", "makingChargePct", "stockQty", "hallmarkId"],
      ...products.map((product) => [
        product.id,
        product.name,
        product.category,
        product.subCategory,
        String(product.purityKt),
        String(product.netWeight),
        String(product.makingChargePct),
        String(product.stockQty),
        product.hallmarkId
      ])
    ];
    const csv = rows.map((row) => row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(",")).join("\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    link.download = "jain-jewellers-products.csv";
    link.click();
    URL.revokeObjectURL(link.href);
  }

  function resetDemoData() {
    if (!isAdmin) {
      setNotice("Only admin can reset data.");
      return;
    }
    if (!window.confirm("This replaces ALL your products, photos, rates and records with sample data, and cannot be undone. Orders are kept. Continue?")) return;
    persistProducts(seedProducts);
    persistRate(currentDemoRate);
    persistCart([]);
    persistGeneric("dashboard", defaultAnalytics);
    persistGeneric("schemes", defaultSchemes);
    persistGeneric("showrooms", defaultShowrooms);
    persistGeneric("notifications", defaultNotifications);
    persistGeneric("users", defaultUsers);
    setEditingProduct(null);
    setDetailProduct(null);
    setEditingGeneric(null);
    setPlacingOrder(null);
    setNotice("Sample data loaded.");
  }

  function handleLogin(next: Session) {
    saveSession(next);
    setSession(next);
    setLoginMessage("");
    setSigningIn(false);
    setLinkToken("");
    setWantedOrder(null);
    const wanted = products.find((product) => product.id === wantedOrder?.productId);
    if (next.user.role === "admin") setActive("dashboard");
    else if (wanted) startOrder(wanted, wantedOrder?.qty, next.user);
  }

  if (linkToken || (signingIn && !session)) {
    return <LoginScreen linkToken={linkToken} message={loginMessage} onBack={leaveSignIn} onLogin={handleLogin} />;
  }

  const showShop = active === "products" && !isAdmin;

  return (
    <div className={`layout ${isAdmin ? "admin" : "store"}`}>
      <header className="sidebar">
        <button className="logo" onClick={() => openModule(isAdmin ? "dashboard" : "products")} type="button">
          <span className="logo-mark" aria-hidden="true">JJ</span>
          <span>
            <strong>Jain Jewellers</strong>
            <small>Pure. Trusted. Timeless.</small>
          </span>
        </button>
        <nav className="nav" aria-label="Main">
          {modules.filter((module) => isAdmin || customerModules.includes(module.id)).map((module) => {
            const Icon = module.icon;
            return (
              <button aria-current={active === module.id ? "page" : undefined} key={module.id} onClick={() => openModule(module.id)} type="button">
                <Icon size={18} />
                <span>{module.label}</span>
              </button>
            );
          })}
        </nav>
        <div className="account">
          <button aria-label={`Open cart, ${totals.cartCount} items`} className="button" id="cart-button" onClick={() => setCartOpen(true)} type="button">
            <ShoppingBag size={18} /> <span className="wide-only">Cart</span> <b key={totals.cartCount}>{totals.cartCount}</b>
          </button>
          {session
            ? <button aria-label="Log out" className="button ghost" onClick={() => signOut()} title="Log out" type="button"><LogOut size={18} /></button>
            : <button aria-label="Sign in" className="button ghost" onClick={() => askToSignIn()} title="Sign in" type="button"><LogIn size={18} /> <span className="wide-only">Sign in</span></button>}
        </div>
      </header>

      <main className="main" key={active}>
        {showShop ? null : (
          <div className="topline">
            <h1>{!isAdmin && active === "orders" ? "Your orders" : modules.find((module) => module.id === active)?.label}</h1>
            {isAdmin && active !== "pricing" && active !== "designs" ? (
              <div className="toolbar">
                <button className="button ghost" onClick={resetDemoData} type="button">Reset data</button>
                <button className="button ghost" onClick={downloadCsv} type="button"><Download size={16} /> Export CSV</button>
                <button className="button" onClick={handleCreateNew} type="button">Create new</button>
              </div>
            ) : active === "orders" && !placingOrder && products.length ? (
              <button className="button" onClick={handleCreateNew} type="button">Place an order</button>
            ) : null}
          </div>
        )}

        {active === "dashboard" ? (
          <Dashboard analytics={analytics} deleteGeneric={deleteGeneric} editGeneric={(item) => setEditingGeneric({ module: "dashboard", item })} isAdmin={isAdmin} rate={rate} totals={totals} />
        ) : null}
        {showShop ? (
          <Shop addToCart={addToCart} loading={loading} onOpen={setDetailProduct} onOrder={(product) => startOrder(product)} onRetry={() => setReloads((count) => count + 1)} products={products} rate={rate} />
        ) : null}
        {active === "products" && isAdmin ? (
          <Products
            addToCart={addToCart}
            editingProduct={editingProduct}
            products={products}
            rate={rate}
            setDetailProduct={setDetailProduct}
            setEditingProduct={setEditingProduct}
            setNotice={setNotice}
            startOrder={startOrder}
            saveProduct={saveProduct}
            setProducts={persistProducts}
            isAdmin={isAdmin}
          />
        ) : null}
        {active === "orders" ? (
          <Orders
            loading={loading}
            onShop={() => openModule("products")}
            onSaveOrder={placeOrder}
            orders={orders}
            placingOrder={placingOrder}
            products={products}
            rate={rate}
            deleteOrder={deleteOrder}
            setPlacingOrder={setPlacingOrder}
            isAdmin={isAdmin}
          />
        ) : null}
        {active === "rates" && !isAdmin ? <RateBoard rate={rate} /> : null}
        {active === "designs" ? <Designs isAdmin={isAdmin} onNotice={setNotice} showrooms={showrooms} /> : null}
        {active === "pricing" && isAdmin ? (
          <PricingRules products={products} rate={rate} onSaved={(rules, message) => {
            const next = { ...rate, rules };
            setRate(next);
            saveJson("jj-rate", next);
            setNotice(message);
          }} />
        ) : null}
        {active === "rates" && isAdmin ? <Rates isAdmin={isAdmin} products={products} rate={rate} setNotice={setNotice} setRate={persistRate} /> : null}
        {active === "schemes" ? <GenericManager isAdmin={isAdmin} module="schemes" items={schemes} editItem={(item) => setEditingGeneric({ module: "schemes", item })} deleteItem={deleteGeneric} /> : null}
        {active === "showrooms" && !isAdmin ? <ShowroomCards loading={loading} showrooms={showrooms} /> : null}
        {active === "showrooms" && isAdmin ? <GenericManager isAdmin={isAdmin} module="showrooms" items={showrooms} editItem={(item) => setEditingGeneric({ module: "showrooms", item })} deleteItem={deleteGeneric} /> : null}
        {active === "notifications" ? <GenericManager isAdmin={isAdmin} module="notifications" items={notifications} editItem={(item) => setEditingGeneric({ module: "notifications", item })} deleteItem={deleteGeneric} /> : null}
        {active === "users" && isAdmin ? <PasswordLink /> : null}
        {active === "users" ? <GenericManager isAdmin={isAdmin} module="users" items={users} editItem={(item) => setEditingGeneric({ module: "users", item })} deleteItem={deleteGeneric} /> : null}

        {editingGeneric ? (
          <GenericForm
            item={editingGeneric.item}
            module={editingGeneric.module}
            onCancel={() => setEditingGeneric(null)}
            onSave={(item) => saveGeneric(editingGeneric.module, item)}
          />
        ) : null}
      </main>

      <Toast notice={notice} />

      <CartDrawer
        cart={cart}
        cartOpen={cartOpen}
        isAdmin={isAdmin}
        placeCartOrder={placeCartOrder}
        products={products}
        rate={rate}
        setCartOpen={setCartOpen}
        startOrder={startOrder}
        totals={totals}
        updateCart={updateCart}
      />

      {detailProduct ? (
        <ProductDetail key={detailProduct.id} addToCart={addToCart} isAdmin={isAdmin} product={detailProduct} rate={rate} onOrder={(product) => startOrder(product)} onClose={() => setDetailProduct(null)} onEdit={() => {
          setEditingProduct(detailProduct);
          setDetailProduct(null);
        }} />
      ) : null}
    </div>
  );
}

/** For customers who forgot their password, or who joined with the old Google button and never had one. */
function PasswordLink() {
  const [email, setEmail] = useState("");
  const [result, setResult] = useState<{ link: string; name: string; phone: string } | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  async function makeLink(event: FormEvent) {
    event.preventDefault();
    setError("");
    setResult(null);
    setCopied(false);
    try {
      const { token, name, phone } = await api<{ token: string; name: string; phone: string }>("/auth/password-link", { method: "POST", body: { email } });
      setResult({ link: `${location.origin}/set-password#${token}`, name, phone });
    } catch (linkError) {
      setError(errorMessage(linkError));
    }
  }

  return (
    <form className="panel" onSubmit={makeLink}>
      <div className="panel-header">
        <h2>Help a customer sign in</h2>
        <button className="button" type="submit">Make a password link</button>
      </div>
      <p className="subtext">Makes a private link to set a new password. It works once, for 24 hours. Check that you are really talking to this customer before you send it.</p>
      <div className="form-grid">
        <label>Customer's email
          <input onChange={(event) => setEmail(event.target.value)} required type="email" value={email} />
        </label>
        {result ? (
          <label>Link for {result.name}{result.phone ? ` (${result.phone})` : ""}
            <input onFocus={(event) => event.target.select()} readOnly value={result.link} />
          </label>
        ) : null}
        {result ? (
          <button className="button ghost" onClick={() => void navigator.clipboard.writeText(result.link).then(() => setCopied(true))} type="button">{copied ? "Copied" : "Copy link"}</button>
        ) : null}
      </div>
      {error ? <div className="error" role="alert">{error}</div> : null}
    </form>
  );
}

function LoginScreen({ linkToken, message, onBack, onLogin }: { linkToken: string; message: string; onBack: () => void; onLogin: (session: Session) => void }) {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [city, setCity] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const choosing = Boolean(linkToken) || mode === "signup";

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (linkToken) {
        onLogin(await api<Session>("/auth/set-password", { method: "POST", body: { token: linkToken, password } }));
        return;
      }
      const session = await api<Session>(mode === "signup" ? "/auth/register" : "/auth/login", {
        method: "POST",
        body: mode === "signup"
          ? { name, phone: phone.replace(/\D/g, ""), email: email.trim(), city, password }
          : { email: email.trim(), password }
      });
      if (!session.token) throw new Error("The server needs to be updated before anyone can sign in.");
      onLogin(session);
    } catch (loginError) {
      setError(errorMessage(loginError));
      setBusy(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-stage">
        <h1>Wear your armour</h1>
        <ArmourRing />
      </section>
      <form className="login-card" onSubmit={submit}>
        <div className="logo">
          <span className="logo-mark" aria-hidden="true">JJ</span>
          <span>
            <strong>Jain Jewellers</strong>
            <small>Pure. Trusted. Timeless.</small>
          </span>
        </div>
        <p className="login-copy">{linkToken ? "Choose a new password for your account." : message || "Sign in to place orders and follow them."}</p>
        {linkToken ? null : <GoogleButton onError={setError} onLogin={onLogin} />}
        {linkToken ? null : <div className={`segmented ${mode}`}>
          <button aria-pressed={mode === "signin"} onClick={() => setMode("signin")} type="button">Sign in</button>
          <button aria-pressed={mode === "signup"} onClick={() => setMode("signup")} type="button">Create account</button>
        </div>}
        {mode === "signup" ? (
          <>
            <label>Name
              <input onChange={(event) => setName(event.target.value)} placeholder="Your full name" value={name} />
            </label>
            <label>Mobile number
              <input inputMode="tel" onChange={(event) => setPhone(event.target.value)} placeholder="Enter mobile number" value={phone} />
            </label>
            <label>City
              <input onChange={(event) => setCity(event.target.value)} placeholder="City" value={city} />
            </label>
          </>
        ) : null}
        {linkToken ? null : <label>Email
          <input autoComplete="email" inputMode="email" onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" required type="email" value={email} />
        </label>}
        <label>Password
          <input onChange={(event) => setPassword(event.target.value)} autoComplete={choosing ? "new-password" : "current-password"} minLength={choosing ? 8 : undefined} placeholder={choosing ? "At least 8 characters" : "Enter password"} required type="password" value={password} />
        </label>
        {error ? <div className="error" role="alert">{error}</div> : null}
        <button className="button" disabled={busy} type="submit">{busy ? "Please wait..." : linkToken ? "Save password and sign in" : mode === "signup" ? "Create account" : "Sign in"}</button>
        <button className="button ghost" onClick={onBack} type="button">Back to the shop</button>
        {choosing ? null : <p className="login-help">Forgot your password? Ask the shop for a link to set a new one.</p>}
      </form>
    </main>
  );
}

function Dashboard({
  analytics,
  deleteGeneric,
  editGeneric,
  isAdmin,
  rate,
  totals
}: {
  analytics: AnalyticsNote[];
  deleteGeneric: (module: GenericModule, id: string) => void;
  editGeneric: (item: AnalyticsNote) => void;
  isAdmin: boolean;
  rate: GoldRate;
  totals: { products: number; activeOrders: number; schemes: number; inventoryValue: number };
}) {
  return (
    <>
      <section className="grid" aria-label="Analytics summary">
        <Metric label="Products" value={<Count value={totals.products} />} />
        <Metric label="Active orders" value={<Count value={totals.activeOrders} />} />
        <Metric label="Saving schemes" value={<Count value={totals.schemes} />} />
        <Metric label="Inventory value" value={<Amount value={totals.inventoryValue} />} />
      </section>
      <section className="panel">
        <div className="panel-header">
          <h2>Today's rates</h2>
          <span className="status-pill">{rate.city} - {rate.date}</span>
        </div>
        <div className="form-grid">
          <Metric label="22K Gold" value={`${formatINR(rate.rate22k)} / g`} />
          <Metric label="24K Gold" value={`${formatINR(rate.rate24k)} / g`} />
          <Metric label="20K Gold" value={`${formatINR(rate.rate20k)} / g`} />
          <Metric label="18K Gold" value={`${formatINR(rate.rate18k)} / g`} />
          <Metric label="Silver" value={`${formatINR(rate.silverRate)} / g`} />
        </div>
      </section>
      <GenericManager isAdmin={isAdmin} module="dashboard" items={analytics} editItem={editGeneric} deleteItem={deleteGeneric} />
    </>
  );
}

function Products({
  addToCart,
  editingProduct,
  products,
  rate,
  setDetailProduct,
  setEditingProduct,
  setNotice,
  startOrder,
  saveProduct,
  setProducts,
  isAdmin
}: {
  addToCart: (productId: string, source?: Element) => void;
  editingProduct: Product | null;
  isAdmin: boolean;
  products: Product[];
  rate: GoldRate;
  setDetailProduct: (product: Product) => void;
  setEditingProduct: (product: Product | null) => void;
  setNotice: (notice: string) => void;
  startOrder: (product: Product) => void;
  saveProduct: (product: Product) => Promise<void>;
  setProducts: (products: Product[]) => void;
}) {
  const [query, setQuery] = useState("");
  const filteredProducts = products.filter((product) =>
    `${product.name} ${product.category} ${product.subCategory} ${product.collectionName}`.toLowerCase().includes(query.toLowerCase())
  );

  function deleteProduct(productId: string) {
    if (!isAdmin) {
      setNotice("Only admin can delete products.");
      return;
    }
    const product = products.find((item) => item.id === productId);
    if (!window.confirm(`Delete ${product?.name || "this product"} and its photos? This cannot be undone.`)) return;
    setProducts(products.filter((item) => item.id !== productId));
    setNotice(`${product?.name || "Product"} deleted.`);
  }

  return (
    <>
      {editingProduct ? (
        <ProductForm
          key={editingProduct.id}
          onCancel={() => setEditingProduct(null)}
          onSave={async (product) => {
            await saveProduct(product);
            setEditingProduct(null);
          }}
          product={editingProduct}
        />
      ) : null}

      <section className="panel">
        <div className="panel-header">
          <div>
            <h2>All products</h2>
            <p className="subtext">Open a product to see its photos and price breakup.</p>
          </div>
          <input aria-label="Search products" className="search" onChange={(event) => setQuery(event.target.value)} placeholder="Search products" value={query} />
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Product</th>
                <th>Category</th>
                <th>Purity</th>
                <th>Weight</th>
                <th>Making</th>
                <th>Stock</th>
                <th>Live price</th>
                <th>Hallmark</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredProducts.map((product) => {
                const price = calculateProductPrice(product, rate);
                return (
                  <tr data-piece key={product.id}>
                    <td>
                      <button className="product-cell product-link" onClick={() => setDetailProduct(product)} type="button">
                        <img className="product-thumb" loading="lazy" src={getProductImage(product, "thumb")} alt={product.name} />
                        <span>
                          <strong>{product.name}</strong><br />
                          <em>{product.collectionName}</em>
                        </span>
                      </button>
                    </td>
                    <td>{product.category} / {product.subCategory}</td>
                    <td>{purityLabel(product)}</td>
                    <td>{product.netWeight}g</td>
                    <td>{product.makingChargePct}%</td>
                    <td>{product.stockQty}</td>
                    <td>{formatINR(price.total)}</td>
                    <td>{product.hallmarkId}</td>
                    <td>
                      <div className="row-actions">
                        <button className="small-button" disabled={product.stockQty <= 0} onClick={(event) => addToCart(product.id, event.currentTarget)} type="button">Cart</button>
                        <button className="small-button" onClick={() => startOrder(product)} type="button">Order</button>
                        {isAdmin ? <button className="small-button" onClick={() => setEditingProduct(product)} type="button">Edit</button> : null}
                        {isAdmin ? (
                          <button aria-label={`Delete ${product.name}`} className="small-button danger" onClick={() => deleteProduct(product.id)} type="button"><Trash2 size={14} /></button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

/** A photo already on the server has a path. A newly chosen one is uploaded when the product is saved. */
type FormPhoto = { path: string } | { upload: PreparedPhoto };

function ProductForm({ onCancel, onSave, product }: { onCancel: () => void; onSave: (product: Product) => Promise<void>; product: Product }) {
  const [draft, setDraft] = useState<Product>(product);
  const [photos, setPhotos] = useState<FormPhoto[]>(() => product.images.filter(isRealPhoto).map((path) => ({ path })));
  const [busy, setBusy] = useState<"" | "reading" | "saving">("");
  const [error, setError] = useState("");

  function setField<K extends keyof Product>(key: K, value: Product[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  async function addPhotos(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (!files.length) return;
    const room = MAX_PHOTOS - photos.length;
    const problems = files.length > room ? [`Each product can have up to ${MAX_PHOTOS} photos.`] : [];
    setBusy("reading");
    for (const file of files.slice(0, room)) {
      try {
        const upload = await preparePhoto(file);
        setPhotos((current) => [...current, { upload }]);
      } catch (photoError) {
        problems.push(errorMessage(photoError));
      }
    }
    setError(problems.join(" "));
    setBusy("");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setBusy("saving");
    try {
      const images: string[] = [];
      for (const [index, photo] of photos.entries()) {
        if ("path" in photo) {
          images.push(photo.path);
          continue;
        }
        const path = await uploadPhoto(photo.upload);
        images.push(path);
        // Remember it, so pressing Save again after an error does not upload it twice.
        setPhotos((current) => current.map((item, position) => position === index ? { path } : item));
      }
      await onSave({
        ...draft,
        metal: draft.category === "Silver" ? "silver" : draft.category === "Platinum" ? "platinum" : draft.category === "Gemstone" ? "gemstone" : draft.category === "Diamond" ? "diamond" : "gold",
        images,
        createdAt: draft.createdAt || new Date().toISOString()
      });
    } catch (saveError) {
      setError(`Not saved. ${errorMessage(saveError)}`);
      setBusy("");
    }
  }

  return (
    <form className="panel form-panel" onSubmit={submit}>
      <div className="panel-header">
        <h2>{product.name ? "Product details" : "New product"}</h2>
        <div className="toolbar">
          <button className="button ghost" onClick={onCancel} type="button">Cancel</button>
          <button className="button" disabled={busy !== ""} type="submit">{busy === "saving" ? "Saving..." : "Save product"}</button>
        </div>
      </div>
      {error ? <div className="error form-error" role="alert">{error}</div> : null}
      <div className="product-editor">
        <div className="image-uploader">
          {photos.length ? (
            <ul className="photo-list">
              {photos.map((photo, index) => (
                <li key={"path" in photo ? photo.path : photo.upload.thumbnail}>
                  <img src={"path" in photo ? photoUrl(photo.path, "thumb") : photo.upload.thumbnail} alt={`${draft.name || "Product"} photo ${index + 1}`} />
                  <div className="row-actions">
                    {index === 0 ? <span className="status-pill">Main</span> : (
                      <button className="small-button" disabled={busy !== ""} onClick={() => setPhotos((current) => [photo, ...current.filter((item) => item !== photo)])} type="button">Make main</button>
                    )}
                    <button aria-label={`Remove photo ${index + 1}`} className="small-button danger" disabled={busy !== ""} onClick={() => setPhotos((current) => current.filter((item) => item !== photo))} type="button"><Trash2 size={14} /></button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <img className="image-preview" src={productDrawing(draft)} alt="Sample drawing, shown until you add a photo" />
          )}
          <label>{busy === "reading" ? "Preparing photos..." : "Add photos of this piece"}
            <input accept="image/*" disabled={busy !== "" || photos.length >= MAX_PHOTOS} multiple onChange={addPhotos} type="file" />
          </label>
          <p className="subtext">JPG or PNG, up to {MAX_PHOTOS}. Large photos are made smaller for you. Customers see the main photo first.</p>
        </div>
        <div className="form-grid no-pad">
          <label>Name
            <input onChange={(event) => setField("name", event.target.value)} required value={draft.name} />
          </label>
          <label>Category
          <select onChange={(event) => {
            const category = event.target.value as Product["category"];
            setDraft((current) => ({
              ...current,
              category,
              metal: category === "Silver" ? "silver" : category === "Platinum" ? "platinum" : category === "Gemstone" ? "gemstone" : category === "Diamond" ? "diamond" : "gold",
              purityKt: category === "Silver" ? 925 : category === "Platinum" ? 950 : category === "Diamond" || category === "Gemstone" ? 18 : current.purityKt === 925 || current.purityKt === 950 ? 22 : current.purityKt
            }));
          }} value={draft.category}>
              {["Gold", "Diamond", "Silver", "Platinum", "Gemstone", "Coins & Bars"].map((value) => <option key={value}>{value}</option>)}
            </select>
          </label>
          <label>Type of piece
            <input list="piece-types" onChange={(event) => setField("subCategory", event.target.value)} placeholder="Choose or type" required value={draft.subCategory} />
            <datalist id="piece-types">
              {shopCategories.map((value) => <option key={value} value={value} />)}
            </datalist>
          </label>
          <label>Quality / Purity
            <select onChange={(event) => setField("purityKt", Number(event.target.value) as Product["purityKt"])} value={draft.purityKt}>
              {[18, 20, 22, 24, 925, 950].map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          <label>Gross weight
            <input min="0.01" onChange={(event) => setField("grossWeight", Number(event.target.value))} required step="0.01" type="number" value={draft.grossWeight} />
          </label>
          <label>Net weight
            <input min="0.01" onChange={(event) => setField("netWeight", Number(event.target.value))} required step="0.01" type="number" value={draft.netWeight} />
          </label>
          <label>Making %
            <input min="0" onChange={(event) => setField("makingChargePct", Number(event.target.value))} required step="0.1" type="number" value={draft.makingChargePct} />
          </label>
          <label>Labour
            <input min="0" onChange={(event) => setField("labourCharge", Number(event.target.value))} required step="1" type="number" value={draft.labourCharge ?? 0} />
          </label>
          <label>Stock
            <input min="0" onChange={(event) => setField("stockQty", Number(event.target.value))} required step="1" type="number" value={draft.stockQty} />
          </label>
          <label>Hallmark HUID
            <input onChange={(event) => setField("hallmarkId", event.target.value)} required value={draft.hallmarkId} />
          </label>
          <label>Collection
            <input onChange={(event) => setField("collectionName", event.target.value)} required value={draft.collectionName} />
          </label>
          <label>Occasion
            <select onChange={(event) => setField("occasion", event.target.value as Product["occasion"])} value={draft.occasion}>
              {["Wedding", "Daily wear", "Festive", "Office", "Gifting"].map((value) => <option key={value}>{value}</option>)}
            </select>
          </label>
          <label className="wide">Description
            <input onChange={(event) => setField("description", event.target.value)} required value={draft.description} />
          </label>
        </div>
      </div>
    </form>
  );
}

function ProductDetail({ addToCart, isAdmin, onClose, onEdit, onOrder, product, rate }: { addToCart: (productId: string, source?: Element) => void; isAdmin: boolean; onClose: () => void; onEdit: () => void; onOrder: (product: Product) => void; product: Product; rate: GoldRate }) {
  const photos = product.images.filter(isRealPhoto);
  const [selected, setSelected] = useState(0);
  const price = calculateProductPrice(product, rate);
  const panel = usePanel(true, onClose);
  const listed = price.rule ? [
    { label: `Gold at ${formatINR(price.ratePerGram)} / g`, value: price.metalValue },
    ...(price.makingCharges ? [{ label: price.makingCharges > 0 ? `Making (x${price.rule.multiplier})` : `Purity (x${price.rule.multiplier})`, value: price.makingCharges }] : []),
    { label: "Labour", value: price.labourCharge },
    ...(price.gst ? [{ label: `GST (${price.rule.gstPct}%)`, value: price.gst }] : [])
  ] : [
    { label: "Metal value", value: price.metalValue },
    { label: "Making charges", value: price.makingCharges },
    { label: "GST (3%)", value: price.gst }
  ];
  const other = price.total - listed.reduce((sum, part) => sum + part.value, 0);
  const parts = other >= 1 ? [...listed, { label: "Labour", value: other }] : listed;

  return (
    <>
      <div className="scrim open" onClick={onClose} />
      <aside aria-label={product.name} aria-modal="true" className="detail-drawer" data-piece ref={panel} role="dialog" tabIndex={-1}>
        <div className="detail-media">
          <div className="detail-zoom" onPointerMove={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            event.currentTarget.style.setProperty("--zx", `${((event.clientX - box.left) / box.width) * 100}%`);
            event.currentTarget.style.setProperty("--zy", `${((event.clientY - box.top) / box.height) * 100}%`);
          }}>
            <img className="detail-image" key={selected} src={photos[selected] ? photoUrl(photos[selected], "full") : getProductImage(product)} alt={product.name} />
          </div>
          {referencePhoto(product) ? <p className="ref-caption">Design for reference. Your piece may differ slightly.</p> : null}
          {photos.length > 1 ? (
            <div className="photo-strip">
              {photos.map((photo, index) => (
                <button aria-label={`Show photo ${index + 1}`} aria-pressed={index === selected} key={photo} onClick={() => setSelected(index)} type="button">
                  <img src={photoUrl(photo, "thumb")} alt="" />
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <div className="detail-body">
          <div className="detail-top">
            <h2>{product.name}</h2>
            <button aria-label="Close" className="icon-button plain" onClick={onClose} type="button"><X size={22} /></button>
          </div>
          <p className="subtext">{product.description}</p>
          <p className="detail-price"><Amount value={price.total} /></p>
          <div className="toolbar">
            <button className="button" disabled={product.stockQty <= 0} onClick={(event) => addToCart(product.id, event.currentTarget)} type="button"><ShoppingBag size={18} /> {product.stockQty > 0 ? "Add to cart" : "Sold out"}</button>
            <button className="button ghost" disabled={product.stockQty <= 0} onClick={() => onOrder(product)} type="button">Order now</button>
            {isAdmin ? <button className="button ghost" onClick={onEdit} type="button">Edit</button> : null}
          </div>
          <div className="detail-section">
            <h3>How the price is made</h3>
            <ul className="breakup">
              {parts.map((part) => (
                <li key={part.label}>
                  <span>{part.label}</span>
                  <strong>{formatINR(part.value)}</strong>
                  <i style={{ width: `${Math.max(0, part.value / price.total) * 100}%` }} />
                </li>
              ))}
            </ul>
          </div>
          <div className="detail-section">
            <h3>Details</h3>
            <dl className="facts">
              <div><dt>Metal</dt><dd>{product.category}</dd></div>
              <div><dt>Purity</dt><dd>{purityLabel(product)}</dd></div>
              <div><dt>Net weight</dt><dd>{product.netWeight} g</dd></div>
              <div><dt>Gross weight</dt><dd>{product.grossWeight} g</dd></div>
              <div><dt>Hallmark</dt><dd>{product.hallmarkId}</dd></div>
              <div><dt>Collection</dt><dd>{product.collectionName}</dd></div>
              <div><dt>Stones</dt><dd>{product.stoneDetails || "None"}</dd></div>
              <div><dt>Occasion</dt><dd>{product.occasion}</dd></div>
            </dl>
          </div>
        </div>
      </aside>
    </>
  );
}

function Orders({
  loading,
  onShop,
  onSaveOrder,
  orders,
  placingOrder,
  products,
  rate,
  isAdmin,
  deleteOrder,
  setPlacingOrder
}: {
  loading: boolean;
  onShop: () => void;
  onSaveOrder: (order: Order) => Promise<void>;
  orders: Order[];
  placingOrder: Order | null;
  products: Product[];
  rate: GoldRate;
  isAdmin: boolean;
  deleteOrder: (orderId: string) => void;
  setPlacingOrder: (order: Order | null) => void;
}) {
  return (
    <>
      {placingOrder ? <OrderForm key={placingOrder.id} isAdmin={isAdmin} order={placingOrder} products={products} rate={rate} onCancel={() => setPlacingOrder(null)} onSave={onSaveOrder} /> : null}
      {!isAdmin && !placingOrder ? <OrderTracker loading={loading} onShop={onShop} orders={orders} products={products} /> : null}
      {isAdmin ? <section className="panel">
        <div className="panel-header">
          <h2>All orders</h2>
          <p className="subtext">Place, edit and update store orders.</p>
        </div>
        <SimpleTable
          columns={["Order", "Customer", "Product", "Qty", "Payment", "Status", "Total", "Actions"]}
          rows={orders.map((order) => {
            const product = products.find((item) => item.id === order.productId);
            return [
              order.id,
              `${order.customer} (${order.phone})${order.userEmail ? ` - ${order.userEmail}` : ""}`,
              product?.name || order.productId,
              String(order.qty),
              order.payment,
              order.status,
              formatINR(order.total),
              <div className="row-actions" key={order.id}>
                <button className="small-button" onClick={() => setPlacingOrder(order)} type="button">Edit</button>
                <button className="small-button danger" onClick={() => deleteOrder(order.id)} type="button">Delete</button>
              </div>
            ];
          })}
        />
      </section> : null}
    </>
  );
}

function OrderForm({ isAdmin, onCancel, onSave, order, products, rate }: { isAdmin: boolean; onCancel: () => void; onSave: (order: Order) => Promise<void>; order: Order; products: Product[]; rate: GoldRate }) {
  const [draft, setDraft] = useState(order);
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);

  function updateProduct(productId: string) {
    const product = products.find((item) => item.id === productId);
    setDraft({ ...draft, productId, total: product ? calculateProductPrice(product, rate).total * draft.qty : draft.total });
  }

  function updateQty(qty: number) {
    const product = products.find((item) => item.id === draft.productId);
    setDraft({ ...draft, qty, total: product ? calculateProductPrice(product, rate).total * qty : draft.total });
  }

  return (
    <form className="panel" onSubmit={async (event) => {
      event.preventDefault();
      // A double click must not place the order twice. The ref blocks it before the button redraws.
      if (submitting.current || (!isAdmin && !draft.paymentRef?.trim())) return;
      submitting.current = true;
      setSaving(true);
      await onSave(draft);
      submitting.current = false;
      setSaving(false);
    }}>
      <div className="panel-header">
        <h2>{isAdmin ? "Order details" : "Place your order"}</h2>
        <div className="toolbar">
          <button className="button ghost" onClick={onCancel} type="button">Cancel</button>
          <button className="button" disabled={saving} type="submit">{saving ? "Saving..." : "Place order"}</button>
        </div>
      </div>
      <div className="form-grid">
        <label>Customer
          <input onChange={(event) => setDraft({ ...draft, customer: event.target.value })} required value={draft.customer} />
        </label>
        <label>Phone
          <input onChange={(event) => setDraft({ ...draft, phone: event.target.value })} required value={draft.phone} />
        </label>
        <label>Product
          <select onChange={(event) => updateProduct(event.target.value)} value={draft.productId}>
            {products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}
          </select>
        </label>
        <label>Quantity
          <input max={isAdmin ? undefined : products.find((item) => item.id === draft.productId)?.stockQty} min="1" onChange={(event) => updateQty(Number(event.target.value))} type="number" value={draft.qty} />
        </label>
        {isAdmin ? (
          <label>Payment
            <select onChange={(event) => setDraft({ ...draft, payment: event.target.value })} value={draft.payment}>
              {["UPI", "Card", "Net Banking", "Cash", "COD"].map((value) => <option key={value}>{value}</option>)}
            </select>
          </label>
        ) : null}
        {isAdmin ? (
          <>
            <label>Status
              <select onChange={(event) => setDraft({ ...draft, status: event.target.value })} value={draft.status}>
                {["Placed", "Confirmed", "Packed", "Shipped", "Delivered", "Cancelled"].map((value) => <option key={value}>{value}</option>)}
              </select>
            </label>
            <label>Date
              <input onChange={(event) => setDraft({ ...draft, date: event.target.value })} type="date" value={draft.date} />
            </label>
          </>
        ) : null}
        <Metric label="Order total" value={<Amount value={draft.total} />} />
        {!isAdmin ? (
          <div className="payment-box">
            <div>
              <h3>Pay by UPI</h3>
              <p className="subtext">Scan the PhonePe QR and enter your UPI transaction/reference ID. We confirm your order after checking the payment.</p>
              <label>UPI transaction ID
                <input onChange={(event) => setDraft({ ...draft, paymentRef: event.target.value })} placeholder="Enter UPI reference number" required value={draft.paymentRef || ""} />
              </label>
            </div>
            <img src={PAYMENT_QR_URL} alt="PhonePe payment QR for Jain Jewellers" />
          </div>
        ) : null}
      </div>
    </form>
  );
}

function Rates({
  isAdmin,
  products,
  rate,
  setNotice,
  setRate
}: {
  isAdmin: boolean;
  products: Product[];
  rate: GoldRate;
  setNotice: (notice: string) => void;
  setRate: (rate: GoldRate) => void;
}) {
  const [draft, setDraft] = useState(rate);
  const silverProducts = products.filter((product) => product.metal === "silver" || product.category === "Silver");

  useEffect(() => {
    setDraft(rate);
  }, [rate]);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!isAdmin) {
      setNotice("Only admin can edit rates.");
      return;
    }
    setRate(draft);
    setNotice("Daily rates saved. Product prices recalculated instantly.");
  }

  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <h2>Gold and silver rate management</h2>
          <p className="subtext">Enter gold per 10 g and silver per kg, as the market quotes them. The site works out the price per gram for every piece.</p>
        </div>
        <button className="button ghost" onClick={() => setNotice("Automatic rates are not connected yet. Please enter today's rates by hand.")} type="button">Sync bullion API</button>
      </div>
      <form className="form-grid" onSubmit={submit}>
        <label>City
          <input onChange={(event) => setDraft({ ...draft, city: event.target.value })} value={draft.city} />
        </label>
        <label>Date
          <input onChange={(event) => setDraft({ ...draft, date: event.target.value })} type="date" value={draft.date} />
        </label>
        <label>22K gold, ₹ per 10 g
          <input min="0" onChange={(event) => setDraft({ ...draft, rate22k: Number(event.target.value) / 10 })} step="1" type="number" value={Math.round(draft.rate22k * 10)} />
        </label>
        <label>24K gold, ₹ per 10 g
          <input min="0" onChange={(event) => setDraft({ ...draft, rate24k: Number(event.target.value) / 10 })} step="1" type="number" value={Math.round(draft.rate24k * 10)} />
        </label>
        <label>20K gold, ₹ per 10 g
          <input min="0" onChange={(event) => setDraft({ ...draft, rate20k: Number(event.target.value) / 10 })} step="1" type="number" value={Math.round(draft.rate20k * 10)} />
        </label>
        <label>18K gold, ₹ per 10 g
          <input min="0" onChange={(event) => setDraft({ ...draft, rate18k: Number(event.target.value) / 10 })} step="1" type="number" value={Math.round(draft.rate18k * 10)} />
        </label>
        <label>Silver, ₹ per kg
          <input min="0" onChange={(event) => setDraft({ ...draft, silverRate: Number(event.target.value) / 1000 })} step="1" type="number" value={Math.round(draft.silverRate * 1000)} />
        </label>
        <div className="form-actions">
          <button className="button" disabled={!isAdmin} type="submit">Save rates</button>
        </div>
      </form>
      <div className="rate-preview">
        <Metric label="Silver rate per gram" value={`${formatINR(draft.silverRate)} / g`} />
        <Metric label="Silver products" value={String(silverProducts.length)} />
        <Metric
          label="Silver inventory value"
          value={formatINR(silverProducts.reduce((sum, product) => sum + calculateProductPrice(product, draft).total * product.stockQty, 0))}
        />
      </div>
      <SimpleTable
        columns={["Silver product", "Purity", "Net weight", "Making", "Live price"]}
        rows={silverProducts.map((product) => {
          const price = calculateProductPrice(product, draft);
          return [
            product.name,
            String(product.purityKt),
            `${product.netWeight}g`,
            `${product.makingChargePct}%`,
            formatINR(price.total)
          ];
        })}
      />
    </section>
  );
}

function GenericManager({
  deleteItem,
  editItem,
  isAdmin,
  items,
  module
}: {
  deleteItem: (module: GenericModule, id: string) => void;
  editItem: (item: never) => void;
  isAdmin: boolean;
  items: GenericItem[];
  module: GenericModule;
}) {
  const columns = getGenericColumns(module);
  return (
    <section className="panel">
      <div className="panel-header">
        <h2>{genericTitle(module)}</h2>
        <p className="subtext">Create new, edit and delete records from this module.</p>
      </div>
      <SimpleTable
        columns={[...columns.map((column) => column.label), "Actions"]}
        rows={items.map((item) => [
          ...columns.map((column) => String(item[column.key as keyof GenericItem] ?? "")),
          <div className="row-actions" key={item.id}>
            <button className="small-button" disabled={!isAdmin} onClick={() => editItem(item as never)} type="button">Edit</button>
            {isAdmin ? (
              <button className="small-button danger" onClick={() => deleteItem(module, item.id)} type="button">Delete</button>
            ) : null}
          </div>
        ])}
      />
    </section>
  );
}

function GenericForm({ item, module, onCancel, onSave }: { item: GenericItem; module: GenericModule; onCancel: () => void; onSave: (item: GenericItem) => void }) {
  const [draft, setDraft] = useState<GenericItem>(item);
  const fields = getGenericColumns(module);

  return (
    <form className="panel" onSubmit={(event) => {
      event.preventDefault();
      onSave(draft);
    }}>
      <div className="panel-header">
        <h2>{draft.id ? "Edit" : "Create"} {genericTitle(module)}</h2>
        <div className="toolbar">
          <button className="button ghost" onClick={onCancel} type="button">Cancel</button>
          <button className="button" type="submit">Save</button>
        </div>
      </div>
      <div className="form-grid">
        {fields.map((field) => (
          <label key={field.key}>{field.label}
            <input
              onChange={(event) => setDraft({ ...draft, [field.key]: field.type === "number" ? Number(event.target.value) : event.target.value })}
              type={field.type || "text"}
              value={String(draft[field.key as keyof GenericItem] ?? "")}
            />
          </label>
        ))}
      </div>
    </form>
  );
}

function CartDrawer({
  cart,
  cartOpen,
  isAdmin,
  placeCartOrder,
  products,
  rate,
  setCartOpen,
  startOrder,
  totals,
  updateCart
}: {
  cart: CartLine[];
  cartOpen: boolean;
  isAdmin: boolean;
  placeCartOrder: () => void;
  products: Product[];
  rate: GoldRate;
  setCartOpen: (open: boolean) => void;
  startOrder: (product: Product, qty: number) => void;
  totals: { cartTotal: number };
  updateCart: (productId: string, qty: number) => void;
}) {
  const panel = usePanel(cartOpen, () => setCartOpen(false));
  const lines = cart.flatMap((line) => {
    const product = products.find((item) => item.id === line.productId);
    return product ? [{ product, qty: line.qty, price: calculateProductPrice(product, rate).total }] : [];
  });

  return (
    <>
      <div className={`scrim ${cartOpen ? "open" : ""}`} onClick={() => setCartOpen(false)} />
      <aside aria-label="Cart" aria-modal="true" className={`cart-drawer ${cartOpen ? "open" : ""}`} ref={panel} role="dialog" tabIndex={-1}>
        <div className="panel-header">
          <h2>Your cart</h2>
          <button aria-label="Close cart" className="icon-button plain" onClick={() => setCartOpen(false)} type="button"><X size={22} /></button>
        </div>
        <div className="cart-body">
          {lines.length === 0 ? <p className="subtext">Your cart is empty.</p> : null}
          {lines.map(({ price, product, qty }) => (
            <div className="cart-line" key={product.id}>
              <img alt="" src={getProductImage(product, "thumb")} />
              <div>
                <strong>{product.name}</strong>
                <p>{formatINR(price)} each</p>
                <div className="qty">
                  <button aria-label={`One less ${product.name}`} onClick={() => updateCart(product.id, qty - 1)} type="button">-</button>
                  <span>{qty}</span>
                  <button aria-label={`One more ${product.name}`} disabled={qty >= product.stockQty} onClick={() => updateCart(product.id, qty + 1)} type="button">+</button>
                </div>
              </div>
              <div className="cart-line-end">
                <strong>{formatINR(price * qty)}</strong>
                {isAdmin ? null : <button className="small-button" disabled={product.stockQty < qty} onClick={() => startOrder(product, qty)} type="button">{product.stockQty < qty ? "Not in stock" : "Order"}</button>}
              </div>
            </div>
          ))}
        </div>
        <div className="cart-footer">
          <span>Total</span>
          <strong><Amount value={totals.cartTotal} /></strong>
          {isAdmin
            ? <button className="button" disabled={lines.length === 0} onClick={() => placeCartOrder()} type="button">Place order</button>
            : <p>Each piece is ordered and paid for on its own.</p>}
        </div>
      </aside>
    </>
  );
}

/** Messages slide in and leave on their own. Problems stay until they are closed. */
function Toast({ notice }: { notice: Notice }) {
  const [closed, setClosed] = useState(0);
  useEffect(() => {
    if (notice.problem) return;
    const timer = window.setTimeout(() => setClosed(notice.id), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);
  return (
    <div aria-live="polite" className="toasts">
      {notice.id !== closed ? (
        <div className={`toast ${notice.problem ? "problem" : ""}`} key={notice.id}>
          <span>{notice.text}</span>
          <button aria-label="Close message" onClick={() => setClosed(notice.id)} type="button"><X size={18} /></button>
        </div>
      ) : null}
    </div>
  );
}

function SimpleTable({ columns, rows }: { columns: string[]; rows: Array<Array<string | JSX.Element>> }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>{columns.map((column) => <th key={column}>{column}</th>)}</tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr><td colSpan={columns.length}>No records yet. Use Create new.</td></tr>
          ) : rows.map((row, index) => (
            <tr key={index}>{row.map((cell, cellIndex) => <td key={cellIndex}>{cell}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="card" data-tilt="7">
      <div className="card-label">{label}</div>
      <div className="card-value">{value}</div>
    </div>
  );
}

function createOrderDraft(product: Product | undefined, rate: GoldRate, isAdmin: boolean, sessionUser: SessionUser | null): Order {
  return {
    id: newId("ORD"),
    customer: isAdmin ? "Walk-in Customer" : sessionUser?.name || "My order",
    phone: isAdmin ? "9999999999" : sessionUser?.phone || "",
    productId: product?.id || "",
    qty: 1,
    payment: isAdmin ? "UPI" : "PhonePe / UPI",
    status: isAdmin ? "Placed" : "Payment pending",
    total: product ? calculateProductPrice(product, rate).total : 0,
    date: new Date().toISOString().slice(0, 10),
    userId: isAdmin ? undefined : sessionUser?.id,
    userEmail: isAdmin ? undefined : sessionUser?.email
  };
}

function newId(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`.toUpperCase();
}

function isGenericModule(module: ModuleId): module is GenericModule {
  return ["dashboard", "schemes", "showrooms", "notifications", "users"].includes(module);
}

function createGenericDraft(module: GenericModule): GenericItem {
  const suffix = Date.now().toString().slice(-6);
  if (module === "dashboard") return { id: `ANL-${suffix}`, title: "New metric", metric: "Sales", value: "₹0", owner: "Admin" };
  if (module === "schemes") return { id: `SCH-${suffix}`, customer: "New Customer", plan: "Golden Bloom", monthlyAmount: 10000, paid: 0, maturityDate: "2026-12-31", status: "Active" };
  if (module === "showrooms") return { id: `SHR-${suffix}`, name: "New Showroom", city: "Mumbai", address: "", phone: "", hours: "10:30 AM - 8:30 PM", services: "Sales, Repair" };
  if (module === "notifications") return { id: `NTF-${suffix}`, title: "New notification", audience: "All customers", channel: "Push", schedule: "Today", status: "Draft" };
  return { id: `USR-${suffix}`, name: "New User", phone: "", city: "Mumbai", tier: "Silver", points: 0 };
}

function getGenericItems(module: GenericModule, data: { analytics: AnalyticsNote[]; schemes: Scheme[]; showrooms: Showroom[]; notifications: NotificationItem[]; users: UserRecord[] }): GenericItem[] {
  if (module === "dashboard") return data.analytics;
  if (module === "schemes") return data.schemes;
  if (module === "showrooms") return data.showrooms;
  if (module === "notifications") return data.notifications;
  return data.users;
}

function getGenericColumns(module: GenericModule): Array<{ key: string; label: string; type?: string }> {
  if (module === "dashboard") return [
    { key: "title", label: "Title" },
    { key: "metric", label: "Metric" },
    { key: "value", label: "Value" },
    { key: "owner", label: "Owner" }
  ];
  if (module === "schemes") return [
    { key: "customer", label: "Customer" },
    { key: "plan", label: "Plan" },
    { key: "monthlyAmount", label: "Monthly Amount", type: "number" },
    { key: "paid", label: "Paid", type: "number" },
    { key: "maturityDate", label: "Maturity Date", type: "date" },
    { key: "status", label: "Status" }
  ];
  if (module === "showrooms") return [
    { key: "name", label: "Name" },
    { key: "city", label: "City" },
    { key: "address", label: "Address" },
    { key: "phone", label: "Phone" },
    { key: "hours", label: "Hours" },
    { key: "services", label: "Services" }
  ];
  if (module === "notifications") return [
    { key: "title", label: "Title" },
    { key: "audience", label: "Audience" },
    { key: "channel", label: "Channel" },
    { key: "schedule", label: "Schedule" },
    { key: "status", label: "Status" }
  ];
  return [
    { key: "name", label: "Name" },
    { key: "phone", label: "Phone" },
    { key: "city", label: "City" },
    { key: "tier", label: "Tier" },
    { key: "points", label: "Points", type: "number" }
  ];
}

function genericTitle(module: GenericModule) {
  return modules.find((item) => item.id === module)?.label || module;
}

async function fetchAdminData<T>(module: GenericModule) {
  return (await api<{ items: T[] | null }>(`/admin-data/${module}`)).items ?? [];
}

/** Earlier versions saved every customer's orders and records in each visitor's browser. */
function removeOldSharedRecords() {
  ["jj-admin-role", "jj-session-user", "jj-orders", "jj-users", "jj-schemes", "jj-notifications", "jj-analytics"]
    .forEach((key) => localStorage.removeItem(key));
}

async function syncProductsToApi(previous: Product[], next: Product[]) {
  const nextIds = new Set(next.map((product) => product.id));
  const previousById = new Map(previous.map((product) => [product.id, JSON.stringify(product)]));
  const changed = next.filter((product) => previousById.get(product.id) !== JSON.stringify(product));
  const removed = previous.filter((product) => !nextIds.has(product.id));

  await Promise.all([
    ...changed.map((product) => api(`/products/${encodeURIComponent(product.id)}`, { method: "PUT", body: product })),
    ...removed.map((product) => api(`/products/${encodeURIComponent(product.id)}`, { method: "DELETE" }))
  ]);
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const saved = localStorage.getItem(key);
    return saved ? JSON.parse(saved) as T : fallback;
  } catch {
    return fallback;
  }
}

/** The browser only keeps these copies for speed, so a full or blocked store must not stop the page. */
function saveJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    localStorage.removeItem(key);
  }
}
