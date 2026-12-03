-- Preferências de cada usuário. Por enquanto, só o orçamento mensal do mercado.
create table public.user_settings (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  monthly_budget numeric(12, 2) check (monthly_budget is null or monthly_budget > 0)
);

alter table public.user_settings enable row level security;
create policy "own settings" on public.user_settings for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.user_settings to authenticated;
