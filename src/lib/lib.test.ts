import { describe, expect, it } from "vitest";
import { parseQr, parseXml } from "./nfce";
import { buildProducts, priceChangeOf, resolveKey, type Overrides, type PricePoint, type Purchase } from "./catalog";
import { categoryFromNcm } from "./categories";
import { apply, type ListItem, type Op } from "./listOps";
import { compareStores } from "./compare";
import { budgetStatus, monthStartIso, parseAmount, projectMonth } from "./budget";

const KEY = "17261212345678000195650010000012341000012345";
const qr = (p: string) => `https://www.sefaz.to.gov.br/nfce/qrcode?p=${p}`;

describe("parseQr", () => {
  it("aceita QR v2 com barras literais ou codificadas, e v3", () => {
    expect(parseQr(qr(`${KEY}|2|1|1|ABC`))).toEqual({ p: `${KEY}|2|1|1|ABC`, accessKey: KEY });
    expect(parseQr(qr(`${KEY}%7C2%7C1%7C1%7CABC`)).p).toBe(`${KEY}|2|1|1|ABC`);
    expect(parseQr(qr(`${KEY}|3|1`)).accessKey).toBe(KEY);
  });

  it("recusa outros QR codes, NF-e e outros estados", () => {
    expect(() => parseQr("olá")).toThrow("não é de um cupom");
    expect(() => parseQr("https://example.com")).toThrow("não é de um cupom");
    expect(() => parseQr(qr(KEY.slice(0, 20) + "55" + KEY.slice(22)))).toThrow("NFC-e");
    expect(() => parseQr(qr("35" + KEY.slice(2)))).toThrow("Tocantins");
  });
});

const det = (n: number, ean: string, name: string, extra = "") =>
  `<det nItem="${n}"><prod><cProd>${n}</cProd><cEAN>${ean}</cEAN><xProd>${name}</xProd>` +
  `<NCM>04012010</NCM><uCom>un</uCom><qCom>2.0000</qCom><vUnCom>5.00</vUnCom><vProd>10.00</vProd>${extra}</prod></det>`;

const xml = (dets: string, events = "") =>
  `<?xml version="1.0"?><nfeProc xmlns="http://www.portalfiscal.inf.br/nfe"><NFe><infNFe Id="NFe${KEY}">` +
  `<ide><dhEmi>2026-12-01T10:00:00-03:00</dhEmi></ide>` +
  `<emit><CNPJ>02345678000195</CNPJ><xNome>MERCADO &amp; CIA LTDA</xNome></emit>${dets}` +
  `<total><ICMSTot><vNF>19.01</vNF></ICMSTot></total></infNFe></NFe>${events}</nfeProc>`;

describe("parseXml", () => {
  it("lê loja, EAN, desconto e produto sem GTIN", () => {
    const r = parseXml(
      xml(det(1, "07891000100103", "LEITE", "<vDesc>0.99</vDesc>") + det(2, "SEM GTIN", "Pão  francês")),
      KEY,
    );
    expect(r).toMatchObject({ storeName: "MERCADO & CIA LTDA", storeCnpj: "02345678000195", total: 19.01 });
    expect(r.items[0]).toMatchObject({ ncm: "04012010", productKey: "ean:07891000100103", quantity: 2, unit: "UN", total: 9.01 });
    expect(r.items[1]).toMatchObject({ productKey: "nome:PAO FRANCES", ean: null });
  });

  it("lê cupom com um único item", () => {
    expect(parseXml(xml(det(1, "SEM GTIN", "X")), KEY).items).toHaveLength(1);
  });

  it("recusa chave diferente, conteúdo inválido e cupom cancelado", () => {
    expect(() => parseXml(xml(det(1, "", "X")), "0".repeat(44))).toThrow("não consegui ler");
    expect(() => parseXml("<html></html>", KEY)).toThrow("não consegui ler");
    const cancel = "<evento><tpEvento>110111</tpEvento></evento>";
    expect(() => parseXml(xml(det(1, "", "X"), cancel), KEY)).toThrow("cancelado");
  });
});

