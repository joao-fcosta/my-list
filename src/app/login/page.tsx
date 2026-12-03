import { ListIcon } from "@/components/icons";
import { signIn } from "../actions";
import { ClearOfflineData } from "@/components/OfflineSupport";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string }>;
}) {
  const { erro } = await searchParams;
  return (
    <main className="login">
      <ClearOfflineData />
      <div className="logo">
        <ListIcon size={36} />
      </div>
      <h1>Minha lista</h1>
      <p className="muted" style={{ maxWidth: 300 }}>
        Escaneie o cupom fiscal e deixe a próxima compra pronta.
      </p>
      {erro && (
        <p className="error" role="alert">
          {erro === "acesso"
            ? "Este e-mail ainda não tem acesso. Peça para liberarem."
            : "Não consegui entrar. Tente de novo."}
        </p>
      )}
      <form action={signIn} style={{ marginTop: 12 }}>
        <button className="primary">Entrar com Google</button>
      </form>
    </main>
  );
}
