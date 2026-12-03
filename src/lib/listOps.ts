export type ListItem = {
  id: string;
  productKey: string | null;
  name: string;
  quantity: number;
  unit: string;
  checked: boolean;
  category: string;
  /** Preço estimado da quantidade, pelo último preço pago. */
  price: number | null;
};

/** Mudança feita na tela que ainda precisa ser gravada no servidor. */
export type Op =
  | { t: "toggle"; id: string; checked: boolean }
  | { t: "remove"; id: string }
  | { t: "clear"; ids: string[] }
  | { t: "add"; items: ListItem[] };

/** Chaves no localStorage, apagadas ao sair da conta. */
export const STORAGE_KEYS = { queue: "minha-lista:fila", snapshot: "minha-lista:lista" };

/**
 * Aplica uma mudança à lista. Reaplicar a mesma mudança não altera o resultado,
 * então a fila pode ser reaplicada sobre dados do servidor que já a contêm.
 */
export function apply(items: ListItem[], op: Op): ListItem[] {
  switch (op.t) {
    case "toggle":
      return items.map((i) => (i.id === op.id ? { ...i, checked: op.checked } : i));
    case "remove":
      return items.filter((i) => i.id !== op.id);
    case "clear":
      return items.filter((i) => !op.ids.includes(i.id));
    case "add": {
      const ids = new Set(op.items.map((i) => i.id));
      const keys = new Set(op.items.map((i) => i.productKey).filter(Boolean));
      return [
        ...items.filter((i) => !ids.has(i.id) && !(i.productKey && keys.has(i.productKey))),
        ...op.items,
      ];
    }
  }
}
