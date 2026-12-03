import { TIME_ZONE } from "./catalog";

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const num = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });
const dateFmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: TIME_ZONE });
const shortDateFmt = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "short",
  timeZone: TIME_ZONE,
});
const monthFmt = new Intl.DateTimeFormat("pt-BR", {
  month: "long",
  year: "numeric",
  timeZone: TIME_ZONE,
});
const monthShortFmt = new Intl.DateTimeFormat("pt-BR", { month: "short", timeZone: "UTC" });
const monthKeyFmt = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  timeZone: TIME_ZONE,
});

export const money = (v: number) => brl.format(v);
export const qty = (v: number, unit: string) => `${num.format(v)} ${unit.toLowerCase()}`;
export const perUnit = (v: number, unit: string) => `${brl.format(v)}/${unit.toLowerCase()}`;
export const date = (v: string) => dateFmt.format(new Date(v));
export const shortDate = (v: string) => shortDateFmt.format(new Date(v)).replace(".", "");
export const month = (v: string) => monthFmt.format(new Date(v));
/** "2026-12" no fuso de Tocantins. */
export const monthKey = (v: string | Date) => monthKeyFmt.format(new Date(v));
/** "dez" a partir de "2026-12". */
export const monthShort = (key: string) =>
  monthShortFmt.format(new Date(`${key}-15T12:00:00Z`)).replace(".", "");

export const ago = (days: number) =>
  days <= 0 ? "hoje" : days === 1 ? "ontem" : `há ${days} dias`;
/** 0.183 → "18%". */
export const percent = (v: number) => `${Math.round(Math.abs(v) * 100)}%`;
