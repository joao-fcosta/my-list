import Link from "next/link";
import { redirect } from "next/navigation";
import { Nav } from "@/components/Nav";
import { ShoppingList, type ListItem, type Suggestion } from "@/components/ShoppingList";
import { createUserClient } from "@/lib/supabase/server";
import { loadBudget, loadCatalog, loadSharing, spentSince } from "@/lib/data";
import { ListSharing } from "@/components/ListSharing";
import { monthStartIso } from "@/lib/budget";
import type { StorePrices } from "@/lib/compare";
import type { Product } from "@/lib/catalog";
import { ago, perUnit } from "@/lib/format";
import { signOut } from "./actions";

const toSuggestion = (p: Product): Suggestion => ({
  productKey: p.productKey,
  name: p.name,
  quantity: p.quantity,
  unit: p.unit,
  category: p.category,
  unitPrice: p.lastUnitPrice,
  detail:
    `comprado ${ago(p.daysSince)}` +
    (p.interval !== null ? `, costuma comprar a cada ${Math.round(p.interval)} dias` : "") +
    ` · ${perUnit(p.lastUnitPrice, p.unit)}`,
});

export default async function ListPage() {
  const renderedAt = Date.now();
  const supabase = (await createUserClient()) ?? redirect("/inicio");
  const [catalog, list, budget, spent, sharing] = await Promise.all([
    loadCatalog(supabase),
    supabase.from("list_items").select("*").order("created_at"),
    loadBudget(supabase),
    spentSince(supabase, monthStartIso()),
    loadSharing(supabase),
  ]);
  const shared = sharing.owner !== null || sharing.members.length > 0;
  if (list.error) throw list.error;

  const items: ListItem[] = list.data.map((row) => {
    const product = catalog.find(row.product_key);
    return {
      id: row.id,
      productKey: product?.productKey ?? row.product_key,
      name: product?.name ?? row.name,
      quantity: row.quantity,
      unit: row.unit,
      checked: row.checked,
      category: product?.category ?? "outros",
      price: product ? product.lastUnitPrice * row.quantity : null,
    };
  });

  // Último preço de cada produto em cada mercado, para comparar onde a lista sai mais barata.
  const storePrices: StorePrices = {};
  // Produtos cujo último preço subiu em relação ao de costume.
  const priceUps: Record<string, number> = {};
  for (const p of catalog.products) {
    storePrices[p.productKey] = Object.fromEntries(p.stores.map((s) => [s.store, s.unitPrice]));
    if (p.priceChange?.alert === "up") priceUps[p.productKey] = p.priceChange.change;
  }

  const byFrequency = [...catalog.products].sort((a, b) => b.timesBought - a.timesBought);
  const due = catalog.products
    .filter((p) => p.due)
    .sort((a, b) => b.daysSince / (b.interval ?? 1) - a.daysSince / (a.interval ?? 1));

  return (
    <main>
      <header className="header">
        <div>
          <h1>Minha lista</h1>
          <p className="muted">
            {sharing.owner
              ? `Lista de ${sharing.owner}`
              : sharing.members.length > 0
                ? `Compartilhada com ${sharing.members.join(", ")}`
                : catalog.products.length > 0
                  ? `${catalog.products.length} produtos conhecidos`
                  : "Comece escaneando um cupom"}
          </p>
        </div>
        <form action={signOut}>
          <button className="ghost small">Sair</button>
        </form>
      </header>

      <ShoppingList
        items={items}
        renderedAt={renderedAt}
        due={due.map(toSuggestion)}
        known={byFrequency.map(toSuggestion)}
        storePrices={storePrices}
        priceUps={priceUps}
        budget={budget !== null ? { limit: budget, spent } : null}
        live={shared}
      />

      {catalog.products.length === 0 && (
        <p style={{ marginTop: 16 }}>
          <Link className="button primary block" href="/escanear">
            Escanear o primeiro cupom
          </Link>
        </p>
      )}
      <ListSharing owner={sharing.owner} members={sharing.members} />
      <Nav current="/" />
    </main>
  );
}
