import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Nav } from "@/components/Nav";
import { AddToListButton, DeleteReceiptButton } from "@/components/ProductTools";
import { BackIcon, ChevronIcon } from "@/components/icons";
import { createUserClient } from "@/lib/supabase/server";
import { loadCatalog } from "@/lib/data";
import { productHref } from "@/lib/catalog";
import { date, money, perUnit, qty } from "@/lib/format";
import type { NewListItem } from "@/app/actions";

export default async function ReceiptPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ repetido?: string }>;
}) {
  const { id } = await params;
  const { repetido } = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();

  const supabase = (await createUserClient()) ?? redirect("/login");
  const [{ data: receipt, error }, catalog] = await Promise.all([
    supabase
      .from("receipts")
      .select("store_name, store_cnpj, issued_at, total, receipt_items(*)")
      .eq("id", id)
      .order("line", { referencedTable: "receipt_items" })
      .maybeSingle(),
    loadCatalog(supabase),
  ]);
  if (error) throw error;
  if (!receipt) notFound();

  const lines = receipt.receipt_items.map((i: any) => {
    const product = catalog.find(i.product_key);
    return { ...i, key: product?.productKey ?? i.product_key, name: product?.name ?? i.description };
  });

  // Linhas repetidas do mesmo produto viram um item só na lista.
  const merged = new Map<string, NewListItem>();
  for (const l of lines) {
    const existing = merged.get(l.key);
    if (existing) existing.quantity += l.quantity;
    else merged.set(l.key, { product_key: l.key, name: l.name, quantity: l.quantity, unit: l.unit });
  }

  return (
    <main>
      <p>
        <Link href="/compras" className="button ghost" style={{ paddingLeft: 0 }}>
          <BackIcon /> Gastos
        </Link>
      </p>
      <header className="header" style={{ marginBottom: 16 }}>
        <div>
          <h1>{receipt.store_name}</h1>
          <p className="muted">{date(receipt.issued_at)}</p>
        </div>
      </header>

      {repetido && (
        <p className="card pad small" style={{ marginBottom: 12 }}>
          Este cupom já estava salvo, então nada foi duplicado.
        </p>
      )}

      <div className="card hero">
        <p className="muted small">Total</p>
        <p className="value num">{money(receipt.total)}</p>
        <p className="muted small" style={{ marginTop: 6 }}>
          {lines.length === 1 ? "1 item" : `${lines.length} itens`}
        </p>
      </div>

      <div style={{ marginTop: 12 }}>
        <AddToListButton items={[...merged.values()]} label="Adicionar todos à lista" />
      </div>

      <section className="section">
        <div className="section-head">
          <h2>Itens</h2>
        </div>
        <ul className="list card">
          {lines.map((l) => (
            <li key={l.id}>
              <Link className="item-link" href={productHref(l.key)}>
                <span className="grow">
                  <span className="item-title">{l.name}</span>
                  <br />
                  <span className="muted small">
                    {qty(l.quantity, l.unit)}
                    {l.quantity !== 1 && ` · ${perUnit(l.total / l.quantity, l.unit)}`}
                  </span>
                </span>
                <span className="num">{money(l.total)}</span>
                <ChevronIcon />
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="section">
        <DeleteReceiptButton id={id} />
      </section>
      <Nav current="/compras" />
    </main>
  );
}
