"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type QrScannerType from "qr-scanner";
import { importReceipt } from "@/app/actions";

export function Scanner() {
  const router = useRouter();
  const video = useRef<HTMLVideoElement>(null);
  const scanner = useRef<QrScannerType>(null);
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [noCamera, setNoCamera] = useState(false);

  const submit = useCallback(
    async (text: string) => {
      if (busyRef.current) return; // a câmera decodifica o mesmo QR várias vezes por segundo
      busyRef.current = true;
      setBusy(true);
      setError(null);
      scanner.current?.stop();
      try {
        const result = await importReceipt(text);
        if ("id" in result) {
          router.push(`/compras/${result.id}${result.duplicate ? "?repetido=1" : ""}`);
          return;
        }
        setError(result.error);
      } catch {
        setError("Sem conexão com o servidor. Tente de novo.");
      }
      busyRef.current = false;
      setBusy(false);
    },
    [router],
  );

  const start = useCallback(() => {
    setError(null);
    scanner.current?.start().catch(() => setNoCamera(true));
  }, []);

  useEffect(() => {
    let cancelled = false;
    import("qr-scanner").then(({ default: QrScanner }) => {
      if (cancelled || !video.current) return;
      scanner.current = new QrScanner(video.current, (result) => submit(result.data), {
        preferredCamera: "environment",
        highlightScanRegion: true,
        returnDetailedScanResult: true,
      });
      start();
    });
    return () => {
      cancelled = true;
      scanner.current?.destroy();
      scanner.current = null;
    };
  }, [submit, start]);

  async function scanPhoto(file: File | undefined) {
    if (!file) return;
    const { default: QrScanner } = await import("qr-scanner");
    try {
      const result = await QrScanner.scanImage(file, { returnDetailedScanResult: true });
      await submit(result.data);
    } catch {
      setError("Não encontrei um QR code nessa foto.");
    }
  }

  return (
    <div className="stack">
      <div className="scanner" hidden={noCamera}>
        <video ref={video} muted playsInline />
      </div>
      {noCamera && (
        <div className="card empty">
          <p>Câmera indisponível.</p>
          <p className="muted small">Libere o acesso à câmera no navegador ou use uma das opções abaixo.</p>
        </div>
      )}
      <div aria-live="polite">
        {busy && (
          <div className="card status">
            <span className="spinner" aria-hidden />
            <span>Baixando o cupom na SEFAZ…</span>
          </div>
        )}
        {error && (
          <div className="card status">
            <span className="grow error">{error}</span>
            {!noCamera && <button className="soft" onClick={start}>Tentar de novo</button>}
          </div>
        )}
      </div>

      <p className="muted small" style={{ textAlign: "center" }}>
        Aponte para o QR code no fim do cupom.
      </p>

      <details className="card disclosure">
        <summary>Outras formas de importar</summary>
        <div className="body stack">
          <label className="button block" aria-disabled={busy}>
            Escolher foto do QR code
            <input
              type="file"
              accept="image/*"
              className="visually-hidden"
              disabled={busy}
              onChange={(e) => scanPhoto(e.target.files?.[0])}
            />
          </label>
          <form className="row" action={(form) => submit(String(form.get("url") ?? ""))}>
            <input type="url" name="url" placeholder="Colar link do cupom" aria-label="Link do cupom" required />
            <button className="primary" disabled={busy}>Importar</button>
          </form>
        </div>
      </details>
    </div>
  );
}
