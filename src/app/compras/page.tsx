import Link from "next/link";
import { redirect } from "next/navigation";
import { Nav } from "@/components/Nav";
import { ColumnChart, type Column } from "@/components/charts";
import { AlertIcon, ChevronIcon } from "@/components/icons";
import { createUserClient } from "@/lib/supabase/server";
import { loadBudget, loadCatalog } from "@/lib/data";
import { budgetStatus, projectMonth } from "@/lib/budget";
import { setBudget } from "../actions";
import { categoryLabel, categoryOrder } from "@/lib/categories";
import { date, money, month, monthKey, monthShort, perUnit } from "@/lib/format";
import { productHref } from "@/lib/catalog";
import { PriceTag } from "@/components/PriceTag";

/** "2026-12" → "2026-11". */
function previousMonth(key: string) {
  const [y, m] = key.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

export default async function SpendingPage() {
  const supabase = (await createUserClient()) ?? redirect("/login");
  const [{ data, error }, catalog, budget] = await Promise.all([
    supabase
      .from("receipts")
      .select("id, store_name, issued_at, total, receipt_items(count)")
      .order("issued_at", { ascending: false }),
    loadCatalog(supabase),
    loadBudget(supabase),
  ]);
  if (error) throw error;

  const totals = new Map<string, { total: number; count: number }>();
  for (const r of data) {
    const key = monthKey(r.issued_at);
    const t = totals.get(key) ?? { total: 0, count: 0 };
    totals.set(key, { total: t.total + r.total, count: t.count + 1 });
  }

  const thisMonth = monthKey(new Date());
  const lastMonth = previousMonth(thisMonth);
  const current = totals.get(thisMonth) ?? { total: 0, count: 0 };
  const previous = totals.get(lastMonth)?.total ?? 0;
  const diff = current.total - previous;
  const status = budget !== null ? budgetStatus(current.total, budget) : null;
  const projection = projectMonth(current.total);

  // Até 12 meses, do primeiro cupom até agora.
  const oldest = data.length ? monthKey(data[data.length - 1].issued_at) : thisMonth;
  const keys: string[] = [];
  for (let k = thisMonth; keys.length < 12; k = previousMonth(k)) {
    keys.unshift(k);
    if (k <= oldest) break;
  }
  const columns: Column[] = keys.map((k) => {
    const t = totals.get(k) ?? { total: 0, count: 0 };
    return {
      key: k,
      label: monthShort(k),
      value: t.total,
      detail: `${month(`${k}-15T12:00:00Z`)}, ${t.count === 1 ? "1 compra" : `${t.count} compras`}`,
    };
  });

  const byStore = new Map<string, number>();
  for (const r of data) byStore.set(r.store_name, (byStore.get(r.store_name) ?? 0) + r.total);
  const stores = [...byStore].sort((a, b) => b[1] - a[1]);
  const topStores = stores.slice(0, 6);
  const rest = stores.slice(6).reduce((s, [, v]) => s + v, 0);
  if (rest > 0) topStores.push(["Outros", rest]);
  const storeMax = Math.max(...topStores.map(([, v]) => v), 1);
  const grandTotal = data.reduce((s, r) => s + r.total, 0);

  // Por categoria: mês atual, ou o último mês com compras.
  const categoryMonth = totals.has(thisMonth) ? thisMonth : data.length ? monthKey(data[0].issued_at) : thisMonth;
  const byCategory = new Map<string, number>();
  for (const p of catalog.products) {
    for (const h of p.history) {
      if (monthKey(h.issuedAt) === categoryMonth) {
        byCategory.set(p.category, (byCategory.get(p.category) ?? 0) + h.total);
      }
    }
  }
  const categories = [...byCategory].sort((a, b) => b[1] - a[1] || categoryOrder(a[0]) - categoryOrder(b[0]));
  const categoryTotal = categories.reduce((s, [, v]) => s + v, 0);
  const categoryMax = Math.max(...categories.map(([, v]) => v), 1);

  // Produtos comprados nas últimas semanas que ficaram mais caros.
  const priceUps = catalog.products
    .filter((p) => p.priceChange?.alert === "up" && p.daysSince <= 45)
    .sort((a, b) => b.priceChange!.change - a.priceChange!.change);

  const months = new Map<string, typeof data>();
  for (const r of data) {
    const k = monthKey(r.issued_at);
    months.set(k, [...(months.get(k) ?? []), r]);
  }

  return (
    <main>
      <header className="header">
        <div>
          <h1>Gastos</h1>
          <p className="muted">Quanto você gastou no mercado.</p>
        </div>
      </header>

      {data.length === 0 ? (
        <div className="card empty">
          <p>Nenhum cupom importado ainda.</p>
          <Link className="button primary" href="/escanear">Escanear cupom</Link>
        </div>
      ) : (
        <>
          <div className="card hero">
            <p className="muted small">Este mês</p>
            <p className="value num">{money(current.total)}</p>
            <p className="muted small" style={{ marginTop: 6 }}>
              {current.count === 1 ? "1 compra" : `${current.count} compras`}
              {previous > 0 &&
                ` · ${money(Math.abs(diff))} ${diff <= 0 ? "a menos" : "a mais"} que o mês passado`}
            </p>
            {budget !== null && status !== null && (
              <>
                <div
                  className={`meter ${status}`}
                  role="meter"
                  aria-label="Orçamento usado"
                  aria-valuemin={0}
                  aria-valuemax={budget}
                  aria-valuenow={Math.min(current.total, budget)}
                  aria-valuetext={`${money(current.total)} de ${money(budget)}`}
                >
                  <div style={{ width: `${Math.min(current.total / budget, 1) * 100}%` }} />
                </div>
                {status === "ok" ? (
                  <p className="muted small" style={{ marginTop: 8 }}>
                    {Math.round((current.total / budget) * 100)}% de {money(budget)} · restam {money(budget - current.total)}
                  </p>
                ) : (
                  <p className={`small budget-alert ${status}`} style={{ marginTop: 8 }}>
                    <AlertIcon />
                    {status === "over"
                      ? `Passou ${money(current.total - budget)} do orçamento de ${money(budget)}`
                      : `Quase no limite: ${Math.round((current.total / budget) * 100)}% de ${money(budget)}, restam ${money(budget - current.total)}`}
                  </p>
                )}
              </>
            )}
            {projection !== null && (
              <p className="muted small" style={{ marginTop: 6 }}>
                No ritmo atual, o mês fecha em ~{money(projection)}
                {budget !== null && status !== "over" && projection > budget && " — acima do orçamento"}
              </p>
            )}
          </div>

          <details className="card disclosure" style={{ marginTop: 12 }}>
            <summary>{budget !== null ? "Mudar orçamento do mês" : "Definir orçamento do mês"}</summary>
            <form action={setBudget} className="body stack">
              <input
                type="text"
                name="budget"
                inputMode="decimal"
                defaultValue={budget !== null ? budget.toFixed(2).replace(".", ",") : ""}
                placeholder="Ex.: 1.200,00"
                aria-label="Orçamento do mês em reais"
                maxLength={15}
              />
              <p className="muted small">
                Você recebe um aviso aqui e na lista a partir de 80% do valor. Deixe em branco para não usar orçamento.
              </p>
              <button className="primary">Salvar orçamento</button>
            </form>
          </details>

          {priceUps.length > 0 && (
            <section className="section">
              <div className="section-head">
                <h2>Preços que subiram</h2>
                <span className="muted small">última compra × costume</span>
              </div>
              <ul className="list card">
                {priceUps.slice(0, 5).map((p) => (
                  <li key={p.productKey}>
                    <Link className="item-link" href={productHref(p.productKey)}>
                      <span className="grow">
                        <span className="item-title">{p.name}</span>
                        <br />
                        <span className="muted small num">
                          {perUnit(p.priceChange!.usual, p.unit)} → {perUnit(p.priceChange!.last, p.unit)}
                        </span>
                      </span>
                      <PriceTag change={p.priceChange} />
                      <ChevronIcon />
                    </Link>
                  </li>
                ))}
              </ul>
              {priceUps.length > 5 && (
                <p className="small" style={{ margin: "8px 4px 0" }}>
                  <Link href="/produtos">Ver todos os {priceUps.length} em Produtos</Link>
                </p>
              )}
            </section>
          )}

          {columns.length > 1 && (
            <section className="section">
              <div className="section-head">
                <h2>Por mês</h2>
              </div>
              <div className="card pad">
                <ColumnChart data={columns} ariaLabel="Gasto por mês" />
              </div>
            </section>
          )}

          {categories.length > 0 && (
            <section className="section">
              <div className="section-head">
                <h2>Por categoria</h2>
                <span className="muted small">
                  {categoryMonth === thisMonth ? "este mês" : month(`${categoryMonth}-15T12:00:00Z`)}
                </span>
              </div>
              <div className="card pad hbar">
                {categories.map(([id, value]) => (
                  <div className="hbar-row" key={id}>
                    <div className="row small">
                      <span className="grow">{categoryLabel(id)}</span>
                      <span className="num">{money(value)}</span>
                      <span className="muted num" style={{ width: 40, textAlign: "right" }}>
                        {Math.round((value / categoryTotal) * 100)}%
                      </span>
                    </div>
                    <div className="hbar-track">
                      <div className="hbar-fill" style={{ width: `${(value / categoryMax) * 100}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {stores.length > 1 && (
            <section className="section">
              <div className="section-head">
                <h2>Por mercado</h2>
                <span className="muted small">desde {date(data[data.length - 1].issued_at)}</span>
              </div>
              <div className="card pad hbar">
                {topStores.map(([name, value]) => (
                  <div className="hbar-row" key={name}>
                    <div className="row small">
                      <span className="grow">{name}</span>
                      <span className="num">{money(value)}</span>
                      <span className="muted num" style={{ width: 40, textAlign: "right" }}>
                        {Math.round((value / grandTotal) * 100)}%
                      </span>
                    </div>
                    <div className="hbar-track">
                      <div className="hbar-fill" style={{ width: `${(value / storeMax) * 100}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {[...months].map(([k, receipts]) => (
            <section className="section" key={k}>
              <div className="section-head">
                <h2 style={{ textTransform: "capitalize" }}>{month(`${k}-15T12:00:00Z`)}</h2>
                <strong className="num">{money(receipts.reduce((s, r) => s + r.total, 0))}</strong>
              </div>
              <ul className="list card">
                {receipts.map((r) => (
                  <li key={r.id}>
                    <Link className="item-link" href={`/compras/${r.id}`}>
                      <span className="grow">
                        <span className="item-title">{r.store_name}</span>
                        <br />
                        <span className="muted small">
                          {date(r.issued_at)} · {r.receipt_items[0]?.count ?? 0} itens
                        </span>
                      </span>
                      <span className="num">{money(r.total)}</span>
                      <ChevronIcon />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      )}
      <Nav current="/compras" />
    </main>
  );
}
