import Link from "next/link";
import { redirect } from "next/navigation";
import { Nav } from "@/components/Nav";
import { createUserClient } from "@/lib/supabase/server";
import { loadPurchases } from "@/lib/data";
import { buildProducts, type Product } from "@/lib/suggestions";
import { money, qty } from "@/lib/format";
import {
  addManual,
  addProducts,
  clearChecked,
  removeItem,
  setChecked,
  signOut,
  type NewListItem,
} from "./actions";

const toItem = (p: Product): NewListItem => ({
  product_key: p.productKey,
  name: p.name,
  quantity: p.quantity,
  unit: p.unit,
});

const daysAgo = (n: number) => (n <= 0 ? "comprado hoje" : `comprado há ${n} dia${n > 1 ? "s" : ""}`);

export default async function ListPage() {
  const supabase = (await createUserClient()) ?? redirect("/login");
  const [purchases, list] = await Promise.all([
    loadPurchases(supabase),
    supabase.from("list_items").select("*").order("checked").order("name"),
  ]);
  if (list.error) throw list.error;

  const items = list.data;
  const products = buildProducts(purchases);
  const prices = new Map(products.map((p) => [p.productKey, p.lastUnitPrice]));
  const inList = new Set(items.map((i) => i.product_key));
  const available = products.filter((p) => !inList.has(p.productKey));
  const due = available.filter((p) => p.due);
  const others = available.filter((p) => !p.due);

  const estimate = items.reduce((sum, i) => sum + (prices.get(i.product_key) ?? 0) * i.quantity, 0);
  const unpriced = items.filter((i) => !prices.has(i.product_key)).length;

  return (
    <main>
      <div className="row">
        <h1 className="grow">Minha lista</h1>
        <form action={signOut}>
          <button className="plain muted">Sair</button>
        </form>
      </div>

      <form action={addManual} className="row">
        <input type="text" name="name" placeholder="Adicionar item" aria-label="Adicionar item" maxLength={200} required />
        <button>Adicionar</button>
      </form>

      {items.length > 0 ? (
        <>
          <ul className="list" style={{ marginTop: 12 }}>
            {items.map((item) => (
              <li key={item.id} className="row">
                <form action={setChecked.bind(null, item.id, !item.checked)}>
                  <button
                    className="plain check"
                    aria-label={`${item.checked ? "Desmarcar" : "Marcar"} ${item.name}`}
                  >
                    {item.checked ? "☑" : "☐"}
                  </button>
                </form>
                <span className={item.checked ? "grow done" : "grow"}>
                  {item.name}
                  <br />
                  <span className="muted">{qty(item.quantity, item.unit)}</span>
                </span>
                {prices.has(item.product_key) && (
                  <span className="num muted">
                    {money(prices.get(item.product_key)! * item.quantity)}
                  </span>
                )}
                <form action={removeItem.bind(null, item.id)}>
                  <button className="plain" aria-label={`Remover ${item.name}`}>✕</button>
                </form>
              </li>
            ))}
          </ul>
          <div className="row total">
            <span>
              Estimativa <strong className="num">{money(estimate)}</strong>
              {unpriced > 0 && <span className="muted"> (+{unpriced} sem preço)</span>}
            </span>
            {items.some((i) => i.checked) && (
              <form action={clearChecked}>
                <button>Limpar marcados</button>
              </form>
            )}
          </div>
        </>
      ) : (
        <p className="muted">Sua lista está vazia.</p>
      )}

      {products.length === 0 && (
        <p>
          <Link className="button primary" href="/escanear">Escanear o primeiro cupom</Link>
        </p>
      )}

      {due.length > 0 && (
        <>
          <div className="row">
            <h2 className="grow">Hora de repor</h2>
            <form action={addProducts.bind(null, due.map(toItem))}>
              <button className="primary">Adicionar todos</button>
            </form>
          </div>
          <Suggestions products={due} />
        </>
      )}

      {others.length > 0 && (
        <details>
          <summary><h2 style={{ display: "inline-block" }}>Já comprados ({others.length})</h2></summary>
          <Suggestions products={others} />
        </details>
      )}
      <Nav current="/" />
    </main>
  );
}

function Suggestions({ products }: { products: Product[] }) {
  return (
    <ul className="list">
      {products.map((p) => (
        <li key={p.productKey} className="row">
          <span className="grow">
            {p.name}
            <br />
            <span className="muted">
              {daysAgo(p.daysSince)}
              {p.interval !== null && `, a cada ${Math.round(p.interval)} dias`}
              {` · ${money(p.lastUnitPrice)}/${p.unit.toLowerCase()}`}
            </span>
          </span>
          <form action={addProducts.bind(null, [toItem(p)])}>
            <button aria-label={`Adicionar ${p.name}`}>+</button>
          </form>
        </li>
      ))}
    </ul>
  );
}
