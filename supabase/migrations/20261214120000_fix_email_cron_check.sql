-- The scheduled sender answered 403 "Wrong cron secret" to every call.
-- vault.decrypted_secrets has its own column named "secret" (the encrypted
-- value), and in a SQL function a column wins over a parameter of the same
-- name. The check compared the two columns and never looked at the parameter.
-- The parameter keeps its name because the Edge Function passes it by name.
create or replace function public.jt_is_email_cron(secret text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from vault.decrypted_secrets v
    where v.name = 'application_email_cron_secret'
      and v.decrypted_secret = jt_is_email_cron.secret
  );
$$;

revoke all on function public.jt_is_email_cron(text) from public, anon, authenticated;
grant execute on function public.jt_is_email_cron(text) to service_role;
