import type { SupabaseClient } from "@supabase/supabase-js";
import type { Purchase } from "./suggestions";

const PAGE = 1000; // limite padrão de linhas por consulta do Supabase

export async function loadPurchases(supabase: SupabaseClient): Promise<Purchase[]> {
  const purchases: Purchase[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("receipt_items")
      .select("product_key, description, quantity, unit, total, receipts!inner(issued_at)")
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw error;
    for (const row of data as any[]) {
      purchases.push({
        productKey: row.product_key,
        description: row.description,
        quantity: row.quantity,
        unit: row.unit,
        total: row.total,
        issuedAt: row.receipts.issued_at,
      });
    }
    if (data.length < PAGE) return purchases;
  }
}
