-- Nome personalizado de um produto e junção de produtos iguais
-- (ex.: o mesmo item sem código de barras escrito de jeitos diferentes em cada mercado).
create table public.product_overrides (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  product_key text not null,
  name text check (name is null or length(name) between 1 and 120),
  merged_into text check (merged_into is distinct from product_key),
  primary key (user_id, product_key)
);

alter table public.product_overrides enable row level security;
create policy "own product overrides" on public.product_overrides for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.product_overrides to authenticated;

-- Junta `source` em `target`: o que apontava para `source` passa a apontar para `target`,
-- inclusive itens da lista de compras.
create function public.merge_products(source text, target text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  final_target text := target;
  next_key text;
begin
  -- Se o destino já foi juntado a outro, usa o destino final.
  for hop in 1..20 loop
    select o.merged_into into next_key from public.product_overrides o
    where o.user_id = uid and o.product_key = final_target and o.merged_into is not null;
    exit when not found;
    final_target := next_key;
  end loop;
  if final_target = source then
    raise exception 'Um produto não pode ser juntado com ele mesmo';
  end if;

  insert into public.product_overrides (product_key, merged_into)
  values (source, final_target)
  on conflict (user_id, product_key) do update set merged_into = excluded.merged_into;

  update public.product_overrides set merged_into = final_target
  where user_id = uid and merged_into = source;

  -- Na lista, mantém um item só para o produto juntado.
  if exists (select 1 from public.list_items where user_id = uid and product_key = final_target) then
    delete from public.list_items where user_id = uid and product_key = source;
  else
    update public.list_items set product_key = final_target
    where user_id = uid and product_key = source;
  end if;
end;
$$;

revoke execute on function public.merge_products(text, text) from public, anon;
grant execute on function public.merge_products(text, text) to authenticated;
