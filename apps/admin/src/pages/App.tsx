import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  Bell,
  ChartNoAxesCombined,
  Download,
  Gem,
  LogOut,
  MapPin,
  PackageCheck,
  ReceiptText,
  ShoppingBag,
  Trash2,
  Users,
  WalletCards
} from "lucide-react";
import {
  calculateProductPrice,
  currentDemoRate,
  formatINR,
  seedProducts,
  type GoldRate,
  type Product
} from "@jain-jewellers/shared";
import { api, ApiError, errorMessage, loadSession, saveSession, type Session, type SessionUser } from "../lib/api";
import { isRealPhoto, photoUrl, preparePhoto, uploadPhoto, type PreparedPhoto } from "../lib/photos";

const modules = [
  { id: "dashboard", label: "Analytics", icon: ChartNoAxesCombined },
  { id: "products", label: "Products", icon: Gem },
  { id: "orders", label: "Orders", icon: PackageCheck },
  { id: "schemes", label: "Schemes", icon: WalletCards },
  { id: "rates", label: "Gold Rates", icon: ReceiptText },
  { id: "showrooms", label: "Showrooms", icon: MapPin },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "users", label: "Users & Loyalty", icon: Users }
] as const;

const customerModules: ModuleId[] = ["products", "orders", "rates", "showrooms"];

type ModuleId = (typeof modules)[number]["id"];
type CartLine = { productId: string; qty: number };
type Order = { id: string; customer: string; phone: string; productId: string; qty: number; payment: string; status: string; total: number; date: string; paymentRef?: string; userId?: string; userEmail?: string };
type Scheme = { id: string; customer: string; plan: string; monthlyAmount: number; paid: number; maturityDate: string; status: string };
type Showroom = { id: string; name: string; city: string; address: string; phone: string; hours: string; services: string };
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
  subCategory: "Rings",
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

