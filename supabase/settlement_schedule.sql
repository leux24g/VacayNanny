-- Enable only after /api/cron/settlements is deployed and its first scan passes.
-- Reuse the established Vault credentials; no keys appear in cron.job.command.
begin;
do $$
declare site text; token text;
begin
  select decrypted_secret into site from vault.decrypted_secrets where name='vacaynanny_site_url' limit 1;
  select decrypted_secret into token from vault.decrypted_secrets where name='vacaynanny_cron_secret' limit 1;
  if site is null or site !~ '^https://[^/]+/?$' or token is null or length(token)<32 then
    raise exception 'Configure the HTTPS site URL and matching cron secret in Vault first.';
  end if;
end $$;
select cron.schedule('vacaynanny-settlement-monitor','*/15 * * * *',$job$
  select net.http_post(
    url:=rtrim((select decrypted_secret from vault.decrypted_secrets where name='vacaynanny_site_url' limit 1),'/')||'/api/cron/settlements',
    headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='vacaynanny_cron_secret' limit 1)),
    body:='{}'::jsonb,timeout_milliseconds:=60000
  );
$job$);
commit;
