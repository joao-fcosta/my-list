import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Nav } from "@/components/Nav";
import { PriceChart } from "@/components/charts";
import { AddToListButton, CategoryPicker, MergePicker } from "@/components/ProductTools";
import { categoryLabel } from "@/lib/categories";
import { BackIcon } from "@/components/icons";
import { PriceTag } from "@/components/PriceTag";
import { createUserClient } from "@/lib/supabase/server";
import { loadCatalog } from "@/lib/data";
import { productHref } from "@/lib/catalog";
import { ago, date, money, percent, perUnit, qty, shortDate } from "@/lib/format";
import { renameProduct, unmergeProduct } from "@/app/actions";

export default async function ProductPage({ params }: { params: Promise<{ key: string }> }) {
  const key = decodeURIComponent((await params).key);
  const supabase = (await createUserClient()) ?? redirect("/login");
  const catalog = await loadCatalog(supabase);
  const product = catalog.find(key);
  if (!product) notFound();
  if (product.productKey !== key) redirect(productHref(product.productKey));

  const renamed = product.name !== product.receiptName;
  const members = product.sources.filter((s) => s.key !== product.productKey);
  const others = catalog.products
    .filter((p) => p.productKey !== product.productKey)
    .map((p) => ({
      productKey: p.productKey,
      name: p.name,
      href: productHref(p.productKey),
      detail: `${perUnit(p.lastUnitPrice, p.unit)} · ${p.keys[0].startsWith("ean:") ? "com código de barras" : "sem código de barras"}`,
    }));
  const history = [...product.history].reverse();
  const change = product.priceChange;
  const lastStore = product.history[product.history.length - 1].store;
  // Onde ele saiu mais barato da última vez, se não foi onde acabou de comprar.
  const cheaper = product.stores.find(
    (s) => s.store !== lastStore && s.unit === product.unit && s.unitPrice < product.lastUnitPrice - 0.005,
  );

  return (
    <main>
      <p>
        <Link href="/produtos" className="button ghost" style={{ paddingLeft: 0 }}>
          <BackIcon /> Produtos
        </Link>
      </p>
      <header className="header" style={{ marginBottom: 16 }}>
        <div>
          <h1>{product.name}</h1>
          <p className="muted small">
            <span className="badge">{categoryLabel(product.category)}</span>
            {renamed && ` No cupom: ${product.receiptName}`}
          </p>
        </div>
      </header>

      <AddToListButton
        items={[
          { product_key: product.productKey, name: product.name, quantity: product.quantity, unit: product.unit },
        ]}
      />

      <div className="stats" style={{ marginTop: 16 }}>
        <div className="card stat">
          <p className="muted small">Último preço</p>
          <p className="value num">{perUnit(product.lastUnitPrice, product.unit)}</p>
        </div>
        <div className="card stat">
          <p className="muted small">Menor preço</p>
          <p className="value num">{perUnit(product.minUnitPrice, product.unit)}</p>
        </div>
        <div className="card stat">
          <p className="muted small">Frequência</p>
          <p className="value">
            {product.interval !== null ? `a cada ${Math.round(product.interval)} dias` : "1 compra"}
          </p>
        </div>
        <div className="card stat">
          <p className="muted small">Total gasto</p>
          <p className="value num">{money(product.totalSpent)}</p>
        </div>
      </div>
      <p className="muted small" style={{ margin: "10px 4px 0" }}>
        Última compra {ago(product.daysSince)}.
      </p>

      {change?.alert && (
        <div className="card price-note" style={{ marginTop: 12 }} role="note">
          <p>
            <PriceTag change={change} />{" "}
            <strong>{change.alert === "up" ? "O preço subiu" : "O preço caiu"}</strong>: você pagou{" "}
            <span className="num">{perUnit(change.last, product.unit)}</span> na última compra, e costuma pagar{" "}
            <span className="num">{perUnit(change.usual, product.unit)}</span> ({percent(change.change)}{" "}
            {change.alert === "up" ? "a mais" : "a menos"}).
          </p>
          {change.alert === "up" && cheaper && (
            <p className="muted small">
              No {cheaper.store} saiu por {perUnit(cheaper.unitPrice, cheaper.unit)} em {date(cheaper.issuedAt)}.
            </p>
          )}
        </div>
      )}

      {product.history.length > 1 && (
        <section className="section">
          <div className="section-head">
            <h2>Preço pago</h2>
          </div>
          <div className="card pad">
            <PriceChart
              unit={product.unit}
              points={product.history.map((h) => ({
                t: Date.parse(h.issuedAt),
                value: h.unitPrice,
                label: `${h.store}, ${date(h.issuedAt)}`,
              }))}
            />
          </div>
        </section>
      )}

      {product.stores.length > 1 && (
        <section className="section">
          <div className="section-head">
            <h2>Por mercado</h2>
          </div>
          <ul className="list card">
            {product.stores.map((s, i) => (
              <li key={s.store}>
                <span className="grow">
                  <span className="item-title">{s.store}</span>{" "}
                  {i === 0 && <span className="badge">mais barato</span>}
                  <br />
                  <span className="muted small">último preço em {date(s.issuedAt)}</span>
                </span>
                <span className="num">{perUnit(s.unitPrice, s.unit)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="section">
        <div className="section-head">
          <h2>Histórico</h2>
        </div>
        <ul className="list card">
          {history.map((h, i) => (
            <li key={`${h.receiptId}-${i}`}>
              <Link className="item-link" href={`/compras/${h.receiptId}`}>
                <span className="grow">
                  <span className="item-title">{h.store}</span>
                  <br />
                  <span className="muted small">
                    {shortDate(h.issuedAt)} · {qty(h.quantity, h.unit)} · {perUnit(h.unitPrice, h.unit)}
                  </span>
                </span>
                <span className="num">{money(h.total)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="section stack">
        <div className="section-head" style={{ marginBottom: 0 }}>
          <h2>Organizar</h2>
        </div>
        <details className="card disclosure">
          <summary>Categoria: {categoryLabel(product.category)}</summary>
          <div className="body">
            <CategoryPicker
              productKey={product.productKey}
              value={product.category}
              auto={product.autoCategory}
              isManual={catalog.overrides.get(product.productKey)?.category != null}
            />
          </div>
        </details>
        <details className="card disclosure">
          <summary>Renomear</summary>
          <form action={renameProduct.bind(null, product.productKey)} className="body stack">
            <input
              type="text"
              name="name"
              defaultValue={renamed ? product.name : ""}
              placeholder={product.receiptName}
              aria-label="Novo nome"
              maxLength={120}
            />
            <p className="muted small">Deixe em branco para voltar ao nome do cupom.</p>
            <button className="primary">Salvar nome</button>
          </form>
        </details>
        <details className="card disclosure">
          <summary>Juntar com outro produto</summary>
          <div className="body">
            <MergePicker source={product.productKey} sourceName={product.name} options={others} />
          </div>
        </details>
        {members.length > 0 && (
          <details className="card disclosure" open>
            <summary>Juntado com {members.length === 1 ? "1 produto" : `${members.length} produtos`}</summary>
            <ul className="list body" style={{ padding: 0 }}>
              {members.map((m) => (
                <li key={m.key} style={{ paddingLeft: 16 }}>
                  <span className="grow">
                    {m.receiptName}
                    <br />
                    <span className="muted small">
                      {m.count === 1 ? "1 compra" : `${m.count} compras`}
                      {m.key.startsWith("ean:") && ` · código ${m.key.slice(4)}`}
                    </span>
                  </span>
                  <form action={unmergeProduct.bind(null, m.key)}>
                    <button className="ghost small">Separar</button>
                  </form>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>
      <Nav current="/produtos" />
    </main>
  );
}
