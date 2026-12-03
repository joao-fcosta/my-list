"use client";

import { useOptimistic, useState, useTransition } from "react";
import { addManual, addProducts, clearChecked, removeItem, setChecked } from "@/app/actions";
import { CheckIcon, CloseIcon, PlusIcon } from "./icons";

export type ListItem = {
  id: string;
  productKey: string | null;
  name: string;
  quantity: number;
  unit: string;
  checked: boolean;
  /** Preço estimado da quantidade, pelo último preço pago. */
  price: number | null;
  pending?: boolean;
};

export type Suggestion = {
  productKey: string;
  name: string;
  quantity: number;
  unit: string;
  detail?: string;
  unitPrice: number;
};

type Action =
  | { type: "toggle"; id: string; checked: boolean }
  | { type: "remove"; id: string }
  | { type: "clear" }
  | { type: "add"; items: ListItem[] };

function reduce(items: ListItem[], action: Action): ListItem[] {
  switch (action.type) {
    case "toggle":
      return items.map((i) => (i.id === action.id ? { ...i, checked: action.checked } : i));
    case "remove":
      return items.filter((i) => i.id !== action.id);
    case "clear":
      return items.filter((i) => !i.checked);
    case "add": {
      const keys = new Set(action.items.map((i) => i.productKey).filter(Boolean));
      return [...items.filter((i) => !i.productKey || !keys.has(i.productKey)), ...action.items];
    }
  }
}

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const num = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });
const fold = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

const toNew = (s: Suggestion) => ({
  product_key: s.productKey,
  name: s.name,
  quantity: s.quantity,
  unit: s.unit,
});

const toItem = (s: Suggestion): ListItem => ({
  id: `tmp-${s.productKey}`,
  productKey: s.productKey,
  name: s.name,
  quantity: s.quantity,
  unit: s.unit,
  checked: false,
  price: s.unitPrice * s.quantity,
  pending: true,
});

export function ShoppingList({
  items,
  due,
  known,
}: {
  items: ListItem[];
  due: Suggestion[];
  known: Suggestion[];
}) {
  const [optimistic, dispatch] = useOptimistic(items, reduce);
  const [, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");

  function run(action: Action, save: () => Promise<void>) {
    setError(null);
    startTransition(async () => {
      dispatch(action);
      try {
        await save();
      } catch {
        setError("Não consegui salvar. Confira sua conexão e tente de novo.");
      }
    });
  }

  const add = (list: Suggestion[]) =>
    run({ type: "add", items: list.map(toItem) }, () => addProducts(list.map(toNew)));

  const inList = new Set(optimistic.map((i) => i.productKey));
  const dueLeft = due.filter((s) => !inList.has(s.productKey));
  const sorted = [...optimistic].sort(
    (a, b) => Number(a.checked) - Number(b.checked) || a.name.localeCompare(b.name, "pt-BR"),
  );
  const estimate = optimistic.reduce((sum, i) => sum + (i.price ?? 0), 0);
  const unpriced = optimistic.filter((i) => i.price === null).length;
  const checkedCount = optimistic.filter((i) => i.checked).length;

  const query = fold(text.trim());
  const matches =
    query.length < 2
      ? []
      : known.filter((s) => !inList.has(s.productKey) && fold(s.name).includes(query)).slice(0, 5);

  return (
    <>
      <div className="add-box">
        <form
          action={(form) => {
            const name = String(form.get("name") ?? "").trim();
            if (!name) return;
            setText("");
            run(
              {
                type: "add",
                items: [{ id: `tmp-${Date.now()}`, productKey: null, name, quantity: 1, unit: "UN", checked: false, price: null, pending: true }],
              },
              () => addManual(name),
            );
          }}
        >
          <input
            type="text"
            name="name"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Adicionar item"
            aria-label="Adicionar item"
            autoComplete="off"
            maxLength={200}
          />
          <button className="primary icon-button" aria-label="Adicionar">
            <PlusIcon />
          </button>
        </form>
        {matches.length > 0 && (
          <ul className="list card suggest-pop" aria-label="Produtos já comprados">
            {matches.map((s) => (
              <li key={s.productKey} style={{ padding: 0, minHeight: 0 }}>
                <button
                  type="button"
                  onClick={() => {
                    setText("");
                    add([s]);
                  }}
                >
                  <span className="grow">{s.name}</span>
                  <span className="muted num">{brl.format(s.unitPrice)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {error && (
        <p className="error small" role="alert" style={{ margin: "10px 4px 0" }}>
          {error}
        </p>
      )}

      {sorted.length > 0 ? (
        <>
          <ul className="list card" style={{ marginTop: 12 }}>
            {sorted.map((item) => (
              <li
                key={item.id}
                className={`${item.checked ? "checked" : ""} ${item.pending ? "pending" : ""}`}
              >
                <button
                  className="check-button"
                  aria-pressed={item.checked}
                  disabled={item.pending}
                  onClick={() =>
                    run({ type: "toggle", id: item.id, checked: !item.checked }, () =>
                      setChecked(item.id, !item.checked),
                    )
                  }
                >
                  <span className="check">
                    <CheckIcon />
                  </span>
                  <span className="grow">
                    <span className="item-title">{item.name}</span>
                    <br />
                    <span className="muted small">
                      {num.format(item.quantity)} {item.unit.toLowerCase()}
                      {item.price !== null && ` · ${brl.format(item.price)}`}
                    </span>
                  </span>
                </button>
                <button
                  className="ghost icon-button"
                  aria-label={`Remover ${item.name}`}
                  disabled={item.pending}
                  onClick={() => run({ type: "remove", id: item.id }, () => removeItem(item.id))}
                >
                  <CloseIcon />
                </button>
              </li>
            ))}
          </ul>
          <div className="card summary-bar">
            <div className="grow">
              <span className="muted small">Estimativa</span>
              <br />
              <strong className="num">{brl.format(estimate)}</strong>
              {unpriced > 0 && (
                <span className="muted small" style={{ display: "block" }}>
                  + {unpriced} {unpriced === 1 ? "item" : "itens"} sem preço
                </span>
              )}
            </div>
            {checkedCount > 0 && (
              <button className="soft" onClick={() => run({ type: "clear" }, clearChecked)}>
                Limpar {checkedCount} {checkedCount === 1 ? "marcado" : "marcados"}
              </button>
            )}
          </div>
        </>
      ) : (
        <div className="card empty" style={{ marginTop: 12 }}>
          <p>Sua lista está vazia.</p>
          <p className="muted small">
            {known.length > 0
              ? "Adicione itens acima ou use as sugestões abaixo."
              : "Escaneie um cupom para o app conhecer o que você compra."}
          </p>
        </div>
      )}

      {dueLeft.length > 0 && (
        <section className="section">
          <div className="section-head">
            <h2>Hora de repor</h2>
            <button className="soft" onClick={() => add(dueLeft)}>
              Adicionar todos
            </button>
          </div>
          <ul className="list card">
            {dueLeft.map((s) => (
              <li key={s.productKey}>
                <span className="grow">
                  <span className="item-title">{s.name}</span>
                  <br />
                  <span className="muted small">{s.detail}</span>
                </span>
                <button className="soft icon-button" aria-label={`Adicionar ${s.name}`} onClick={() => add([s])}>
                  <PlusIcon />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