describe("buildProducts", () => {
  const buy = (
    issuedAt: string,
    quantity = 1,
    total = 5,
    extra: Partial<Purchase> = {},
  ): Purchase => ({
    productKey: "ean:1", description: "LEITE", unit: "UN", quantity, total, issuedAt,
    store: "MERCADO A", receiptId: issuedAt, ...extra,
  });
  const now = new Date("2026-12-02T12:00:00-03:00");
  const none: Overrides = new Map();

  it("sugere repor quando o intervalo médio está perto de vencer", () => {
    const [p] = buildProducts([buy("2026-11-04T10:00:00-03:00"), buy("2026-11-18T10:00:00-03:00", 2, 12)], none, now);
    expect(p).toMatchObject({ interval: 14, daysSince: 14, due: true, lastUnitPrice: 6, minUnitPrice: 5, totalSpent: 17, timesBought: 2 });
  });

  it("não sugere antes da hora nem com uma compra só", () => {
    expect(buildProducts([buy("2026-11-01T10:00:00-03:00")], none, now)[0].due).toBe(false);
    const recent = [buy("2026-11-16T10:00:00-03:00"), buy("2026-11-30T10:00:00-03:00")];
    expect(buildProducts(recent, none, now)[0].due).toBe(false);
  });

  it("soma linhas do mesmo dia local como uma compra", () => {
    const [p] = buildProducts([buy("2026-12-01T20:00:00-03:00"), buy("2026-12-01T22:30:00-03:00", 2)], none, now);
    expect(p).toMatchObject({ interval: null, quantity: 3, daysSince: 1, timesBought: 1 });
  });

  it("junta produtos, usa o nome escolhido e compara mercados", () => {
    const overrides: Overrides = new Map([
      ["nome:LEITE INTEGRAL", { name: null, mergedInto: "ean:1" }],
      ["ean:1", { name: "Leite", mergedInto: null }],
    ]);
    const products = buildProducts(
      [
        buy("2026-11-01T10:00:00-03:00", 1, 6),
        buy("2026-11-15T10:00:00-03:00", 1, 5, { productKey: "nome:LEITE INTEGRAL", description: "LEITE INTEGRAL", store: "MERCADO B" }),
      ],
      overrides,
      now,
    );
    expect(products).toHaveLength(1);
    expect(products[0]).toMatchObject({ productKey: "ean:1", name: "Leite", receiptName: "LEITE INTEGRAL", interval: 14 });
    expect(products[0].stores.map((s) => [s.store, s.unitPrice])).toEqual([["MERCADO B", 5], ["MERCADO A", 6]]);
    expect(products[0].sources.map((s) => s.key)).toEqual(["ean:1", "nome:LEITE INTEGRAL"]);
  });
});

describe("resolveKey", () => {
  it("segue junções em cadeia e não trava em ciclo", () => {
    const chain: Overrides = new Map([
      ["a", { name: null, mergedInto: "b" }],
      ["b", { name: null, mergedInto: "c" }],
    ]);
    expect(resolveKey("a", chain)).toBe("c");
    expect(resolveKey("z", chain)).toBe("z");
    const loop: Overrides = new Map([
      ["a", { name: null, mergedInto: "b" }],
      ["b", { name: null, mergedInto: "a" }],
    ]);
    expect(["a", "b"]).toContain(resolveKey("a", loop));
  });
});

describe("categoryFromNcm", () => {
  it("classifica pelos códigos dos cupons reais e respeita exceções mais específicas", () => {
    expect(categoryFromNcm("22011000")).toBe("bebidas"); // água
    expect(categoryFromNcm("20098921")).toBe("bebidas"); // suco
    expect(categoryFromNcm("02013000")).toBe("carnes");
    expect(categoryFromNcm("05040011")).toBe("carnes"); // miúdos
    expect(categoryFromNcm("04012010")).toBe("frios"); // leite
    expect(categoryFromNcm("07133399")).toBe("mercearia"); // feijão, não hortifrúti
    expect(categoryFromNcm("07031019")).toBe("hortifruti"); // cebola
    expect(categoryFromNcm("34011190")).toBe("higiene"); // sabonete
    expect(categoryFromNcm("34022000")).toBe("limpeza"); // detergente
    expect(categoryFromNcm("99999999")).toBe("outros");
    expect(categoryFromNcm(null)).toBe("outros");
  });
});

describe("fila da lista offline", () => {
  const item = (id: string, extra: Partial<ListItem> = {}): ListItem => ({
    id, productKey: `ean:${id}`, name: id, quantity: 1, unit: "UN", checked: false, category: "outros", price: 1, ...extra,
  });
  const queue: Op[] = [
    { t: "toggle", id: "a", checked: true },
    { t: "add", items: [item("c")] },
    { t: "remove", id: "b" },
    { t: "clear", ids: ["a"] },
  ];

  it("aplica as mudanças em ordem", () => {
    expect(queue.reduce(apply, [item("a"), item("b")]).map((i) => i.id)).toEqual(["c"]);
  });

  it("reaplicar sobre dados que já têm as mudanças dá o mesmo resultado", () => {
    const once = queue.reduce(apply, [item("a"), item("b")]);
    expect(queue.reduce(apply, once)).toEqual(once);
  });

  it("adicionar produto que já está na lista substitui em vez de duplicar", () => {
    const list = apply([item("a", { checked: true })], { t: "add", items: [item("a2", { productKey: "ean:a" })] });
    expect(list.map((i) => [i.id, i.checked])).toEqual([["a2", false]]);
  });
});

