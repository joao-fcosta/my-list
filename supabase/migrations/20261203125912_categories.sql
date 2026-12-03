-- Código fiscal (NCM) de cada item, usado para classificar o produto em categorias.
alter table public.receipt_items add column ncm text check (ncm is null or ncm ~ '^\d{2,8}$');

-- Preenche os itens já importados a partir do XML guardado.
with ns as (select array[array['n', 'http://www.portalfiscal.inf.br/nfe']] as ns),
parsed as (
  select r.id as receipt_id,
         (xpath('/n:det/@nItem', d, ns.ns))[1]::text::int as line,
         (xpath('/n:det/n:prod/n:NCM/text()', d, ns.ns))[1]::text as ncm
  from public.receipts r, ns, unnest(xpath('//n:det', r.xml::xml, ns.ns)) as d
)
update public.receipt_items i set ncm = p.ncm
from parsed p
where i.receipt_id = p.receipt_id and i.line = p.line and p.ncm ~ '^\d{2,8}$';

-- Categoria escolhida pelo usuário (sobrepõe a do NCM).
alter table public.product_overrides add column category text check (category in (
  'hortifruti', 'carnes', 'frios', 'padaria', 'mercearia', 'doces',
  'bebidas', 'limpeza', 'higiene', 'pet', 'outros'));

create or replace function public.import_receipt(receipt jsonb, items jsonb)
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
    (receipt_id, line, product_key, ean, description, quantity, unit, total, ncm)
  select new_id, (i->>'line')::int, i->>'productKey', i->>'ean', i->>'description',
         (i->>'quantity')::numeric, i->>'unit', (i->>'total')::numeric, i->>'ncm'
  from jsonb_array_elements(items) as i;

  return jsonb_build_object('id', new_id, 'duplicate', false);
end;
$$;
