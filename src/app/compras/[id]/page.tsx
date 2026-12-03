import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Nav } from "@/components/Nav";
import { createUserClient } from "@/lib/supabase/server";
import { date, money, qty } from "@/lib/format";
import { addAndOpenList, type NewListItem } from "@/app/actions";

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
  const { data: receipt, error } = await supabase
    .from("receipts")
    .select("store_name, issued_at, total, receipt_items(*)")
    .eq("id", id)
    .order("line", { referencedTable: "receipt_items" })
    .maybeSingle();
  if (error) throw error;
  if (!receipt) notFound();

  // Linhas repetidas do mesmo produto viram um item só na lista.
  const merged = new Map<string, NewListItem>();
  for (const i of receipt.receipt_items) {
    const existing = merged.get(i.product_key);
    if (existing) existing.quantity += i.quantity;
    else
      merged.set(i.product_key, {
        product_key: i.product_key,
        name: i.description,
        quantity: i.quantity,
        unit: i.unit,
      });
  }

  return (
    <main>
      <p><Link href="/compras">← Compras</Link></p>
      <h1>{receipt.store_name}</h1>
      <div className="row total">
        <span className="muted">{date(receipt.issued_at)}</span>
        <strong className="num">{money(receipt.total)}</strong>
      </div>
      {repetido && <p className="muted">Este cupom já tinha sido importado.</p>}
      <form action={addAndOpenList.bind(null, [...merged.values()])}>
        <button className="primary">Adicionar todos à lista</button>
      </form>
      <h2>{receipt.receipt_items.length} itens</h2>
      <ul className="list">
        {receipt.receipt_items.map((i) => (
          <li key={i.id} className="row">
            <span className="grow">
              {i.description}
              <br />
              <span className="muted">{qty(i.quantity, i.unit)}</span>
            </span>
            <span className="num">{money(i.total)}</span>
          </li>
        ))}
      </ul>
      <Nav current="/compras" />
    </main>
  );
}
