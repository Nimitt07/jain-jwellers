import type { PricingRule } from "@jain-jewellers/shared";
import { pool } from "../db/pool";

export async function getPricingRules(): Promise<PricingRule[]> {
  const result = await pool.query<{ items: PricingRule[] }>("SELECT items FROM admin_data WHERE module = 'pricing'");
  return result.rows[0]?.items ?? [];
}

export async function setPricingRules(rules: PricingRule[]): Promise<PricingRule[]> {
  await pool.query(
    `INSERT INTO admin_data (module, items, updated_at) VALUES ('pricing', $1::jsonb, now())
     ON CONFLICT (module) DO UPDATE SET items = EXCLUDED.items, updated_at = now()`,
    [JSON.stringify(rules)]
  );
  return rules;
}
