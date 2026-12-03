export type Purchase = {
  productKey: string;
  description: string;
  quantity: number;
  unit: string;
  total: number;
  issuedAt: string;
};

export type Product = {
  productKey: string;
  name: string;
  unit: string;
  /** Quantidade típica por compra (mediana). */
  quantity: number;
  lastUnitPrice: number;
  daysSince: number;
  /** Intervalo médio entre compras, em dias; null se só foi comprado uma vez. */
  interval: number | null;
  /** Já está na hora de repor. */
  due: boolean;
};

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

export function buildProducts(purchases: Purchase[], now = new Date()): Product[] {
  const groups = new Map<string, Purchase[]>();
  for (const p of purchases) {
    const group = groups.get(p.productKey);
    if (group) group.push(p);
    else groups.set(p.productKey, [p]);
  }

  const today = dayNumber(localDay(now));
  const products = [...groups.values()].map((group): Product => {
    const sorted = [...group].sort((a, b) => Date.parse(a.issuedAt) - Date.parse(b.issuedAt));
    const last = sorted[sorted.length - 1];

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

    return {
      productKey: last.productKey,
      name: last.description,
      unit: last.unit,
      quantity: quantities[Math.floor((quantities.length - 1) / 2)],
      lastUnitPrice: last.quantity > 0 ? last.total / last.quantity : 0,
      daysSince,
      interval,
      due: interval !== null && daysSince >= interval * 0.85,
    };
  });

  return products.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}
