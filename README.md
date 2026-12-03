# my-list

Escaneie o QR code do cupom fiscal (NFC-e do Tocantins): o app baixa o XML na SEFAZ, guarda os
itens e ajuda a montar a lista da próxima ida ao mercado.

## Configuração

1. **Supabase**: crie um projeto e rode, em ordem, os arquivos de `supabase/migrations/` no SQL
   Editor. Depois, em Authentication > Hooks, adicione o gancho *Before User Created* do tipo
   Postgres com a função `public.hook_before_user_created`.
2. **Google**: no Google Cloud Console, crie um OAuth Client do tipo *Web application* com a
   redirect URI `https://SEU-PROJETO.supabase.co/auth/v1/callback`. No Supabase, em
   Authentication > Sign In / Providers > Google, cole o Client ID e o Client Secret.
3. **URLs de retorno**: em Authentication > URL Configuration, adicione
   `http://localhost:3000/auth/callback`, `https://localhost:3000/auth/callback` e
   `https://SEU-DOMINIO/auth/callback`.
4. Copie `.env.example` para `.env.local` e preencha com a URL e a *publishable key* do projeto.
   A *service role key* não é usada.

## Uso

```sh
npm install
npm run dev     # http://localhost:3000
npm test
npm run build
```

A câmera do celular só funciona em HTTPS, então publique o site (por exemplo, na Vercel, com as
mesmas variáveis de ambiente) para escanear pelo telefone. No computador, dá para enviar uma foto
do QR code ou colar o link.

## Quem pode entrar

Só os e-mails da tabela `allowed_emails` conseguem criar conta. Para liberar alguém, rode no SQL
Editor:

```sql
insert into public.allowed_emails values ('pessoa@gmail.com');  -- sempre em minúsculas
```

## Como a lista é montada

- Em cada compra importada, **Adicionar todos à lista** copia os itens do cupom.
- **Hora de repor** mostra produtos comprados em pelo menos dois dias diferentes, quando já passou
  cerca de 85% do intervalo médio entre as compras.
- A estimativa usa o último preço pago por cada produto.
- Produtos são reconhecidos pelo código de barras; sem ele, pela descrição no cupom. Na página
  de cada produto dá para renomear e juntar produtos iguais que vieram com nomes diferentes.
