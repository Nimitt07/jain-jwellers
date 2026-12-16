import { useMemo, useState } from "react";
import { Trash2 } from "lucide-react";
import { findPricingRule, formatINR, rulePurities, shopCategories, type GoldRate, type PricingRule, type Product } from "@jain-jewellers/shared";
import { api, errorMessage } from "../lib/api";

const purityName = (purity: PricingRule["purity"]) => (purity === "general" ? "General (any other)" : `${purity}K`);

/** The shop's price formula for each category and purity: gold rate x multiplier x weight + labour. */
export function PricingRules({ onSaved, products, rate }: {
  onSaved: (rules: PricingRule[], message: string) => void;
  products: Product[];
  rate: GoldRate;
}) {
  const [rules, setRules] = useState<PricingRule[]>(rate.rules ?? []);
  const [category, setCategory] = useState<string>(shopCategories[0]);
  const [purity, setPurity] = useState<PricingRule["purity"]>("22");
  const [grams, setGrams] = useState(10);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const categories = useMemo(() => {
    const names = new Map<string, string>();
    for (const name of [...shopCategories, ...products.map((product) => product.subCategory), ...rules.map((rule) => rule.category)]) {
      if (name.trim() && !names.has(name.trim().toLowerCase())) names.set(name.trim().toLowerCase(), name.trim());
    }
    return [...names.values()];
  }, [products, rules]);

  const sorted = [...rules].sort((a, b) =>
    a.category.localeCompare(b.category) || rulePurities.indexOf(a.purity) - rulePurities.indexOf(b.purity));
  const counts = new Map<string, number>();
  for (const product of products) {
    const rule = findPricingRule(product, rules);
    if (rule) counts.set(rule.id, (counts.get(rule.id) ?? 0) + 1);
  }
  const withoutFormula = products.filter((product) => product.metal === "gold" && !findPricingRule(product, rules)).length;
  const changed = JSON.stringify(rules) !== JSON.stringify(rate.rules ?? []);

  function update(id: string, change: Partial<PricingRule>) {
    setRules((current) => current.map((rule) => (rule.id === id ? { ...rule, ...change } : rule)));
  }

  function add() {
    setError("");
    if (rules.some((rule) => rule.category.toLowerCase() === category.toLowerCase() && rule.purity === purity)) {
      setError(`${category} already has a formula for ${purityName(purity)}. Change that row instead.`);
      return;
    }
    setRules((current) => [...current, { id: `rule-${Date.now().toString(36)}`, category, purity, multiplier: 1, labour: 0, gstPct: 0 }]);
  }

  async function save() {
    setBusy(true);
    setError("");
    try {
      const saved = await api<{ rules: PricingRule[] }>("/pricing", { method: "PUT", body: { rules } });
      setRules(saved.rules);
      onSaved(saved.rules, "Formulas saved. Every price on the website now uses them.");
    } catch (saveError) {
      setError(errorMessage(saveError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <h2>Price formulas</h2>
          <p className="subtext">
            Price = gold rate x multiplier x weight + labour, plus GST if you set it. The gold rate is today's 24K rate,{" "}
            <strong>{formatINR(rate.rate24k)} / g</strong> (silver pieces use the silver rate). A product follows the row for its
            category and purity, or the General row. Products with no formula keep the making % and labour set on the product.
          </p>
        </div>
        <button className="button" disabled={busy || !changed} onClick={() => void save()} type="button">{busy ? "Saving..." : "Save formulas"}</button>
      </div>

      <div className="form-grid">
        <label>Category
          <select onChange={(event) => setCategory(event.target.value)} value={category}>
            {categories.map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
        <label>Purity
          <select onChange={(event) => setPurity(event.target.value as PricingRule["purity"])} value={purity}>
            {rulePurities.map((value) => <option key={value} value={value}>{purityName(value)}</option>)}
          </select>
        </label>
        <button className="button ghost" onClick={add} type="button">Add formula</button>
        <label>Example weight (g)
          <input min="0.1" onChange={(event) => setGrams(Math.max(0, Number(event.target.value)))} step="0.1" type="number" value={grams} />
        </label>
      </div>
      {error ? <div className="error pricing-note" role="alert">{error}</div> : null}
      {withoutFormula ? <p className="subtext pricing-note">{withoutFormula} gold product{withoutFormula === 1 ? " has" : "s have"} no formula yet.</p> : null}

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Category</th><th>Purity</th><th>Multiplier</th><th>Labour (₹)</th><th>GST %</th><th>Price for {grams} g</th><th>Products</th><th />
            </tr>
          </thead>
          <tbody>
            {sorted.length ? null : <tr><td colSpan={8}>No formulas yet. Add one above.</td></tr>}
            {sorted.map((rule) => {
              const before = rate.rate24k * rule.multiplier * grams + rule.labour;
              return (
                <tr key={rule.id}>
                  <td>{rule.category}</td>
                  <td>{purityName(rule.purity)}</td>
                  <td><input aria-label={`Multiplier for ${rule.category} ${purityName(rule.purity)}`} className="cell-input" min="0.5" max="5" onChange={(event) => update(rule.id, { multiplier: Number(event.target.value) })} step="0.01" type="number" value={rule.multiplier} /></td>
                  <td><input aria-label={`Labour for ${rule.category} ${purityName(rule.purity)}`} className="cell-input" min="0" onChange={(event) => update(rule.id, { labour: Number(event.target.value) })} step="50" type="number" value={rule.labour} /></td>
                  <td><input aria-label={`GST for ${rule.category} ${purityName(rule.purity)}`} className="cell-input" min="0" max="28" onChange={(event) => update(rule.id, { gstPct: Number(event.target.value) })} step="0.5" type="number" value={rule.gstPct} /></td>
                  <td>{formatINR(before * (1 + rule.gstPct / 100))}</td>
                  <td>{counts.get(rule.id) ?? 0}</td>
                  <td>
                    <button aria-label={`Remove the formula for ${rule.category} ${purityName(rule.purity)}`} className="small-button danger" onClick={() => setRules((current) => current.filter((item) => item.id !== rule.id))} type="button"><Trash2 size={16} /></button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
