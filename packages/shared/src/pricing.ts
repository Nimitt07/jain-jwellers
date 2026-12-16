import type { GoldRate, PriceBreakdown, PricingRule, Product } from "./types";

export const GST_RATE = 0.03;

/** The categories the shop sells. The admin can also type a new one on a product. */
export const shopCategories = [
  "Necklace",
  "Haar",
  "Bangles",
  "Mangalsutra (single)",
  "Mangalsutra (double)",
  "Mangalsutra guriya (old design)",
  "Mangalsutra guriya (new design)",
  "Panchali",
  "Earrings",
  "Jhumke (carry)",
  "Jhumke (katori)",
  "Jhumke (double katori)",
  "Jhumke (triple katori)",
  "Tops",
  "Ring (men)",
  "Ring (women)",
  "Haaya",
  "Putli",
  "Nose nath",
  "Nose kate",
  "Bendi"
] as const;

/** The purities a rule can be set for. "general" covers any purity without its own rule. */
export const rulePurities = ["18", "20", "22", "24", "general"] as const;

export function getRatePerGram(product: Product, rate: GoldRate): number {
  if (product.metal === "silver") return rate.silverRate;
  if (product.purityKt === 24) return rate.rate24k;
  if (product.purityKt === 20) return rate.rate20k;
  if (product.purityKt === 18) return rate.rate18k;
  return rate.rate22k;
}

const sameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The shop's own formula for this piece, if one is set for its category. */
export function findPricingRule(product: Product, rules: PricingRule[] = []): PricingRule | undefined {
  const forCategory = rules.filter((rule) => sameText(rule.category, product.subCategory));
  return forCategory.find((rule) => rule.purity === String(product.purityKt))
    ?? forCategory.find((rule) => rule.purity === "general");
}

/**
 * With a rule: gold rate (24K, or the silver rate for silver) x multiplier x weight + labour, then GST if the rule adds it.
 * Without one: the older making-charge formula, with 3% GST.
 */
export function calculateProductPrice(product: Product, rate: GoldRate): PriceBreakdown {
  const rule = findPricingRule(product, rate.rules);
  if (rule) {
    const ratePerGram = product.metal === "silver" ? rate.silverRate : rate.rate24k;
    const metalValue = product.netWeight * ratePerGram;
    const makingCharges = metalValue * (rule.multiplier - 1);
    const taxableAmount = metalValue + makingCharges + rule.labour;
    const gst = taxableAmount * (rule.gstPct / 100);
    return { metalValue, makingCharges, labourCharge: rule.labour, taxableAmount, gst, total: taxableAmount + gst, ratePerGram, rule };
  }

  const ratePerGram = getRatePerGram(product, rate);
  const metalValue = product.netWeight * ratePerGram;
  const makingCharges = metalValue * (product.makingChargePct / 100);
  const labourCharge = product.labourCharge ?? 0;
  const taxableAmount = metalValue + makingCharges + labourCharge;
  const gst = taxableAmount * GST_RATE;

  return {
    metalValue,
    makingCharges,
    labourCharge,
    taxableAmount,
    gst,
    total: taxableAmount + gst,
    ratePerGram
  };
}

export function formatINR(value: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0
  }).format(Math.round(value));
}
