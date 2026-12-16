export type MetalType = "gold" | "diamond" | "silver" | "platinum" | "gemstone";

export type PurityKt = 18 | 20 | 22 | 24 | 925 | 950;

export type ProductCategory =
  | "Gold"
  | "Diamond"
  | "Silver"
  | "Platinum"
  | "Gemstone"
  | "Coins & Bars";

export type ProductSubCategory =
  | "Necklaces"
  | "Rings"
  | "Earrings"
  | "Bangles"
  | "Pendants"
  | "Chains"
  | "Nose Pins"
  | "Anklets"
  | "Bracelets"
  | "Mangalsutra"
  | "Men's Jewellery"
  | "Kids' Collection";

export type Occasion = "Wedding" | "Daily wear" | "Festive" | "Office" | "Gifting";

export type GoldRate = {
  city: string;
  date: string;
  rate22k: number;
  rate24k: number;
  rate20k: number;
  rate18k: number;
  silverRate: number;
  /** The shop's price formulas. Kept with the rate because every price needs both. */
  rules?: PricingRule[];
};

export type PricingRule = {
  id: string;
  category: string;
  purity: "18" | "20" | "22" | "24" | "general";
  multiplier: number;
  labour: number;
  gstPct: number;
};

export type Product = {
  id: string;
  name: string;
  category: ProductCategory;
  /** One of shopCategories, an older one from ProductSubCategory, or one the admin typed. */
  subCategory: string;
  metal: MetalType;
  purityKt: PurityKt;
  grossWeight: number;
  netWeight: number;
  makingChargePct: number;
  labourCharge?: number;
  stoneDetails?: string;
  images: string[];
  stockQty: number;
  hallmarkId: string;
  collectionName: string;
  occasion: Occasion;
  rating: number;
  popularity: number;
  description: string;
  createdAt: string;
};

export type PriceBreakdown = {
  metalValue: number;
  makingCharges: number;
  labourCharge: number;
  taxableAmount: number;
  gst: number;
  total: number;
  ratePerGram: number;
  rule?: PricingRule;
};

export type SchemePlanType = "Golden Bloom" | "Golden Glow" | "Smart Pick";

export type LoyaltyTier = "Silver" | "Gold" | "Platinum" | "Diamond";
