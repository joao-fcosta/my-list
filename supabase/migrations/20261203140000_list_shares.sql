-- Compartilhar a lista de compras pelo e-mail. Só a lista: cupons, produtos,
-- gastos e orçamento continuam de cada um.
create table public.list_shares (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- Para quem foi convidado saber de quem é a lista.
  owner_email text not null default lower(auth.jwt() ->> 'email'),
  email text not null check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  created_at timestamptz not null default now(),
  primary key (owner_id, email)
);
create index list_shares_email_idx on public.list_shares (email);

alter table public.list_shares enable row level security;

-- Dono da lista que o usuário está usando: a de quem o convidou ou a própria.
create function public.list_owner()
returns uuid
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(
    (select s.owner_id from public.list_shares s
      where s.email = lower(auth.jwt() ->> 'email')
      order by s.created_at
      limit 1),
    auth.uid())
$$;

revoke execute on function public.list_owner() from public, anon;
grant execute on function public.list_owner() to authenticated;

-- Dono vê quem convidou; convidado vê o convite que recebeu.
create policy "owner or member reads" on public.list_shares for select to authenticated
  using (owner_id = (select auth.uid()) or email = lower((select auth.jwt() ->> 'email')));

-- Só convida para a própria lista, não a si mesmo, e só quem não está usando a lista de outra pessoa.
create policy "owner invites" on public.list_shares for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and owner_email = lower((select auth.jwt() ->> 'email'))
    and email <> lower((select auth.jwt() ->> 'email'))
    and (select public.list_owner()) = (select auth.uid())
  );

-- Dono remove o convite; convidado sai da lista.
create policy "owner or member removes" on public.list_shares for delete to authenticated
  using (owner_id = (select auth.uid()) or email = lower((select auth.jwt() ->> 'email')));

grant select, insert, delete on public.list_shares to authenticated;

-- Itens novos entram na lista em uso; a lista própria de quem foi convidado fica guardada.
alter table public.list_items alter column user_id set default public.list_owner();

drop policy "own list items" on public.list_items;
create policy "items of the list in use" on public.list_items for all to authenticated
  using (user_id = (select public.list_owner()))
  with check (user_id = (select public.list_owner()));

-- Quem foi convidado consegue criar conta mesmo fora da lista de e-mails liberados.
grant select on public.list_shares to supabase_auth_admin;
create policy "auth reads invites" on public.list_shares
  for select to supabase_auth_admin using (true);

create or replace function public.hook_before_user_created(event jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  user_email text := lower(event->'user'->>'email');
begin
  if exists (select 1 from public.allowed_emails where email = user_email)
     or exists (select 1 from public.list_shares where email = user_email) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object(
    'http_code', 403,
    'message', 'Este e-mail não tem acesso ao app.'));
end;
$$;

-- Atualização em tempo real da lista para quem divide.
alter publication supabase_realtime add table public.list_items;
