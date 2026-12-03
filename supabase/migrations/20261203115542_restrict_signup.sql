-- Só e-mails desta lista conseguem criar conta. Para liberar alguém:
--   insert into public.allowed_emails values ('pessoa@gmail.com');
-- Depois de aplicar, ligue em Authentication > Hooks > Before User Created
-- escolhendo a função public.hook_before_user_created.
create table public.allowed_emails (
  email text primary key check (email = lower(email))
);

alter table public.allowed_emails enable row level security;
revoke all on public.allowed_emails from anon, authenticated, public;
grant select on public.allowed_emails to supabase_auth_admin;
create policy "auth reads allowlist" on public.allowed_emails
  for select to supabase_auth_admin using (true);

-- Quem já tem conta continua com acesso.
insert into public.allowed_emails (email)
select lower(email) from auth.users where email is not null
on conflict do nothing;

create function public.hook_before_user_created(event jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
begin
  if exists (select 1 from public.allowed_emails
             where email = lower(event->'user'->>'email')) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object(
    'http_code', 403,
    'message', 'Este e-mail não tem acesso ao app.'));
end;
$$;

revoke execute on function public.hook_before_user_created(jsonb) from public, anon, authenticated;
grant execute on function public.hook_before_user_created(jsonb) to supabase_auth_admin;
grant usage on schema public to supabase_auth_admin;
