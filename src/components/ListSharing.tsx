"use client";

import { useState, useTransition } from "react";
import { leaveList, shareList, unshareList } from "@/app/actions";

/** Convidar pessoas para a lista, ou sair da lista de outra pessoa. */
export function ListSharing({ owner, members }: { owner: string | null; members: string[] }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState("");

  const title = owner
    ? `Lista de ${owner}`
    : members.length
      ? `Compartilhada com ${members.length === 1 ? "1 pessoa" : `${members.length} pessoas`}`
      : "Compartilhar lista";

  return (
    <details className="card disclosure" style={{ marginTop: 24 }}>
      <summary>{title}</summary>
      <div className="body stack">
        {owner ? (
          <>
            <p className="small">
              Você está usando a lista de <strong>{owner}</strong>: o que um adiciona ou marca aparece para o outro.
              Sua lista própria fica guardada e volta se você sair.
            </p>
            <button
              className="soft"
              disabled={pending}
              onClick={() => {
                if (confirm(`Sair da lista de ${owner}?`)) startTransition(() => leaveList());
              }}
            >
              Sair desta lista
            </button>
          </>
        ) : (
          <>
            {members.length > 0 && (
              <ul className="list members">
                {members.map((m) => (
                  <li key={m} style={{ minHeight: 52 }}>
                    <span className="grow truncate">
                      <span className="item-title">{m}</span>
                    </span>
                    <button
                      className="ghost small"
                      disabled={pending}
                      onClick={() => {
                        if (confirm(`Tirar ${m} da lista?`)) startTransition(() => unshareList(m));
                      }}
                    >
                      Remover
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <form
              className="stack"
              action={() =>
                startTransition(async () => {
                  setError(null);
                  const result = await shareList(email);
                  if (result.error) setError(result.error);
                  else setEmail("");
                })
              }
            >
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="E-mail da conta Google"
                aria-label="E-mail de quem vai usar a lista"
                autoComplete="off"
                required
                maxLength={200}
              />
              {error && (
                <p className="error small" role="alert">
                  {error}
                </p>
              )}
              <button className="primary" disabled={pending}>
                {pending ? "Convidando…" : "Convidar"}
              </button>
            </form>
            <p className="muted small">
              A pessoa entra no app com a conta Google desse e-mail e passa a ver e editar esta lista, em tempo
              real. Cupons, produtos, gastos e orçamento continuam separados.
            </p>
          </>
        )}
      </div>
    </details>
  );
}