describe("compareStores", () => {
  const prices = {
    arroz: { A: 20, B: 25 },
    leite: { A: 6, B: 5 },
    cafe: { B: 18 },
  };

  it("soma cada mercado, compara os dois principais nos itens em comum e calcula a divisão", () => {
    const items = [
      { productKey: "arroz", quantity: 1 },
      { productKey: "leite", quantity: 2 },
      { productKey: "cafe", quantity: 1 },
      { productKey: null, quantity: 1 },
    ];
    const c = compareStores(items, prices)!;
    expect(c.totalItems).toBe(4);
    expect(c.pricedItems).toBe(3);
    expect(c.stores).toEqual([
      { store: "B", total: 25 + 10 + 18, count: 3 },
      { store: "A", total: 20 + 12, count: 2 },
    ]);
    // Arroz + 2 leites: A = 32, B = 35.
    expect(c.pair).toEqual({ cheaper: "A", pricier: "B", common: 2, savings: 3 });
    // Arroz no A, leite e café no B.
    expect(c.split.total).toBe(20 + 10 + 18);
    expect(c.split.stores).toEqual([
      { store: "B", count: 2 },
      { store: "A", count: 1 },
    ]);
  });

  it("não compara com menos de dois mercados", () => {
    expect(compareStores([{ productKey: "cafe", quantity: 1 }], prices)).toBeNull();
    expect(compareStores([], prices)).toBeNull();
  });
});

describe("orçamento", () => {
  it("avisa a partir de 80% e quando passa", () => {
    expect(budgetStatus(500, 1000)).toBe("ok");
    expect(budgetStatus(800, 1000)).toBe("warning");
    expect(budgetStatus(1000, 1000)).toBe("warning");
    expect(budgetStatus(1000.01, 1000)).toBe("over");
  });

  it("começa o mês no horário do Tocantins", () => {
    // 1º de dezembro, 01:00 UTC ainda é 30 de novembro no Tocantins.
    expect(monthStartIso(new Date("2026-12-01T01:00:00Z"))).toBe("2026-11-01T00:00:00-03:00");
    expect(monthStartIso(new Date("2026-12-01T04:00:00Z"))).toBe("2026-12-01T00:00:00-03:00");
  });

  it("projeta o mês só depois da primeira semana", () => {
    expect(projectMonth(300, new Date("2026-12-03T15:00:00Z"))).toBeNull();
    expect(projectMonth(500, new Date("2026-12-10T15:00:00Z"))).toBeCloseTo(1550);
    expect(projectMonth(0, new Date("2026-12-20T15:00:00Z"))).toBeNull();
  });

  it("entende valores em reais", () => {
    expect(parseAmount("")).toBeNull();
    expect(parseAmount("1.200,50")).toBe(1200.5);
    expect(parseAmount("1200,5")).toBe(1200.5);
    expect(parseAmount("1.200")).toBe(1200);
    expect(parseAmount("1200.50")).toBe(1200.5);
    expect(parseAmount("R$ 900")).toBe(900);
    expect(parseAmount("0")).toBeUndefined();
    expect(parseAmount("1.2.3,4,5")).toBeUndefined();
  });
});

describe("priceChangeOf", () => {
  const point = (day: number, unitPrice: number, quantity = 1, unit = "UN"): PricePoint => ({
    issuedAt: `2026-11-${String(day).padStart(2, "0")}T15:00:00Z`,
    store: "A",
    receiptId: String(day),
    quantity,
    unit,
    unitPrice,
    total: unitPrice * quantity,
  });

  it("compara a última compra com a mediana das anteriores", () => {
    const c = priceChangeOf([point(1, 5), point(8, 6), point(15, 5.5), point(22, 6.6)])!;
    expect(c.usual).toBe(5.5);
    expect(c.last).toBeCloseTo(6.6);
    expect(c.change).toBeCloseTo(0.2);
    expect(c.alert).toBe("up");
  });

  it("avisa queda e ignora variações pequenas", () => {
    expect(priceChangeOf([point(1, 10), point(8, 8.5)])!.alert).toBe("down");
    expect(priceChangeOf([point(1, 10), point(8, 10.5)])!.alert).toBeNull();
    // 20% mas só 4 centavos.
    expect(priceChangeOf([point(1, 0.2), point(8, 0.24)])!.alert).toBeNull();
  });

  it("junta as linhas do mesmo dia e ignora outra unidade", () => {
    const c = priceChangeOf([
      point(1, 10, 1, "KG"),
      point(8, 4, 1, "UN"),
      point(15, 12, 1, "KG"),
      point(15, 14, 1, "KG"),
    ])!;
    expect(c.usual).toBe(10);
    expect(c.last).toBe(13);
  });

  it("precisa de pelo menos duas compras", () => {
    expect(priceChangeOf([point(1, 5)])).toBeNull();
    expect(priceChangeOf([point(1, 5), point(1, 7)])).toBeNull();
  });
});