export function App() {
  const [session, setSession] = useState<Session | null>(loadSession);
  const sessionUser = session?.user ?? null;
  const isAdmin = sessionUser?.role === "admin";
  const [active, setActive] = useState<ModuleId>(isAdmin ? "dashboard" : "products");
  const [products, setProducts] = useState<Product[]>(() => readJson("jj-products", []));
  const [rate, setRate] = useState<GoldRate>(() => ({ ...currentDemoRate, ...readJson("jj-rate", currentDemoRate) }));
  const [cart, setCart] = useState<CartLine[]>(() => readJson("jj-cart", []));
  const [orders, setOrders] = useState<Order[]>([]);
  const [schemes, setSchemes] = useState<Scheme[]>([]);
  const [showrooms, setShowrooms] = useState<Showroom[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsNote[]>([]);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [detailProduct, setDetailProduct] = useState<Product | null>(null);
  const [editingGeneric, setEditingGeneric] = useState<{ module: GenericModule; item: GenericItem } | null>(null);
  const [placingOrder, setPlacingOrder] = useState<Order | null>(null);
  const [notice, setNotice] = useState("Loading the latest products and rates...");
  const [cartOpen, setCartOpen] = useState(false);
  const [loginMessage, setLoginMessage] = useState("");

  useEffect(() => {
    if (!session) return;
    let cancelled = false;

    async function loadSharedData() {
      try {
        const [productsData, rateData, showroomsData, ordersData] = await Promise.all([
          api<{ products: Product[] }>("/products"),
          api<{ rate: GoldRate }>(`/gold-rates/current?city=${encodeURIComponent(rate.city)}`),
          fetchAdminData<Showroom>("showrooms"),
          api<{ orders: Order[] }>("/orders")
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
        setNotice(isAdmin ? "Shop data loaded." : `Welcome, ${session?.user.name}.`);
      } catch (error) {
        if (!cancelled) reportError(error);
      }
    }

    void loadSharedData();
    return () => {
      cancelled = true;
    };
  }, [isAdmin, rate.city, session]);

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
    setLoginMessage(message || "");
  }

  function reportError(error: unknown, prefix = "") {
    if (error instanceof ApiError && error.status === 401) {
      signOut("Your session has ended. Please sign in again.");
      return;
    }
    setNotice(prefix + errorMessage(error));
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

  function persistRate(next: GoldRate) {
    if (!isAdmin) return;
    const previous = rate;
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

  function addToCart(productId: string) {
    const product = products.find((item) => item.id === productId);
    if (!product || product.stockQty <= 0) return;
    const existing = cart.find((line) => line.productId === productId);
    const nextCart = existing
      ? cart.map((line) => line.productId === productId ? { ...line, qty: line.qty + 1 } : line)
      : [...cart, { productId, qty: 1 }];
    persistCart(nextCart);
    setCartOpen(true);
    setNotice(`${product.name} added to cart.`);
  }

  function updateCart(productId: string, qty: number) {
    persistCart(cart.map((line) => line.productId === productId ? { ...line, qty } : line).filter((line) => line.qty > 0));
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

  async function placeCartOrder(customer = "Walk-in Customer", phone = "9999999999") {
    if (!cart.length) {
      setNotice("Cart is empty.");
      return;
    }
    if (!isAdmin) {
      const line = cart[0];
      const product = products.find((item) => item.id === line.productId);
      if (!product) {
        setNotice("No valid cart products found.");
        return;
      }
      setPlacingOrder({ ...createOrderDraft(product, rate, false, sessionUser), qty: line.qty, total: calculateProductPrice(product, rate).total * line.qty });
      setCartOpen(false);
      setActive("orders");
      setNotice("Complete payment to confirm your order.");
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
    setActive(next.user.role === "admin" ? "dashboard" : "products");
  }

  if (!session) {
    return <LoginScreen message={loginMessage} onLogin={handleLogin} />;
  }

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="logo">
          <div className="logo-mark">JJ</div>
          <div>
            <strong>Jain Jewellers</strong>
            <small>Pure. Trusted. Timeless.</small>
          </div>
        </div>
        <nav className="nav" aria-label="Admin modules">
          {modules.filter((module) => isAdmin || customerModules.includes(module.id)).map((module) => {
            const Icon = module.icon;
            return (
              <button
                key={module.id}
                className={active === module.id ? "active" : ""}
                onClick={() => {
                  setActive(module.id);
                  setEditingGeneric(null);
                  setEditingProduct(null);
                  setPlacingOrder(null);
                }}
                type="button"
              >
                <Icon size={18} />
                {module.label}
              </button>
            );
          })}
        </nav>
      </aside>

      <main className="main">
        <div className="topline">
          <div>
            <p className="eyebrow">{isAdmin ? "Admin panel" : "Jain Jewellers"}</p>
            <h1>{modules.find((module) => module.id === active)?.label}</h1>
            <p className="subtext">{isAdmin ? "Admin access: create, edit and delete enabled." : "Customer access: browse, add to cart and view your own orders."}</p>
          </div>
          <div className="toolbar">
            <button className="button ghost" onClick={downloadCsv} type="button"><Download size={16} /> CSV</button>
            <button className="button" disabled={!isAdmin && active !== "orders"} onClick={handleCreateNew} type="button">Create new</button>
            {isAdmin ? <button className="button ghost" onClick={resetDemoData} type="button">Reset data</button> : null}
            <button className="button ghost" onClick={() => setCartOpen(true)} type="button">
              <ShoppingBag size={16} /> Cart {totals.cartCount}
            </button>
            <button className="button ghost" onClick={() => signOut()} type="button">
              <LogOut size={16} /> Logout
            </button>
          </div>
        </div>

        <div className="notice" role="status">{notice}</div>

        {active === "dashboard" ? (
          <Dashboard analytics={analytics} deleteGeneric={deleteGeneric} editGeneric={(item) => setEditingGeneric({ module: "dashboard", item })} isAdmin={isAdmin} rate={rate} totals={totals} />
        ) : null}
        {active === "products" ? (
          <Products
            addToCart={addToCart}
            editingProduct={editingProduct}
            products={products}
            rate={rate}
            setDetailProduct={setDetailProduct}
            setEditingProduct={setEditingProduct}
            setNotice={setNotice}
            sessionUser={sessionUser}
            setActive={setActive}
            setPlacingOrder={setPlacingOrder}
            saveProduct={saveProduct}
            setProducts={persistProducts}
            isAdmin={isAdmin}
          />
        ) : null}
        {active === "orders" ? (
          <Orders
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
        {active === "rates" ? <Rates isAdmin={isAdmin} products={products} rate={rate} setNotice={setNotice} setRate={persistRate} /> : null}
        {active === "schemes" ? <GenericManager isAdmin={isAdmin} module="schemes" items={schemes} editItem={(item) => setEditingGeneric({ module: "schemes", item })} deleteItem={deleteGeneric} /> : null}
        {active === "showrooms" ? <GenericManager isAdmin={isAdmin} module="showrooms" items={showrooms} editItem={(item) => setEditingGeneric({ module: "showrooms", item })} deleteItem={deleteGeneric} /> : null}
        {active === "notifications" ? <GenericManager isAdmin={isAdmin} module="notifications" items={notifications} editItem={(item) => setEditingGeneric({ module: "notifications", item })} deleteItem={deleteGeneric} /> : null}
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

      <CartDrawer
        cart={cart}
        cartOpen={cartOpen}
        isAdmin={isAdmin}
        placeCartOrder={placeCartOrder}
        products={products}
        rate={rate}
        setCartOpen={setCartOpen}
        totals={totals}
        updateCart={updateCart}
      />

      {detailProduct ? (
        <ProductDetail isAdmin={isAdmin} product={detailProduct} rate={rate} onClose={() => setDetailProduct(null)} onEdit={() => {
          setEditingProduct(detailProduct);
          setDetailProduct(null);
        }} />
      ) : null}
    </div>
  );
}

function LoginScreen({ message, onLogin }: { message: string; onLogin: (session: Session) => void }) {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [city, setCity] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(message);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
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
      <form className="login-card" onSubmit={submit}>
        <div className="login-mark">JJ</div>
        <p className="eyebrow">Pure. Trusted. Timeless.</p>
        <h1>Jain Jewellers Login</h1>
        <p className="login-copy">Sign in to browse products, place orders, and view your order history.</p>
        <div className="segmented">
          <button className={mode === "signin" ? "active" : ""} onClick={() => setMode("signin")} type="button">Sign in</button>
          <button className={mode === "signup" ? "active" : ""} onClick={() => setMode("signup")} type="button">Create account</button>
        </div>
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
        <label>Email
          <input autoComplete="email" inputMode="email" onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" required type="email" value={email} />
        </label>
        <label>Password
          <input onChange={(event) => setPassword(event.target.value)} autoComplete={mode === "signup" ? "new-password" : "current-password"} minLength={mode === "signup" ? 8 : undefined} placeholder={mode === "signup" ? "At least 8 characters" : "Enter password"} required type="password" value={password} />
        </label>
        {error ? <div className="error">{error}</div> : null}
        <button className="button" disabled={busy} type="submit">{busy ? "Please wait..." : mode === "signup" ? "Create account" : "Sign in"}</button>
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
        <Metric label="Products" value={String(totals.products)} />
        <Metric label="Active orders" value={String(totals.activeOrders)} />
        <Metric label="Saving schemes" value={String(totals.schemes)} />
        <Metric label="Inventory value" value={formatINR(totals.inventoryValue)} />
      </section>
      <section className="panel">
        <div className="panel-header">
          <h2>Today rate board</h2>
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
  sessionUser,
  setActive,
  setPlacingOrder,
  saveProduct,
  setProducts,
  isAdmin
}: {
  addToCart: (productId: string) => void;
  editingProduct: Product | null;
  isAdmin: boolean;
  products: Product[];
  rate: GoldRate;
  setDetailProduct: (product: Product) => void;
  setEditingProduct: (product: Product | null) => void;
  setNotice: (notice: string) => void;
  sessionUser: SessionUser | null;
  setActive: (module: ModuleId) => void;
  setPlacingOrder: (order: Order) => void;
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
            <h2>{isAdmin ? "Product management" : "Our jewellery"}</h2>
            <p className="subtext">Click a product name/image to see photos, details and price breakup.</p>
          </div>
          <input className="search" onChange={(event) => setQuery(event.target.value)} placeholder="Search products" value={query} />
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
                  <tr key={product.id}>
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
                    <td>{product.purityKt}K</td>
                    <td>{product.netWeight}g</td>
                    <td>{product.makingChargePct}%</td>
                    <td>{product.stockQty}</td>
                    <td>{formatINR(price.total)}</td>
                    <td>{product.hallmarkId}</td>
                    <td>
                      <div className="row-actions">
                        <button className="small-button" onClick={() => addToCart(product.id)} type="button">Cart</button>
                        <button className="small-button" onClick={() => {
                          setPlacingOrder(createOrderDraft(product, rate, isAdmin, sessionUser));
                          setActive("orders");
                        }} type="button">Order</button>
                        {isAdmin ? <button className="small-button" onClick={() => setEditingProduct(product)} type="button">Edit</button> : null}
                        {isAdmin ? (
                          <button className="small-button danger" onClick={() => deleteProduct(product.id)} type="button"><Trash2 size={14} /></button>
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
            <img className="image-preview" src={productImage(draft)} alt="Sample drawing, shown until you add a photo" />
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
          <label>Sub-category
            <select onChange={(event) => setField("subCategory", event.target.value as Product["subCategory"])} value={draft.subCategory}>
              {["Necklaces", "Rings", "Earrings", "Bangles", "Pendants", "Chains", "Nose Pins", "Anklets", "Bracelets", "Mangalsutra", "Men's Jewellery", "Kids' Collection"].map((value) => <option key={value}>{value}</option>)}
            </select>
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

function ProductDetail({ isAdmin, onClose, onEdit, product, rate }: { isAdmin: boolean; onClose: () => void; onEdit: () => void; product: Product; rate: GoldRate }) {
  const photos = product.images.filter(isRealPhoto);
  const [selected, setSelected] = useState(0);
  const price = calculateProductPrice(product, rate);
  const reviews = [
    { name: "Neha", text: "Finish is premium and the HUID details gave confidence.", rating: 5 },
    { name: "Rohan", text: "Good weight and transparent price breakup.", rating: 4 },
    { name: "Kavita", text: "Perfect for gifting, packaging felt elegant.", rating: 5 }
  ];

  return (
    <>
      <div className="scrim open" onClick={onClose} />
      <aside className="detail-drawer">
        <div className="panel-header">
          <div>
            <p className="eyebrow">Product detail</p>
            <h2>{product.name}</h2>
          </div>
          <div className="toolbar">
            {isAdmin ? <button className="button ghost" onClick={onEdit} type="button">Edit</button> : null}
            <button className="button ghost" onClick={onClose} type="button">Close</button>
          </div>
        </div>
        <div className="detail-body">
          <img className="detail-image" src={photos[selected] ? photoUrl(photos[selected], "full") : getProductImage(product)} alt={product.name} />
          {photos.length > 1 ? (
            <div className="photo-strip">
              {photos.map((photo, index) => (
                <button aria-label={`Show photo ${index + 1}`} aria-pressed={index === selected} key={photo} onClick={() => setSelected(index)} type="button">
                  <img src={photoUrl(photo, "thumb")} alt="" />
                </button>
              ))}
            </div>
          ) : null}
          <div className="detail-grid">
            <Metric label="Live price" value={formatINR(price.total)} />
            <Metric label="Metal value" value={formatINR(price.metalValue)} />
            <Metric label="Making" value={formatINR(price.makingCharges)} />
            <Metric label="GST 3%" value={formatINR(price.gst)} />
          </div>
          <div className="detail-section">
            <h3>Information</h3>
            <p>{product.description}</p>
            <p><strong>Metal:</strong> {product.category} | <strong>Purity:</strong> {product.purityKt}K | <strong>Gross:</strong> {product.grossWeight}g | <strong>Net:</strong> {product.netWeight}g</p>
            <p><strong>Hallmark:</strong> {product.hallmarkId} | <strong>Collection:</strong> {product.collectionName} | <strong>Stone:</strong> {product.stoneDetails}</p>
          </div>
          <div className="detail-section">
            <h3>Reviews</h3>
            {reviews.map((review) => (
              <div className="review" key={review.name}>
                <strong>{review.name} - {"★".repeat(review.rating)}</strong>
                <p>{review.text}</p>
              </div>
            ))}
          </div>
        </div>
      </aside>
    </>
  );
}

function Orders({
  onSaveOrder,
  orders,
  placingOrder,
  products,
  rate,
  isAdmin,
  deleteOrder,
  setPlacingOrder
}: {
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
      <section className="panel">
        <div className="panel-header">
          <h2>Order management</h2>
          <p className="subtext">{isAdmin ? "Place, edit and update all store orders." : "Place orders and see the ones you have made."}</p>
        </div>
        <SimpleTable
          columns={["Order", "Customer", "Product", "Qty", "Payment", "Status", "Total", "Actions"]}
          rows={orders.map((order) => {
            const product = products.find((item) => item.id === order.productId);
            return [
              order.id,
              `${order.customer} (${order.phone})${isAdmin && order.userEmail ? ` - ${order.userEmail}` : ""}`,
              product?.name || order.productId,
              String(order.qty),
              order.payment,
              order.status,
              formatINR(order.total),
              <div className="row-actions" key={order.id}>
                {isAdmin ? (
                  <>
                    <button className="small-button" onClick={() => setPlacingOrder(order)} type="button">Edit</button>
                    <button className="small-button danger" onClick={() => deleteOrder(order.id)} type="button">Delete</button>
                  </>
                ) : "Contact the shop to change"}
              </div>
            ];
          })}
        />
      </section>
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
        <h2>Place order</h2>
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
          <input min="1" onChange={(event) => updateQty(Number(event.target.value))} type="number" value={draft.qty} />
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
        <Metric label="Order total" value={formatINR(draft.total)} />
        {!isAdmin ? (
          <div className="payment-box">
            <div>
              <h3>Complete Payment</h3>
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
          <p className="subtext">Silver products use the silver rate per gram instantly, just like gold products use 18K, 22K or 24K rates.</p>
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
        <label>22K rate
          <input onChange={(event) => setDraft({ ...draft, rate22k: Number(event.target.value) })} type="number" value={draft.rate22k} />
        </label>
        <label>24K rate
          <input onChange={(event) => setDraft({ ...draft, rate24k: Number(event.target.value) })} type="number" value={draft.rate24k} />
        </label>
        <label>20K rate
          <input onChange={(event) => setDraft({ ...draft, rate20k: Number(event.target.value) })} type="number" value={draft.rate20k} />
        </label>
        <label>18K rate
          <input onChange={(event) => setDraft({ ...draft, rate18k: Number(event.target.value) })} type="number" value={draft.rate18k} />
        </label>
        <label>Silver rate
          <input onChange={(event) => setDraft({ ...draft, silverRate: Number(event.target.value) })} type="number" value={draft.silverRate} />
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
  totals: { cartTotal: number };
  updateCart: (productId: string, qty: number) => void;
}) {
  return (
    <>
      <div className={`scrim ${cartOpen ? "open" : ""}`} onClick={() => setCartOpen(false)} />
      <aside className={`cart-drawer ${cartOpen ? "open" : ""}`}>
        <div className="panel-header">
          <div>
            <p className="eyebrow">Customer cart</p>
            <h2>Add to cart</h2>
          </div>
          <button className="button ghost" onClick={() => setCartOpen(false)} type="button">Close</button>
        </div>
        <div className="cart-body">
          {cart.length === 0 ? <p className="subtext">No products added yet.</p> : null}
          {cart.map((line) => {
            const product = products.find((item) => item.id === line.productId);
            if (!product) return null;
            const price = calculateProductPrice(product, rate);
            return (
              <div className="cart-line" key={line.productId}>
                <div>
                  <strong>{product.name}</strong>
                  <p>{formatINR(price.total)} each</p>
                  <div className="qty">
                    <button onClick={() => updateCart(product.id, line.qty - 1)} type="button">-</button>
                    <span>{line.qty}</span>
                    <button onClick={() => updateCart(product.id, line.qty + 1)} type="button">+</button>
                  </div>
                </div>
                <strong>{formatINR(price.total * line.qty)}</strong>
              </div>
            );
          })}
        </div>
        <div className="cart-footer">
          <span>Total</span>
          <strong>{formatINR(totals.cartTotal)}</strong>
          <button className="button" disabled={cart.length === 0} onClick={placeCartOrder} type="button">
            Place order
          </button>
        </div>
      </aside>
    </>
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

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="card">
      <div className="card-label">{label}</div>
      <div className="card-value">{value}</div>
    </div>
  );
}

function createOrderDraft(product: Product | undefined, rate: GoldRate, isAdmin: boolean, sessionUser: SessionUser | null): Order {
  return {
    id: newId("ORD"),
    customer: isAdmin ? "Walk-in Customer" : sessionUser?.name || "My order",
    phone: isAdmin ? "9999999999" : sessionUser?.phone || "Local customer",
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

function getProductImage(product: Product, size: "thumb" | "full" = "full") {
  const photo = product.images.find(isRealPhoto);
  return photo ? photoUrl(photo, size) : productImage(product);
}

function productImage(product: Product) {
  if (typeof document === "undefined") return "";

  const canvas = document.createElement("canvas");
  canvas.width = 320;
  canvas.height = 240;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  const isSilver = product.category === "Silver" || product.metal === "silver";
  const isPlatinum = product.category === "Platinum" || product.metal === "platinum";
  const base = isSilver ? "#DDE2E7" : isPlatinum ? "#C9D0D8" : "#D8A43A";
  const dark = isSilver ? "#818A94" : isPlatinum ? "#6E7782" : "#8E5D18";
  const accent = product.category === "Diamond" ? "#F8FBFF" : product.category === "Gemstone" ? "#0C7A5B" : "#6B0F1A";

  const background = ctx.createLinearGradient(0, 0, 320, 240);
  background.addColorStop(0, "#FFF8F0");
  background.addColorStop(1, isSilver || isPlatinum ? "#EEF2F5" : "#F7E1AA");
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, 320, 240);

  ctx.fillStyle = "rgba(255,255,255,0.6)";
  ctx.beginPath();
  ctx.arc(262, 42, 48, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(46, 206, 62, 0, Math.PI * 2);
  ctx.fill();

  if (product.subCategory === "Rings" || product.subCategory === "Men's Jewellery") {
    ctx.strokeStyle = base;
    ctx.lineWidth = 20;
    ctx.beginPath();
    ctx.ellipse(160, 138, 60, 46, 0, 0, Math.PI * 2);
    ctx.stroke();
    drawGem(ctx, 160, 74, accent);
  } else if (product.subCategory === "Necklaces" || product.subCategory === "Mangalsutra") {
    ctx.strokeStyle = base;
    ctx.lineWidth = 13;
    ctx.beginPath();
    ctx.arc(160, 54, 96, 0.2 * Math.PI, 0.8 * Math.PI);
    ctx.stroke();
    for (let i = 0; i < 7; i += 1) {
      drawBead(ctx, 82 + i * 26, 130 + Math.abs(3 - i) * 7, base, dark);
    }
    drawGem(ctx, 160, 165, accent);
  } else if (product.subCategory === "Earrings") {
    drawEarring(ctx, 116, 100, base, dark, accent);
    drawEarring(ctx, 204, 100, base, dark, accent);
  } else if (product.subCategory === "Bangles" || product.subCategory === "Bracelets") {
    ctx.strokeStyle = base;
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.ellipse(160, 124, 92, 50, -0.18, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = dark;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.ellipse(160, 124, 66, 35, -0.18, 0, Math.PI * 2);
    ctx.stroke();
  } else if (product.category === "Coins & Bars") {
    const coin = ctx.createRadialGradient(142, 96, 8, 160, 116, 70);
    coin.addColorStop(0, "#FFF4B8");
    coin.addColorStop(0.55, base);
    coin.addColorStop(1, dark);
    ctx.fillStyle = coin;
    ctx.beginPath();
    ctx.arc(160, 116, 62, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(107,15,26,0.82)";
    ctx.font = "700 28px Georgia";
    ctx.textAlign = "center";
    ctx.fillText("JJ", 160, 126);
  } else {
    for (let i = 0; i < 8; i += 1) {
      ctx.save();
      ctx.translate(72 + i * 28, 122 + Math.sin(i) * 8);
      ctx.rotate(i % 2 ? 0.75 : -0.75);
      ctx.strokeStyle = i % 2 ? dark : base;
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.ellipse(0, 0, 18, 9, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  ctx.fillStyle = "rgba(23,17,13,0.75)";
  ctx.font = "700 15px Inter, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(`${product.purityKt}K ${product.category}`, 160, 215);

  return canvas.toDataURL("image/png");
}

function drawGem(ctx: CanvasRenderingContext2D, x: number, y: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - 20);
  ctx.lineTo(x + 24, y);
  ctx.lineTo(x, y + 26);
  ctx.lineTo(x - 24, y);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.7)";
  ctx.lineWidth = 2;
  ctx.stroke();
}

function drawBead(ctx: CanvasRenderingContext2D, x: number, y: number, base: string, dark: string) {
  const bead = ctx.createRadialGradient(x - 5, y - 5, 2, x, y, 12);
  bead.addColorStop(0, "#FFF7CB");
  bead.addColorStop(0.48, base);
  bead.addColorStop(1, dark);
  ctx.fillStyle = bead;
  ctx.beginPath();
  ctx.arc(x, y, 11, 0, Math.PI * 2);
  ctx.fill();
}

function drawEarring(ctx: CanvasRenderingContext2D, x: number, y: number, base: string, dark: string, accent: string) {
  ctx.strokeStyle = base;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(x, y, 25, 0, Math.PI * 2);
  ctx.stroke();
  drawGem(ctx, x, y + 12, accent);
  drawBead(ctx, x, y + 48, base, dark);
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
