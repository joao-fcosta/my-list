/** Categorias na ordem em que costumam aparecer no mercado. */
export const CATEGORIES = [
  { id: "hortifruti", label: "Hortifrúti" },
  { id: "padaria", label: "Padaria e biscoitos" },
  { id: "carnes", label: "Carnes e peixes" },
  { id: "frios", label: "Frios, laticínios e ovos" },
  { id: "mercearia", label: "Mercearia" },
  { id: "doces", label: "Doces e snacks" },
  { id: "bebidas", label: "Bebidas" },
  { id: "limpeza", label: "Limpeza" },
  { id: "higiene", label: "Higiene e beleza" },
  { id: "pet", label: "Pet" },
  { id: "outros", label: "Outros" },
] as const;

export type CategoryId = (typeof CATEGORIES)[number]["id"];

const LABELS = new Map<string, string>(CATEGORIES.map((c) => [c.id, c.label]));
const ORDER = new Map<string, number>(CATEGORIES.map((c, i) => [c.id, i]));

export const categoryLabel = (id: string) => LABELS.get(id) ?? "Outros";
export const categoryOrder = (id: string) => ORDER.get(id) ?? CATEGORIES.length;
export const isCategory = (id: unknown): id is CategoryId =>
  typeof id === "string" && LABELS.has(id);

/**
 * Início do NCM → categoria. Vale o prefixo mais longo, então exceções
 * (feijão 0713 dentro de hortaliças 07, por exemplo) ficam com mais dígitos.
 */
const PREFIXES: [string, CategoryId][] = [
  ["07", "hortifruti"],
  ["08", "hortifruti"],
  ["0713", "mercearia"], // feijão, lentilha, grão-de-bico secos
  ["0801", "mercearia"], // castanhas
  ["0802", "mercearia"],

  ["02", "carnes"],
  ["03", "carnes"],
  ["0504", "carnes"], // miúdos
  ["1602", "carnes"],
  ["1604", "carnes"], // peixe em conserva (sardinha, atum)
  ["1605", "carnes"],

  ["0401", "frios"],
  ["0402", "frios"],
  ["0403", "frios"],
  ["0404", "frios"],
  ["0405", "frios"],
  ["0406", "frios"],
  ["0407", "frios"],
  ["0408", "frios"],
  ["1601", "frios"], // embutidos
  ["160241", "frios"], // presunto
  ["160242", "frios"],

  ["1905", "padaria"],

  ["0409", "mercearia"], // mel
  ["09", "mercearia"], // café, chá, temperos
  ["10", "mercearia"],
  ["11", "mercearia"],
  ["15", "mercearia"],
  ["17", "mercearia"],
  ["19", "mercearia"],
  ["20", "mercearia"],
  ["21", "mercearia"],
  ["2501", "mercearia"],

  ["1704", "doces"],
  ["18", "doces"],
  ["2105", "doces"], // sorvete
  ["200520", "doces"], // batata chips

  ["22", "bebidas"],
  ["2009", "bebidas"], // sucos

  ["3401", "limpeza"],
  ["3402", "limpeza"],
  ["3405", "limpeza"],
  ["3406", "limpeza"],
  ["3808", "limpeza"],
  ["2828", "limpeza"], // água sanitária
  ["330749", "limpeza"], // aromatizador de ambiente
  ["3924", "limpeza"],
  ["6805", "limpeza"],
  ["7323", "limpeza"], // esponja de aço
  ["9603", "limpeza"],

  ["3303", "higiene"],
  ["3304", "higiene"],
  ["3305", "higiene"],
  ["3306", "higiene"],
  ["3307", "higiene"],
  ["340111", "higiene"], // sabonete
  ["340130", "higiene"], // sabonete líquido
  ["3005", "higiene"],
  ["4818", "higiene"], // papel higiênico, guardanapo, papel toalha
  ["9619", "higiene"], // fraldas e absorventes
  ["960321", "higiene"], // escova de dente

  ["2309", "pet"],
];

const SORTED = [...PREFIXES].sort((a, b) => b[0].length - a[0].length);

export function categoryFromNcm(ncm: string | null | undefined): CategoryId {
  if (!ncm) return "outros";
  return SORTED.find(([prefix]) => ncm.startsWith(prefix))?.[1] ?? "outros";
}
