"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { browserClient } from "@/lib/supabase/client";
import { addManual, addProducts, clearChecked, removeItem, setChecked } from "@/app/actions";
import { categoryLabel, categoryOrder } from "@/lib/categories";
import { compareStores, type StorePrices } from "@/lib/compare";
import { AlertIcon, CheckIcon, CloseIcon, PlusIcon } from "./icons";
import { PriceTag } from "./PriceTag";
import { apply, STORAGE_KEYS, type ListItem, type Op } from "@/lib/listOps";

export type { ListItem };

export type Suggestion = {
  productKey: string;
  name: string;
  quantity: number;
  unit: string;
  category: string;
  detail?: string;
  unitPrice: number;
};

type Queued = Op & { tries?: number };

async function send(op: Op) {
  switch (op.t) {
    case "toggle":
      return setChecked(op.id, op.checked);
    case "remove":
      return removeItem(op.id);
    case "clear":
      return clearChecked(op.ids);
    case "add": {
      const products = op.items.filter((i) => i.productKey);
      if (products.length) {
        await addProducts(
          products.map((i) => ({ id: i.id, product_key: i.productKey!, name: i.name, quantity: i.quantity, unit: i.unit })),
        );
      }
      for (const i of op.items.filter((i) => !i.productKey)) await addManual(i.name, i.id);
    }
  }
}

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

