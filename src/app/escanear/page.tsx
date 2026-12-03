import { Nav } from "@/components/Nav";
import { Scanner } from "@/components/Scanner";

export default function ScanPage() {
  return (
    <main>
      <h1>Escanear cupom</h1>
      <Scanner />
      <Nav current="/escanear" />
    </main>
  );
}
