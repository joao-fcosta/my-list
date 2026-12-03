import { TIME_ZONE } from "./catalog";

const partsFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function parts(now: Date) {
  const p = Object.fromEntries(partsFmt.formatToParts(now).map((x) => [x.type, x.value]));
  return { year: Number(p.year), month: Number(p.month), day: Number(p.day) };
}

/** Início do mês atual no horário do Tocantins (UTC−3, sem horário de verão). */
export function monthStartIso(now = new Date()) {
  const { year, month } = parts(now);
  return `${year}-${String(month).padStart(2, "0")}-01T00:00:00-03:00`;
}

export type BudgetStatus = "ok" | "warning" | "over";

/** Alerta a partir de 80% do orçamento. */
export function budgetStatus(spent: number, budget: number): BudgetStatus {
  if (spent > budget) return "over";
  if (spent >= budget * 0.8) return "warning";
  return "ok";
}

/** Quanto o mês fecha no ritmo atual; null na primeira semana, quando a conta ainda engana. */
export function projectMonth(spent: number, now = new Date()): number | null {
  const { year, month, day } = parts(now);
  if (day < 7 || spent <= 0) return null;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return (spent / day) * daysInMonth;
}

/**
 * Valor em reais digitado: "1.200,50", "1200,5", "1.200", "1200.50", "R$ 900".
 * null para campo vazio; undefined se não for um valor válido.
 */
export function parseAmount(text: string): number | null | undefined {
  const raw = text.trim().replace(/[^\d,.]/g, "");
  if (!raw) return null;
  // Vírgula é decimal; ponto só é decimal se não parecer separador de milhar ("1.200").
  const normalized =
    raw.includes(",") || /^\d{1,3}(\.\d{3})+$/.test(raw) ? raw.replace(/\./g, "").replace(",", ".") : raw;
  const value = Number(normalized);
  return value > 0 && value < 1e9 ? Math.round(value * 100) / 100 : undefined;
}
