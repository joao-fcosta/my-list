import { Nav } from "@/components/Nav";
import { Scanner } from "@/components/Scanner";

export default function ScanPage() {
  return (
    <main>
      <header className="header">
        <div>
          <h1>Escanear cupom</h1>
          <p className="muted">O app baixa os itens direto da SEFAZ.</p>
        </div>
      </header>
      <Scanner />
      <Nav current="/escanear" />
    </main>
  );
}
