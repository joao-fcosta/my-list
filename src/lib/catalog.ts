import { categoryFromNcm, type CategoryId } from "./categories";

export type Purchase = {
  productKey: string;
  ncm?: string | null;
  description: string;
  quantity: number;
  unit: string;
  total: number;
  issuedAt: string;
  store: string;
  receiptId: string;
};

export type Override = {
  name: string | null;
  mergedInto: string | null;
  category?: CategoryId | null;
};
export type Overrides = Map<string, Override>;

export type PricePoint = {
  issuedAt: string;
  store: string;
  receiptId: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  total: number;
};

export type StorePrice = { store: string; unitPrice: number; unit: string; issuedAt: string };

export type Product = {
  productKey: string;
  name: string;
  /** Nome como aparece no cupom mais recente. */
  receiptName: string;
  category: CategoryId;
  /** Categoria pelo NCM, antes da escolha do usuário. */
  autoCategory: CategoryId;
  /** Chaves originais juntadas a este produto (inclui a própria). */
  keys: string[];
  /** Nome no cupom e número de compras de cada chave original. */
  sources: { key: string; receiptName: string; count: number }[];
  unit: string;
  /** Quantidade típica por compra (mediana). */
  quantity: number;
  lastUnitPrice: number;
  minUnitPrice: number;
  totalSpent: number;
  /** Dias diferentes em que foi comprado. */
  timesBought: number;
  daysSince: number;
  /** Intervalo médio entre compras, em dias; null se só foi comprado uma vez. */
  interval: number | null;
  /** Já está na hora de repor. */
  due: boolean;
  /** Compras do mais antigo ao mais recente. */
  history: PricePoint[];
  /** Último preço pago em cada mercado, do mais barato ao mais caro. */
  stores: StorePrice[];
  /** Último preço comparado com o de costume; null se ainda não dá para comparar. */
  priceChange: PriceChange | null;
};

export type PriceChange = {
  /** Preço unitário da última compra. */
  last: number;
  /** Mediana das até 5 compras anteriores (dias diferentes, mesma unidade). */
  usual: number;
  /** Variação relativa: 0,18 = 18% mais caro. */
  change: number;
  /** Subiu ou caiu o bastante para avisar (10% e pelo menos 5 centavos). */
  alert: "up" | "down" | null;
};

const median = (values: number[]) => {
  const v = [...values].sort((a, b) => a - b);
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
};

/** Preço por dia (média ponderada das linhas do dia) comparado com o costume. */
export function priceChangeOf(history: PricePoint[]): PriceChange | null {
  if (!history.length) return null;
  const unit = history[history.length - 1].unit;
  const days = new Map<string, { total: number; quantity: number }>();
  for (const h of history) {
    if (h.unit !== unit || h.quantity <= 0) continue;
    const day = localDay(h.issuedAt);
    const d = days.get(day) ?? { total: 0, quantity: 0 };
    days.set(day, { total: d.total + h.total, quantity: d.quantity + h.quantity });
  }
  const prices = [...days.values()].map((d) => d.total / d.quantity);
  if (prices.length < 2) return null;
  const last = prices[prices.length - 1];
  const usual = median(prices.slice(-6, -1));
  if (usual <= 0) return null;
  const change = (last - usual) / usual;
  const big = Math.abs(change) >= 0.1 && Math.abs(last - usual) >= 0.05;
  return { last, usual, change, alert: big ? (change > 0 ? "up" : "down") : null };
}

export const TIME_ZONE = "America/Araguaina";
const DAY = 86_400_000;
const dayFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Data local no formato AAAA-MM-DD. */
export const localDay = (date: string | Date) => dayFormat.format(new Date(date));

const dayNumber = (day: string) => Date.parse(day) / DAY;

/** Chave final de um produto, seguindo as junções. */
export function resolveKey(key: string, overrides: Overrides): string {
  let current = key;
  for (let hop = 0; hop < 20; hop++) {
    const next = overrides.get(current)?.mergedInto;
    if (!next) break;
    current = next;
  }
  return current;
}

export function buildProducts(
  purchases: Purchase[],
  overrides: Overrides = new Map(),
  now = new Date(),
): Product[] {
  const groups = new Map<string, Purchase[]>();
  for (const p of purchases) {
    const key = resolveKey(p.productKey, overrides);
    const group = groups.get(key);
    if (group) group.push(p);
    else groups.set(key, [p]);
  }

  const today = dayNumber(localDay(now));
  const products = [...groups].map(([productKey, group]): Product => {
    const sorted = [...group].sort((a, b) => Date.parse(a.issuedAt) - Date.parse(b.issuedAt));
    const last = sorted[sorted.length - 1];

    const history = sorted.map(
      (p): PricePoint => ({
        issuedAt: p.issuedAt,
        store: p.store,
        receiptId: p.receiptId,
        quantity: p.quantity,
        unit: p.unit,
        unitPrice: p.quantity > 0 ? p.total / p.quantity : 0,
        total: p.total,
      }),
    );

    // O mesmo produto pode aparecer em várias linhas do mesmo dia.
    const byDay = new Map<string, number>();
    for (const p of sorted) {
      const day = localDay(p.issuedAt);
      byDay.set(day, (byDay.get(day) ?? 0) + p.quantity);
    }
    const days = [...byDay.keys()].map(dayNumber);
    const quantities = [...byDay.values()].sort((a, b) => a - b);
    const lastDay = days[days.length - 1];
    const interval = days.length > 1 ? (lastDay - days[0]) / (days.length - 1) : null;
    const daysSince = today - lastDay;

    const sources = new Map<string, { key: string; receiptName: string; count: number }>();
    for (const p of sorted) {
      const s = sources.get(p.productKey);
      sources.set(p.productKey, {
        key: p.productKey,
        receiptName: p.description,
        count: (s?.count ?? 0) + 1,
      });
    }

    const byStore = new Map<string, StorePrice>();
    for (const h of history) {
      byStore.set(h.store, {
        store: h.store,
        unitPrice: h.unitPrice,
        unit: h.unit,
        issuedAt: h.issuedAt,
      });
    }

    const autoCategory = categoryFromNcm(sorted.findLast((p) => p.ncm)?.ncm);

    return {
      productKey,
      name: overrides.get(productKey)?.name ?? last.description,
      category: overrides.get(productKey)?.category ?? autoCategory,
      autoCategory,
      receiptName: last.description,
      keys: [...sources.keys()],
      sources: [...sources.values()],
      unit: last.unit,
      quantity: quantities[Math.floor((quantities.length - 1) / 2)],
      lastUnitPrice: history[history.length - 1].unitPrice,
      minUnitPrice: Math.min(...history.map((h) => h.unitPrice)),
      totalSpent: sorted.reduce((sum, p) => sum + p.total, 0),
      timesBought: days.length,
      daysSince,
      interval,
      due: interval !== null && daysSince >= interval * 0.85,
      history,
      stores: [...byStore.values()].sort((a, b) => a.unitPrice - b.unitPrice),
      priceChange: priceChangeOf(history),
    };
  });

  return products.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

/** Converte "nome:PAO FRANCES" / "ean:789..." para usar na URL e de volta. */
export const productHref = (key: string) => `/produtos/${encodeURIComponent(key)}`;