const write = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Armazenamento cheio ou bloqueado: a lista continua funcionando online.
  }
};

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const num = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });
const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function ShoppingList({
  items,
  renderedAt,
  due,
  known,
  storePrices,
  priceUps,
  budget,
  live,
}: {
  items: ListItem[];
  /** Quando o servidor montou `items`, para saber se a cópia do aparelho é mais nova. */
  renderedAt: number;
  due: Suggestion[];
  known: Suggestion[];
  storePrices: StorePrices;
  /** Variação dos produtos que ficaram mais caros (productKey → 0,18 = 18%). */
  priceUps: Record<string, number>;
  /** Orçamento do mês e quanto já foi gasto nele. */
  budget: { limit: number; spent: number } | null;
  /** Lista compartilhada: atualiza quando a outra pessoa mexe. */
  live: boolean;
}) {
  const router = useRouter();
  const [base, setBase] = useState(items);
  const [queue, setQueue] = useState<Queued[]>([]);
  const [ready, setReady] = useState(false);
  const [online, setOnline] = useState(true);
  const [failed, setFailed] = useState<string | null>(null);
  const [text, setText] = useState("");
  const queueRef = useRef(queue);
  const flushing = useRef(false);
  const lastRender = useRef(renderedAt);

  const shown = queue.reduce(apply, base);
  const shownIds = useRef(new Set<string>());
  shownIds.current = new Set(shown.map((i) => i.id));

  // Ao abrir: usa a cópia do aparelho se ela for mais nova que a do servidor
  // (página aberta sem internet) e retoma a fila pendente.
  useEffect(() => {
    const snapshot = read<{ items: ListItem[]; savedAt: number }>(STORAGE_KEYS.snapshot);
    if (snapshot && snapshot.savedAt > renderedAt) setBase(snapshot.items);
    const saved = read<Queued[]>(STORAGE_KEYS.queue) ?? [];
    queueRef.current = saved;
    setQueue(saved);
    setOnline(navigator.onLine);
    setReady(true);
  }, []); // só na montagem

  // Dados novos do servidor (depois de gravar ou recarregar).
  useEffect(() => {
    if (renderedAt === lastRender.current) return;
    lastRender.current = renderedAt;
    setBase(items);
  }, [items, renderedAt]);

  useEffect(() => {
    if (ready) write(STORAGE_KEYS.snapshot, { items: shown, savedAt: Date.now() });
  }, [ready, shown]);

  const updateQueue = useCallback((next: Queued[]) => {
    queueRef.current = next;
    write(STORAGE_KEYS.queue, next);
    setQueue(next);
  }, []);

  const flush = useCallback(async () => {
    if (flushing.current) return;
    flushing.current = true;
    try {
      while (queueRef.current.length) {
        const [op, ...rest] = queueRef.current;
        try {
          await send(op);
          updateQueue(queueRef.current.slice(1));
          setOnline(true);
        } catch {
          if (!navigator.onLine) {
            setOnline(false);
            return;
          }
          // Online e mesmo assim falhou: tenta de novo algumas vezes antes de desistir.
          const tries = (op.tries ?? 0) + 1;
          if (tries >= 3) {
            updateQueue(rest);
            setFailed("Uma alteração não foi salva. Recarregue a página para ver a lista atual.");
          } else {
            updateQueue([{ ...op, tries }, ...rest]);
          }
          return;
        }
      }
    } finally {
      flushing.current = false;
    }
  }, [updateQueue]);

  useEffect(() => {
    if (!ready) return;
    flush();
    const retry = () => {
      setOnline(navigator.onLine);
      if (navigator.onLine) flush();
    };
    const timer = setInterval(() => queueRef.current.length && retry(), 20_000);
    window.addEventListener("online", retry);
    window.addEventListener("offline", retry);
    document.addEventListener("visibilitychange", retry);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", retry);
      window.removeEventListener("offline", retry);
      document.removeEventListener("visibilitychange", retry);
    };
  }, [ready, flush]);

  // Lista compartilhada: recarrega quando alguém muda um item, e ao voltar para o app
  // (o celular derruba a conexão em segundo plano).
  useEffect(() => {
    if (!live) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 400);
    };
    const supabase = browserClient();
    const channel = supabase
      .channel("lista")
      .on("postgres_changes", { event: "*", schema: "public", table: "list_items" }, (payload) => {
        // Exclusões chegam de todas as listas (o banco não filtra); só importa se o item estava aqui.
        if (payload.eventType === "DELETE" && !shownIds.current.has(String(payload.old.id))) return;
        refresh();
      })
      .subscribe();
    const onVisible = () => {
      if (document.visibilityState === "visible" && navigator.onLine) refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      supabase.removeChannel(channel);
    };
  }, [live, router]);

  function run(op: Op) {
    setFailed(null);
    updateQueue([...queueRef.current, op]);
    flush();
  }

  const byKey = new Map(shown.filter((i) => i.productKey).map((i) => [i.productKey!, i]));
  const add = (list: Suggestion[]) =>
    run({
      t: "add",
      items: list.map((s) => ({
        // Reaproveita o id se o produto já estiver na lista (ex.: marcado).
        id: byKey.get(s.productKey)?.id ?? crypto.randomUUID(),
        productKey: s.productKey,
        name: s.name,
        quantity: s.quantity,
        unit: s.unit,
        category: s.category,
        checked: false,
        price: s.unitPrice * s.quantity,
      })),
    });

  const dueLeft = due.filter((s) => !byKey.has(s.productKey));
  const query = fold(text.trim());
  const matches =
    query.length < 2
      ? []
      : known.filter((s) => !byKey.has(s.productKey) && fold(s.name).includes(query)).slice(0, 5);

  const sortByName = (a: ListItem, b: ListItem) => a.name.localeCompare(b.name, "pt-BR");
  const open = shown.filter((i) => !i.checked);
  const inCart = shown.filter((i) => i.checked).sort(sortByName);
  const groups = new Map<string, ListItem[]>();
  for (const i of [...open].sort((a, b) => categoryOrder(a.category) - categoryOrder(b.category) || sortByName(a, b))) {
    groups.set(i.category, [...(groups.get(i.category) ?? []), i]);
  }

  const estimate = shown.reduce((sum, i) => sum + (i.price ?? 0), 0);
  const cartTotal = inCart.reduce((sum, i) => sum + (i.price ?? 0), 0);
  const unpriced = shown.filter((i) => i.price === null).length;
  const comparison = compareStores(open, storePrices);
  const remaining = budget ? budget.limit - budget.spent : null;
  const overBudget = remaining !== null && estimate > remaining;

  const row = (item: ListItem) => (
    <li key={item.id} className={item.checked ? "checked" : ""}>
      <button
        className="check-button"
        aria-pressed={item.checked}
        onClick={() => run({ t: "toggle", id: item.id, checked: !item.checked })}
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
          {item.productKey && priceUps[item.productKey] !== undefined && (
            <>
              {" "}
              <PriceTag change={{ alert: "up", change: priceUps[item.productKey] }} />
            </>
          )}
        </span>
      </button>
      <button
        className="ghost icon-button"
        aria-label={`Remover ${item.name}`}
        onClick={() => run({ t: "remove", id: item.id })}
      >
        <CloseIcon />
      </button>
    </li>
  );

  return (
    <>
      {ready && !online && (
        <p className="card status small" role="status" style={{ marginBottom: 12 }}>
          <span className="grow">
            <strong>Sem internet.</strong>{" "}
            {queue.length > 0
              ? `${queue.length === 1 ? "1 alteração será enviada" : `${queue.length} alterações serão enviadas`} quando a conexão voltar.`
              : "A lista continua funcionando."}
          </span>
        </p>
      )}

      <div className="add-box">
        <form
          action={(form) => {
            const name = String(form.get("name") ?? "").trim();
            if (!name) return;
            setText("");
            run({
              t: "add",
              items: [{ id: crypto.randomUUID(), productKey: null, name, quantity: 1, unit: "UN", checked: false, category: "outros", price: null }],
            });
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

      {failed && (
        <p className="error small" role="alert" style={{ margin: "10px 4px 0" }}>
          {failed}
        </p>
      )}

      {shown.length > 0 ? (
        <>
          {[...groups].map(([category, list]) => (
            <section key={category} style={{ marginTop: 16 }}>
              {groups.size > 1 && <h2 className="group-title">{categoryLabel(category)}</h2>}
              <ul className="list card">{list.map(row)}</ul>
            </section>
          ))}
          {inCart.length > 0 && (
            <section style={{ marginTop: 16 }}>
              <h2 className="group-title">
                No carrinho · {inCart.length} {inCart.length === 1 ? "item" : "itens"}
                {cartTotal > 0 && ` · ${brl.format(cartTotal)}`}
              </h2>
              <ul className="list card">{inCart.map(row)}</ul>
            </section>
          )}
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
              {remaining !== null &&
                (overBudget ? (
                  <span className="small budget-alert">
                    <AlertIcon />
                    {remaining > 0
                      ? `Passa ${brl.format(estimate - remaining)} do que resta do orçamento (${brl.format(remaining)})`
                      : "O orçamento do mês já acabou"}
                  </span>
                ) : (
                  <span className="muted small" style={{ display: "block" }}>
                    Restam {brl.format(remaining)} do orçamento do mês
                  </span>
                ))}
            </div>
            {inCart.length > 0 && (
              <button className="soft" onClick={() => run({ t: "clear", ids: inCart.map((i) => i.id) })}>
                Limpar carrinho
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

      {comparison && (
        <section className="section">
          <div className="section-head">
            <h2>Onde comprar</h2>
            <span className="muted small">pelo último preço pago</span>
          </div>
          <div className="card">
            {comparison.pair && (
              <p className="compare-lead">
                Nos {comparison.pair.common} {comparison.pair.common === 1 ? "item" : "itens"} que os dois vendem, o{" "}
                <strong>{comparison.pair.cheaper}</strong> sai{" "}
                <strong className="num">{brl.format(comparison.pair.savings)}</strong> mais barato que o{" "}
                {comparison.pair.pricier}.
              </p>
            )}
            <ul className="list">
              {comparison.stores.slice(0, 4).map((s) => (
                <li key={s.store}>
                  <span className="grow truncate">
                    <span className="item-title">{s.store}</span>
                    <br />
                    <span className="muted small">
                      {s.count === comparison.totalItems
                        ? "tem todos os itens"
                        : `${s.count} de ${comparison.totalItems} ${comparison.totalItems === 1 ? "item" : "itens"}`}
                    </span>
                  </span>
                  <span className="num">{brl.format(s.total)}</span>
                </li>
              ))}
            </ul>
            {comparison.split.stores.length > 1 && (
              <p className="muted small compare-foot">
                Comprando cada item onde ele é mais barato: <strong className="num">{brl.format(comparison.split.total)}</strong>{" "}
                em {comparison.split.stores.length} mercados.
              </p>
            )}
          </div>
        </section>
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
