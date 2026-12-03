import { describe, expect, it } from "vitest";
import { parseQr, parseXml } from "./nfce";
import { buildProducts, type Purchase } from "./suggestions";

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
  `<uCom>un</uCom><qCom>2.0000</qCom><vUnCom>5.00</vUnCom><vProd>10.00</vProd>${extra}</prod></det>`;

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
    expect(r.items[0]).toMatchObject({ productKey: "ean:07891000100103", quantity: 2, unit: "UN", total: 9.01 });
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
  const buy = (issuedAt: string, quantity = 1, total = 5): Purchase => ({
    productKey: "ean:1", description: "LEITE", unit: "UN", quantity, total, issuedAt,
  });
  const now = new Date("2026-12-02T12:00:00-03:00");

  it("sugere repor quando o intervalo médio está perto de vencer", () => {
    const [p] = buildProducts([buy("2026-11-04T10:00:00-03:00"), buy("2026-11-18T10:00:00-03:00", 2, 12)], now);
    expect(p).toMatchObject({ interval: 14, daysSince: 14, due: true, lastUnitPrice: 6 });
  });

  it("não sugere antes da hora nem com uma compra só", () => {
    expect(buildProducts([buy("2026-11-01T10:00:00-03:00")], now)[0].due).toBe(false);
    const recent = [buy("2026-11-16T10:00:00-03:00"), buy("2026-11-30T10:00:00-03:00")];
    expect(buildProducts(recent, now)[0].due).toBe(false);
  });

  it("soma linhas do mesmo dia local como uma compra", () => {
    const [p] = buildProducts([buy("2026-12-01T20:00:00-03:00"), buy("2026-12-01T22:30:00-03:00", 2)], now);
    expect(p).toMatchObject({ interval: null, quantity: 3, daysSince: 1 });
  });
});
