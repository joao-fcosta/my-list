/** Último preço unitário de cada produto em cada mercado: productKey → mercado → preço. */
export type StorePrices = Record<string, Record<string, number>>;

export type CompareItem = { productKey: string | null; quantity: number };

export type StoreTotal = { store: string; total: number; count: number };

export type Comparison = {
  /** Itens da lista (sem os marcados). */
  totalItems: number;
  /** Itens com preço conhecido em pelo menos um mercado. */
  pricedItems: number;
  /** Total de cada mercado para os itens que ele já vendeu; mais itens primeiro, depois mais barato. */
  stores: StoreTotal[];
  /** Comprando cada item onde ele é mais barato. */
  split: { total: number; stores: { store: string; count: number }[] };
  /** Os dois mercados com mais itens, comparados só nos itens que os dois têm. */
  pair: { cheaper: string; pricier: string; common: number; savings: number } | null;
};

export function compareStores(items: CompareItem[], prices: StorePrices): Comparison | null {
  const priced = items.filter((i) => i.productKey && prices[i.productKey]);
  const totals = new Map<string, StoreTotal>();
  const splitCount = new Map<string, number>();
  let splitTotal = 0;

  for (const item of priced) {
    const byStore = prices[item.productKey!];
    let best: [string, number] | null = null;
    for (const [store, unit] of Object.entries(byStore)) {
      const t = totals.get(store) ?? { store, total: 0, count: 0 };
      totals.set(store, { store, total: t.total + unit * item.quantity, count: t.count + 1 });
      if (!best || unit < best[1]) best = [store, unit];
    }
    if (best) {
      splitTotal += best[1] * item.quantity;
      splitCount.set(best[0], (splitCount.get(best[0]) ?? 0) + 1);
    }
  }

  if (totals.size < 2) return null;
  const stores = [...totals.values()].sort((a, b) => b.count - a.count || a.total - b.total);

  let pair: Comparison["pair"] = null;
  const [a, b] = stores;
  const common = priced.filter((i) => {
    const p = prices[i.productKey!];
    return a.store in p && b.store in p;
  });
  if (common.length > 0) {
    const sum = (store: string) =>
      common.reduce((s, i) => s + prices[i.productKey!][store] * i.quantity, 0);
    const diff = sum(a.store) - sum(b.store);
    if (Math.abs(diff) >= 0.01) {
      pair = {
        cheaper: diff < 0 ? a.store : b.store,
        pricier: diff < 0 ? b.store : a.store,
        common: common.length,
        savings: Math.abs(diff),
      };
    }
  }

  return {
    totalItems: items.length,
    pricedItems: priced.length,
    stores,
    split: {
      total: splitTotal,
      stores: [...splitCount].map(([store, count]) => ({ store, count })).sort((x, y) => y.count - x.count),
    },
    pair,
  };
}
