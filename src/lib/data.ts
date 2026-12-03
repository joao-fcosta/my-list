import type { SupabaseClient } from "@supabase/supabase-js";
import { buildProducts, type Overrides, type Product, type Purchase } from "./catalog";

const PAGE = 1000; // limite padrão de linhas por consulta do Supabase

async function loadPurchases(supabase: SupabaseClient): Promise<Purchase[]> {
  const purchases: Purchase[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("receipt_items")
      .select(
        "product_key, ncm, description, quantity, unit, total, receipts!inner(id, issued_at, store_name)",
      )
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw error;
    for (const row of data as any[]) {
      purchases.push({
        productKey: row.product_key,
        ncm: row.ncm,
        description: row.description,
        quantity: row.quantity,
        unit: row.unit,
        total: row.total,
        issuedAt: row.receipts.issued_at,
        store: row.receipts.store_name,
        receiptId: row.receipts.id,
      });
    }
    if (data.length < PAGE) return purchases;
  }
}

async function loadOverrides(supabase: SupabaseClient): Promise<Overrides> {
  const { data, error } = await supabase
    .from("product_overrides")
    .select("product_key, name, merged_into, category");
  if (error) throw error;
  return new Map(
    data.map((o) => [
      o.product_key,
      { name: o.name, mergedInto: o.merged_into, category: o.category },
    ]),
  );
}

export async function loadBudget(supabase: SupabaseClient): Promise<number | null> {
  const { data, error } = await supabase.from("user_settings").select("monthly_budget").maybeSingle();
  if (error) throw error;
  return data?.monthly_budget != null ? Number(data.monthly_budget) : null;
}

/** Soma dos cupons a partir de `since`. */
export async function spentSince(supabase: SupabaseClient, since: string): Promise<number> {
  const { data, error } = await supabase.from("receipts").select("total").gte("issued_at", since);
  if (error) throw error;
  return data.reduce((sum, r) => sum + Number(r.total), 0);
}

export type Sharing = {
  /** E-mail de quem convidou, se o usuário está usando a lista de outra pessoa. */
  owner: string | null;
  /** E-mails convidados para a lista do usuário. */
  members: string[];
};

export async function loadSharing(supabase: SupabaseClient): Promise<Sharing> {
  const [{ data: auth }, { data, error }] = await Promise.all([
    supabase.auth.getClaims(),
    supabase.from("list_shares").select("owner_email, email").order("created_at"),
  ]);
  if (error) throw error;
  const me = String(auth?.claims.email ?? "").toLowerCase();
  return {
    owner: data.find((r) => r.email === me)?.owner_email ?? null,
    members: data.filter((r) => r.email !== me).map((r) => r.email),
  };
}

export type Catalog = {
  products: Product[];
  overrides: Overrides;
  /** Produto (já resolvido pelas junções) de uma chave qualquer. */
  find: (key: string | null) => Product | undefined;
};

export async function loadCatalog(supabase: SupabaseClient): Promise<Catalog> {
  const [purchases, overrides] = await Promise.all([
    loadPurchases(supabase),
    loadOverrides(supabase),
  ]);
  const products = buildProducts(purchases, overrides);
  const byKey = new Map<string, Product>();
  for (const p of products) for (const k of p.keys) byKey.set(k, p);
  for (const p of products) byKey.set(p.productKey, p);
  return { products, overrides, find: (key) => (key ? byKey.get(key) : undefined) };
}
