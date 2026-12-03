import { TIME_ZONE } from "./suggestions";

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const num = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });
const dateFmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: TIME_ZONE });
const monthFmt = new Intl.DateTimeFormat("pt-BR", {
  month: "long",
  year: "numeric",
  timeZone: TIME_ZONE,
});

export const money = (v: number) => brl.format(v);
export const qty = (v: number, unit: string) => `${num.format(v)} ${unit.toLowerCase()}`;
export const date = (v: string) => dateFmt.format(new Date(v));
export const month = (v: string) => monthFmt.format(new Date(v));
