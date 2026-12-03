import Link from "next/link";
import { redirect } from "next/navigation";
import { Nav } from "@/components/Nav";
import { ProductBrowser } from "@/components/ProductTools";
import { createUserClient } from "@/lib/supabase/server";
import { loadCatalog } from "@/lib/data";
import { productHref } from "@/lib/catalog";
import { perUnit } from "@/lib/format";

export default async function ProductsPage() {
  const supabase = (await createUserClient()) ?? redirect("/login");
  const { products } = await loadCatalog(supabase);
  const rows = [...products]
    .sort((a, b) => b.timesBought - a.timesBought || a.name.localeCompare(b.name, "pt-BR"))
    .map((p) => ({
      productKey: p.productKey,
      name: p.name,
      href: productHref(p.productKey),
      category: p.category,
      priceChange: p.priceChange,
      detail:
        `${p.timesBought === 1 ? "comprado 1 vez" : `comprado ${p.timesBought} vezes`}` +
        ` · ${perUnit(p.lastUnitPrice, p.unit)}`,
    }));

  return (
    <main>
      <header className="header">
        <div>
          <h1>Produtos</h1>
          <p className="muted">Toque num produto para ver preços, renomear ou juntar repetidos.</p>
        </div>
      </header>
      {rows.length > 0 ? (
        <ProductBrowser products={rows} />
      ) : (
        <div className="card empty">
          <p>Nenhum produto ainda.</p>
          <p className="muted small">Os produtos aparecem aqui depois que você escaneia um cupom.</p>
          <Link className="button primary" href="/escanear">Escanear cupom</Link>
        </div>
      )}
      <Nav current="/produtos" />
    </main>
  );
}
