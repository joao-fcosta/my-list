import { XMLParser } from "fast-xml-parser";

/** Erro com mensagem pronta para mostrar ao usuário. */
export class ReceiptError extends Error {}

export type ReceiptItem = {
  line: number;
  productKey: string;
  ean: string | null;
  /** Código fiscal do produto, usado para a categoria. */
  ncm: string | null;
  description: string;
  quantity: number;
  unit: string;
  /** Valor pago pelo item, já com desconto. */
  total: number;
};

export type Receipt = {
  accessKey: string;
  storeName: string;
  storeCnpj: string | null;
  issuedAt: string;
  total: number;
  items: ReceiptItem[];
};

// Desde 2026 o CNPJ (posições 7 a 18 da chave) pode ter letras.
const ACCESS_KEY = /^\d{6}[0-9A-Z]{12}\d{26}$/;

/** Extrai do texto do QR code o parâmetro `p` e a chave de acesso. */
export function parseQr(text: string): { p: string; accessKey: string } {
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    throw new ReceiptError("Este QR code não é de um cupom fiscal.");
  }
  const p = url.searchParams.get("p") ?? "";
  const accessKey = p.split("|")[0];
  if (p.length > 500 || !ACCESS_KEY.test(accessKey) || accessKey.slice(20, 22) !== "65") {
    throw new ReceiptError("Este QR code não é de um cupom fiscal (NFC-e).");
  }
  if (!accessKey.startsWith("17")) {
    throw new ReceiptError("Por enquanto só funcionam cupons emitidos no Tocantins.");
  }
  return { p, accessKey };
}

const SEFAZ_URL = "https://www.sefaz.to.gov.br/nfce/api/nfe";

const SEFAZ_ERRORS: Record<string, string> = {
  NOT_FOUND: "A SEFAZ ainda não tem este cupom. Tente de novo mais tarde.",
  RATE_LIMITED: "A SEFAZ recebeu muitas consultas. Aguarde um instante e tente de novo.",
  INVALID_CAPTCHA: "A SEFAZ não aceitou este QR code. Escaneie o cupom original.",
  CAPTCHA_EXPIRED: "A SEFAZ não aceitou este QR code. Escaneie o cupom original.",
};

/**
 * Baixa o XML com a mesma chamada que a página oficial faz ao abrir um QR code
 * (nesse fluxo o próprio QR é a validação, por isso não há token de captcha).
 */
export async function fetchXml(p: string, accessKey: string): Promise<string> {
  let response: Response;
  let body: { xml?: unknown; error?: unknown };
  try {
    response = await fetch(SEFAZ_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chave: accessKey, recaptchaToken: "", qrCodeParam: p }),
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    });
    body = await response.json();
  } catch (cause) {
    console.error("SEFAZ-TO: falha na consulta", cause);
    throw new ReceiptError("Não consegui falar com a SEFAZ. Tente de novo em alguns minutos.");
  }
  if (!response.ok || body.error || typeof body.xml !== "string") {
    console.error("SEFAZ-TO: resposta inesperada", response.status, body.error);
    throw new ReceiptError(
      SEFAZ_ERRORS[String(body.error)] ?? "A SEFAZ não devolveu o cupom. Tente mais tarde.",
    );
  }
  return body.xml;
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@",
  removeNSPrefix: true,
  parseTagValue: false, // mantém zeros à esquerda de EAN e CNPJ
  isArray: (name) => name === "det",
});

export function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toUpperCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function parseXml(xml: string, expectedKey: string): Receipt {
  const doc = parser.parse(xml);
  const inf = (doc.nfeProc?.NFe ?? doc.NFe)?.infNFe;
  const accessKey = String(inf?.["@Id"] ?? "").replace(/^NFe/, "");
  if (!inf?.det?.length || accessKey !== expectedKey) {
    throw new ReceiptError("A SEFAZ devolveu um cupom que não consegui ler.");
  }
  // 110111 = cancelamento; 110112 = cancelamento por substituição
  if (/<(?:\w+:)?tpEvento>11011[12]</.test(xml)) {
    throw new ReceiptError("Este cupom foi cancelado.");
  }

  const cents = (v?: string) => Math.round(Number(v ?? 0) * 100);

  return {
    accessKey,
    storeName: inf.emit.xFant || inf.emit.xNome,
    storeCnpj: inf.emit.CNPJ ?? null,
    issuedAt: inf.ide.dhEmi,
    total: Number(inf.total.ICMSTot.vNF),
    items: inf.det.map((det: any, index: number): ReceiptItem => {
      const prod = det.prod;
      const ean = /^\d{8,14}$/.test(prod.cEAN ?? "") ? prod.cEAN : null;
      return {
        line: Number(det["@nItem"] ?? index + 1),
        // cProd é código interno de cada loja, então não serve para comparar mercados.
        productKey: ean ? `ean:${ean}` : `nome:${normalize(prod.xProd)}`,
        ean,
        ncm: /^\d{2,8}$/.test(prod.NCM ?? "") ? prod.NCM : null,
        description: prod.xProd,
        quantity: Number(prod.qCom),
        unit: String(prod.uCom).toUpperCase(),
        total:
          (cents(prod.vProd) - cents(prod.vDesc) + cents(prod.vOutro) + cents(prod.vFrete)) / 100,
      };
    }),
  };
}
