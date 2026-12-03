"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { addProducts, deleteReceipt, mergeProducts, setCategory, type NewListItem } from "@/app/actions";
import { CATEGORIES, categoryLabel } from "@/lib/categories";
import type { PriceChange } from "@/lib/catalog";
import { CheckIcon, ChevronIcon, PlusIcon } from "./icons";
import { PriceTag } from "./PriceTag";

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export type ProductRow = {
  productKey: string;
  name: string;
  detail: string;
  href: string;
  category?: string;
  priceChange?: PriceChange | null;
};

/** Lista de produtos com busca e filtro por categoria. */
export function ProductBrowser({ products }: { products: ProductRow[] }) {
  const [text, setText] = useState("");
  const [category, setCategoryFilter] = useState<string | null>(null);
  const [onlyUp, setOnlyUp] = useState(false);
  const q = fold(text.trim());
  const present = CATEGORIES.filter((c) => products.some((p) => p.category === c.id));
  const upCount = products.filter((p) => p.priceChange?.alert === "up").length;
  const shown = products.filter(
    (p) =>
      (!q || fold(p.name).includes(q)) &&
      (!category || p.category === category) &&
      (!onlyUp || p.priceChange?.alert === "up"),
  );

  return (
    <>
      <input
        type="search"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Buscar produto"
        aria-label="Buscar produto"
      />
      {(present.length > 1 || upCount > 0) && (
        <div className="chips" role="group" aria-label="Filtrar produtos">
          <button
            className={category === null && !onlyUp ? "chip on" : "chip"}
            onClick={() => {
              setCategoryFilter(null);
              setOnlyUp(false);
            }}
          >
            Todas
          </button>
          {upCount > 0 && (
            <button className={onlyUp ? "chip on" : "chip"} aria-pressed={onlyUp} onClick={() => setOnlyUp(!onlyUp)}>
              ↑ Preço subiu ({upCount})
            </button>
          )}
          {present.map((c) => (
            <button
              key={c.id}
              className={category === c.id ? "chip on" : "chip"}
              aria-pressed={category === c.id}
              onClick={() => setCategoryFilter(category === c.id ? null : c.id)}
            >
              {c.label}
            </button>
          ))}
        </div>
      )}
      {shown.length > 0 ? (
        <ul className="list card" style={{ marginTop: 12 }}>
          {shown.map((p) => (
            <li key={p.productKey}>
              <Link className="item-link" href={p.href}>
                <span className="grow">
                  <span className="item-title">{p.name}</span>
                  <br />
                  <span className="muted small">{p.detail}</span> <PriceTag change={p.priceChange} />
                </span>
                <ChevronIcon />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="card empty" style={{ marginTop: 12 }}>
          <p className="muted">Nenhum produto encontrado.</p>
        </div>
      )}
    </>
  );
}

/** Junta este produto a outro escolhido pela busca. */
export function MergePicker({
  source,
  sourceName,
  options,
}: {
  source: string;
  sourceName: string;
  options: ProductRow[];
}) {
  const [text, setText] = useState("");
  const [pending, startTransition] = useTransition();
  const q = fold(text.trim());
  const matches = q.length < 2 ? [] : options.filter((o) => fold(o.name).includes(q)).slice(0, 6);

  return (
    <div className="stack">
      <p className="muted small">
        Use quando o mesmo produto aparece com nomes diferentes. O histórico dos dois vira um só.
      </p>
      <input
        type="search"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Buscar o outro produto"
        aria-label="Buscar o produto para juntar"
        disabled={pending}
      />
      {matches.length > 0 && (
        <ul className="list card">
          {matches.map((o) => (
            <li key={o.productKey}>
              <span className="grow">
                <span className="item-title">{o.name}</span>
                <br />
                <span className="muted small">{o.detail}</span>
              </span>
              <button
                className="soft"
                disabled={pending}
                onClick={() => {
                  if (!confirm(`Juntar "${sourceName}" com "${o.name}"?`)) return;
                  startTransition(() => mergeProducts(source, o.productKey));
                }}
              >
                Juntar
              </button>
            </li>
          ))}
        </ul>
      )}
      {pending && <p className="muted small">Juntando…</p>}
    </div>
  );
}

export function AddToListButton({
  items,
  label = "Adicionar à lista",
  className = "primary block",
}: {
  items: NewListItem[];
  label?: string;
  className?: string;
}) {
  const [state, setState] = useState<"idle" | "saving" | "done" | "error">("idle");
  return (
    <button
      className={className}
      disabled={state === "saving" || state === "done"}
      onClick={async () => {
        setState("saving");
        try {
          await addProducts(items);
          setState("done");
        } catch {
          setState("error");
        }
      }}
    >
      {state === "done" ? <CheckIcon /> : <PlusIcon />}
      {state === "done" ? "Na lista" : state === "error" ? "Erro, tentar de novo" : label}
    </button>
  );
}

/** Troca a categoria; "auto" volta à categoria do código fiscal. */
export function CategoryPicker({
  productKey,
  value,
  auto,
  isManual,
}: {
  productKey: string;
  value: string;
  auto: string;
  isManual: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState(false);
  return (
    <label className="stack">
      <span className="muted small">
        {isManual ? "Escolhida por você" : "Pelo código fiscal do cupom"}
        {pending && " · salvando…"}
        {error && <span className="error"> · não consegui salvar</span>}
      </span>
      <select
        className="select"
        defaultValue={isManual ? value : "auto"}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.value;
          setError(false);
          startTransition(async () => {
            try {
              await setCategory(productKey, next);
            } catch {
              setError(true);
            }
          });
        }}
      >
        <option value="auto">Automática ({categoryLabel(auto)})</option>
        {CATEGORIES.map((c) => (
          <option key={c.id} value={c.id}>
            {c.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function DeleteReceiptButton({ id }: { id: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <button
      className="ghost danger block"
      disabled={pending}
      onClick={() => {
        if (!confirm("Apagar este cupom e os itens dele do seu histórico?")) return;
        startTransition(() => deleteReceipt(id));
      }}
    >
      {pending ? "Apagando…" : "Apagar cupom"}
    </button>
  );
}
