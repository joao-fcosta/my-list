import type { PriceChange } from "@/lib/catalog";
import { percent } from "@/lib/format";

/** "↑ 18%" quando o último preço subiu (ou "↓" quando caiu) em relação ao de costume. */
export function PriceTag({ change }: { change: Pick<PriceChange, "alert" | "change"> | null | undefined }) {
  if (!change?.alert) return null;
  const up = change.alert === "up";
  return (
    <span
      className={`price-tag ${change.alert}`}
      title={`${up ? "Subiu" : "Caiu"} ${percent(change.change)} em relação ao preço de costume`}
    >
      <span aria-hidden="true">{up ? "↑" : "↓"}</span>
      <span className="sr-only">{up ? "subiu" : "caiu"}</span> {percent(change.change)}
    </span>
  );
}
