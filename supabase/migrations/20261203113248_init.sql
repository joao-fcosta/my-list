create table public.receipts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  access_key text not null check (length(access_key) = 44),
  store_name text not null,
  store_cnpj text,
  issued_at timestamptz not null,
  total numeric(12, 2) not null,
  xml text not null,
  created_at timestamptz not null default now(),
  unique (user_id, access_key)
);

create table public.receipt_items (
  id bigint generated always as identity primary key,
  receipt_id uuid not null references public.receipts (id) on delete cascade,
  line int not null,
  product_key text not null,
  ean text,
  description text not null,
  quantity numeric(14, 4) not null,
  unit text not null,
  total numeric(12, 2) not null,
  unique (receipt_id, line)
);

create table public.list_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- Null para itens digitados à mão (nulls não conflitam no unique).
  product_key text,
  name text not null check (length(name) between 1 and 200),
  quantity numeric(14, 4) not null default 1,
  unit text not null default 'UN',
  checked boolean not null default false,
  created_at timestamptz not null default now(),
  unique (user_id, product_key)
);

alter table public.receipts enable row level security;
alter table public.receipt_items enable row level security;
alter table public.list_items enable row level security;

create policy "own receipts" on public.receipts for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "own receipt items" on public.receipt_items for all to authenticated
  using (exists (select 1 from public.receipts r
                 where r.id = receipt_id and r.user_id = (select auth.uid())))
  with check (exists (select 1 from public.receipts r
                      where r.id = receipt_id and r.user_id = (select auth.uid())));

create policy "own list items" on public.list_items for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select, insert, update, delete
  on public.receipts, public.receipt_items, public.list_items to authenticated;

-- Grava cupom + itens numa única transação. Reimportar o mesmo cupom é inofensivo.
create function public.import_receipt(receipt jsonb, items jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  new_id uuid;
begin
  insert into public.receipts (access_key, store_name, store_cnpj, issued_at, total, xml)
  values (receipt->>'accessKey', receipt->>'storeName', receipt->>'storeCnpj',
          (receipt->>'issuedAt')::timestamptz, (receipt->>'total')::numeric, receipt->>'xml')
  on conflict (user_id, access_key) do nothing
  returning id into new_id;

  if new_id is null then
    select r.id into new_id from public.receipts r
    where r.user_id = auth.uid() and r.access_key = receipt->>'accessKey';
    return jsonb_build_object('id', new_id, 'duplicate', true);
  end if;

  insert into public.receipt_items
    (receipt_id, line, product_key, ean, description, quantity, unit, total)
  select new_id, (i->>'line')::int, i->>'productKey', i->>'ean', i->>'description',
         (i->>'quantity')::numeric, i->>'unit', (i->>'total')::numeric
  from jsonb_array_elements(items) as i;

  return jsonb_build_object('id', new_id, 'duplicate', false);
end;
$$;

revoke execute on function public.import_receipt(jsonb, jsonb) from public, anon;
grant execute on function public.import_receipt(jsonb, jsonb) to authenticated;
