import { signIn } from "../actions";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string }>;
}) {
  const { erro } = await searchParams;
  return (
    <main className="login">
      <h1>Minha lista</h1>
      <p className="muted">Escaneie o cupom fiscal e monte a próxima compra.</p>
      {erro && (
        <p className="error" role="alert">
          {erro === "acesso"
            ? "Este e-mail ainda não tem acesso. Peça para liberarem."
            : "Não consegui entrar. Tente de novo."}
        </p>
      )}
      <form action={signIn}>
        <button className="primary">Entrar com Google</button>
      </form>
    </main>
  );
}
