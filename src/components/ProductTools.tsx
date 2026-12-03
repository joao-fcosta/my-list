"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { addProducts, deleteReceipt, mergeProducts, type NewListItem } from "@/app/actions";
import { CheckIcon, ChevronIcon, PlusIcon } from "./icons";

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export type ProductRow = { productKey: string; name: string; detail: string; href: string };

/** Lista de produtos com busca. */
export function ProductBrowser({ products }: { products: ProductRow[] }) {
  const [text, setText] = useState("");
  const q = fold(text.trim());
  const shown = q ? products.filter((p) => fold(p.name).includes(q)) : products;

  return (
    <>
      <input
        type="search"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Buscar produto"
        aria-label="Buscar produto"
      />
      {shown.length > 0 ? (
        <ul className="list card" style={{ marginTop: 12 }}>
          {shown.map((p) => (
            <li key={p.productKey}>
              <Link className="item-link" href={p.href}>
                <span className="grow">
                  <span className="item-title">{p.name}</span>
                  <br />
                  <span className="muted small">{p.detail}</span>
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
