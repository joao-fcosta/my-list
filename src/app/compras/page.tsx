import Link from "next/link";
import { redirect } from "next/navigation";
import { Nav } from "@/components/Nav";
import { createUserClient } from "@/lib/supabase/server";
import { date, money, month } from "@/lib/format";

export default async function PurchasesPage() {
  const supabase = (await createUserClient()) ?? redirect("/login");
  const { data, error } = await supabase
    .from("receipts")
    .select("id, store_name, issued_at, total")
    .order("issued_at", { ascending: false });
  if (error) throw error;

  const months = new Map<string, typeof data>();
  for (const receipt of data) {
    const key = month(receipt.issued_at);
    months.set(key, [...(months.get(key) ?? []), receipt]);
  }

  return (
    <main>
      <h1>Compras</h1>
      {data.length === 0 && <p className="muted">Nenhum cupom importado ainda.</p>}
      {[...months].map(([name, receipts]) => (
        <section key={name}>
          <div className="row">
            <h2 className="grow">{name}</h2>
            <strong className="num">{money(receipts.reduce((s, r) => s + r.total, 0))}</strong>
          </div>
          <ul className="list">
            {receipts.map((r) => (
              <li key={r.id}>
                <Link href={`/compras/${r.id}`}>
                  <span className="grow">
                    {r.store_name}
                    <br />
                    <span className="muted">{date(r.issued_at)}</span>
                  </span>
                  <span className="num">{money(r.total)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <Nav current="/compras" />
    </main>
  );
}
