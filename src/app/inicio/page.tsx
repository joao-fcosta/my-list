import type { Metadata } from "next";
import Link from "next/link";
import { AlertIcon, ChartIcon, CheckIcon, ListIcon, PeopleIcon, TagIcon } from "@/components/icons";
import { ClearOfflineData } from "@/components/OfflineSupport";
import { createUserClient } from "@/lib/supabase/server";
import { signIn } from "../actions";

export const metadata: Metadata = {
  title: "Minha lista — sua lista de compras a partir do cupom fiscal",
};

const FEATURES = [
  {
    icon: <ListIcon />,
    title: "Lista que se monta",
    text: "Sugere o que está na hora de repor, pelo ritmo em que você costuma comprar cada produto.",
  },
  {
    icon: <TagIcon />,
    title: "Onde comprar",
    text: "Mostra quanto a lista sai em cada mercado em que você já comprou, pelo último preço pago.",
  },
  {
    icon: <AlertIcon size={22} />,
    title: "Alerta de preço",
    text: "Avisa quando um produto ficou mais caro do que você costuma pagar.",
  },
  {
    icon: <ChartIcon />,
    title: "Gastos e orçamento",
    text: "Quanto foi por mês, por categoria e por mercado, com aviso quando chega perto do limite.",
  },
  {
    icon: <CheckIcon size={22} />,
    title: "Funciona sem internet",
    text: "Marque os itens no corredor mesmo sem sinal. Tudo é enviado quando a conexão volta.",
  },
  {
    icon: <PeopleIcon />,
    title: "Lista compartilhada",
    text: "Divida a lista com quem mora com você: o que um marca aparece para o outro na hora.",
  },
];

const STEPS = [
  { title: "Escaneie o cupom", text: "Aponte a câmera para o QR code da nota fiscal (NFC-e) depois da compra." },
  { title: "O app lê a nota", text: "Produtos, quantidades, preços e mercado são guardados automaticamente." },
  { title: "A próxima compra fica pronta", text: "Monte a lista em segundos e veja quanto ela deve custar." },
];

export default async function HomePage() {
  // Quem já entrou vê a apresentação com um atalho para a lista.
  const loggedIn = (await createUserClient()) !== null;

  const enter = loggedIn ? (
    <Link className="button primary" href="/">
      Abrir minha lista
    </Link>
  ) : (
    <form action={signIn}>
      <button className="primary">Entrar com Google</button>
    </form>
  );

  return (
    <div className="landing">
      {!loggedIn && <ClearOfflineData />}
      <header className="landing-top">
        <span className="brand">
          <span className="brand-mark" aria-hidden="true">
            <ListIcon size={20} />
          </span>
          Minha lista
        </span>
        {loggedIn ? (
          <Link className="button small-button" href="/">
            Abrir lista
          </Link>
        ) : (
          <form action={signIn}>
            <button className="small-button">Entrar</button>
          </form>
        )}
      </header>

      <main className="landing-main">
        <section className="landing-hero">
          <div className="landing-copy">
            <h1>Sua lista de compras se monta a partir do cupom fiscal</h1>
            <p className="lead">
              Escaneie o QR code da nota e o app guarda cada produto, preço e mercado. Na próxima ida ao
              mercado, a lista já está pronta, com o preço estimado.
            </p>
            <div className="landing-cta">
              {enter}
              <span className="muted small">Acesso por convite · cupons do Tocantins</span>
            </div>
          </div>

          {/* Amostra ilustrativa da tela da lista. */}
          <div className="landing-sample card" aria-hidden="true">
            <p className="group-title" style={{ margin: "0 0 8px" }}>Hora de repor</p>
            <ul className="list">
              <li>
                <span className="check" />
                <span className="grow">
                  <span className="item-title">Café torrado 500g</span>
                  <br />
                  <span className="muted small">1 un · R$ 19,90</span>{" "}
                  <span className="price-tag up">↑ 12%</span>
                </span>
              </li>
              <li>
                <span className="check" />
                <span className="grow">
                  <span className="item-title">Leite integral</span>
                  <br />
                  <span className="muted small">6 un · R$ 35,40</span>
                </span>
              </li>
              <li className="checked">
                <span className="check">
                  <CheckIcon />
                </span>
                <span className="grow">
                  <span className="item-title">Banana prata</span>
                  <br />
                  <span className="muted small">1,2 kg · R$ 8,30</span>
                </span>
              </li>
            </ul>
            <div className="sample-total">
              <span className="muted small">Estimativa</span>
              <strong className="num">R$ 63,60</strong>
            </div>
          </div>
        </section>

        <section className="landing-section">
          <h2>Como funciona</h2>
          <ol className="steps">
            {STEPS.map((s, i) => (
              <li key={s.title} className="card">
                <span className="step-number">{i + 1}</span>
                <h3>{s.title}</h3>
                <p className="muted">{s.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="landing-section">
          <h2>O que ele faz por você</h2>
          <ul className="features">
            {FEATURES.map((f) => (
              <li key={f.title} className="card">
                <span className="feature-icon" aria-hidden="true">
                  {f.icon}
                </span>
                <h3>{f.title}</h3>
                <p className="muted">{f.text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="landing-end card">
          <h2>Pronto para a próxima compra?</h2>
          <p className="muted">Entre com a sua conta Google. Por enquanto o acesso é só para convidados.</p>
          {enter}
        </section>
      </main>
    </div>
  );
}
